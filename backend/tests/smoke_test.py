from __future__ import annotations

from httpx import AsyncClient


async def test_list_conversations_empty(client: AsyncClient) -> None:
    response = await client.get("/api/conversations")
    assert response.status_code == 200
    assert response.json() == []
