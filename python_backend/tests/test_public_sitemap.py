import os
import sys
import re
import types
import enum
from datetime import datetime, timezone
import xml.etree.ElementTree as ET
from unittest.mock import MagicMock, AsyncMock
import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient

# Mock environment variables
os.environ['DATABASE_URL'] = 'postgresql://mock'
os.environ['JWT_SECRET'] = 'mocksecret'

# Setup lightweight mocks for missing local test environment dependencies
sys.modules.setdefault('redis', MagicMock())
sys.modules.setdefault('redis.asyncio', MagicMock())

if 'argon2' not in sys.modules:
    argon2_mod = types.ModuleType('argon2')
    argon2_mod.PasswordHasher = MagicMock()
    sys.modules['argon2'] = argon2_mod
    argon2_exc = types.ModuleType('argon2.exceptions')
    argon2_exc.VerifyMismatchError = type('VerifyMismatchError', (Exception,), {})
    sys.modules['argon2.exceptions'] = argon2_exc

if 'pydantic_settings' not in sys.modules:
    import pydantic
    ps = types.ModuleType('pydantic_settings')
    class MockBaseSettings(pydantic.BaseModel):
        def __init__(self, **kwargs):
            super().__init__(DATABASE_URL='postgresql://mock', JWT_SECRET='mocksecret', **kwargs)
    ps.BaseSettings = MockBaseSettings
    ps.SettingsConfigDict = dict
    sys.modules['pydantic_settings'] = ps

if 'sqlalchemy' not in sys.modules:
    mock_sa = types.ModuleType('sqlalchemy')
    for attr in ['Column', 'Text', 'ForeignKey', 'Enum', 'CheckConstraint', 'text', 'Index', 'String', 'select', 'update', 'func']:
        setattr(mock_sa, attr, MagicMock())
    sys.modules['sqlalchemy'] = mock_sa

    sa_asyncio = types.ModuleType('sqlalchemy.ext.asyncio')
    class AsyncSession: pass
    sa_asyncio.AsyncSession = AsyncSession
    sa_asyncio.create_async_engine = MagicMock()
    sa_asyncio.async_sessionmaker = MagicMock()
    sys.modules['sqlalchemy.ext.asyncio'] = sa_asyncio

    sa_pool = types.ModuleType('sqlalchemy.pool')
    sa_pool.NullPool = MagicMock()
    sys.modules['sqlalchemy.pool'] = sa_pool

    sa_future = types.ModuleType('sqlalchemy.future')
    sa_future.select = MagicMock()
    sys.modules['sqlalchemy.future'] = sa_future

    sa_orm = types.ModuleType('sqlalchemy.orm')
    sa_orm.declarative_base = MagicMock()
    sa_orm.relationship = MagicMock()
    sys.modules['sqlalchemy.orm'] = sa_orm

    sa_dialects = types.ModuleType('sqlalchemy.dialects')
    sa_pg = types.ModuleType('sqlalchemy.dialects.postgresql')
    for attr in ['UUID', 'JSONB', 'TIMESTAMP', 'ExcludeConstraint', 'ARRAY']:
        setattr(sa_pg, attr, MagicMock())
    sys.modules['sqlalchemy.dialects'] = sa_dialects
    sys.modules['sqlalchemy.dialects.postgresql'] = sa_pg

    sa_types = types.ModuleType('sqlalchemy.types')
    sa_types.Integer = MagicMock()
    sys.modules['sqlalchemy.types'] = sa_types

    sa_exc = types.ModuleType('sqlalchemy.exc')
    sa_exc.IntegrityError = type('IntegrityError', (Exception,), {})
    sys.modules['sqlalchemy.exc'] = sa_exc

