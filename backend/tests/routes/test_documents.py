from __future__ import annotations

from typing import Any
from unittest.mock import patch

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from takehome.db.models import Document

from ..conftest import FakeFitzDoc


async def test_upload_document_returns_201_with_page_count(
    client: AsyncClient, tmp_path: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    conv_resp = await client.post("/api/conversations")
    assert conv_resp.status_code == 201
    conv_id = conv_resp.json()["id"]

    with patch("fitz.open", return_value=FakeFitzDoc(["Page one text.", "Page two text."])):
        doc_resp = await client.post(
            f"/api/conversations/{conv_id}/documents",
            files={"file": ("contract.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )

    assert doc_resp.status_code == 201
    data = doc_resp.json()
    assert data["page_count"] == 2
    assert data["conversation_id"] == conv_id
    assert data["filename"] == "contract.pdf"


async def test_upload_document_to_unknown_conversation_returns_404(
    client: AsyncClient, tmp_path: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    with patch("fitz.open", return_value=FakeFitzDoc(["text"])):
        resp = await client.post(
            "/api/conversations/doesnotexist/documents",
            files={"file": ("doc.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )

    assert resp.status_code == 404


async def test_upload_document_file_saved_to_disk_and_path_in_db(
    client: AsyncClient, session: AsyncSession, tmp_path: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    conv_resp = await client.post("/api/conversations")
    conv_id = conv_resp.json()["id"]

    with patch("fitz.open", return_value=FakeFitzDoc(["Some content."])):
        doc_resp = await client.post(
            f"/api/conversations/{conv_id}/documents",
            files={"file": ("lease.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )

    assert doc_resp.status_code == 201
    doc_id = doc_resp.json()["id"]

    # File written to the upload directory
    uploaded_files = list(tmp_path.iterdir())
    assert len(uploaded_files) == 1
    assert uploaded_files[0].name.endswith("lease.pdf")

    # file_path stored in DB and points into the configured upload directory
    result = await session.execute(select(Document).where(Document.id == doc_id))
    db_doc = result.scalar_one_or_none()
    assert db_doc is not None
    assert db_doc.file_path.startswith(str(tmp_path))


async def test_list_documents_empty_for_new_conversation(
    client: AsyncClient,
) -> None:
    conv_resp = await client.post("/api/conversations")
    conv_id = conv_resp.json()["id"]

    resp = await client.get(f"/api/conversations/{conv_id}/documents")
    assert resp.status_code == 200
    assert resp.json() == []


async def test_list_documents_contains_uploaded_doc(
    client: AsyncClient, tmp_path: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    conv_resp = await client.post("/api/conversations")
    conv_id = conv_resp.json()["id"]

    with patch("fitz.open", return_value=FakeFitzDoc(["Page one."])):
        upload_resp = await client.post(
            f"/api/conversations/{conv_id}/documents",
            files={"file": ("lease.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )
    uploaded = upload_resp.json()

    list_resp = await client.get(f"/api/conversations/{conv_id}/documents")
    assert list_resp.status_code == 200
    body = list_resp.json()
    assert len(body) == 1
    assert body[0]["id"] == uploaded["id"]
    assert body[0]["filename"] == "lease.pdf"


async def test_list_documents_unknown_conversation_returns_404(
    client: AsyncClient,
) -> None:
    resp = await client.get("/api/conversations/doesnotexist/documents")
    assert resp.status_code == 404


async def test_delete_document_unknown_returns_404(client: AsyncClient) -> None:
    resp = await client.delete("/api/documents/doesnotexist")
    assert resp.status_code == 404


async def test_upload_non_pdf_returns_400(
    client: AsyncClient, tmp_path: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    conv_resp = await client.post("/api/conversations")
    conv_id = conv_resp.json()["id"]

    resp = await client.post(
        f"/api/conversations/{conv_id}/documents",
        files={"file": ("notes.txt", b"plain text content", "text/plain")},
    )

    assert resp.status_code == 400
    assert "PDF" in resp.json()["detail"]


async def test_get_document_content_unknown_returns_404(client: AsyncClient) -> None:
    resp = await client.get("/api/documents/doesnotexist/content")
    assert resp.status_code == 404
    assert resp.json()["detail"] == "Document not found"


async def test_delete_document_removes_row_and_file(
    client: AsyncClient, tmp_path: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    conv_resp = await client.post("/api/conversations")
    conv_id = conv_resp.json()["id"]

    with patch("fitz.open", return_value=FakeFitzDoc(["Page one."])):
        upload_resp = await client.post(
            f"/api/conversations/{conv_id}/documents",
            files={"file": ("lease.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )
    doc_id = upload_resp.json()["id"]

    # File present on disk before delete
    before = list(tmp_path.iterdir())
    assert len(before) == 1

    delete_resp = await client.delete(f"/api/documents/{doc_id}")
    assert delete_resp.status_code == 204

    # Row gone from the conversation's documents list
    list_resp = await client.get(f"/api/conversations/{conv_id}/documents")
    assert list_resp.json() == []

    # File removed from disk
    after = list(tmp_path.iterdir())
    assert after == []
