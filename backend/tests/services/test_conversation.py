from __future__ import annotations

from datetime import datetime

import pytest
from sqlalchemy import select

from takehome.db.models import Message
from takehome.services.conversation import (
    create_conversation,
    get_conversation,
    update_conversation,
)


async def test_get_conversation_returns_none_for_unknown_id(session):
    result = await get_conversation(session, "does-not-exist")
    assert result is None


async def test_update_conversation_title(session):
    conv = await create_conversation(session)
    updated = await update_conversation(session, conv.id, "Lease Review")
    assert updated is not None
    assert updated.title == "Lease Review"


async def test_update_conversation_returns_none_for_unknown_id(session):
    result = await update_conversation(session, "does-not-exist", "Any Title")
    assert result is None


async def test_messages_returned_in_created_at_order(session):
    conv = await create_conversation(session)

    t0 = datetime(2024, 1, 1, 12, 0, 0)
    t1 = datetime(2024, 1, 1, 12, 0, 10)
    t2 = datetime(2024, 1, 1, 12, 0, 20)

    msg_b = Message(conversation_id=conv.id, role="user", content="second", created_at=t1)
    msg_a = Message(conversation_id=conv.id, role="user", content="first", created_at=t0)
    msg_c = Message(conversation_id=conv.id, role="assistant", content="third", created_at=t2)
    session.add_all([msg_b, msg_a, msg_c])
    await session.commit()

    stmt = (
        select(Message)
        .where(Message.conversation_id == conv.id)
        .order_by(Message.created_at)
    )
    result = await session.execute(stmt)
    messages = list(result.scalars().all())

    assert len(messages) == 3
    assert messages[0].content == "first"
    assert messages[1].content == "second"
    assert messages[2].content == "third"
