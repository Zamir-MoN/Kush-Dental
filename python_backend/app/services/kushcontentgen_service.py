import httpx
import logging
from datetime import datetime
from typing import Optional, Union, Dict, Any
from fastapi import HTTPException, status
from pydantic import ValidationError
from app.core.config import settings
from app.schemas.kushcontentgen import (
    KushContentGenGenerateRequest,
    KushContentGenResponse,
    KushContentGenDraft,
)
from app.schemas.blog_generation import (
    BlogGenerationRequest,
    BlogGenerationResponse,
    BlogGenerationContent,
)

logger = logging.getLogger(__name__)


def map_length_descriptor(length: Optional[Union[int, str]]) -> str:
    """Map integer word count or string to standard length descriptor."""
    if length is None:
        return "Medium (800-1200w)"
    if isinstance(length, int):
        if length <= 600:
            return "Short (500-800w)"
        elif length >= 1500:
            return "Long (1200-2000w)"
        else:
            return "Medium (800-1200w)"
    length_str = str(length).lower()
    if "short" in length_str or "500" in length_str:
        return "Short (500-800w)"
    if "long" in length_str or "2000" in length_str or "1500" in length_str:
        return "Long (1200-2000w)"
    return "Medium (800-1200w)"


async def generate_blog_draft(request_data: Union[BlogGenerationRequest, KushContentGenGenerateRequest, Dict[str, Any]]) -> KushContentGenDraft:
    """
    Communicates with the standalone KushContentGen microservice to generate
    an authoritative clinical dental blog draft.

    Enforces internal service authentication via X-Internal-Token.
    Safely maps and validates upstream responses without leaking credentials.
    """
    if not settings.KUSH_CONTENTGEN_SECRET:
        logger.error("KUSH_CONTENTGEN_SECRET is not configured on the server.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Content generation service configuration error: missing internal service credentials."
        )

    target_url = getattr(settings, "KUSH_CONTENTGEN_URL", "http://127.0.0.1:4000/api/blogs/generate")
    timeout_seconds = float(getattr(settings, "KUSH_CONTENTGEN_TIMEOUT_SECONDS", 60))

    # Normalize request data
    if isinstance(request_data, dict):
        topic = request_data.get("topic", "").strip()
        tone = request_data.get("tone", "Professional")
        language = request_data.get("language", "English")
        length = request_data.get("length")
        business_name = request_data.get("businessName", "Kush Dental")
        business_industry = request_data.get("businessIndustry", "Modern Dentistry & Oral Healthcare")
    else:
        topic = getattr(request_data, "topic", "").strip()
        tone = getattr(request_data, "tone", None) or "Professional"
        language = getattr(request_data, "language", None) or "English"
        length = getattr(request_data, "length", None)
        business_name = getattr(request_data, "businessName", "Kush Dental")
        business_industry = getattr(request_data, "businessIndustry", "Modern Dentistry & Oral Healthcare")

    if not topic:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Blog topic is required.")

    payload = {
        "topic": topic,
        "businessName": business_name,
        "businessIndustry": business_industry,
        "tone": tone.capitalize() if isinstance(tone, str) else "Professional",
        "language": language,
        "length": map_length_descriptor(length)
    }

    # Secure internal headers - Never logged or exposed
    headers = {
        "X-Internal-Token": settings.KUSH_CONTENTGEN_SECRET,
        "Content-Type": "application/json",
        "Accept": "application/json"
    }

    try:
        timeout_config = httpx.Timeout(connect=10.0, read=timeout_seconds, write=15.0, pool=5.0)
        async with httpx.AsyncClient(timeout=timeout_config) as client:
            response = await client.post(target_url, headers=headers, json=payload)
            status_code = response.status_code

            if status_code == 200:
                try:
                    data = response.json()
                except Exception as json_err:
                    logger.error(f"Malformed JSON from KushContentGen at {target_url}: {json_err}")
                    raise HTTPException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        detail="Content generation service returned an invalid JSON response."
                    )

                try:
                    parsed_response = KushContentGenResponse.model_validate(data)
                except ValidationError as val_err:
                    # Log only structural field locations and error types — never raw upstream values
                    safe_errors = [
                        {"loc": err.get("loc"), "type": err.get("type")}
                        for err in val_err.errors()
                    ]
                    logger.error(
                        "KushContentGen response failed mandatory schema validation: %s",
                        safe_errors,
                    )
                    raise HTTPException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        detail="Content generation service returned an invalid response structure."
                    )
                draft = parsed_response.draft or parsed_response.blog
                if not draft:
                    logger.error("KushContentGen returned success=True but missing draft object.")
                    raise HTTPException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        detail="Content generation service returned an incomplete response."
                    )
                return draft

            elif status_code == 400:
                logger.warning("KushContentGen 400 validation error (body_len=%s)", len(response.text or ""))
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid generation parameters.")

            elif status_code in (401, 403):
                logger.error(f"KushContentGen internal auth failure (HTTP {status_code})")
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Content generation service configuration error: authentication rejected."
                )

            elif status_code == 429:
                logger.warning("KushContentGen rate limit or quota exceeded.")
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Content generation service rate limit exceeded. Please try again shortly."
                )

            elif status_code in (502, 503):
                logger.error("KushContentGen upstream AI error (HTTP %s, body_len=%s)", status_code, len(response.text or ""))
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="AI content generation engine is temporarily unavailable. Please retry."
                )

            else:
                logger.error("KushContentGen unexpected error (HTTP %s, body_len=%s)", status_code, len(response.text or ""))
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Content generation service encountered an unexpected error."
                )

    except httpx.TimeoutException as e:
        logger.error(f"KushContentGen request timeout: {e}")
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Content generation service request timed out. Please try again."
        )
    except (httpx.RequestError, httpx.ConnectError, httpx.ConnectTimeout) as e:
        logger.error(f"KushContentGen connection failure at {target_url}: {e}")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to connect to content generation service. Service may be starting or offline."
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Unexpected error in KushContentGen service (%s)", type(e).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An unexpected error occurred while communicating with the content generation service."
        )