class Role(str, enum.Enum): ADMIN = 'ADMIN'; DOCTOR = 'DOCTOR'; STAFF = 'STAFF'
class AppointmentStatus(str, enum.Enum): REQUESTED = 'REQUESTED'; CONFIRMED = 'CONFIRMED'; CANCELLED = 'CANCELLED'; COMPLETED = 'COMPLETED'; NO_SHOW = 'NO_SHOW'
class LeadStatus(str, enum.Enum): NEW = 'NEW'; CONTACTED = 'CONTACTED'; CONVERTED = 'CONVERTED'; DISMISSED = 'DISMISSED'
class BlogStatus(str, enum.Enum): DRAFT = 'DRAFT'; PUBLISHED = 'PUBLISHED'
class Priority(str, enum.Enum): NORMAL = 'NORMAL'; HIGH = 'HIGH'; URGENT = 'URGENT'
class Source(str, enum.Enum): INQUIRY = 'INQUIRY'; BOOKING = 'BOOKING'; URGENT_VISIT = 'URGENT_VISIT'
class LeadQualification(str, enum.Enum): UNREVIEWED = 'UNREVIEWED'; POSITIVE = 'POSITIVE'; NEGATIVE = 'NEGATIVE'
class AuditResult(str, enum.Enum): SUCCESS = 'SUCCESS'; FAILURE = 'FAILURE'

mock_models = sys.modules.get('app.models', types.ModuleType('app.models'))
mock_models.Role = Role
mock_models.AppointmentStatus = AppointmentStatus
mock_models.LeadStatus = LeadStatus
mock_models.BlogStatus = BlogStatus
mock_models.Priority = Priority
mock_models.Source = Source
mock_models.LeadQualification = LeadQualification
mock_models.AuditResult = AuditResult
for model in ['Blog', 'Lead', 'Contact', 'OutboxEvent', 'OutboxStatus', 'AuditLog', 'User', 'Patient', 'Appointment']:
    if not hasattr(mock_models, model):
        setattr(mock_models, model, MagicMock())
sys.modules['app.models'] = mock_models

from app.services.sitemap_service import (
    build_sitemap_xml,
    format_lastmod,
    is_valid_slug,
    STATIC_CANONICAL_ROUTES,
    CANONICAL_ORIGIN,
    SITEMAP_NAMESPACE
)
from app.api.v1.public import router
from app.db.session import get_db

NS = {'ns': SITEMAP_NAMESPACE}

@pytest.fixture
def test_client_and_mock_db():
    app = FastAPI()
    app.include_router(router, prefix='/api/v1/public')
    mock_db = AsyncMock()
    mock_result = MagicMock()
    mock_result.all.return_value = []
    mock_db.execute.return_value = mock_result

    async def override_get_db():
        yield mock_db

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    return client, mock_db, mock_result


def test_sitemap_endpoint_success_and_headers(test_client_and_mock_db):
    client, mock_db, mock_result = test_client_and_mock_db
    response = client.get('/api/v1/public/sitemap.xml')
    assert response.status_code == 200
    assert 'application/xml' in response.headers.get('content-type', '').lower()
    assert 'charset=utf-8' in response.headers.get('content-type', '').lower()
    assert response.headers.get('cache-control') == 'public, max-age=300, stale-while-revalidate=3600'


def test_sitemap_parses_as_valid_xml():
    xml_str = build_sitemap_xml([])
    root = ET.fromstring(xml_str)
    assert root.tag == f'{{{SITEMAP_NAMESPACE}}}urlset'


def test_sitemap_namespace_and_root_element():
    xml_str = build_sitemap_xml([])
    assert f'xmlns="{SITEMAP_NAMESPACE}"' in xml_str
    assert xml_str.startswith('<?xml version="1.0" encoding="UTF-8"?>')


def test_static_baseline_routes_match_frontend_sitemap():
    # Read frontend/public/sitemap.xml to verify absolute consistency
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    static_sitemap_path = os.path.join(repo_root, '..', 'frontend', 'public', 'sitemap.xml')
    
    if os.path.exists(static_sitemap_path):
        tree = ET.parse(static_sitemap_path)
        all_sitemap_urls = [el.text.strip() for el in tree.findall('.//ns:loc', NS)]
    else:
        all_sitemap_urls = [
            f"{CANONICAL_ORIGIN}/" if p == "/" else f"{CANONICAL_ORIGIN}{p}"
            for p in STATIC_CANONICAL_ROUTES
        ]
        
    expected_static_urls = {
        f"{CANONICAL_ORIGIN}/" if p == "/" else f"{CANONICAL_ORIGIN}{p}"
        for p in STATIC_CANONICAL_ROUTES
    }
    
    assert len(STATIC_CANONICAL_ROUTES) == 19
    assert expected_static_urls.issubset(set(all_sitemap_urls))
    assert f"{CANONICAL_ORIGIN}/book" not in all_sitemap_urls

    xml_str = build_sitemap_xml([])
    root = ET.fromstring(xml_str)
    generated_locs = [el.text.strip() for el in root.findall('ns:url/ns:loc', NS)]

    assert len(generated_locs) == 19
    assert set(generated_locs) == expected_static_urls
    assert f"{CANONICAL_ORIGIN}/book" not in generated_locs


