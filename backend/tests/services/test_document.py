from __future__ import annotations

import os
from unittest.mock import patch

from takehome.services.document import upload_document

from ..conftest import FakeFitzDoc


class MockUploadFile:
    def __init__(self, filename: str, content: bytes, content_type: str = "application/pdf"):
        self.filename = filename
        self.content_type = content_type
        self._content = content

    async def read(self) -> bytes:
        return self._content


async def test_upload_document_page_markers(session, tmp_path, monkeypatch):
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))
    fake_doc = FakeFitzDoc(["Content of page one.", "Content of page two."])

    with patch("fitz.open", return_value=fake_doc):
        file = MockUploadFile("test.pdf", b"%PDF-1.4 fake")
        doc = await upload_document(session, "conv-marker-test", file)

    assert doc.extracted_text is not None
    assert "--- Page 1 ---\n" in doc.extracted_text
    assert "Content of page one." in doc.extracted_text
    assert "--- Page 2 ---\n" in doc.extracted_text
    assert "Content of page two." in doc.extracted_text


async def test_upload_document_uuid_prefix(session, tmp_path, monkeypatch):
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))
    fake_doc = FakeFitzDoc(["Some page text."])

    with patch("fitz.open", return_value=fake_doc):
        file = MockUploadFile("contract.pdf", b"%PDF-1.4 fake")
        doc = await upload_document(session, "conv-uuid-test", file)

    # File must be saved under the configured upload dir
    assert doc.file_path.startswith(str(tmp_path))
    assert os.path.exists(doc.file_path)
    basename = os.path.basename(doc.file_path)
    assert basename.endswith("contract.pdf")
    # uuid4().hex is 32 hex chars; unique_name = f"{uuid}_{original_filename}"
    uuid_part = basename[: -(len("_contract.pdf"))]
    assert len(uuid_part) == 32
    assert all(c in "0123456789abcdef" for c in uuid_part)


async def test_upload_document_page_count(session, tmp_path, monkeypatch):
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))
    fake_doc = FakeFitzDoc(["Page 1 text.", "Page 2 text.", "Page 3 text."])

    with patch("fitz.open", return_value=fake_doc):
        file = MockUploadFile("doc.pdf", b"%PDF-1.4 fake")
        doc = await upload_document(session, "conv-pagecount-test", file)

    assert doc.page_count == 3


async def test_upload_document_persists_row_when_pdf_extraction_fails(
    session, tmp_path, monkeypatch
):
    """A corrupt PDF that PyMuPDF cannot parse must not prevent the document row being saved."""
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    with patch("fitz.open", side_effect=RuntimeError("corrupt pdf")):
        file = MockUploadFile("broken.pdf", b"%PDF-1.4 corrupt bytes")
        doc = await upload_document(session, "conv-broken", file)

    assert doc.extracted_text is None
    assert doc.page_count == 0
    assert doc.filename == "broken.pdf"
    # File still written to disk even though extraction failed.
    assert os.path.exists(doc.file_path)
