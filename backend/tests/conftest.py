from __future__ import annotations

from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

import takehome.db.session as _db_session_module
from takehome.db.models import Base
from takehome.db.session import get_session
from takehome.web.app import app

TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


# ── Shared PyMuPDF fakes ───────────────────────────────────────────────────────
# Substitute for `fitz.open(...)` in tests. Supports the context-manager
# protocol so callers that use `with fitz.open(path) as doc:` get the same
# behaviour as the PyMuPDF Document object.


class FakePage:
    def __init__(self, text: str) -> None:
        self._text = text

    def get_text(self) -> str:
        return self._text


class FakeFitzDoc:
    def __init__(self, page_texts: list[str]) -> None:
        self._pages = [FakePage(t) for t in page_texts]

    def __len__(self) -> int:
        return len(self._pages)

    def __getitem__(self, i: int) -> FakePage:
        return self._pages[i]

    def __enter__(self) -> FakeFitzDoc:
        return self

    def __exit__(self, *_: object) -> None:
        return None

    def close(self) -> None:
        pass


@pytest.fixture
async def db_engine():
    # StaticPool keeps a single connection so all sessions share the same
    # in-memory SQLite database — required for cross-session visibility.
    engine = create_async_engine(
        TEST_DATABASE_URL,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest.fixture
async def session(db_engine) -> AsyncGenerator[AsyncSession, None]:
    factory = async_sessionmaker(db_engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as s:
        yield s


@pytest.fixture
async def client(db_engine, monkeypatch) -> AsyncGenerator[AsyncClient, None]:
    session_factory = async_sessionmaker(db_engine, class_=AsyncSession, expire_on_commit=False)

    async def override_get_session() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_session] = override_get_session

    # Patch the module-level async_session so the inner session factory used
    # inside messages.py's event_stream() closure also hits the test DB.
    monkeypatch.setattr(_db_session_module, "async_session", session_factory)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac

    app.dependency_overrides.clear()
