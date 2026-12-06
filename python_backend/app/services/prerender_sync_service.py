import os
import json
import re
import html
import logging
from typing import Any, Optional, TYPE_CHECKING
from datetime import datetime, timezone

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession
else:
    AsyncSession = Any

logger = logging.getLogger(__name__)

CANONICAL_ORIGIN = "https://kushdental.in"

def find_frontend_dist_dir() -> Optional[str]:
    """
    Locate the frontend distribution directory (frontend/dist) across local and VPS environments.
    Validates that both the directory and index.html exist.
    """
    # 1. Environment variable override
    env_dir = os.environ.get("FRONTEND_DIST_DIR")
    if env_dir and os.path.isdir(env_dir) and os.path.isfile(os.path.join(env_dir, "index.html")):
        return env_dir

    # 2. Relative to this service file:
    # __file__ is python_backend/app/services/prerender_sync_service.py
    # services -> app -> python_backend -> Kush-Dental-main-new -> frontend/dist
    base_repo_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
    rel_dist = os.path.join(base_repo_dir, "frontend", "dist")
    if os.path.isdir(rel_dist) and os.path.isfile(os.path.join(rel_dist, "index.html")):
        return rel_dist

    # 3. Explicit production VPS path
    vps_dist = "/home/ubuntu/ssh dev/Kush-Dental-main-new/frontend/dist"
    if os.path.isdir(vps_dist) and os.path.isfile(os.path.join(vps_dist, "index.html")):
        return vps_dist

    # 4. Fallback search up through parent directories
    curr = os.path.abspath(__file__)
    for _ in range(5):
        curr = os.path.dirname(curr)
        candidate = os.path.join(curr, "frontend", "dist")
        if os.path.isdir(candidate) and os.path.isfile(os.path.join(candidate, "index.html")):
            return candidate

    logger.warning("Could not resolve valid frontend/dist directory containing index.html")
    return None

def format_blog_content_to_html(raw_content: Any, strip_duplicate_title: Optional[str] = None) -> str:
    """
    Converts plain text or basic markdown into clean HTML paragraphs, headings, and lists.
    Strips duplicate H1 titles matching the article headline and demotes
    nested markdown headings to H2 to guarantee a single canonical H1.
    """
    if not raw_content:
        return ""

    text = str(raw_content).strip()

    # If already HTML with paragraph or heading tags, return it directly (with duplicate title stripping)
    if re.search(r"<(p|h[1-6]|ul|ol|table|blockquote|div)[\s>]", text, re.IGNORECASE):
        if strip_duplicate_title:
            norm_title = re.sub(r"[^a-z0-9]", "", strip_duplicate_title.lower())
            text = re.sub(
                r"<h1[^>]*>(.*?)</h1>",
                lambda m: "" if (norm_title and re.sub(r"[^a-z0-9]", "", re.sub(r"<[^>]+>", "", m.group(1)).lower()) == norm_title) else f"<h2>{m.group(1)}</h2>",
                text,
                flags=re.IGNORECASE | re.DOTALL
            )
        return text

    # Simple line-by-line conversion
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    out = []
    in_list = False

    for line in lines:
        stripped = line.strip()
        if not stripped:
            if in_list:
                out.append("</ul>")
                in_list = False
            continue

        if stripped.startswith("### "):
            if in_list:
                out.append("</ul>")
                in_list = False
            heading_text = html.escape(stripped[4:])
            heading_text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", heading_text)
            out.append(f"<h3>{heading_text}</h3>")
        elif stripped.startswith("## "):
            if in_list:
                out.append("</ul>")
                in_list = False
            heading_text = html.escape(stripped[3:])
            heading_text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", heading_text)
            out.append(f"<h2>{heading_text}</h2>")
        elif stripped.startswith("# "):
            if in_list:
                out.append("</ul>")
                in_list = False
            heading_raw = stripped[2:].strip()
            if strip_duplicate_title:
                norm_h1 = re.sub(r"[^a-z0-9]", "", heading_raw.lower())
                norm_title = re.sub(r"[^a-z0-9]", "", strip_duplicate_title.lower())
                if norm_h1 == norm_title or (len(norm_title) > 10 and (norm_title in norm_h1 or norm_h1 in norm_title)):
                    continue
            heading_text = html.escape(heading_raw)
            heading_text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", heading_text)
            out.append(f"<h2>{heading_text}</h2>")
        elif stripped.startswith("- ") or stripped.startswith("* "):
            if not in_list:
                out.append("<ul>")
                in_list = True
            item_text = html.escape(stripped[2:])
            item_text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", item_text)
            out.append(f"<li>{item_text}</li>")
        else:
            if in_list:
                out.append("</ul>")
                in_list = False
            para_text = html.escape(stripped)
            para_text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", para_text)
            out.append(f"<p>{para_text}</p>")

    if in_list:
        out.append("</ul>")

    return "\n".join(out)

