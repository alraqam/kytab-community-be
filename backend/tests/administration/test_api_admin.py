"""Administration (FR-ADM): feature flags, announcements, staff user management, club assignment, analytics.

Permissions (CLAUDE.md / contract-staff.ts): announcements, user lookup and suspension, clubs and analytics
are open to platform staff (admin or platform moderator); roles, deleting users, managers and feature flags
are admin only.
"""

from datetime import timedelta

import pytest
from sqlalchemy import func, select

from src.backend.administration.announcements.models.announcement import Announcement
from src.backend.administration.feature_flags.managers.feature_flag import _bucket_for
from src.backend.administration.feature_flags.models.feature_flag import FeatureFlag
from src.backend.core.time import utcnow_naive
from src.backend.identity.auth.models.auth import Session, User
from src.backend.library.shelf.models.shelf import Shelf, ShelfItem
from src.backend.trust_safety.audit_log.models.audit_log import AuditLog
from tests import factories

API = "/api/v1"


def headers(user):
    return factories.auth_headers(user)


async def make_flag(db_session, *, key="new_feed", enabled=True, rollout=100):
    flag = FeatureFlag(key=key, name=key.title(), is_enabled=enabled, rollout_percentage=rollout)
    db_session.add(flag)
    await db_session.flush()
    return flag


async def make_announcement(db_session, *, title="News", published_at=None):
    announcement = Announcement(title=title, body="Body", is_published=published_at is not None,
                                published_at=published_at)
    db_session.add(announcement)
    await db_session.flush()
    return announcement


# --------------------------------------------------------------------------- #
# Feature flags (FR-ADM-03)
# --------------------------------------------------------------------------- #

@pytest.mark.unit
def test_rollout_bucket_is_stable_and_in_range():
    buckets = [_bucket_for("flag", user_id) for user_id in range(1, 500)]

    assert all(0 <= b < 100 for b in buckets)
    assert buckets == [_bucket_for("flag", user_id) for user_id in range(1, 500)]
    assert len(set(buckets)) > 50  # spread out, not constant


@pytest.mark.integration
async def test_admin_creates_flag_disabled_and_audited(client, db_session, admin):
    response = await client.post(f"{API}/admin/feature-flags/", headers=headers(admin),
                                 json={"key": "dark_mode", "name": "Dark mode", "rollout_percentage": 50})

    assert response.status_code == 201, response.text
    body = response.json()
    assert (body["is_enabled"], body["rollout_percentage"], body["created_by_username"]) == (False, 50, admin.username)
    assert await db_session.scalar(select(func.count()).select_from(AuditLog).where(
        AuditLog.object_type == "feature_flag", AuditLog.object_id == body["id"])) == 1


@pytest.mark.integration
async def test_only_admin_manages_flags(client, db_session, platform_moderator, user):
    flag = await make_flag(db_session)

    for actor in (platform_moderator, user):
        assert (await client.post(f"{API}/admin/feature-flags/", headers=headers(actor),
                                  json={"key": "x", "name": "X"})).status_code == 403
        assert (await client.put(f"{API}/admin/feature-flags/{flag.id}/disable", headers=headers(actor))).status_code == 403


@pytest.mark.integration
@pytest.mark.parametrize("rollout", [-1, 101])
async def test_rollout_percentage_outside_0_100_rejected(client, admin, rollout):
    response = await client.post(f"{API}/admin/feature-flags/", headers=headers(admin),
                                 json={"key": "x", "name": "X", "rollout_percentage": rollout})

    assert response.status_code == 422


@pytest.mark.integration
async def test_duplicate_flag_key_is_a_conflict_not_a_crash(client, db_session, admin):
    await make_flag(db_session, key="taken")

    response = await client.post(f"{API}/admin/feature-flags/", headers=headers(admin),
                                 json={"key": "taken", "name": "Again"})

    assert response.status_code == 409


@pytest.mark.integration
async def test_user_sees_only_enabled_flags_by_rollout(client, db_session, user):
    await make_flag(db_session, key="everyone", rollout=100)
    await make_flag(db_session, key="nobody", rollout=0)
    await make_flag(db_session, key="off", enabled=False)

    response = await client.get(f"{API}/feature-flags/", headers=headers(user))

    assert response.json() == {"everyone": True, "nobody": False}


