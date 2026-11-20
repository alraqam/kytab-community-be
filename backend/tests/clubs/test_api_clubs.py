"""Clubs: create, settings, cover, archive, ownership, preview, directory and guest access.

Appendix A: "Edit club settings, privacy tier" and "Transfer ownership, delete club" are owner-only.
"""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import func, select

from src.backend.catalog.books.models.book import Genre
from src.backend.clubs.club_membership.models.membership import ClubInvitation, ClubMembership
from src.backend.clubs.clubs.models.club import DEFAULT_CLUB_MEMBER_CAP, Club, ClubGenre
from tests import factories

pytestmark = pytest.mark.integration

API = "/api/v1"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def headers(user):
    return factories.auth_headers(user)


async def role_of(db_session, club_id, user_id):
    return await db_session.scalar(select(ClubMembership.role).where(
        ClubMembership.club_id == club_id, ClubMembership.user_id == user_id
    ).execution_options(populate_existing=True))


async def fresh_club(db_session, club_id) -> Club:
    return await db_session.scalar(select(Club).where(Club.id == club_id).execution_options(populate_existing=True))


# --------------------------------------------------------------------------- #
# Create (FR-CLB-01/02)
# --------------------------------------------------------------------------- #

async def test_create_club_makes_creator_owner_and_defaults_to_private(client, db_session, user):
    response = await client.post(f"{API}/clubs/", json={"name": "Kitobxonlar", "description": "Hello"},
                                 headers=headers(user))

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["club_type"] == "private" and body["owner_id"] == user.id
    assert await role_of(db_session, body["id"], user.id) == "club_owner"


async def test_create_club_is_assigned_to_least_loaded_platform_moderator(client, db_session, user, platform_moderator):
    response = await client.post(f"{API}/clubs/", json={"name": "Assigned", "description": None},
                                 headers=headers(user))

    club = await fresh_club(db_session, response.json()["id"])
    assert club.platform_manager_id == platform_moderator.id


@pytest.mark.parametrize("payload", [
    {"name": "x" * 257, "description": None},
    {"description": "no name"},
])
async def test_create_club_invalid_name_returns_422(client, db_session, user, payload):
    response = await client.post(f"{API}/clubs/", json=payload, headers=headers(user))

    assert response.status_code == 422
    assert await db_session.scalar(select(func.count()).select_from(Club)) == 0


@pytest.mark.parametrize("payload", [{"name": "", "description": None}, {"name": "   ", "description": None}])
async def test_create_club_empty_name_returns_422(client, db_session, user, payload):
    response = await client.post(f"{API}/clubs/", json=payload, headers=headers(user))

    assert response.status_code == 422
    assert await db_session.scalar(select(func.count()).select_from(Club)) == 0


async def test_create_club_requires_auth(client):
    response = await client.post(f"{API}/clubs/", json={"name": "x", "description": None})

    assert response.status_code == 401


# --------------------------------------------------------------------------- #
# Settings (owner only)
# --------------------------------------------------------------------------- #

async def test_owner_updates_settings(client, db_session, club_setup):
    response = await client.put(f"{API}/clubs/{club_setup.club.id}", json={
        "name": "Renamed", "club_type": "secret", "member_cap": 50, "members_can_invite": False,
        "join_question": "Why?", "language": "O'zbek",
    }, headers=headers(club_setup.owner))

    assert response.status_code == 204, response.text
    club = await fresh_club(db_session, club_setup.club.id)
    assert (club.name, club.club_type, club.member_cap, club.members_can_invite, club.join_question) == \
        ("Renamed", "secret", 50, False, "Why?")


async def test_moderator_cannot_change_privacy_or_settings(client, db_session, club_setup):
    response = await client.put(f"{API}/clubs/{club_setup.club.id}", json={"club_type": "public"},
                                headers=headers(club_setup.moderator))

    assert response.status_code == 403
    assert (await fresh_club(db_session, club_setup.club.id)).club_type == "public"  # unchanged (fixture is public)


async def test_moderator_cannot_make_club_public(client, db_session):
    setup = await factories.make_club_setup(db_session, club_type="secret")

    response = await client.put(f"{API}/clubs/{setup.club.id}", json={"club_type": "public"},
                                headers=headers(setup.moderator))

    assert response.status_code == 403
    assert (await fresh_club(db_session, setup.club.id)).club_type == "secret"


@pytest.mark.parametrize("actor_name", ["member", "outsider"])
async def test_member_or_outsider_cannot_update(client, db_session, club_setup, actor_name):
    response = await client.put(f"{API}/clubs/{club_setup.club.id}", json={"name": "Hijacked"},
                                headers=headers(getattr(club_setup, actor_name)))

    assert response.status_code == 403
    assert (await fresh_club(db_session, club_setup.club.id)).name != "Hijacked"