def generate_blog_article_body_html(blog: Any) -> str:
    """
    Generate authentic semantic HTML for a published blog article snapshot.
    Includes accessible header, breadcrumbs, H1, metadata, article body, CTA, and footer.
    """
    title_text = getattr(blog, "title", "") or ""
    slug_text = (getattr(blog, "slug", "") or "").strip().lower()
    excerpt_text = getattr(blog, "excerpt", None) or title_text
    content_raw = getattr(blog, "content", None) or excerpt_text
    author_text = getattr(blog, "authorName", None) or getattr(blog, "author", None) or "Dr. Amit Kumar"
    published_at = getattr(blog, "publishedAt", None)

    date_str = ""
    if published_at:
        if isinstance(published_at, datetime):
            date_str = published_at.strftime("%B %d, %Y")
        elif isinstance(published_at, str):
            try:
                dt = datetime.fromisoformat(published_at.replace("Z", "+00:00"))
                date_str = dt.strftime("%B %d, %Y")
            except Exception:
                date_str = published_at[:10]

    article_html = format_blog_content_to_html(content_raw, strip_duplicate_title=title_text)

    return f"""
    <a href="#main-content" class="sr-only focus:not-sr-only">Skip to content</a>
    <header class="w-full bg-[#141518] text-white border-b border-white/10 py-4 px-4 sm:px-8">
      <div class="max-w-[1400px] mx-auto flex items-center justify-between">
        <a href="/" class="flex items-center gap-3" aria-label="Kush Dental Clinic Homepage">
          <span class="font-serif text-xl sm:text-2xl font-bold tracking-tight text-white">Kush Dental <span class="text-[#DCA51B]">Clinic</span></span>
        </a>
        <nav aria-label="Primary Navigation" class="hidden md:flex items-center gap-6 text-sm font-sans text-zinc-300">
          <a href="/" class="hover:text-[#DCA51B] transition-colors">Home</a>
          <a href="/about" class="hover:text-[#DCA51B] transition-colors">About</a>
          <a href="/services" class="hover:text-[#DCA51B] transition-colors">Treatments</a>
          <a href="/blog" class="hover:text-[#DCA51B] transition-colors">Journal &amp; Blog</a>
          <a href="/urgent-visit" class="hover:text-[#DCA51B] transition-colors text-rose-400">Emergency Care</a>
          <a href="/#contact" class="btn-gold-solid px-5 py-2 rounded-full text-xs font-bold uppercase tracking-wider text-[#141518] bg-[#DCA51B]">Book Consultation</a>
        </nav>
        <div class="flex items-center gap-3">
          <a href="tel:+919341131921" class="text-xs font-bold text-[#DCA51B] hover:underline" aria-label="Call clinic directly">+91 93411 31921</a>
        </div>
      </div>
    </header>

    <main id="main-content" class="w-full flex-grow pt-12 pb-20 bg-[#FAF7F2] text-zinc-900">
      <article class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" class="mb-6 flex items-center gap-2 text-xs font-sans text-zinc-500">
          <a href="/" class="hover:text-[#DCA51B] transition-colors">Home</a>
          <span>/</span>
          <a href="/blog" class="hover:text-[#DCA51B] transition-colors">Blog</a>
          <span>/</span>
          <span class="text-zinc-900 font-medium" aria-current="page">{html.escape(title_text)}</span>
        </nav>

        <header class="mb-8">
          <h1 class="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold text-zinc-900 leading-tight mb-4">
            {html.escape(title_text)}
          </h1>
          <div class="flex items-center gap-4 text-xs sm:text-sm text-zinc-500 font-sans border-b border-[#E8E2D5] pb-4">
            {f'<span>Published on <time>{date_str}</time></span><span>•</span>' if date_str else ''}
            <span>By <strong>{html.escape(author_text)}</strong></span>
            <span>•</span>
            <span>Kush Dental Clinic, Marathahalli</span>
          </div>
        </header>

        {f'<div class="text-lg text-zinc-600 font-sans leading-relaxed mb-8 font-light italic">{html.escape(excerpt_text)}</div>' if excerpt_text else ''}

        <div class="prose max-w-none text-zinc-800 font-sans leading-relaxed space-y-4">
          {article_html}
        </div>

        <section class="mt-12 p-6 sm:p-8 bg-white border border-[#E8E2D5] rounded-3xl shadow-xs">
          <h2 class="font-serif text-2xl font-bold text-zinc-900 mb-3">Consult with Our Dental Specialists</h2>
          <p class="text-zinc-600 font-sans text-sm sm:text-base leading-relaxed mb-6">
            Have questions about this treatment or your dental health? Kush Dental Clinic in Marathahalli, Bengaluru provides comprehensive clinical evaluations, personalized treatment plans, and gentle family dental care.
          </p>
          <div class="flex flex-wrap items-center gap-4">
            <a href="/#contact" class="btn-gold-solid px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 shadow-md">
              Schedule a Consultation
            </a>
            <a href="tel:+919341131921" class="btn-gold-luxury px-6 py-3 rounded-full text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2">
              Call +91 93411 31921
            </a>
          </div>
        </section>
      </article>
    </main>

    <footer class="w-full bg-[#121316] text-white border-t border-white/10 pt-16 pb-12 px-4 sm:px-8">
      <div class="max-w-[1400px] mx-auto">
        <div class="grid grid-cols-1 md:grid-cols-4 gap-8 mb-12">
          <div>
            <p class="font-serif text-lg font-bold text-white mb-3">Kush Dental Clinic</p>
            <p class="text-zinc-400 text-sm leading-relaxed mb-4">Gentle dental care, modern treatments, and healthy, confident smiles for the whole family in Marathahalli, Bengaluru.</p>
            <p class="text-xs text-zinc-500">Chief Dental Surgeon: Dr. Amit Kumar</p>
          </div>
          <div>
            <p class="text-xs font-bold uppercase tracking-wider text-[#DCA51B] mb-4">Quick Links</p>
            <ul class="text-sm text-zinc-400 space-y-2">
              <li><a href="/" class="hover:text-[#DCA51B]">Home</a></li>
              <li><a href="/about" class="hover:text-[#DCA51B]">About Our Practice</a></li>
              <li><a href="/services" class="hover:text-[#DCA51B]">All 12 Treatments</a></li>
              <li><a href="/blog" class="hover:text-[#DCA51B]">Journal &amp; Blog</a></li>
              <li><a href="/urgent-visit" class="hover:text-[#DCA51B]">Emergency Dental Care</a></li>
              <li><a href="/#contact" class="hover:text-[#DCA51B]">Book Consultation</a></li>
            </ul>
          </div>
          <div>
            <p class="text-xs font-bold uppercase tracking-wider text-[#DCA51B] mb-4">Clinical Treatments</p>
            <ul class="text-sm text-zinc-400 space-y-2">
              <li><a href="/services/dental-implants" class="hover:text-[#DCA51B]">Dental Implants</a></li>
              <li><a href="/services/smile-design" class="hover:text-[#DCA51B]">Smile Design &amp; Veneers</a></li>
              <li><a href="/services/clear-aligners" class="hover:text-[#DCA51B]">Clear Aligners</a></li>
              <li><a href="/services/root-canal-treatment" class="hover:text-[#DCA51B]">Root Canal Treatment</a></li>
              <li><a href="/services/crown-and-bridge" class="hover:text-[#DCA51B]">Crown and Bridge</a></li>
              <li><a href="/services/wisdom-tooth-removal" class="hover:text-[#DCA51B]">Wisdom Tooth Removal</a></li>
              <li><a href="/services/minor-oral-surgery" class="hover:text-[#DCA51B]">Minor Oral Surgery</a></li>
              <li><a href="/services/teeth-whitening" class="hover:text-[#DCA51B]">Teeth Whitening</a></li>
              <li><a href="/services/dental-cavity-restoration" class="hover:text-[#DCA51B]">Cavity Restoration</a></li>
              <li><a href="/services/laser-soft-tissue-treatment" class="hover:text-[#DCA51B]">Laser Dental Care</a></li>
              <li><a href="/services/diagnostic-opg-and-cbct" class="hover:text-[#DCA51B]">OPG &amp; CBCT 3D Scans</a></li>
              <li><a href="/services/geriatric-dental-care" class="hover:text-[#DCA51B]">Geriatric Dentistry</a></li>
            </ul>
          </div>
          <div>
            <p class="text-xs font-bold uppercase tracking-wider text-[#DCA51B] mb-4">Clinic &amp; Contact</p>
            <address class="text-sm text-zinc-400 not-italic space-y-2">
              <p>1st Floor, 522, near Ironhill Restaurant, Kaveri Layout, Marathahalli Village, Bengaluru, Karnataka 560037</p>
              <p>Phone: <a href="tel:+919341131921" class="hover:text-[#DCA51B] font-semibold text-white">+91 93411 31921</a></p>
              <p>Email: <a href="mailto:bhdental23@gmail.com" class="hover:text-[#DCA51B]">bhdental23@gmail.com</a></p>
              <p class="text-xs text-zinc-500 pt-2">Mon-Sat: 10:00 AM - 8:30 PM<br>Sun: 10:00 AM - 1:30 PM</p>
            </address>
          </div>
        </div>
        <div class="border-t border-white/10 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <p>&copy; 2026 Kush Dental Clinic. All Rights Reserved.</p>
          <div class="flex items-center gap-4">
            <a href="/privacy-policy" class="hover:text-zinc-300">Privacy Policy</a>
            <a href="/terms-of-service" class="hover:text-zinc-300">Terms of Service</a>
          </div>
        </div>
      </div>
    </footer>
    """