@pytest.mark.integration
async def test_disabling_flag_hides_it_from_users(client, db_session, admin, user):
    flag = await make_flag(db_session, key="beta")

    await client.put(f"{API}/admin/feature-flags/{flag.id}/disable", headers=headers(admin))
    response = await client.get(f"{API}/feature-flags/", headers=headers(user))

    assert response.json() == {}


@pytest.mark.integration
async def test_partial_flag_update_keeps_other_fields(client, db_session, admin):
    flag = await make_flag(db_session, key="partial", rollout=30)
    flag_id = flag.id

    response = await client.put(f"{API}/admin/feature-flags/{flag_id}", headers=headers(admin), json={"name": "Renamed"})

    assert response.status_code == 204
    got = (await client.get(f"{API}/admin/feature-flags/{flag_id}", headers=headers(admin))).json()
    assert (got["name"], got["rollout_percentage"]) == ("Renamed", 30)


# --------------------------------------------------------------------------- #
# Announcements (FR-ADM-04)
# --------------------------------------------------------------------------- #

@pytest.mark.integration
async def test_moderator_creates_and_publishes_announcement_guests_see_it(client, platform_moderator):
    created = await client.post(f"{API}/admin/announcements/", headers=headers(platform_moderator),
                                json={"title": "Yangilik", "body": "Matn"})
    announcement_id = created.json()["id"]

    before = await client.get(f"{API}/announcements/")
    await client.put(f"{API}/admin/announcements/{announcement_id}/publish", headers=headers(platform_moderator))
    after = await client.get(f"{API}/announcements/")

    assert created.status_code == 201, created.text
    assert before.json() == []
    assert [a["id"] for a in after.json()] == [announcement_id]
    assert after.json()[0]["published_at"] is not None


@pytest.mark.integration
async def test_unpublished_announcement_disappears(client, db_session, admin):
    announcement = await make_announcement(db_session, published_at=utcnow_naive())

    await client.put(f"{API}/admin/announcements/{announcement.id}/unpublish", headers=headers(admin))

    assert (await client.get(f"{API}/announcements/")).json() == []


@pytest.mark.integration
async def test_regular_user_cannot_manage_announcements(client, user):
    response = await client.post(f"{API}/admin/announcements/", headers=headers(user), json={"title": "x", "body": "y"})

    assert response.status_code == 403


@pytest.mark.integration
async def test_published_announcements_are_newest_first(client, db_session):
    now = utcnow_naive()
    newest = await make_announcement(db_session, title="Newest", published_at=now)
    await make_announcement(db_session, title="Oldest", published_at=now - timedelta(days=2))
    middle = await make_announcement(db_session, title="Middle", published_at=now - timedelta(days=1))
    # Insert order differs from publish order, so an unordered query is caught.
    newest.published_at, middle.published_at = now - timedelta(days=1), now
    await db_session.flush()

    titles = [a["title"] for a in (await client.get(f"{API}/announcements/")).json()]

    assert titles == ["Middle", "Newest", "Oldest"]


@pytest.mark.integration
@pytest.mark.parametrize("payload", [{"title": "", "body": "Body"}, {"title": "   ", "body": "Body"}, {"title": "T", "body": ""}])
async def test_blank_announcement_rejected(client, admin, payload):
    response = await client.post(f"{API}/admin/announcements/", headers=headers(admin), json=payload)

    assert response.status_code == 422


# --------------------------------------------------------------------------- #
# Staff user management (FR-ADM-01)
# --------------------------------------------------------------------------- #

@pytest.mark.integration
async def test_moderator_looks_up_users_paginated_without_secrets(client, db_session, platform_moderator):
    for _ in range(3):
        await factories.make_user(db_session)

    response = await client.get(f"{API}/admin/users/", headers=headers(platform_moderator), params={"size": 2})

    assert response.status_code == 200, response.text
    body = response.json()
    assert (len(body["items"]), body["size"], body["has_next_page"]) == (2, 2, True)
    assert "hashed_password" not in body["items"][0] and "totp_secret" not in body["items"][0]