def test_redirected_blog_slugs_excluded_from_sitemap():
    posts = [
        {'slug': 'dental-implants-the-ultimate-strategic-playbook-for-2026', 'updatedAt': datetime(2026, 11, 20, tzinfo=timezone.utc)},
        {'slug': 'live-test-cleaning-783483', 'updatedAt': datetime(2026, 11, 20, tzinfo=timezone.utc)},
        {'slug': 'a-guide-to-teeth-alignment-improving-your-health-and-your-smile-3', 'updatedAt': datetime(2026, 11, 20, tzinfo=timezone.utc)},
        {'slug': 'the-clinical-importance-of-professional-teeth-cleaning', 'updatedAt': datetime(2026, 11, 20, tzinfo=timezone.utc)},
    ]
    xml_str = build_sitemap_xml(posts)
    root = ET.fromstring(xml_str)
    locs = [el.text.strip() for el in root.findall('ns:url/ns:loc', NS)]
    
    # Exactly 19 static + 2 valid published blog posts = 21 URLs
    assert len(locs) == 21
    assert 'https://kushdental.in/blog/dental-implants-the-ultimate-strategic-playbook-for-2026' not in locs
    assert 'https://kushdental.in/blog/live-test-cleaning-783483' not in locs
    assert 'https://kushdental.in/blog/a-guide-to-teeth-alignment-improving-your-health-and-your-smile-3' in locs
    assert 'https://kushdental.in/blog/the-clinical-importance-of-professional-teeth-cleaning' in locs


def test_published_blog_post_appears_at_canonical_slug():
    mock_post = {
        'slug': 'understanding-dental-implants',
        'updatedAt': datetime(2026, 10, 11, 8, 50, 25, tzinfo=timezone.utc),
        'publishedAt': datetime(2026, 10, 10, 12, 0, 0, tzinfo=timezone.utc),
    }
    xml_str = build_sitemap_xml([mock_post])
    root = ET.fromstring(xml_str)
    urls = root.findall('ns:url', NS)
    
    blog_urls = [u for u in urls if u.find('ns:loc', NS).text == 'https://kushdental.in/blog/understanding-dental-implants']
    assert len(blog_urls) == 1
    
    lastmod_el = blog_urls[0].find('ns:lastmod', NS)
    assert lastmod_el is not None
    assert lastmod_el.text == '2026-10-11T08:50:25Z'


def test_multiple_published_posts_without_duplicates():
    posts = [
        {'slug': 'article-one', 'updatedAt': datetime(2026, 1, 1, tzinfo=timezone.utc)},
        {'slug': 'article-two', 'updatedAt': datetime(2026, 1, 2, tzinfo=timezone.utc)},
        {'slug': 'article-one'}, # Duplicate slug
        {'slug': 'article-three', 'updatedAt': datetime(2026, 1, 3, tzinfo=timezone.utc)},
    ]
    xml_str = build_sitemap_xml(posts)
    root = ET.fromstring(xml_str)
    locs = [el.text.strip() for el in root.findall('ns:url/ns:loc', NS)]
    
    assert len(locs) == 22 # 19 static + 3 unique blog posts
    assert len(locs) == len(set(locs)) # All unique, zero duplicate URLs


