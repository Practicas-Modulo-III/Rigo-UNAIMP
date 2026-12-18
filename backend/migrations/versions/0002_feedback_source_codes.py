"""Ensure feedback rows retain their cited catalog codes."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "0002_feedback_source_codes"
down_revision = "0001_bootstrap_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    if inspector.has_table("rag_feedback"):
        columns = {column["name"] for column in inspector.get_columns("rag_feedback")}
        if "source_codes" not in columns:
            op.add_column(
                "rag_feedback",
                sa.Column("source_codes", sa.Text(), nullable=False, server_default="[]"),
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    if inspector.has_table("rag_feedback"):
        columns = {column["name"] for column in inspector.get_columns("rag_feedback")}
        if "source_codes" in columns:
            with op.batch_alter_table("rag_feedback") as batch_op:
                batch_op.drop_column("source_codes")