@pytest.mark.parametrize("payload", [
    {"member_cap": DEFAULT_CLUB_MEMBER_CAP + 1},
    {"member_cap": 0},
    {"cover_tone": 9},
    {"club_type": "invisible"},
    {"join_question": "x" * 301},
])
async def test_update_invalid_values_rejected_without_500(client, club_setup, payload):
    response = await client.put(f"{API}/clubs/{club_setup.club.id}", json=payload, headers=headers(club_setup.owner))

    assert response.status_code == 422


async def test_update_language_longer_than_column_returns_422(client, club_setup):
    response = await client.put(f"{API}/clubs/{club_setup.club.id}", json={"language": "x" * 21},
                                headers=headers(club_setup.owner))

    assert response.status_code == 422


async def test_update_name_to_empty_returns_422(client, club_setup):
    response = await client.put(f"{API}/clubs/{club_setup.club.id}", json={"name": ""}, headers=headers(club_setup.owner))

    assert response.status_code == 422


async def test_empty_join_question_removes_it(client, db_session, club_setup):
    club_setup.club.join_question = "Old question"
    await db_session.flush()

    await client.put(f"{API}/clubs/{club_setup.club.id}", json={"join_question": "  "}, headers=headers(club_setup.owner))

    assert (await fresh_club(db_session, club_setup.club.id)).join_question is None


async def test_genres_are_replaced(client, db_session, club_setup):
    novel = Genre(name="Roman", slug="roman")
    poetry = Genre(name="She'riyat", slug="sheriyat")
    db_session.add_all([novel, poetry])
    await db_session.flush()

    await client.put(f"{API}/clubs/{club_setup.club.id}", json={"genre_ids": [novel.id, poetry.id]},
                     headers=headers(club_setup.owner))
    await client.put(f"{API}/clubs/{club_setup.club.id}", json={"genre_ids": [poetry.id]},
                     headers=headers(club_setup.owner))

    genre_ids = (await db_session.scalars(select(ClubGenre.genre_id).where(ClubGenre.club_id == club_setup.club.id))).all()
    assert genre_ids == [poetry.id]


async def test_unknown_genre_id_returns_4xx_not_500(client, club_setup):
    response = await client.put(f"{API}/clubs/{club_setup.club.id}", json={"genre_ids": [999999]},
                                headers=headers(club_setup.owner))

    assert 400 <= response.status_code < 500


# --------------------------------------------------------------------------- #
# Cover
# --------------------------------------------------------------------------- #

async def test_owner_uploads_cover_and_old_one_is_deleted(client, db_session, club_setup, storage):
    club_setup.club.cover = "club-covers/old.png"
    await db_session.flush()

    response = await client.put(f"{API}/clubs/{club_setup.club.id}/cover",
                                files={"cover": ("c.png", PNG, "image/png")}, headers=headers(club_setup.owner))

    assert response.status_code in (200, 204), response.text
    key = (await fresh_club(db_session, club_setup.club.id)).cover
    assert key.startswith(f"club-covers/{club_setup.club.id}/") and key.endswith(".png")
    storage.upload.assert_awaited_once()
    storage.delete.assert_awaited_once_with("club-covers/old.png")


async def test_cover_with_unsupported_type_rejected(client, club_setup, storage):
    response = await client.put(f"{API}/clubs/{club_setup.club.id}/cover",
                                files={"cover": ("c.gif", b"GIF89a", "image/gif")}, headers=headers(club_setup.owner))

    assert 400 <= response.status_code < 500
    storage.upload.assert_not_awaited()


async def test_moderator_cannot_change_cover(client, club_setup, storage):
    response = await client.put(f"{API}/clubs/{club_setup.club.id}/cover",
                                files={"cover": ("c.png", PNG, "image/png")}, headers=headers(club_setup.moderator))

    assert response.status_code == 403
    storage.upload.assert_not_awaited()


async def test_member_cannot_change_cover(client, club_setup, storage):
    response = await client.put(f"{API}/clubs/{club_setup.club.id}/cover",
                                files={"cover": ("c.png", PNG, "image/png")}, headers=headers(club_setup.member))

    assert response.status_code == 403
    storage.upload.assert_not_awaited()


# --------------------------------------------------------------------------- #
# Archive (owner; staff through admin routes)
# --------------------------------------------------------------------------- #

async def test_owner_archives_club_and_it_leaves_the_directory(client, db_session, club_setup):
    response = await client.delete(f"{API}/clubs/{club_setup.club.id}", headers=headers(club_setup.owner))

    assert response.status_code in (200, 204)
    assert (await fresh_club(db_session, club_setup.club.id)).is_archived is True
    directory = await client.get(f"{API}/clubs/discover")
    assert club_setup.club.id not in [c["id"] for c in directory.json()["items"]]