def inject_blog_metadata_into_html(template_html: str, blog: Any) -> str:
    """
    Inject route-specific metadata, JSON-LD schema, and semantic article body into base index.html template string.
    Mirrors frontend/scripts/prerender-seo.ts for consistent SSR/crawler tags and body content.
    """
    title_text = getattr(blog, "title", "") or ""
    slug_text = (getattr(blog, "slug", "") or "").strip().lower()
    excerpt_text = getattr(blog, "excerpt", None) or title_text
    cover_image = getattr(blog, "coverImage", None) or "/images/doctor-hero.webp"

    published_at = getattr(blog, "publishedAt", None)
    updated_at = getattr(blog, "updatedAt", None)

    meta_title_val = getattr(blog, "metaTitle", None)
    if meta_title_val and str(meta_title_val).strip():
        raw_mtitle = str(meta_title_val).strip()
        if "kush dental" in raw_mtitle.lower():
            title = raw_mtitle
        else:
            title = f"{raw_mtitle} | Kush Dental Clinic"
    else:
        title = f"{title_text} | Kush Dental Clinic"

    description = excerpt_text
    canonical_url = f"{CANONICAL_ORIGIN}/blog/{slug_text}"

    # Absolute image URL
    if cover_image.startswith("http://") or cover_image.startswith("https://"):
        og_image = cover_image
    else:
        clean_img = cover_image if cover_image.startswith("/") else f"/{cover_image}"
        og_image = f"{CANONICAL_ORIGIN}{clean_img}"

    rendered = template_html

    # 1. Title tag
    safe_title = html.escape(title)
    title_tag = f"<title>{safe_title}</title>"
    if re.search(r"<title>[\s\S]*?</title>", rendered, re.IGNORECASE):
        rendered = re.sub(r"<title>[\s\S]*?</title>", title_tag, rendered, flags=re.IGNORECASE)
    else:
        rendered = rendered.replace("</head>", f"  {title_tag}\n</head>")

    # 2. Meta description
    safe_desc = html.escape(description)
    desc_tag = f'<meta name="description" content="{safe_desc}" />'
    if re.search(r'<meta\s+[^>]*name=["\']description["\'][^>]*\/?>', rendered, re.IGNORECASE):
        rendered = re.sub(r'<meta\s+[^>]*name=["\']description["\'][^>]*\/?>', desc_tag, rendered, flags=re.IGNORECASE)
    else:
        rendered = rendered.replace("</head>", f"  {desc_tag}\n</head>")

    # 3. Canonical link
    safe_canonical = html.escape(canonical_url)
    canonical_tag = f'<link rel="canonical" href="{safe_canonical}" />'
    if re.search(r'<link\s+[^>]*rel=["\']canonical["\'][^>]*\/?>', rendered, re.IGNORECASE):
        rendered = re.sub(r'<link\s+[^>]*rel=["\']canonical["\'][^>]*\/?>', canonical_tag, rendered, flags=re.IGNORECASE)
    else:
        rendered = rendered.replace("</head>", f"  {canonical_tag}\n</head>")

    # 4. Open Graph Tags
    safe_og_title = html.escape(title)
    safe_og_desc = html.escape(description)
    safe_og_image = html.escape(og_image)

    og_tags = [
        ("og:title", safe_og_title),
        ("og:description", safe_og_desc),
        ("og:type", "article"),
        ("og:url", safe_canonical),
        ("og:site_name", "Kush Dental Clinic"),
        ("og:image", safe_og_image),
    ]
    for prop, val in og_tags:
        tag = f'<meta property="{prop}" content="{val}" />'
        pattern = rf'<meta\s+[^>]*property=["\']{prop}["\'][^>]*\/?>'
        if re.search(pattern, rendered, re.IGNORECASE):
            rendered = re.sub(pattern, tag, rendered, flags=re.IGNORECASE)
        else:
            rendered = rendered.replace("</head>", f"  {tag}\n</head>")

    # 5. Twitter Card Tags
    tw_tags = [
        ("twitter:card", "summary_large_image"),
        ("twitter:title", safe_og_title),
        ("twitter:description", safe_og_desc),
        ("twitter:image", safe_og_image),
    ]
    for name, val in tw_tags:
        tag = f'<meta name="{name}" content="{val}" />'
        pattern = rf'<meta\s+[^>]*name=["\']{name}["\'][^>]*\/?>'
        if re.search(pattern, rendered, re.IGNORECASE):
            rendered = re.sub(pattern, tag, rendered, flags=re.IGNORECASE)
        else:
            rendered = rendered.replace("</head>", f"  {tag}\n</head>")

    # 6. Schema.org JSON-LD Structured Data (BlogPosting)
    jsonld_dict: dict[str, Any] = {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        "@id": f"{canonical_url}#article",
        "headline": title_text,
        "description": description,
        "url": canonical_url,
        "image": og_image,
        "publisher": {
            "@type": "Dentist",
            "@id": f"{CANONICAL_ORIGIN}/#clinic",
            "name": "Kush Dental Clinic",
            "url": f"{CANONICAL_ORIGIN}/"
        },
        "mainEntityOfPage": canonical_url
    }
    if published_at:
        jsonld_dict["datePublished"] = published_at.isoformat() if hasattr(published_at, "isoformat") else str(published_at)
    if updated_at:
        jsonld_dict["dateModified"] = updated_at.isoformat() if hasattr(updated_at, "isoformat") else str(updated_at)
    elif published_at:
        jsonld_dict["dateModified"] = jsonld_dict["datePublished"]

    safe_json = json.dumps(jsonld_dict, indent=2).replace("<", "\\u003c")
    jsonld_tag = f'  <script type="application/ld+json" id="kush-schema-jsonld">\n{safe_json}\n  </script>'

    if re.search(r'<script\s+[^>]*id=["\']kush-schema-jsonld["\'][^>]*>[\s\S]*?<\/script>', rendered, re.IGNORECASE):
        rendered = re.sub(r'[ ]*<script\s+[^>]*id=["\']kush-schema-jsonld["\'][^>]*>[\s\S]*?<\/script>', jsonld_tag, rendered, flags=re.IGNORECASE)
    else:
        rendered = rendered.replace("</head>", f"{jsonld_tag}\n</head>")

    # 7. Inject Semantic HTML Body into <div id="root">
    body_html = generate_blog_article_body_html(blog)
    if re.search(r'<div id=["\']root["\']>[\s\S]*?<\/div>', rendered, re.IGNORECASE):
        rendered = re.sub(r'<div id=["\']root["\']>[\s\S]*?<\/div>', f'<div id="root">\n{body_html}\n  </div>', rendered, flags=re.IGNORECASE)

    return rendered

