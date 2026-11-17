"""Repository queries against the real database: listing filters and pagination."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from src.backend.catalog.books.schemas import PageRequest
from src.backend.clubs.club_membership.repository.membership import ClubMembershipRepository
from src.backend.clubs.clubs.filters.club import ClubFilter
from src.backend.clubs.clubs.repository.club import ClubRepository
from src.backend.core.pagination import paginate
from src.backend.identity.auth.models.auth import User
from src.backend.identity.auth.repository.session import SessionRepository
from src.backend.identity.users.filters.user import UserFilter
from src.backend.identity.users.repository.user import UserRepository
from tests import factories

pytestmark = pytest.mark.integration


# --------------------------------------------------------------------------- #
# paginate()
# --------------------------------------------------------------------------- #

async def _make_users(db_session, n):
    return [await factories.make_user(db_session) for _ in range(n)]


@pytest.mark.parametrize("page, size, expected_ids_slice, total", [
    (1, 2, slice(0, 2), 5),
    (2, 2, slice(2, 4), 5),
    (3, 2, slice(4, 5), 5),   # last, partial page
    (4, 2, slice(5, 5), 5),   # past the end: empty page, total still known
    (1, 50, slice(0, 5), 5),
])
async def test_paginate_returns_page_slice_and_total(db_session, page, size, expected_ids_slice, total):
    users = await _make_users(db_session, 5)
    stmt = select(User).order_by(User.id)

    rows, count = await paginate(db_session, stmt, PageRequest(page=page, size=size))

    assert [u.id for u in rows] == [u.id for u in users][expected_ids_slice]
    assert count == total


async def test_paginate_total_respects_filters(db_session):
    await _make_users(db_session, 3)
    await factories.make_user(db_session, role="admin")

    rows, count = await paginate(db_session, select(User).where(User.role == "admin"), PageRequest(page=1, size=1))

    assert count == 1 and rows[0].role == "admin"


async def test_users_page_default_order_is_stable_when_rows_change_between_pages(db_session):
    # Staff lists are paged with no default ORDER BY. In Postgres an UPDATE moves the
    # row to the end of a sequential scan, so a row edited between two page requests
    # shows up twice and another row is never shown.
    users = await _make_users(db_session, 3)
    repo = UserRepository(db_session)

    first_page, _ = await repo.get_users_page(UserFilter(), PageRequest(page=1, size=2))
    users[0].is_active = False  # e.g. a moderator suspends someone meanwhile
    await db_session.flush()
    second_page, _ = await repo.get_users_page(UserFilter(), PageRequest(page=2, size=2))

    seen = [u.id for u in first_page + second_page]
    assert sorted(seen) == sorted(u.id for u in users)


async def test_clubs_page_default_order_is_stable_when_rows_change_between_pages(db_session, user):
    clubs = [await factories.make_club(db_session, user) for _ in range(3)]
    repo = ClubRepository(db_session)

    first_page, _ = await repo.get_all_clubs_page(ClubFilter(), PageRequest(page=1, size=2))
    clubs[0].description = "edited"
    await db_session.flush()
    second_page, _ = await repo.get_all_clubs_page(ClubFilter(), PageRequest(page=2, size=2))

    assert sorted(c.id for c in first_page + second_page) == sorted(c.id for c in clubs)


def test_page_size_has_an_upper_bound():
    # `size` is user input on staff lists; without a cap one request can load a whole table.
    with pytest.raises(ValueError):
        PageRequest(page=1, size=100_000)


# --------------------------------------------------------------------------- #
# Club listings
# --------------------------------------------------------------------------- #

async def test_public_club_list_excludes_secret_and_archived(db_session, user):
    public = await factories.make_club(db_session, user, club_type="public")
    private = await factories.make_club(db_session, user, club_type="private")
    await factories.make_club(db_session, user, club_type="secret")
    await factories.make_club(db_session, user, club_type="public", is_archived=True)

    clubs = await ClubRepository(db_session).get_clubs_list()

    assert sorted(c.id for c in clubs) == sorted([public.id, private.id])


async def test_profile_listed_memberships_hide_secret_and_archived_clubs(db_session, user, other_user):
    visible = await factories.make_club(db_session, other_user, club_type="private")
    secret = await factories.make_club(db_session, other_user, club_type="secret")
    archived = await factories.make_club(db_session, other_user, is_archived=True)
    for club in (visible, secret, archived):
        await factories.add_member(db_session, club, user)

    memberships = await ClubMembershipRepository(db_session).get_user_listed_memberships(user.id)

    assert [m.club_id for m in memberships] == [visible.id]


async def test_count_memberships_counts_only_that_club(db_session, club_setup, user):
    other_club = await factories.make_club(db_session, user)

    repo = ClubMembershipRepository(db_session)

    assert await repo.count_memberships(club_setup.club.id) == 3
    assert await repo.count_memberships(other_club.id) == 1


async def test_platform_manager_loads_count_active_clubs_and_skip_ineligible(db_session, user, platform_moderator):
    idle_moderator = await factories.make_user(db_session, role="moderator")
    await factories.make_user(db_session, role="moderator", is_active=False)
    await factories.make_user(db_session, role="moderator", is_deleted=True)
    await factories.make_club(db_session, user, platform_manager_id=platform_moderator.id)
    await factories.make_club(db_session, user, platform_manager_id=platform_moderator.id)
    await factories.make_club(db_session, user, platform_manager_id=platform_moderator.id, is_archived=True)

    loads = await ClubRepository(db_session).get_platform_manager_loads()

    assert [(m_id, n) for m_id, _, n in loads] == [(platform_moderator.id, 2), (idle_moderator.id, 0)]


# --------------------------------------------------------------------------- #
# Sessions
# --------------------------------------------------------------------------- #

async def test_session_create_sets_30_day_expiry_and_active_query_skips_revoked(db_session, user):
    repo = SessionRepository(db_session)
    kept = await repo.create(user.id, "hash-a", "device", "127.0.0.1")
    revoked = await repo.create(user.id, "hash-b", "device", "127.0.0.1")
    await repo.delete(revoked)

    active = await repo.get_user_active_sessions(user.id)

    assert [s.id for s in active] == [kept.id]
    assert kept.expires_at - datetime.now(timezone.utc) == pytest.approx(timedelta(days=30), abs=timedelta(minutes=1))


# --------------------------------------------------------------------------- #
# Join requests / invitations (what the expiry jobs and moderators see)
# --------------------------------------------------------------------------- #

async def test_club_requests_list_only_pending_unexpired_for_that_club(db_session, club_setup, user, other_user):
    from src.backend.clubs.club_membership.models.membership import ClubJoinRequest
    from src.backend.clubs.club_membership.repository.requests import ClubJoinRequestRepository
    other_club = await factories.make_club(db_session, other_user)
    now = datetime.now()
    rows = [
        ClubJoinRequest(club_id=club_setup.club.id, user_id=user.id, status="pending", expires_at=now + timedelta(days=1)),
        ClubJoinRequest(club_id=club_setup.club.id, user_id=other_user.id, status="pending", expires_at=now - timedelta(seconds=1)),
        ClubJoinRequest(club_id=club_setup.club.id, user_id=club_setup.outsider.id, status="rejected", expires_at=now + timedelta(days=1)),
        ClubJoinRequest(club_id=other_club.id, user_id=user.id, status="pending", expires_at=now + timedelta(days=1)),
    ]
    db_session.add_all(rows)
    await db_session.flush()

    listed = await ClubJoinRequestRepository(db_session).get_club_requests(club_setup.club.id)

    assert [r.id for r in listed] == [rows[0].id]


async def test_new_join_request_expires_in_7_days(db_session, club_setup):
    from src.backend.clubs.club_membership.repository.requests import ClubJoinRequestRepository

    request = await ClubJoinRequestRepository(db_session).create_request(club_setup.club.id, club_setup.outsider.id, "hi")

    assert request.status == "pending"
    assert request.expires_at - datetime.now() == pytest.approx(timedelta(days=7), abs=timedelta(minutes=1))


async def test_pending_invitation_lookup_is_scoped_to_club_user_and_status(db_session, club_setup, other_user):
    from src.backend.clubs.club_membership.models.membership import ClubInvitation
    from src.backend.clubs.club_membership.repository.invitation import ClubInvitationRepository
    other_club = await factories.make_club(db_session, other_user)
    later = datetime.now() + timedelta(days=3)
    wanted = ClubInvitation(club_id=club_setup.club.id, invited_by_id=club_setup.owner.id,
                            invited_user_id=club_setup.outsider.id, status="pending", expires_at=later)
    db_session.add_all([
        wanted,
        ClubInvitation(club_id=club_setup.club.id, invited_by_id=club_setup.owner.id,
                       invited_user_id=club_setup.outsider.id, status="declined", expires_at=later),
        ClubInvitation(club_id=other_club.id, invited_by_id=other_user.id,
                       invited_user_id=club_setup.outsider.id, status="pending", expires_at=later),
    ])
    await db_session.flush()

    found = await ClubInvitationRepository(db_session).get_pending_invitation(club_setup.club.id, club_setup.outsider.id)

    assert [i.id for i in found] == [wanted.id]


# --------------------------------------------------------------------------- #
# Notifications for digests
# --------------------------------------------------------------------------- #

async def test_notifications_since_is_strictly_after_and_filtered_and_ordered(db_session, club_setup, user):
    from src.backend.notifications.models.notification import Notification
    from src.backend.notifications.repository.notification import NotificationRepository
    since = datetime(2026, 11, 17, 8, 0)
    club_id = club_setup.club.id

    def note(title, minutes, category="general", club=club_id, owner=user.id):
        return Notification(user_id=owner, club_id=club, category=category, title=title,
                            created_at=since + timedelta(minutes=minutes))

    db_session.add_all([
        note("later", 30), note("first", 1), note("at boundary", 0), note("before", -5),
        note("other category", 10, category="events"), note("no club", 10, club=None),
        note("someone else", 10, owner=club_setup.owner.id),
    ])
    await db_session.flush()

    found = await NotificationRepository(db_session).get_notifications_since(user.id, "general", club_id, since)

    assert [n.title for n in found] == ["first", "later"]


async def test_is_following_user_is_directional(db_session, user, other_user):
    from src.backend.identity.follow.repository.follow import FollowRepository
    repo = FollowRepository(db_session)
    await repo.follow_user(user.id, other_user.id)

    assert await repo.is_following_user(user.id, other_user.id) is True
    assert await repo.is_following_user(other_user.id, user.id) is False