async def test_moderator_cannot_archive(client, db_session, club_setup):
    response = await client.delete(f"{API}/clubs/{club_setup.club.id}", headers=headers(club_setup.moderator))

    assert response.status_code == 403
    assert (await fresh_club(db_session, club_setup.club.id)).is_archived is False


async def test_assigned_platform_moderator_archives_and_unarchives(client, db_session, club_setup, platform_moderator):
    club_setup.club.platform_manager_id = platform_moderator.id
    await db_session.flush()

    archived = await client.put(f"{API}/admin/clubs/{club_setup.club.id}/archive", headers=headers(platform_moderator))
    restored = await client.put(f"{API}/admin/clubs/{club_setup.club.id}/unarchive", headers=headers(platform_moderator))

    assert archived.status_code in (200, 204) and restored.status_code in (200, 204)
    assert (await fresh_club(db_session, club_setup.club.id)).is_archived is False


async def test_unassigned_platform_moderator_cannot_archive(client, db_session, club_setup, platform_moderator):
    response = await client.put(f"{API}/admin/clubs/{club_setup.club.id}/archive", headers=headers(platform_moderator))

    assert response.status_code == 403
    assert (await fresh_club(db_session, club_setup.club.id)).is_archived is False


async def test_regular_user_cannot_use_admin_club_routes(client, club_setup):
    response = await client.put(f"{API}/admin/clubs/{club_setup.club.id}/archive", headers=headers(club_setup.owner))

    assert response.status_code == 403


# --------------------------------------------------------------------------- #
# Ownership transfer (owner only, to a member)
# --------------------------------------------------------------------------- #

async def test_owner_transfers_ownership_to_member(client, db_session, club_setup):
    response = await client.put(f"{API}/clubs/{club_setup.club.id}/transfer", json={"user_id": club_setup.member.id},
                                headers=headers(club_setup.owner))

    assert response.status_code in (200, 204), response.text
    assert (await fresh_club(db_session, club_setup.club.id)).owner_id == club_setup.member.id
    assert await role_of(db_session, club_setup.club.id, club_setup.member.id) == "club_owner"
    assert await role_of(db_session, club_setup.club.id, club_setup.owner.id) == "member"


async def test_transfer_to_non_member_rejected_and_nothing_changes(client, db_session, club_setup):
    club_id, owner_id, outsider_id = club_setup.club.id, club_setup.owner.id, club_setup.outsider.id
    owner_headers = headers(club_setup.owner)

    response = await client.put(f"{API}/clubs/{club_id}/transfer", json={"user_id": outsider_id}, headers=owner_headers)

    assert response.status_code == 403
    assert (await fresh_club(db_session, club_id)).owner_id == owner_id
    assert await role_of(db_session, club_id, owner_id) == "club_owner"


async def test_moderator_cannot_transfer(client, db_session, club_setup):
    response = await client.put(f"{API}/clubs/{club_setup.club.id}/transfer", json={"user_id": club_setup.moderator.id},
                                headers=headers(club_setup.moderator))

    assert response.status_code == 403


# --------------------------------------------------------------------------- #
# Preview (FR-CLB-04) — secret clubs only with an invitation
# --------------------------------------------------------------------------- #

@pytest.mark.parametrize("club_type", ["public", "private"])
async def test_listed_club_preview_for_any_signed_in_user(client, db_session, club_type):
    setup = await factories.make_club_setup(db_session, club_type=club_type)

    response = await client.get(f"{API}/clubs/{setup.club.id}/preview", headers=headers(setup.outsider))

    assert response.status_code == 200
    assert response.json()["member_count"] == 3


async def test_secret_club_preview_hidden_without_invitation(client, db_session):
    setup = await factories.make_club_setup(db_session, club_type="secret")

    response = await client.get(f"{API}/clubs/{setup.club.id}/preview", headers=headers(setup.outsider))

    assert response.status_code == 404


async def test_secret_club_preview_with_pending_invitation(client, db_session):
    setup = await factories.make_club_setup(db_session, club_type="secret")
    db_session.add(ClubInvitation(club_id=setup.club.id, invited_by_id=setup.owner.id,
                                  invited_user_id=setup.outsider.id, expires_at=datetime.now() + timedelta(days=3)))
    await db_session.flush()

    response = await client.get(f"{API}/clubs/{setup.club.id}/preview", headers=headers(setup.outsider))

    assert response.status_code == 200


async def test_archived_club_preview_hidden_from_outsider(client, db_session, club_setup):
    club_setup.club.is_archived = True
    await db_session.flush()

    response = await client.get(f"{API}/clubs/{club_setup.club.id}/preview", headers=headers(club_setup.outsider))

    assert response.status_code == 404


