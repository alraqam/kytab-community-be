from datetime import datetime, timedelta

import pytest_asyncio
from sqlalchemy import func, select

from src.backend.clubs.club_membership.models.membership import (
    ClubBlocked,
    ClubInvitation,
    ClubInviteLink,
    ClubJoinRequest,
    ClubMembership,
)
from src.backend.notifications.models.notification import Notification
from tests import factories

API = "/api/v1"


def club_url(club_id: int, path: str = "") -> str:
    return f"{API}/clubs/{club_id}{path}"


async def membership_of(db_session, club_id: int, user_id: int) -> ClubMembership | None:
    return await db_session.scalar(
        select(ClubMembership)
        .where(ClubMembership.club_id == club_id, ClubMembership.user_id == user_id)
        .execution_options(populate_existing=True)
    )


async def member_count(db_session, club_id: int) -> int:
    return await db_session.scalar(
        select(func.count()).select_from(ClubMembership).where(ClubMembership.club_id == club_id)
    )


async def notifications_for(db_session, user_id: int) -> list[Notification]:
    return list((await db_session.scalars(select(Notification).where(Notification.user_id == user_id))).all())


async def make_invitation(db_session, club, inviter, invitee, *, status="pending", expires_in=timedelta(days=14)):
    invitation = ClubInvitation(club_id=club.id, invited_by_id=inviter.id, invited_user_id=invitee.id,
                                status=status, expires_at=datetime.now() + expires_in)
    db_session.add(invitation)
    await db_session.flush()
    return invitation


async def make_join_request(db_session, club, user, *, status="pending", expires_in=timedelta(days=7), answer=None):
    request = ClubJoinRequest(club_id=club.id, user_id=user.id, status=status,
                              expires_at=datetime.now() + expires_in, answer=answer)
    db_session.add(request)
    await db_session.flush()
    return request


async def make_link(db_session, club, creator, *, code=None, max_uses=None, uses=0, expires_in=None, revoked=False):
    link = ClubInviteLink(
        club_id=club.id, created_by_id=creator.id, code=code or f"code{factories._next()}",
        max_uses=max_uses, uses=uses,
        expires_at=datetime.now() + expires_in if expires_in is not None else None,
        revoked_at=datetime.now() if revoked else None,
    )
    db_session.add(link)
    await db_session.flush()
    return link


async def make_block(db_session, club, user):
    block = ClubBlocked(club_id=club.id, user_id=user.id)
    db_session.add(block)
    await db_session.flush()
    return block


@pytest_asyncio.fixture
async def private_setup(db_session):
    return await factories.make_club_setup(db_session, club_type="private")


@pytest_asyncio.fixture
async def secret_setup(db_session):
    return await factories.make_club_setup(db_session, club_type="secret")