def atomic_write_file(target_path: str, content: str) -> None:
    """
    Safely writes content to a temporary file in the same directory, flushes, fsyncs,
    and atomically renames to the destination file.
    """
    target_dir = os.path.dirname(target_path)
    os.makedirs(target_dir, exist_ok=True)
    tmp_path = f"{target_path}.tmp.{os.getpid()}"
    try:
        with open(tmp_path, "w", encoding="utf-8") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, target_path)
    except Exception as e:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass
        raise e

def write_blog_prerender_snapshot(blog: Any) -> bool:
    """
    Write or update prerendered static HTML snapshots for a published blog post into frontend/dist.
    Uses atomic temporary file writes to prevent corrupted reads.
    """
    dist_dir = find_frontend_dist_dir()
    if not dist_dir:
        logger.warning("frontend/dist not found, skipping static HTML prerender snapshot")
        return False

    base_index = os.path.join(dist_dir, "index.html")
    if not os.path.isfile(base_index):
        logger.warning(f"{base_index} not found, skipping static HTML prerender snapshot")
        return False

    slug = getattr(blog, "slug", "") or ""
    clean_slug = slug.strip().lower()
    if not clean_slug:
        return False

    try:
        with open(base_index, "r", encoding="utf-8") as f:
            template_html = f.read()

        rendered_html = inject_blog_metadata_into_html(template_html, blog)

        # 1. dist/blog/<slug>/index.html
        blog_dir = os.path.join(dist_dir, "blog", clean_slug)
        index_file = os.path.join(blog_dir, "index.html")
        atomic_write_file(index_file, rendered_html)

        # 2. dist/blog/<slug>.html (for clean URL routing fallback)
        clean_file = os.path.join(dist_dir, "blog", f"{clean_slug}.html")
        atomic_write_file(clean_file, rendered_html)

        logger.info(f"Successfully generated prerender snapshots for /blog/{clean_slug}")
        return True
    except Exception as e:
        logger.warning(f"Failed to write prerender snapshot for /blog/{clean_slug}: {e}")
        return False

