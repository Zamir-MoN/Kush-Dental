import logging
import re
import xml.etree.ElementTree as ET
from datetime import datetime, date, timezone
from typing import Any, Iterable, List, Optional

logger = logging.getLogger(__name__)

CANONICAL_ORIGIN = "https://kushdental.in"
SITEMAP_NAMESPACE = "http://www.sitemaps.org/schemas/sitemap/0.9"

# Verified 19 public static canonical routes from frontend/public/sitemap.xml (excluding private/auth /book)
STATIC_CANONICAL_ROUTES = [
    "/",
    "/about",
    "/services",
    "/services/dental-implants",
    "/services/smile-design",
    "/services/clear-aligners",
    "/services/root-canal-treatment",
    "/services/crown-and-bridge",
    "/services/wisdom-tooth-removal",
    "/services/minor-oral-surgery",
    "/services/teeth-whitening",
    "/services/dental-cavity-restoration",
    "/services/laser-soft-tissue-treatment",
    "/services/diagnostic-opg-and-cbct",
    "/services/geriatric-dental-care",
    "/blog",
    "/urgent-visit",
    "/privacy-policy",
    "/terms-of-service",
]

RESERVED_BLOG_SLUGS = {
    "new", "edit", "create", "update", "delete",
    "admin", "staff", "api", "login", "logout",
    "dashboard", "settings", "sitemap", "robots",
    "llms", "rss", "feed", "archive", "categories", "tags"
}

# Slugs that are permanently redirected to canonical destinations and must never appear in sitemap.xml
REDIRECTED_BLOG_SLUGS = {
    "dental-implants-the-ultimate-strategic-playbook-for-2026",
    "live-test-cleaning-783483",
}

SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")

def is_valid_slug(slug: Optional[str]) -> bool:
    """Validate slug conforms strictly to lowercase hyphenated conventions and is not reserved or redirected."""
    if not slug or not isinstance(slug, str):
        return False
    # Must be strictly trimmed and lowercase
    if slug != slug.strip() or slug != slug.lower():
        return False
    if not SLUG_PATTERN.match(slug):
        return False
    if slug in RESERVED_BLOG_SLUGS or slug in REDIRECTED_BLOG_SLUGS:
        return False
    return True

def format_lastmod(dt: Any) -> Optional[str]:
    """Format datetime/date into W3C sitemap datetime format (YYYY-MM-DDThh:mm:ssZ or YYYY-MM-DD)."""
    if dt is None:
        return None
    if isinstance(dt, datetime):
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if isinstance(dt, date):
        return dt.isoformat()
    if isinstance(dt, str):
        try:
            parsed = datetime.fromisoformat(dt.replace("Z", "+00:00"))
            return format_lastmod(parsed)
        except Exception:
            if re.match(r"^\d{4}-\d{2}-\d{2}$", dt):
                return dt
            return None
    return None

def build_sitemap_xml(published_posts: Optional[Iterable[Any]] = None) -> str:
    """
    Build well-formed, escaped XML sitemap containing static canonical baseline routes
    and published blog articles.
    """
    ET.register_namespace('', SITEMAP_NAMESPACE)
    urlset = ET.Element(f'{{{SITEMAP_NAMESPACE}}}urlset')
    
    seen_urls = set()

    # 1. Add static canonical routes (20 URLs)
    for path in STATIC_CANONICAL_ROUTES:
        full_url = f"{CANONICAL_ORIGIN}/" if path == "/" else f"{CANONICAL_ORIGIN}{path}"
        if full_url not in seen_urls:
            seen_urls.add(full_url)
            url_el = ET.SubElement(urlset, f'{{{SITEMAP_NAMESPACE}}}url')
            loc_el = ET.SubElement(url_el, f'{{{SITEMAP_NAMESPACE}}}loc')
            loc_el.text = full_url

    # 2. Add dynamic published blog posts
    if published_posts:
        for post in published_posts:
            slug = getattr(post, 'slug', None) if not isinstance(post, dict) else post.get('slug')
            if not is_valid_slug(slug):
                continue
                
            clean_slug = slug.strip().lower()
            article_url = f"{CANONICAL_ORIGIN}/blog/{clean_slug}"
            if article_url in seen_urls:
                continue
                
            seen_urls.add(article_url)
            url_el = ET.SubElement(urlset, f'{{{SITEMAP_NAMESPACE}}}url')
            loc_el = ET.SubElement(url_el, f'{{{SITEMAP_NAMESPACE}}}loc')
            loc_el.text = article_url
            
            # Determine lastmod: prefer updatedAt, fallback to publishedAt
            updated_at = getattr(post, 'updatedAt', None) if not isinstance(post, dict) else post.get('updatedAt')
            published_at = getattr(post, 'publishedAt', None) if not isinstance(post, dict) else post.get('publishedAt')
            
            lastmod_val = format_lastmod(updated_at) or format_lastmod(published_at)
            if lastmod_val:
                lastmod_el = ET.SubElement(url_el, f'{{{SITEMAP_NAMESPACE}}}lastmod')
                lastmod_el.text = lastmod_val

    ET.indent(urlset, space="  ")
    xml_str = ET.tostring(urlset, encoding="unicode")
    return f'<?xml version="1.0" encoding="UTF-8"?>\n{xml_str}\n'

def sync_static_sitemap_fallback(xml_content: str) -> bool:
    """
    Atomically synchronize the static sitemap.xml fallback file in the frontend distribution directory
    if it exists on disk, ensuring Nginx's @sitemap_fallback is always up-to-date with the database.
    """
    import os
    import tempfile

    candidate_paths = [
        os.environ.get("FRONTEND_DIST_DIR"),
        "/home/ubuntu/ssh dev/Kush-Dental-main-new/frontend/dist",
        os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "frontend", "dist"),
        os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))), "frontend", "dist"),
        "/home/ubuntu/dev/Kush-Dental-main/frontend/dist",
    ]

    target_dist = None
    for cp in candidate_paths:
        if cp and os.path.isdir(cp):
            target_dist = cp
            break

    if not target_dist:
        return False

    target_sitemap = os.path.join(target_dist, "sitemap.xml")
    try:
        # Atomic write to avoid partial reads by Nginx
        fd, tmp_path = tempfile.mkstemp(dir=target_dist, prefix="sitemap_", suffix=".tmp")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(xml_content)
        os.replace(tmp_path, target_sitemap)
        try:
            os.chmod(target_sitemap, 0o644)
        except Exception:
            pass
        logger.info(f"Successfully synchronized static sitemap fallback at {target_sitemap}")
        return True
    except Exception as e:
        logger.warning(f"Could not synchronize static sitemap fallback at {target_sitemap}: {e}")
        return False

async def generate_dynamic_sitemap(db: Any) -> str:
    """
    Query database for published blog articles and generate dynamic XML sitemap.
    """
    from sqlalchemy.future import select
    from app.models import Blog, BlogStatus
    
    stmt = (
        select(Blog.slug, Blog.updatedAt, Blog.publishedAt)
        .where(
            Blog.deletedAt.is_(None), 
            Blog.status == BlogStatus.PUBLISHED,
            Blog.slug.not_in(REDIRECTED_BLOG_SLUGS)
        )
        .order_by(Blog.publishedAt.desc().nullslast())
    )
    result = await db.execute(stmt)
    posts = result.all()
    return build_sitemap_xml(posts)