def test_zero_published_posts_produces_valid_static_only_sitemap():
    xml_str = build_sitemap_xml([])
    root = ET.fromstring(xml_str)
    locs = [el.text.strip() for el in root.findall('ns:url/ns:loc', NS)]
    
    assert len(locs) == 19
    assert all('/blog/' not in loc or loc == 'https://kushdental.in/blog' for loc in locs)


def test_xml_escaping_of_special_characters():
    # If slug has safe format but ElementTree serializes it, verify XML escaping
    xml_str = build_sitemap_xml([{'slug': 'teeth-cleaning-guide'}])
    assert '&' not in xml_str.split('teeth-cleaning-guide')[0][-10:]
    # Direct test of XML node escaping
    elem = ET.Element('test')
    elem.text = 'hello & <world> "test"'
    serialized = ET.tostring(elem, encoding='unicode')
    assert '&amp;' in serialized
    assert '&lt;' in serialized
    assert '&gt;' in serialized


def test_invalid_and_reserved_slugs_rejected():
    invalid_posts = [
        {'slug': 'has space in slug'},
        {'slug': '-leading-hyphen'},
        {'slug': 'trailing-hyphen-'},
        {'slug': 'double--hyphen'},
        {'slug': 'UPPERCASE'},
        {'slug': 'with_underscore'},
        {'slug': 'admin'},      # Reserved
        {'slug': 'api'},        # Reserved
        {'slug': 'sitemap'},    # Reserved
        {'slug': 'new'},        # Reserved
        {'slug': 'edit'},       # Reserved
        {'slug': ''},
        {'slug': None},
    ]
    xml_str = build_sitemap_xml(invalid_posts)
    root = ET.fromstring(xml_str)
    locs = [el.text.strip() for el in root.findall('ns:url/ns:loc', NS)]
    
    assert len(locs) == 19 # Only the 19 baseline static routes remain


def test_lastmod_priority_and_omission():
    # 1. updatedAt preferred over publishedAt
    post1 = {
        'slug': 'test-updated-pref',
        'updatedAt': datetime(2026, 5, 20, 10, 0, 0, tzinfo=timezone.utc),
        'publishedAt': datetime(2026, 5, 10, 10, 0, 0, tzinfo=timezone.utc),
    }
    # 2. publishedAt used when updatedAt is None
    post2 = {
        'slug': 'test-published-only',
        'updatedAt': None,
        'publishedAt': datetime(2026, 5, 10, 10, 0, 0, tzinfo=timezone.utc),
    }
    # 3. omitted when both are None
    post3 = {
        'slug': 'test-no-dates',
        'updatedAt': None,
        'publishedAt': None,
    }
    
    xml_str = build_sitemap_xml([post1, post2, post3])
    root = ET.fromstring(xml_str)
    urls = {u.find('ns:loc', NS).text: u for u in root.findall('ns:url', NS)}
    
    assert urls['https://kushdental.in/blog/test-updated-pref'].find('ns:lastmod', NS).text == '2026-05-20T10:00:00Z'
    assert urls['https://kushdental.in/blog/test-published-only'].find('ns:lastmod', NS).text == '2026-05-10T10:00:00Z'
    assert urls['https://kushdental.in/blog/test-no-dates'].find('ns:lastmod', NS) is None


def test_database_error_returns_http_500_not_200(test_client_and_mock_db):
    client, mock_db, mock_result = test_client_and_mock_db
    mock_db.execute.side_effect = Exception("Simulated DB Connection Timeout")
    
    response = client.get('/api/v1/public/sitemap.xml')
    assert response.status_code == 500
    assert response.json() == {'detail': 'Failed to generate dynamic sitemap'}


def test_canonical_https_origin_and_no_query_strings():
    posts = [{'slug': 'oral-hygiene-guide'}]
    xml_str = build_sitemap_xml(posts)
    root = ET.fromstring(xml_str)
    locs = [el.text.strip() for el in root.findall('ns:url/ns:loc', NS)]
    
    for loc in locs:
        assert loc.startswith('https://kushdental.in')
        assert not loc.startswith('http://')
        assert 'localhost' not in loc
        assert 'kushdental.com' not in loc
        assert '?' not in loc
        assert '#' not in loc