def remove_blog_prerender_snapshot(slug: str) -> bool:
    """
    Remove static prerendered HTML snapshots when a blog is unpublished, deleted, or its slug is changed.
    """
    dist_dir = find_frontend_dist_dir()
    if not dist_dir:
        return False

    clean_slug = (slug or "").strip().lower()
    if not clean_slug:
        return False

    removed_any = False
    try:
        clean_file = os.path.join(dist_dir, "blog", f"{clean_slug}.html")
        if os.path.isfile(clean_file):
            os.remove(clean_file)
            removed_any = True

        index_file = os.path.join(dist_dir, "blog", clean_slug, "index.html")
        if os.path.isfile(index_file):
            os.remove(index_file)
            removed_any = True

        blog_dir = os.path.join(dist_dir, "blog", clean_slug)
        if os.path.isdir(blog_dir) and not os.listdir(blog_dir):
            os.rmdir(blog_dir)

        if removed_any:
            logger.info(f"Successfully removed stale prerender snapshots for /blog/{clean_slug}")
        return True
    except Exception as e:
        logger.warning(f"Error removing prerender snapshots for /blog/{clean_slug}: {e}")
        return False

async def sync_blog_lifecycle_seo(
    db: AsyncSession,
    blog: Any,
    action: str = "publish",
    old_slug: Optional[str] = None
) -> None:
    """
    Coordinated handler for blog lifecycle events:
    1. Updates or removes static HTML prerender snapshots in frontend/dist.
    2. Synchronizes static sitemap.xml fallback from live PostgreSQL state.
    """
    from app.services.sitemap_service import generate_dynamic_sitemap, sync_static_sitemap_fallback

    try:
        slug = getattr(blog, "slug", "") or ""

        # Clean up previous slug snapshots if renamed
        if old_slug and old_slug.strip().lower() != slug.strip().lower():
            remove_blog_prerender_snapshot(old_slug)

        if action in ("publish", "update"):
            status = getattr(blog, "status", None)
            is_published = status == "PUBLISHED" or getattr(status, "value", None) == "PUBLISHED"
            if is_published:
                write_blog_prerender_snapshot(blog)
            else:
                remove_blog_prerender_snapshot(slug)
        elif action in ("unpublish", "delete"):
            remove_blog_prerender_snapshot(slug)

        # Synchronize sitemap fallback file on disk
        xml_content = await generate_dynamic_sitemap(db)
        sync_static_sitemap_fallback(xml_content)
    except Exception as e:
        logger.warning(f"Failed to synchronize blog lifecycle SEO ({action}): {e}")
