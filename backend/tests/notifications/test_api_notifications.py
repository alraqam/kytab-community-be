"""Notifications (FR-NTF): notification center, preferences and global mute, push subscriptions."""

import pytest
from sqlalchemy import func, select

from src.backend.notifications.managers.notification import NotificationManager
from src.backend.notifications.models.notification import Notification, NotificationPreference, PushSubscription
from tests import factories

pytestmark = pytest.mark.integration

API = "/api/v1/notifications"


def headers(user):
    return factories.auth_headers(user)


async def make_notification(db_session, user, *, title="Salom", is_read=False, club=None):
    notification = Notification(user_id=user.id, category="general", title=title, is_read=is_read,
                                club_id=club.id if club else None)
    db_session.add(notification)
    await db_session.flush()
    return notification


async def make_preference(db_session, user, *, category="general", club=None, **fields):
    preference = NotificationPreference(user_id=user.id, category=category, club_id=club.id if club else None,
                                        in_app_enabled=fields.pop("in_app_enabled", True),
                                        email_enabled=fields.pop("email_enabled", False),
                                        push_enabled=fields.pop("push_enabled", False), **fields)
    db_session.add(preference)
    await db_session.flush()
    return preference


async def in_app_count(db_session, user) -> int:
    return await db_session.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == user.id))


# --------------------------------------------------------------------------- #
# Notification center (FR-NTF-01)
# --------------------------------------------------------------------------- #

async def test_user_lists_only_own_notifications_with_unread_count(client, db_session, user, other_user):
    await make_notification(db_session, user, title="Mine")
    await make_notification(db_session, user, title="Read one", is_read=True)
    await make_notification(db_session, other_user, title="Theirs")

    listing = await client.get(f"{API}/", headers=headers(user))
    unread = await client.get(f"{API}/unread-count", headers=headers(user))

    assert sorted(n["title"] for n in listing.json()) == ["Mine", "Read one"]
    assert unread.json() == 1


async def test_mark_read_and_read_all(client, db_session, user):
    first = await make_notification(db_session, user)
    await make_notification(db_session, user)

    await client.put(f"{API}/{first.id}/read", headers=headers(user))
    after_one = (await client.get(f"{API}/unread-count", headers=headers(user))).json()
    await client.put(f"{API}/read-all", headers=headers(user))
    after_all = (await client.get(f"{API}/unread-count", headers=headers(user))).json()

    assert (after_one, after_all) == (1, 0)


async def test_cannot_mark_or_delete_someone_elses_notification(client, db_session, user, other_user):
    theirs = await make_notification(db_session, other_user)
    theirs_id = theirs.id

    marked = await client.put(f"{API}/{theirs_id}/read", headers=headers(user))
    deleted = await client.delete(f"{API}/{theirs_id}", headers=headers(user))

    assert (marked.status_code, deleted.status_code) == (403, 403)
    assert await db_session.scalar(select(Notification.is_read).where(Notification.id == theirs_id)) is False


async def test_cannot_read_someone_elses_notification_by_id(client, db_session, user, other_user):
    theirs = await make_notification(db_session, other_user, title="Private club news")

    response = await client.get(f"{API}/{theirs.id}", headers=headers(user))

    assert response.status_code in (403, 404)


async def test_owner_deletes_notification(client, db_session, user):
    notification = await make_notification(db_session, user)

    assert (await client.delete(f"{API}/{notification.id}", headers=headers(user))).status_code == 204
    assert await in_app_count(db_session, user) == 0


# --------------------------------------------------------------------------- #
# Preferences and delivery (FR-NTF-04)
# --------------------------------------------------------------------------- #

async def test_duplicate_preference_is_409(client, db_session, user):
    await make_preference(db_session, user, category="mention")

    response = await client.post(f"{API}/preferences/", headers=headers(user), json={"category": "mention"})

    assert response.status_code == 409


async def test_cannot_read_someone_elses_preference_by_id(client, db_session, user, other_user):
    theirs = await make_preference(db_session, other_user)

    response = await client.get(f"{API}/preferences/{theirs.id}", headers=headers(user))

    assert response.status_code in (403, 404)


async def test_cannot_change_someone_elses_preference(client, db_session, user, other_user):
    theirs = await make_preference(db_session, other_user)

    response = await client.put(f"{API}/preferences/{theirs.id}", headers=headers(user), json={"in_app_enabled": False})

    assert response.status_code == 403


async def test_club_preference_needs_access_to_the_club(client, db_session, user):
    owner = await factories.make_user(db_session)
    secret = await factories.make_club(db_session, owner, club_type="secret", name="Hidden circle")

    response = await client.post(f"{API}/preferences/", headers=headers(user),
                                 json={"category": "general", "club_id": secret.id})

    assert response.status_code == 404  # FR-CLB-21: no club name leaks back to a stranger


async def test_member_sets_club_preference(client, club_setup):
    response = await client.post(f"{API}/preferences/", headers=headers(club_setup.member),
                                 json={"category": "general", "club_id": club_setup.club.id, "email_enabled": False})

    assert response.status_code == 201, response.text
    assert response.json()["club_name"] == club_setup.club.name