@pytest.mark.integration
async def test_user_list_filters_by_role_and_fullname(client, db_session, admin):
    target = await factories.make_user(db_session, role="librarian", fullname="Alisher Navoiy")

    by_role = await client.get(f"{API}/admin/users/", headers=headers(admin), params={"role": "librarian"})
    by_name = await client.get(f"{API}/admin/users/", headers=headers(admin), params={"fullname": "Alisher Navoiy"})

    assert [u["id"] for u in by_role.json()["items"]] == [target.id]
    assert by_name.status_code == 200, by_name.text
    assert [u["id"] for u in by_name.json()["items"]] == [target.id]
    assert by_name.json()["items"][0]["fullname"] == "Alisher Navoiy"


@pytest.mark.integration
async def test_regular_user_cannot_look_up_users(client, user):
    assert (await client.get(f"{API}/admin/users/", headers=headers(user))).status_code == 403


@pytest.mark.integration
async def test_only_admin_changes_roles(client, db_session, admin, platform_moderator, user):
    user_id = user.id

    by_moderator = await client.put(f"{API}/admin/users/{user_id}/role", headers=headers(platform_moderator),
                                    json={"role": "moderator"})
    by_admin = await client.put(f"{API}/admin/users/{user_id}/role", headers=headers(admin), json={"role": "librarian"})

    assert (by_moderator.status_code, by_admin.status_code) == (403, 204)
    assert await db_session.scalar(select(User.role).where(User.id == user_id)) == "librarian"


@pytest.mark.integration
async def test_suspended_user_loses_access_with_existing_token(client, db_session, admin, user):
    token_headers = headers(user)

    await client.put(f"{API}/admin/users/{user.id}/activity", headers=headers(admin), json={"is_active": False})
    response = await client.get(f"{API}/auth/me", headers=token_headers)

    assert response.status_code in (401, 403)


@pytest.mark.integration
async def test_admin_delete_revokes_sessions(client, db_session, admin, user):
    login = await client.post(f"{API}/auth/login", data={"username": user.username, "password": factories.DEFAULT_PASSWORD})
    assert login.status_code == 200, login.text
    user_id = user.id

    response = await client.delete(f"{API}/admin/users/{user_id}", headers=headers(admin))

    assert response.status_code == 204
    assert await db_session.scalar(select(User.is_deleted).where(User.id == user_id)) is True
    assert await db_session.scalar(select(func.count()).select_from(Session).where(
        Session.user_id == user_id, Session.revoked_at.is_(None))) == 0


@pytest.mark.integration
async def test_user_deleted_by_admin_cannot_undo_it_by_signing_in(client, db_session, admin, user):
    username, user_id = user.username, user.id

    await client.delete(f"{API}/admin/users/{user_id}", headers=headers(admin))
    login = await client.post(f"{API}/auth/login", data={"username": username, "password": factories.DEFAULT_PASSWORD})

    assert login.status_code in (401, 403)
    assert await db_session.scalar(select(User.is_deleted).where(User.id == user_id)) is True


@pytest.mark.integration
async def test_moderator_cannot_delete_users(client, platform_moderator, user):
    assert (await client.delete(f"{API}/admin/users/{user.id}", headers=headers(platform_moderator))).status_code == 403


# --------------------------------------------------------------------------- #
# Club assignment to platform moderators
# --------------------------------------------------------------------------- #

@pytest.mark.integration
async def test_club_cannot_be_assigned_to_a_non_moderator(client, db_session, admin, club_setup, user):
    response = await client.put(f"{API}/admin/clubs/{club_setup.club.id}/manager", headers=headers(admin),
                                json={"user_id": user.id})

    assert response.status_code == 400


@pytest.mark.integration
async def test_moderator_sees_only_assigned_clubs(client, db_session, admin, platform_moderator):
    other_moderator = await factories.make_user(db_session, role="moderator")
    owner = await factories.make_user(db_session)
    mine = await factories.make_club(db_session, owner)
    theirs = await factories.make_club(db_session, owner)
    mine_id, theirs_id = mine.id, theirs.id

    assert (await client.put(f"{API}/admin/clubs/{mine_id}/manager", headers=headers(admin),
                             json={"user_id": platform_moderator.id})).status_code == 204
    assert (await client.put(f"{API}/admin/clubs/{theirs_id}/manager", headers=headers(admin),
                             json={"user_id": other_moderator.id})).status_code == 204

    listing = await client.get(f"{API}/admin/clubs/", headers=headers(platform_moderator))
    other = await client.get(f"{API}/admin/clubs/{theirs_id}", headers=headers(platform_moderator))

    assert [c["id"] for c in listing.json()["items"]] == [mine_id]
    assert other.status_code in (403, 404)


