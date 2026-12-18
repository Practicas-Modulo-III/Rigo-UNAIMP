"""Bootstrap new databases and adopt schemas created by the legacy startup path.

The old application used SQLAlchemy create_all at startup. create_all is retained here only
as a one-time bridge: it creates absent tables for both fresh installs and partially initialized
legacy databases, while leaving existing tables and their data untouched. All later schema
changes belong in explicit Alembic revisions.
"""

from alembic import op

from app.database import Base
from app import models  # noqa: F401 - populate Base.metadata

revision = "0001_bootstrap_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    Base.metadata.create_all(bind=op.get_bind(), checkfirst=True)


def downgrade() -> None:
    # This revision may have adopted a live database. Never drop its tables automatically.
    pass