async def test_muted_preference_stops_in_app_notification(db_session, user):
    await make_preference(db_session, user, is_muted=True)

    await NotificationManager(db_session).notify(user, category="general", kind="report_reviewed")

    assert await in_app_count(db_session, user) == 0


async def test_club_preference_overrides_general_one(db_session, club_setup):
    member = club_setup.member
    await make_preference(db_session, member, in_app_enabled=True)
    await make_preference(db_session, member, club=club_setup.club, in_app_enabled=False)

    manager = NotificationManager(db_session)
    await manager.notify(member, category="general", kind="report_reviewed", club_id=club_setup.club.id)
    await manager.notify(member, category="general", kind="report_dismissed")

    kinds = list(await db_session.scalars(select(Notification.kind).where(Notification.user_id == member.id)))
    assert kinds == ["report_dismissed"]


async def test_email_preference_dispatches_email_task(db_session, user, celery_calls):
    await make_preference(db_session, user, email_enabled=True)

    await NotificationManager(db_session).notify(user, category="general", kind="report_reviewed")

    assert len(celery_calls.named("send_notification_email")) == 1


async def test_global_mute_silences_categories_without_a_saved_preference(client, db_session, user):
    # FR-NTF-04: "with a global mute". A new user has no preference rows yet.
    response = await client.put(f"{API}/preferences/mute", headers=headers(user))
    await NotificationManager(db_session).notify(user, category="mention", kind="mentioned", params={"user": "ali", "club": "Klub"})

    assert response.status_code == 204
    assert await in_app_count(db_session, user) == 0


async def test_unmute_restores_delivery(client, db_session, user):
    await make_preference(db_session, user, is_muted=True)

    await client.put(f"{API}/preferences/unmute", headers=headers(user))
    await NotificationManager(db_session).notify(user, category="general", kind="report_reviewed")

    assert await in_app_count(db_session, user) == 1


# --------------------------------------------------------------------------- #
# Web push subscriptions (FR-NTF-03)
# --------------------------------------------------------------------------- #

SUB = {"endpoint": "https://push.example/abc", "p256dh": "key", "auth": "secret"}


async def test_subscribe_twice_keeps_one_row(client, db_session, user):
    await client.post(f"{API}/push-subscriptions/", headers=headers(user), json=SUB)
    again = await client.post(f"{API}/push-subscriptions/", headers=headers(user), json={**SUB, "p256dh": "new"})

    assert again.status_code == 201
    assert await db_session.scalar(select(func.count()).select_from(PushSubscription)) == 1


async def test_unsubscribe_cannot_remove_another_users_device(client, db_session, user, other_user):
    await client.post(f"{API}/push-subscriptions/", headers=headers(other_user), json=SUB)

    await client.request("DELETE", f"{API}/push-subscriptions/", headers=headers(user), json={"endpoint": SUB["endpoint"]})

    assert await db_session.scalar(select(func.count()).select_from(PushSubscription)) == 1


async def test_device_moves_to_the_user_who_subscribes_on_it(client, db_session, user, other_user):
    # Shared browser: A subscribed, then B signs in on the same browser and subscribes.
    await client.post(f"{API}/push-subscriptions/", headers=headers(user), json=SUB)
    response = await client.post(f"{API}/push-subscriptions/", headers=headers(other_user), json=SUB)

    assert response.json()["user_id"] == other_user.id
    owner_id = await db_session.scalar(select(PushSubscription.user_id).where(PushSubscription.endpoint == SUB["endpoint"]))
    assert owner_id == other_user.id  # A's notifications must not keep arriving on B's browser


async def test_global_mute_then_unmute_restores_in_app_only(client, db_session, user, celery_calls):
    await client.put(f"{API}/preferences/mute", headers=headers(user))
    await client.put(f"{API}/preferences/unmute", headers=headers(user))

    await NotificationManager(db_session).notify(user, category="mention", kind="mentioned", params={"user": "ali", "club": "Klub"})

    assert await in_app_count(db_session, user) == 1
    assert celery_calls.named("send_notification_email") == []  # the mute rows do not switch email on


async def test_global_mute_keeps_existing_channel_settings(client, db_session, user):
    preference = await make_preference(db_session, user, category="mention", email_enabled=True)
    preference_id = preference.id

    await client.put(f"{API}/preferences/mute", headers=headers(user))

    got = (await client.get(f"{API}/preferences/{preference_id}", headers=headers(user))).json()
    assert (got["is_muted"], got["email_enabled"]) == (True, True)


async def test_owner_reads_own_notification_by_id(client, db_session, user):
    notification = await make_notification(db_session, user, title="Mine")

    response = await client.get(f"{API}/{notification.id}", headers=headers(user))

    assert (response.status_code, response.json()["title"]) == (200, "Mine")


async def test_public_club_preference_needs_membership(client, club_setup):
    response = await client.post(f"{API}/preferences/", headers=headers(club_setup.outsider),
                                 json={"category": "general", "club_id": club_setup.club.id})

    assert response.status_code == 403