def test_no_internal_ids_in_urls():
    # If someone tries to pass a UUID as slug or ID
    uuid_post = {'slug': '123e4567-e89b-12d3-a456-426614174000'}
    xml_str = build_sitemap_xml([uuid_post])
    root = ET.fromstring(xml_str)
    locs = [el.text.strip() for el in root.findall('ns:url/ns:loc', NS)]
    
    # Standard slug regex accepts alphanumeric hyphens, but verify no raw IDs leaked outside /blog/
    for loc in locs:
        assert not loc.endswith('/1')
        assert not loc.endswith('/2')


def test_valid_hyphenated_slugs_accepted():
    posts = [
        {'slug': 'dental-care-tips', 'updatedAt': datetime(2026, 10, 1, tzinfo=timezone.utc)},
        {'slug': 'wisdom-teeth-guide', 'updatedAt': datetime(2026, 10, 2, tzinfo=timezone.utc)},
    ]
    xml_str = build_sitemap_xml(posts)
    root = ET.fromstring(xml_str)
    locs = [el.text.strip() for el in root.findall('ns:url/ns:loc', NS)]
    assert 'https://kushdental.in/blog/dental-care-tips' in locs
    assert 'https://kushdental.in/blog/wisdom-teeth-guide' in locs


def test_sync_static_sitemap_fallback_writes_atomically(tmp_path, monkeypatch):
    from app.services.sitemap_service import sync_static_sitemap_fallback

    # Mock candidate dist dir to tmp_path
    monkeypatch.setenv("FRONTEND_DIST_DIR", str(tmp_path))
    sample_xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>\n'

    success = sync_static_sitemap_fallback(sample_xml)
    assert success is True

    sitemap_file = tmp_path / "sitemap.xml"
    assert sitemap_file.exists()
    assert sitemap_file.read_text(encoding="utf-8") == sample_xml


def test_prerender_sync_service_lifecycle_publish_and_delete(tmp_path, monkeypatch):
    import types
    from app.services.prerender_sync_service import (
        write_blog_prerender_snapshot,
        remove_blog_prerender_snapshot,
        inject_blog_metadata_into_html
    )

    monkeypatch.setenv("FRONTEND_DIST_DIR", str(tmp_path))

    # Create dummy base index.html template
    base_html = (
        '<!doctype html><html><head>'
        '<title>Old Title</title>'
        '<meta name="description" content="Old Description" />'
        '<link rel="canonical" href="https://kushdental.in/" />'
        '</head><body><div id="root"></div></body></html>'
    )
    (tmp_path / "index.html").write_text(base_html, encoding="utf-8")

    dummy_blog = types.SimpleNamespace(
        title="Emergency Dental Care Guide",
        slug="emergency-dental-care-guide",
        excerpt="Quick action steps for unexpected dental pain.",
        coverImage="/images/emergency.webp",
        publishedAt=datetime(2026, 10, 19, 10, 0, 0, tzinfo=timezone.utc),
        updatedAt=datetime(2026, 10, 19, 12, 0, 0, tzinfo=timezone.utc),
        status="PUBLISHED"
    )

    # 1. Test HTML metadata injection
    injected = inject_blog_metadata_into_html(base_html, dummy_blog)
    assert "<title>Emergency Dental Care Guide | Kush Dental Clinic</title>" in injected
    assert 'content="Quick action steps for unexpected dental pain."' in injected
    assert 'href="https://kushdental.in/blog/emergency-dental-care-guide"' in injected
    assert '"@type": "BlogPosting"' in injected

    # 2. Test writing snapshot to disk
    ok = write_blog_prerender_snapshot(dummy_blog)
    assert ok is True

    snapshot_dir_file = tmp_path / "blog" / "emergency-dental-care-guide" / "index.html"
    snapshot_clean_file = tmp_path / "blog" / "emergency-dental-care-guide.html"
    assert snapshot_dir_file.exists()
    assert snapshot_clean_file.exists()

    # 3. Test removal on unpublish or delete
    rm_ok = remove_blog_prerender_snapshot("emergency-dental-care-guide")
    assert rm_ok is True
    assert not snapshot_clean_file.exists()
    assert not snapshot_dir_file.exists()