@pytest.mark.parametrize("club_type", ["public", "private"])
async def test_listed_club_preview_open_to_guests(client, db_session, club_type):
    setup = await factories.make_club_setup(db_session, club_type=club_type)

    response = await client.get(f"{API}/clubs/{setup.club.id}/preview")

    assert response.status_code == 200
    assert response.json()["name"] == setup.club.name


async def test_secret_club_preview_hidden_from_guests(client, db_session):
    setup = await factories.make_club_setup(db_session, club_type="secret")

    response = await client.get(f"{API}/clubs/{setup.club.id}/preview")

    assert response.status_code == 404


async def test_archived_club_preview_hidden_from_guests(client, db_session, club_setup):
    club_setup.club.is_archived = True
    await db_session.flush()

    response = await client.get(f"{API}/clubs/{club_setup.club.id}/preview")

    assert response.status_code == 404


# --------------------------------------------------------------------------- #
# Directory (open to guests) and book pages
# --------------------------------------------------------------------------- #

async def test_directory_open_to_guests_and_hides_secret_and_archived(client, db_session, user):
    public = await factories.make_club(db_session, user, club_type="public", name="Ochiq")
    private = await factories.make_club(db_session, user, club_type="private", name="Yopiq")
    await factories.make_club(db_session, user, club_type="secret", name="Maxfiy")
    await factories.make_club(db_session, user, club_type="public", name="Arxiv", is_archived=True)

    response = await client.get(f"{API}/clubs/discover", params={"size": 50})

    assert response.status_code == 200
    assert sorted(c["id"] for c in response.json()["items"]) == sorted([public.id, private.id])


async def test_directory_mine_for_guest_is_empty_and_for_member_includes_secret(client, db_session):
    setup = await factories.make_club_setup(db_session, club_type="secret")

    guest = await client.get(f"{API}/clubs/discover", params={"mine": True})
    member = await client.get(f"{API}/clubs/discover", params={"mine": True}, headers=headers(setup.member))

    assert guest.json()["items"] == []
    assert [c["id"] for c in member.json()["items"]] == [setup.club.id]


async def test_directory_search_filters_by_name(client, db_session, user):
    await factories.make_club(db_session, user, club_type="public", name="Navoiy o'quvchilari")
    await factories.make_club(db_session, user, club_type="public", name="Detektivlar")

    response = await client.get(f"{API}/clubs/discover", params={"q": "navoiy"})

    assert [c["name"] for c in response.json()["items"]] == ["Navoiy o'quvchilari"]


async def test_directory_page_size_capped(client):
    response = await client.get(f"{API}/clubs/discover", params={"size": 51})

    assert response.status_code == 422


async def test_books_reading_now_ignores_secret_clubs(client, db_session, user):
    secret = await factories.make_club(db_session, user, club_type="secret")
    work = await factories.make_work(db_session)
    await factories.make_reading_session(db_session, secret, work, user)

    response = await client.get(f"{API}/clubs/books-reading-now")

    assert response.status_code == 200
    assert work.id not in [item["work"]["id"] for item in response.json()]


async def test_book_page_clubs_list_hides_secret_clubs(client, db_session, user):
    work = await factories.make_work(db_session)
    public = await factories.make_club(db_session, user, club_type="public")
    secret = await factories.make_club(db_session, user, club_type="secret")
    await factories.make_reading_session(db_session, public, work, user)
    await factories.make_reading_session(db_session, secret, work, user)

    response = await client.get(f"{API}/works/{work.id}/clubs")

    assert response.status_code == 200
    assert [c["club_id"] for c in response.json()] == [public.id]


# --------------------------------------------------------------------------- #
# Summary and analytics
# --------------------------------------------------------------------------- #

async def test_club_summary_for_member_not_outsider(client, db_session):
    setup = await factories.make_club_setup(db_session, club_type="private")

    member = await client.get(f"{API}/clubs/{setup.club.id}/summary/", headers=headers(setup.member))
    outsider = await client.get(f"{API}/clubs/{setup.club.id}/summary/", headers=headers(setup.outsider))

    assert member.status_code == 200
    assert outsider.status_code == 404


@pytest.mark.parametrize("path", ["/analytics/overview", "/analytics/moderation"])
async def test_club_analytics_for_owner_and_moderator_only(client, club_setup, path):
    owner = await client.get(f"{API}/clubs/{club_setup.club.id}{path}", headers=headers(club_setup.moderator))
    member = await client.get(f"{API}/clubs/{club_setup.club.id}{path}", headers=headers(club_setup.member))

    assert owner.status_code == 200, owner.text
    assert member.status_code == 403


async def test_club_name_is_trimmed(client, user):
    response = await client.post(f"{API}/clubs/", json={"name": "  Kitobxonlar  ", "description": None},
                                 headers=headers(user))

    assert response.status_code == 201
    assert response.json()["name"] == "Kitobxonlar"
