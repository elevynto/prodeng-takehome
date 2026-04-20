"""Add citations_json column to messages

Revision ID: 002_citations_json
Revises: 001_initial
Create Date: 2026-04-16 00:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "002_citations_json"
down_revision: str | None = "001_initial"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "messages",
        sa.Column("citations_json", sa.Text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("messages", "citations_json")
