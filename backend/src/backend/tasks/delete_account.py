from datetime import datetime, timezone, timedelta

from sqlalchemy import delete, and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.celery_app import celery_app
from src.backend.clubs.club_membership.models.membership import ClubMembership
from src.backend.clubs.club_membership.schemas.membership import MemberRole
from src.backend.clubs.clubs.models.club import Club
from src.backend.core.task import task_session
from src.backend.identity.auth.models.auth import User
from src.backend.identity.users.exceptions.user import UserDeletionError

DELETION_GRACE_DAYS = 30


async def _hand_over_owned_clubs(session: AsyncSession, leaving_user_ids: list[int]) -> None:
    """Passes each club owned by an erased user to a successor so the club and its content survive.

    The successor is the longest-standing active club moderator, or, without one, the longest-standing
    active member. A club with nobody else able to take it is left alone and goes with its owner.

    Args:
        session: Async SQLAlchemy session.
        leaving_user_ids: IDs of the users about to be erased.
    """
    clubs = (await session.execute(select(Club).where(Club.owner_id.in_(leaving_user_ids)))).scalars().all()
    for club in clubs:
        for role in (MemberRole.club_moderator, MemberRole.member):
            # Not someone in their own deletion grace period or suspended: they would not run the club.
            successor = await session.scalar(
                select(ClubMembership)
                .join(User, User.id == ClubMembership.user_id)
                .where(
                    ClubMembership.club_id == club.id,
                    ClubMembership.role == role,
                    ClubMembership.user_id.not_in(leaving_user_ids),
                    User.is_deleted.is_(False),
                    User.is_active.is_(True),
                )
                .order_by(ClubMembership.created_at, ClubMembership.id)
                .limit(1)
            )
            if successor:
                club.owner_id = successor.user_id
                successor.role = MemberRole.club_owner
                break
    await session.flush()


async def _delete_user_account():
    try:
        async with task_session() as session:
            due_ids = list((await session.execute(
                select(User.id).where(
                    and_(
                        User.is_deleted == True,
                        User.deleted_at + timedelta(days=DELETION_GRACE_DAYS) <= datetime.now(timezone.utc),
                    )
                )
            )).scalars().all())
            if not due_ids:
                return

            await _hand_over_owned_clubs(session, due_ids)
            await session.execute(delete(User).where(User.id.in_(due_ids)))
            await session.commit()
    except Exception as e:
        raise UserDeletionError(f"Error user deletion: {e}")

@celery_app.task
def delete_user_account():
    """Celery task that deletes user accounts after 30 days of soft deletion."""
    import asyncio
    asyncio.run(_delete_user_account())
