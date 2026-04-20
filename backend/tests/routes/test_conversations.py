from __future__ import annotations

from httpx import AsyncClient


async def test_create_conversation_returns_201(client: AsyncClient) -> None:
    response = await client.post("/api/conversations")
    assert response.status_code == 201
    data = response.json()
    assert "id" in data
    assert "title" in data
    assert "created_at" in data


async def test_list_conversations_grows_after_create(client: AsyncClient) -> None:
    before = (await client.get("/api/conversations")).json()

    await client.post("/api/conversations")

    after = (await client.get("/api/conversations")).json()
    assert len(after) == len(before) + 1


async def test_get_conversation_404_on_unknown_id(client: AsyncClient) -> None:
    response = await client.get("/api/conversations/doesnotexist")
    assert response.status_code == 404


async def test_delete_conversation_then_404(client: AsyncClient) -> None:
    create_resp = await client.post("/api/conversations")
    assert create_resp.status_code == 201
    conversation_id = create_resp.json()["id"]

    delete_resp = await client.delete(f"/api/conversations/{conversation_id}")
    assert delete_resp.status_code == 204

    get_resp = await client.get(f"/api/conversations/{conversation_id}")
    assert get_resp.status_code == 404


async def test_new_conversation_detail_has_empty_documents_list(
    client: AsyncClient,
) -> None:
    create_resp = await client.post("/api/conversations")
    conversation_id = create_resp.json()["id"]

    get_resp = await client.get(f"/api/conversations/{conversation_id}")
    assert get_resp.status_code == 200
    body = get_resp.json()
    assert body["documents"] == []
    assert body["has_document"] is False
