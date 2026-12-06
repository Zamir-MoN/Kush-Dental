from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker
from sqlalchemy.pool import NullPool
from app.core.config import settings

url = settings.DATABASE_URL
if settings.NODE_ENV == 'test' and settings.TEST_DATABASE_URL:
    url = settings.TEST_DATABASE_URL

SQLALCHEMY_DATABASE_URL = url.replace("postgresql://", "postgresql+asyncpg://")

kwargs = (
    {"poolclass": NullPool}
    if settings.NODE_ENV == "test"
    else {
        "pool_size": 10,
        "max_overflow": 10,
        "pool_timeout": 30,
        "pool_recycle": 1800,
        "pool_pre_ping": True,
    }
)

engine = create_async_engine(
    SQLALCHEMY_DATABASE_URL,
    echo=False,
    **kwargs
)
AsyncSessionLocal = async_sessionmaker(autocommit=False, autoflush=False, bind=engine, expire_on_commit=False)

async def get_db():
    async with AsyncSessionLocal() as session:
        yield session
