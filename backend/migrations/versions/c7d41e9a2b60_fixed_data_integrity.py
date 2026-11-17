"""fixed data integrity: erasure FKs, unique reviews/primary editions/emails/general preferences, tz timestamps

Revision ID: c7d41e9a2b60
Revises: 8e3f1b6a2d94
Create Date: 2026-11-17 21:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'c7d41e9a2b60'
down_revision: Union[str, Sequence[str], None] = '8e3f1b6a2d94'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# "created by" style columns that must survive the user's erasure (SET NULL instead of CASCADE).
CREATOR_FKS = [
    ("reading_sessions", "created_by_id"),
    ("voting_polls", "created_by_id"),
    ("events", "created_by_id"),
    ("complaint", "resolved_by_id"),
    ("announcements", "created_by_id"),
    ("feature_flags", "created_by_id"),
    ("discussion_prompts", "created_by_id"),
]

# Columns that already were ondelete=SET NULL but NOT NULL (erasure failed on them).
SET_NULL_BUT_NOT_NULL = [
    ("consent_records", "user_id"),
    ("librarian_submission", "submitted_by_id"),
]

# TimeActionMixin columns (plus audit_log.created_at) -> timestamptz. Existing values were
# written by datetime.now() in UTC containers, so they are read as UTC.
TIMESTAMP_COLUMNS = {
    "announcements": ["created_at", "updated_at"],
    "audit_log": ["created_at"],
    "blocked_users": ["created_at", "updated_at"],
    "club_blocked": ["created_at", "updated_at"],
    "club_invitation": ["created_at", "updated_at"],
    "club_invite_link": ["created_at", "updated_at"],
    "club_join_request": ["created_at", "updated_at"],
    "club_membership": ["created_at", "updated_at"],
    "clubs": ["created_at", "updated_at"],
    "complaint": ["created_at", "updated_at"],
    "consent_records": ["created_at", "updated_at"],
    "discussion_prompts": ["created_at", "updated_at"],
    "editions": ["created_at", "updated_at"],
    "event_reminders": ["created_at", "updated_at"],
    "event_rsvps": ["created_at", "updated_at"],
    "events": ["created_at", "updated_at"],
    "feature_flags": ["created_at", "updated_at"],
    "follow_requests": ["created_at", "updated_at"],
    "follows": ["created_at", "updated_at"],
    "goodreads_import_rows": ["created_at", "updated_at"],
    "legal_documents": ["created_at", "updated_at"],
    "librarian_submission": ["created_at", "updated_at"],
    "milestone_progress": ["created_at", "updated_at"],
    "milestones": ["created_at", "updated_at"],
    "notification_preferences": ["created_at", "updated_at"],
    "notification_schedules": ["created_at", "updated_at"],
    "notifications": ["created_at", "updated_at"],
    "oauth_accounts": ["created_at", "updated_at"],
    "poll_nominations": ["created_at", "updated_at"],
    "poll_votes": ["created_at", "updated_at"],
    "post_reactions": ["created_at", "updated_at"],
    "posts": ["created_at", "updated_at"],
    "profiles": ["created_at", "updated_at"],
    "progress_logs": ["created_at", "updated_at"],
    "push_subscriptions": ["created_at", "updated_at"],
    "reading_goals": ["created_at", "updated_at"],
    "reading_periods": ["created_at", "updated_at"],
    "reading_sessions": ["created_at", "updated_at"],
    "recovery_codes": ["created_at", "updated_at"],
    "review_comments": ["created_at", "updated_at"],
    "review_likes": ["created_at", "updated_at"],
    "reviews": ["created_at", "updated_at"],
    "sessions": ["created_at", "updated_at"],
    "shelf_items": ["created_at", "updated_at"],
    "shelves": ["created_at", "updated_at"],
    "threads": ["created_at", "updated_at"],
    "users": ["created_at", "updated_at"],
    "voting_polls": ["created_at", "updated_at"],
    "works": ["created_at", "updated_at"],
}


def upgrade() -> None:
    """Upgrade schema."""
    # 1. Erasure must not fail, and must not take other people's content with it.
    for table, column in SET_NULL_BUT_NOT_NULL:
        op.alter_column(table, column, existing_type=sa.BigInteger(), nullable=True)

    for table, column in CREATOR_FKS:
        fk = f"{table}_{column}_fkey"
        op.alter_column(table, column, existing_type=sa.BigInteger(), nullable=True)
        op.drop_constraint(fk, table, type_="foreignkey")
        op.create_foreign_key(fk, table, "users", [column], ["id"], ondelete="SET NULL")

    # 2. One review (rating) per user per work: keep each user's newest review.
    op.execute("""
        DELETE FROM reviews r
        USING reviews newer
        WHERE r.user_id = newer.user_id AND r.work_id = newer.work_id AND r.id < newer.id
    """)
    op.create_unique_constraint("uq_review_user_work", "reviews", ["user_id", "work_id"])

    # 3. At most one primary edition per work: keep the oldest primary.
    op.execute("""
        UPDATE editions e SET is_primary = false
        FROM editions older
        WHERE e.work_id = older.work_id AND e.is_primary AND older.is_primary AND older.id < e.id
    """)
    op.create_index(
        "uq_edition_primary_per_work", "editions", ["work_id"],
        unique=True, postgresql_where=sa.text("is_primary"),
    )

    # 4. Emails are case-insensitive. Fails loudly if two accounts differ only by case.
    op.execute("UPDATE users SET email = lower(email) WHERE email <> lower(email)")
    op.create_index("uq_users_email_lower", "users", [sa.text("lower(email)")], unique=True)

    # 5. One general (club_id IS NULL) preference per user and category: keep the oldest.
    op.execute("""
        DELETE FROM notification_preferences p
        USING notification_preferences older
        WHERE p.club_id IS NULL AND older.club_id IS NULL
          AND p.user_id = older.user_id AND p.category = older.category AND older.id < p.id
    """)
    op.create_index(
        "uq_user_category_general_preference", "notification_preferences", ["user_id", "category"],
        unique=True, postgresql_where=sa.text("club_id IS NULL"),
    )

    # 6. Timestamps with time zone.
    for table, columns in TIMESTAMP_COLUMNS.items():
        for column in columns:
            op.alter_column(
                table, column,
                type_=sa.DateTime(timezone=True),
                existing_type=sa.DateTime(),
                postgresql_using=f"{column} AT TIME ZONE 'UTC'",
            )


def downgrade() -> None:
    """Downgrade schema."""
    for table, columns in TIMESTAMP_COLUMNS.items():
        for column in columns:
            op.alter_column(
                table, column,
                type_=sa.DateTime(),
                existing_type=sa.DateTime(timezone=True),
                postgresql_using=f"{column} AT TIME ZONE 'UTC'",
            )

    op.drop_index("uq_user_category_general_preference", table_name="notification_preferences")
    op.drop_index("uq_users_email_lower", table_name="users")
    op.drop_index("uq_edition_primary_per_work", table_name="editions")
    op.drop_constraint("uq_review_user_work", "reviews", type_="unique")

    # Rows whose creator was erased cannot go back to NOT NULL / CASCADE.
    for table, column in CREATOR_FKS:
        fk = f"{table}_{column}_fkey"
        op.drop_constraint(fk, table, type_="foreignkey")
        op.create_foreign_key(fk, table, "users", [column], ["id"], ondelete="CASCADE")
        if column == "resolved_by_id":  # complaint.resolved_by_id was nullable before too
            continue
        op.execute(f"DELETE FROM {table} WHERE {column} IS NULL")
        op.alter_column(table, column, existing_type=sa.BigInteger(), nullable=False)

    for table, column in SET_NULL_BUT_NOT_NULL:
        op.execute(f"DELETE FROM {table} WHERE {column} IS NULL")
        op.alter_column(table, column, existing_type=sa.BigInteger(), nullable=False)