def convert_draft_to_blog_response(
    draft: KushContentGenDraft,
    persisted_blog_id: Optional[str] = None,
    canonical_content: Optional[str] = None,
    has_image_prompt: Optional[bool] = None,
    image_prompt_updated_at: Optional[datetime] = None,
) -> BlogGenerationResponse:
    """
    Transforms a validated KushContentGenDraft into the neutral BlogGenerationResponse schema
    expected by the Kush Dental frontend editor and autosave pipelines.
    Strictly guarantees:
    - image is None (zero AI image policy in KushContentGen).
    - Raw imagePrompt and imagePromptDetails are NEVER returned to the browser (D2).
    - Only safe readiness metadata (hasImagePrompt, imagePromptUpdatedAt) is exposed.
    """
    faq_data = []
    if draft.faq:
        for item in draft.faq:
            faq_data.append({"question": item.question, "answer": item.answer})

    final_body = canonical_content if canonical_content is not None else draft.body
    effective_has_prompt = (
        bool(has_image_prompt)
        if has_image_prompt is not None
        else bool(draft.imagePrompt and draft.imagePrompt.strip())
    )
    effective_updated_at = image_prompt_updated_at if effective_has_prompt else None

    content = BlogGenerationContent(
        title=draft.title,
        body=final_body,
        metaTitle=draft.metaTitle or draft.title,
        metaDescription=draft.metaDescription or draft.excerpt or "",
        slug=draft.slug,
        keywords=draft.keywords or [],
        faq=faq_data,
        readingTimeMinutes=draft.readingTimeMinutes or 4,
        wordCount=len(final_body.split()) if final_body else 0,
        hasImagePrompt=effective_has_prompt,
        imagePromptUpdatedAt=effective_updated_at,
    )

    return BlogGenerationResponse(
        success=True,
        requestId=f"kcg_{draft.generatedAt or ''}",
        contentId=persisted_blog_id,
        content=content,
        hasImagePrompt=effective_has_prompt,
        imagePromptUpdatedAt=effective_updated_at,
        image=None,
        usage=None
    )