@pytest.mark.integration
async def test_managers_list_is_admin_only(client, admin, platform_moderator):
    assert (await client.get(f"{API}/admin/clubs/managers", headers=headers(platform_moderator))).status_code == 403
    assert (await client.get(f"{API}/admin/clubs/managers", headers=headers(admin))).status_code == 200


# --------------------------------------------------------------------------- #
# Analytics (FR-ADM-02) and personal analytics
# --------------------------------------------------------------------------- #

@pytest.mark.integration
@pytest.mark.parametrize("path", ["/admin/analytics/users/", "/admin/analytics/clubs/"])
async def test_platform_analytics_for_staff_only(client, platform_moderator, user, path):
    assert (await client.get(f"{API}{path}", headers=headers(platform_moderator))).status_code == 200
    assert (await client.get(f"{API}{path}", headers=headers(user))).status_code == 403


@pytest.mark.integration
async def test_user_analytics_hide_private_shelves_from_others(client, db_session, user, other_user):
    work = await factories.make_work(db_session)
    read = await db_session.scalar(select(Shelf).where(Shelf.user_id == user.id, Shelf.name == "read"))
    read.visibility = "private"
    db_session.add(ShelfItem(shelf_id=read.id, work_id=work.id))
    await db_session.flush()

    mine = await client.get(f"{API}/analytics/users/me", headers=headers(user))
    theirs = await client.get(f"{API}/analytics/users/{user.id}", headers=headers(other_user))

    assert mine.json()["read_count"] == 1
    assert theirs.status_code == 200
    assert theirs.json()["read_count"] == 0  # FR-PRO-03: a private shelf is not counted for visitors


@pytest.mark.integration
async def test_user_analytics_respect_private_profile(client, db_session, other_user):
    private = await factories.make_user(db_session, visibility="private")

    response = await client.get(f"{API}/analytics/users/{private.id}", headers=headers(other_user))

    assert response.status_code in (403, 404)


@pytest.mark.integration
@pytest.mark.parametrize("method, path, payload", [
    ("PUT", "/role", {"role": "user"}),
    ("PUT", "/activity", {"is_active": False}),
    ("DELETE", "", None),
])
async def test_admin_cannot_demote_suspend_or_delete_themselves(client, db_session, admin, method, path, payload):
    admin_id = admin.id

    response = await client.request(method, f"{API}/admin/users/{admin_id}{path}", headers=headers(admin), json=payload)

    assert response.status_code == 403
    row = (await db_session.execute(select(User.role, User.is_active, User.is_deleted).where(User.id == admin_id))).one()
    assert tuple(row) == ("admin", True, False)


@pytest.mark.integration
async def test_admin_can_still_demote_another_admin(client, db_session, admin):
    other_admin = await factories.make_user(db_session, role="admin")

    response = await client.put(f"{API}/admin/users/{other_admin.id}/role", headers=headers(admin), json={"role": "user"})

    assert response.status_code == 204


@pytest.mark.integration
async def test_announcement_update_keeps_the_other_field(client, db_session, admin):
    announcement = await make_announcement(db_session, title="Old title")
    announcement_id = announcement.id

    blank = await client.put(f"{API}/admin/announcements/{announcement_id}", headers=headers(admin), json={"title": " "})
    ok = await client.put(f"{API}/admin/announcements/{announcement_id}", headers=headers(admin), json={"title": "  New  "})

    got = (await client.get(f"{API}/admin/announcements/{announcement_id}", headers=headers(admin))).json()
    assert (blank.status_code, ok.status_code) == (422, 204)
    assert (got["title"], got["body"]) == ("New", "Body")


@pytest.mark.integration
async def test_user_analytics_owner_sees_private_shelves(client, db_session, user):
    work = await factories.make_work(db_session)
    dnf = await db_session.scalar(select(Shelf).where(Shelf.user_id == user.id, Shelf.name == "did_not_finish"))
    dnf.visibility = "private"
    db_session.add(ShelfItem(shelf_id=dnf.id, work_id=work.id))
    await db_session.flush()

    assert (await client.get(f"{API}/analytics/users/me", headers=headers(user))).json()["did_not_finish_count"] == 1
