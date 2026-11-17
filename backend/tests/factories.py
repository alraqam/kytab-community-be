"""Factory functions that write rows directly through the test session.

They bypass managers on purpose: the arrange step must not depend on the code under test.
"""

import itertools
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.club_membership.models.membership import ClubMembership
from src.backend.clubs.club_membership.schemas.membership import MemberRole
from src.backend.clubs.clubs.models.club import Club
from src.backend.identity.auth.models.auth import User
from src.backend.identity.auth.services.security import PasswordService, TokenService
from src.backend.identity.profile.models.profile import Profile
from src.backend.library.shelf.models.shelf import Shelf
from src.backend.library.shelf.schemas.shelf import ShelfDefault, ShelfVisibility

DEFAULT_PASSWORD = "Test-Pass-123!"
_HASHED_PASSWORD = PasswordService().hash(DEFAULT_PASSWORD)  # argon2 is slow: hash once
_seq = itertools.count(1)


def _next() -> int:
    return next(_seq)


async def make_user(
        session: AsyncSession,
        *,
        role: str = "user",
        username: str | None = None,
        email: str | None = None,
        fullname: str | None = None,
        is_verified: bool = True,
        visibility: str = "public",
        **user_fields,
) -> User:
    """Creates a user the way registration does: user + profile + default shelves."""
    n = _next()
    user = User(
        username=username or f"user{n}",
        email=email or f"user{n}@example.com",
        role=role,
        hashed_password=_HASHED_PASSWORD,
        is_verified=is_verified,
        **user_fields,
    )
    session.add(user)
    await session.flush()
    session.add(Profile(user_id=user.id, fullname=fullname or f"Test User {n}", visibility=visibility))
    for name in ShelfDefault:
        session.add(Shelf(user_id=user.id, name=name.value, is_default=True,
                          visibility=ShelfVisibility.public.value))
    await session.flush()
    return user


def access_token(user: User) -> str:
    return TokenService().encode(str(user.id))


def auth_headers(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {access_token(user)}"}


async def make_club(
        session: AsyncSession,
        owner: User,
        *,
        club_type: str = "public",
        name: str | None = None,
        **club_fields,
) -> Club:
    """Creates a club and the owner's membership (as ClubManager.create_club does)."""
    club = Club(
        name=name or f"Club {_next()}",
        owner_id=owner.id,
        club_type=club_type,
        **club_fields,
    )
    session.add(club)
    await session.flush()
    await add_member(session, club, owner, role=MemberRole.club_owner.value)
    return club


async def add_member(
        session: AsyncSession,
        club: Club,
        user: User,
        *,
        role: str = MemberRole.member.value,
) -> ClubMembership:
    membership = ClubMembership(club_id=club.id, user_id=user.id, role=role)
    session.add(membership)
    await session.flush()
    return membership


@dataclass
class ClubSetup:
    club: Club
    owner: User
    moderator: User
    member: User
    outsider: User


async def make_club_setup(session: AsyncSession, *, club_type: str = "public") -> ClubSetup:
    owner = await make_user(session)
    moderator = await make_user(session)
    member = await make_user(session)
    outsider = await make_user(session)
    club = await make_club(session, owner, club_type=club_type)
    await add_member(session, club, moderator, role=MemberRole.club_moderator.value)
    await add_member(session, club, member)
    return ClubSetup(club=club, owner=owner, moderator=moderator, member=member, outsider=outsider)


# --------------------------------------------------------------------------- #
# Catalog, library, club content
# --------------------------------------------------------------------------- #

async def _add(session: AsyncSession, obj):
    session.add(obj)
    await session.flush()
    return obj


async def make_work(session: AsyncSession, *, title: str | None = None, **fields):
    from src.backend.catalog.books.models.book import Work
    return await _add(session, Work(canonical_title=title or f"Work {_next()}", **fields))


async def make_edition(session: AsyncSession, work, *, is_primary: bool = False, **fields):
    from src.backend.catalog.books.models.book import Edition
    n = _next()
    data = dict(title=f"Edition {n}", language="uz", google_books_id=f"g-{n}", open_library_id=f"ol-{n}")
    data.update(fields)
    return await _add(session, Edition(work_id=work.id, is_primary=is_primary, **data))


async def make_review(session: AsyncSession, user, work, *, rating: float | None = 4.0, text: str | None = "Good"):
    from src.backend.library.reviews.models.review import Review
    return await _add(session, Review(user_id=user.id, work_id=work.id, rating=rating, text=text))


async def make_reading_session(session: AsyncSession, club, work, creator, **fields):
    from datetime import datetime, timedelta
    from src.backend.clubs.reading_session.models.reading_session import ReadingSession
    return await _add(session, ReadingSession(
        club_id=club.id, work_id=work.id, created_by_id=creator.id,
        deadline=fields.pop("deadline", datetime.now() + timedelta(days=30)), **fields,
    ))


async def make_milestone(session: AsyncSession, reading_session, *, order_index: int = 0, **fields):
    from datetime import date, timedelta
    from src.backend.clubs.reading_session.models.reading_session import Milestone
    data = dict(label=f"Stage {order_index + 1}", boundary_type="chapter",
                boundary_value=order_index + 1, target_date=date.today() + timedelta(days=7 * (order_index + 1)))
    data.update(fields)
    return await _add(session, Milestone(session_id=reading_session.id, order_index=order_index, **data))


async def make_thread(session: AsyncSession, club, creator, *, milestone=None, **fields):
    from src.backend.clubs.thread.models.thread import Thread
    return await _add(session, Thread(
        club_id=club.id, created_by_id=creator.id, title=fields.pop("title", f"Thread {_next()}"),
        session_id=milestone.session_id if milestone else None,
        milestone_id=milestone.id if milestone else None,
        is_general=milestone is None, **fields,
    ))


async def make_post(session: AsyncSession, thread, author, *, body: str = "A post", **fields):
    from src.backend.clubs.thread.models.thread import Post
    return await _add(session, Post(thread_id=thread.id, author_id=author.id, body=body, **fields))
