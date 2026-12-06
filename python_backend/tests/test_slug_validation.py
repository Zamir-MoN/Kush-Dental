import pytest
import sys
import enum
from unittest.mock import MagicMock

# Graceful mock of app.models if sqlalchemy is not present in local python environment
try:
    from app.models import BlogStatus
except ModuleNotFoundError:
    class BlogStatus(str, enum.Enum):
        DRAFT = "DRAFT"
        PUBLISHED = "PUBLISHED"
    mock_models = MagicMock()
    mock_models.BlogStatus = BlogStatus
    sys.modules['app.models'] = mock_models

from pydantic import ValidationError
from app.schemas.blog import BlogCreate, BlogUpdate, RESERVED_BLOG_SLUGS, validate_slug_value

def test_valid_slugs():
    valid_cases = [
        "dental-implants-guide",
        "smile-design-2026",
        "wisdom-teeth-101",
        "clear-aligners",
        "a",
        "step-1-to-step-2",
    ]
    for slug in valid_cases:
        assert validate_slug_value(slug) == slug
        
        # Test BlogCreate accepts it
        model = BlogCreate(
            title="Valid Title",
            slug=slug,
            content="<p>Valid content</p>"
        )
        assert model.slug == slug

        # Test BlogUpdate accepts it
        update_model = BlogUpdate(slug=slug)
        assert update_model.slug == slug

def test_slug_normalization():
    # Trim and lowercase normalization
    assert validate_slug_value("  Dental-Implants-Care  ") == "dental-implants-care"
    
    model = BlogCreate(
        title="Valid Title",
        slug="  Smile-Makeover  ",
        content="<p>Valid content</p>"
    )
    assert model.slug == "smile-makeover"

def test_invalid_slug_formats_rejected():
    invalid_cases = [
        "",
        "   ",
        "-leading-hyphen",
        "trailing-hyphen-",
        "double--hyphen",
        "has spaces in slug",
        "has_underscores",
        "has.dots",
        "special!chars$",
        "UPPERCASE_WITH_UNDERSCORE",
    ]
    for bad_slug in invalid_cases:
        with pytest.raises(ValueError):
            validate_slug_value(bad_slug)
            
        with pytest.raises(ValidationError):
            BlogCreate(
                title="Title",
                slug=bad_slug,
                content="<p>Content</p>"
            )

        with pytest.raises(ValidationError):
            BlogUpdate(slug=bad_slug)

def test_reserved_slugs_rejected():
    for reserved in ["new", "edit", "admin", "staff", "api", "sitemap", "feed", "archive"]:
        assert reserved in RESERVED_BLOG_SLUGS
        with pytest.raises(ValueError, match="reserved route keyword"):
            validate_slug_value(reserved)

        with pytest.raises(ValidationError):
            BlogCreate(
                title="Title",
                slug=reserved,
                content="<p>Content</p>"
            )

        with pytest.raises(ValidationError):
            BlogUpdate(slug=reserved)

def test_optional_slug_in_update():
    # If slug is None in BlogUpdate, it should be valid
    update_model = BlogUpdate(title="Only Title Update")
    assert update_model.slug is None
