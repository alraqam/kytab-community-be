"""Celery tasks (Phase 4): beat schedule, expiry sweeps, reminders, milestone notices, digests, email and push.

Task bodies run against the rolled-back test session (`task_db`); the async inner functions are
awaited directly (the Celery wrappers call asyncio.run, which cannot run inside the test loop).
"""

from datetime import date, datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
import time_machine
from sqlalchemy import func, select

from src.backend.celery_app import celery_app
from src.backend.clubs.club_membership.models.membership import ClubInvitation, ClubJoinRequest, ClubMembership
from src.backend.clubs.events.models.event import ClubEvent, EventReminder
from src.backend.clubs.reading_session.models.reading_session import MilestoneProgress
from src.backend.core.time import utcnow_naive
from src.backend.notifications.models.notification import Notification, NotificationPreference, PushSubscription
from tests import factories

API = "/api/v1"


async def count(session, model, *where) -> int:
    return await session.scalar(select(func.count()).select_from(model).where(*where))


async def titles_for(session, user) -> list[str]:
    return list(await session.scalars(select(Notification.title).where(Notification.user_id == user.id)))


# --------------------------------------------------------------------------- #
# Beat schedule
# --------------------------------------------------------------------------- #

@pytest.mark.unit
def test_every_scheduled_task_is_registered():
    import src.backend.tasks  # noqa: F401  (registers the tasks)

    missing = [entry["task"] for entry in celery_app.conf.beat_schedule.values() if entry["task"] not in celery_app.tasks]

    assert missing == []


@pytest.mark.unit
def test_daily_jobs_run_at_tashkent_morning_times():
    # Event reminders "at 09:00" and milestone notices "at 04:00" are meant for Tashkent mornings.
    assert celery_app.conf.timezone == "Asia/Tashkent"


# --------------------------------------------------------------------------- #
# Expiry sweeps: invitations and join requests
# --------------------------------------------------------------------------- #

@pytest.mark.integration
async def test_expired_invitations_are_marked_expired_and_others_untouched(task_db, club_setup):
    from src.backend.tasks.invitations import _check_expired_invitations
    s = club_setup
    past = ClubInvitation(club_id=s.club.id, invited_by_id=s.owner.id, invited_user_id=s.outsider.id,
                          status="pending", expires_at=utcnow_naive() - timedelta(minutes=1))
    future = ClubInvitation(club_id=s.club.id, invited_by_id=s.owner.id, invited_user_id=s.member.id,
                            status="pending", expires_at=utcnow_naive() + timedelta(days=1))
    accepted = ClubInvitation(club_id=s.club.id, invited_by_id=s.owner.id, invited_user_id=s.moderator.id,
                              status="accepted", expires_at=utcnow_naive() - timedelta(days=1))
    task_db.add_all([past, future, accepted])
    await task_db.flush()

    await _check_expired_invitations()
    await _check_expired_invitations()  # idempotent

    for row in (past, future, accepted):
        await task_db.refresh(row)
    assert (past.status, future.status, accepted.status) == ("expired", "pending", "accepted")


@pytest.mark.integration
async def test_expired_join_request_frees_the_user_to_send_a_new_one(client, task_db, db_session):
    from src.backend.tasks.requests import _check_expired_join_requests
    owner, requester = await factories.make_user(db_session), await factories.make_user(db_session)
    club = await factories.make_club(db_session, owner, club_type="private")
    old = ClubJoinRequest(club_id=club.id, user_id=requester.id, status="pending",
                          expires_at=utcnow_naive() - timedelta(minutes=1))
    db_session.add(old)
    await db_session.flush()
    club_id = club.id

    await _check_expired_join_requests()
    response = await client.post(f"{API}/join-request/", headers=factories.auth_headers(requester), json={"club_id": club_id})

    await db_session.refresh(old)
    assert old.status == "expired"
    assert response.status_code in (200, 201), response.text


# --------------------------------------------------------------------------- #
# Account erasure: successor choice
# --------------------------------------------------------------------------- #

@pytest.mark.integration
async def test_club_is_not_handed_to_a_member_who_is_leaving_or_suspended(task_db, club_setup):
    from src.backend.tasks.delete_account import _delete_user_account
    s = club_setup
    s.owner.is_deleted, s.owner.deleted_at = True, datetime.now(timezone.utc) - timedelta(days=31)
    # The moderator is in their own grace period (deleted 2 days ago); the member is active.
    s.moderator.is_deleted, s.moderator.deleted_at = True, datetime.now(timezone.utc) - timedelta(days=2)
    await task_db.flush()
    club_id, member_id = s.club.id, s.member.id

    await _delete_user_account()

    role = await task_db.scalar(select(ClubMembership.role).where(
        ClubMembership.club_id == club_id, ClubMembership.user_id == member_id))
    assert role == "club_owner"


# --------------------------------------------------------------------------- #
# Event reminders
# --------------------------------------------------------------------------- #

async def make_event(session, club, creator, *, start_at, tz="Asia/Tashkent", title="Uchrashuv"):
    event = ClubEvent(club_id=club.id, created_by_id=creator.id, title=title, start_at=start_at,
                      end_at=start_at + timedelta(hours=2), timezone=tz)
    session.add(event)
    await session.flush()
    return event


def in_three_days(hour=13, minute=0):
    day = (datetime.now(timezone.utc) + timedelta(days=3)).date()
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=timezone.utc)


@pytest.mark.integration
async def test_members_are_reminded_three_days_before_an_event(task_db, club_setup):
    from src.backend.tasks.event_reminders import _send_event_reminders
    await make_event(task_db, club_setup.club, club_setup.owner, start_at=in_three_days(hour=13))

    await _send_event_reminders()

    assert await count(task_db, Notification, Notification.user_id == club_setup.member.id,
                       Notification.category == "event_reminder") == 1


@pytest.mark.integration
async def test_event_reminder_shows_the_time_in_the_events_time_zone(task_db, club_setup):
    from src.backend.tasks.event_reminders import _send_event_reminders
    await make_event(task_db, club_setup.club, club_setup.owner, start_at=in_three_days(hour=13))  # 18:00 Tashkent

    await _send_event_reminders()

    [title] = await titles_for(task_db, club_setup.member) or [""]
    assert "18:00" in title and "+00:00" not in title


@pytest.mark.integration
async def test_no_event_reminders_for_archived_clubs(task_db, club_setup):
    from src.backend.tasks.event_reminders import _send_event_reminders
    club_setup.club.is_archived = True
    await make_event(task_db, club_setup.club, club_setup.owner, start_at=in_three_days(hour=0))  # midnight UTC

    await _send_event_reminders()

    assert await count(task_db, Notification, Notification.category == "event_reminder") == 0


@pytest.mark.integration
async def test_deleted_and_suspended_members_get_no_reminders(task_db, club_setup):
    from src.backend.tasks.event_reminders import _send_event_reminders
    club_setup.member.is_deleted, club_setup.member.deleted_at = True, datetime.now(timezone.utc)
    club_setup.moderator.is_active = False
    await make_event(task_db, club_setup.club, club_setup.owner, start_at=in_three_days(hour=0))  # midnight UTC matches today

    await _send_event_reminders()

    assert await count(task_db, Notification, Notification.category == "event_reminder") == 1  # the owner only


@pytest.mark.integration
async def test_personal_reminder_is_sent_once_when_due(task_db, club_setup):
    from src.backend.tasks.event_reminders import _send_personal_event_reminders
    soon = await make_event(task_db, club_setup.club, club_setup.owner, start_at=datetime.now(timezone.utc) + timedelta(minutes=20))
    later = await make_event(task_db, club_setup.club, club_setup.owner, start_at=datetime.now(timezone.utc) + timedelta(hours=5),
                             title="Keyinroq")
    past = await make_event(task_db, club_setup.club, club_setup.owner, start_at=datetime.now(timezone.utc) - timedelta(minutes=5),
                            title="O'tib ketgan")
    member = club_setup.member
    task_db.add_all([EventReminder(event_id=e.id, user_id=member.id, minutes_before=30) for e in (soon, later, past)])
    await task_db.flush()

    await _send_personal_event_reminders()
    await _send_personal_event_reminders()

    assert await titles_for(task_db, member) == ["«Uchrashuv» 30 daqiqadan keyin boshlanadi"]


# --------------------------------------------------------------------------- #
# Milestone notices
# --------------------------------------------------------------------------- #

async def reading_with_stages(session, setup, *, status="active"):
    work = await factories.make_work(session)
    reading = await factories.make_reading_session(session, setup.club, work, setup.owner, status=status)
    today = date.today()
    first = await factories.make_milestone(session, reading, order_index=0, target_date=today - timedelta(days=1))
    second = await factories.make_milestone(session, reading, order_index=1, target_date=today + timedelta(days=1))
    third = await factories.make_milestone(session, reading, order_index=2, target_date=today + timedelta(days=8))
    return reading, first, second, third


@pytest.mark.integration
async def test_new_stage_and_stage_ending_tomorrow_notices(task_db, club_setup):
    from src.backend.tasks.milestones import _send_milestone_notifications
    reading, first, second, _ = await reading_with_stages(task_db, club_setup)
    # The moderator already reached stage 2; the member is still on stage 1.
    task_db.add_all([
        MilestoneProgress(session_id=reading.id, milestone_id=second.id, user_id=club_setup.moderator.id),
        MilestoneProgress(session_id=reading.id, milestone_id=first.id, user_id=club_setup.member.id),
    ])
    await task_db.flush()

    await _send_milestone_notifications()

    member_titles = await titles_for(task_db, club_setup.member)
    moderator_titles = await titles_for(task_db, club_setup.moderator)
    assert any(t.startswith("Yangi bosqich boshlandi: Stage 2") for t in member_titles)
    assert any("ertaga tugaydi" in t for t in member_titles)
    assert not any("ertaga tugaydi" in t for t in moderator_titles)


@pytest.mark.integration
async def test_no_milestone_notices_for_completed_readings(task_db, club_setup):
    from src.backend.tasks.milestones import _send_milestone_notifications
    await reading_with_stages(task_db, club_setup, status="completed")

    await _send_milestone_notifications()

    assert await count(task_db, Notification) == 0


@pytest.mark.integration
async def test_milestone_notices_are_not_repeated_when_the_task_runs_again(task_db, club_setup):
    # task_acks_late: a worker restart redelivers the day's task, so it must not notify twice.
    from src.backend.tasks.milestones import _send_milestone_notifications
    await reading_with_stages(task_db, club_setup)

    await _send_milestone_notifications()
    first_run = await count(task_db, Notification)
    await _send_milestone_notifications()

    assert first_run > 0
    assert await count(task_db, Notification) == first_run


# --------------------------------------------------------------------------- #
# Digests
# --------------------------------------------------------------------------- #

# 08:10 in Tashkent: the default digest hour.
DIGEST_HOUR = datetime(2026, 11, 23, 3, 10, tzinfo=timezone.utc)  # a Monday


async def digest_preference(session, user, *, category="general", club=None, frequency="daily", **fields):
    preference = NotificationPreference(user_id=user.id, category=category, club_id=club.id if club else None,
                                        in_app_enabled=True, email_enabled=fields.pop("email_enabled", True),
                                        push_enabled=False, digest_frequency=frequency, **fields)
    session.add(preference)
    await session.flush()
    return preference


async def old_notification(session, user, title, *, category="general", club=None, hours_ago=2):
    session.add(Notification(user_id=user.id, category=category, club_id=club.id if club else None, title=title,
                             created_at=DIGEST_HOUR - timedelta(hours=hours_ago)))
    await session.flush()


@pytest.mark.integration
async def test_daily_digest_sends_recent_titles_once(task_db, user, celery_calls):
    from src.backend.tasks.digests import _send_digests
    from src.backend.notifications.schemas.notification import DigestFrequency
    await digest_preference(task_db, user)
    await old_notification(task_db, user, "Yangi post")

    with time_machine.travel(DIGEST_HOUR, tick=False):
        await _send_digests(DigestFrequency.daily)
    with time_machine.travel(DIGEST_HOUR + timedelta(minutes=50), tick=False):
        await _send_digests(DigestFrequency.daily)

    sent = celery_calls.named("send_digest_email")
    assert len(sent) == 1
    assert sent[0][0] == (user.email, ["Yangi post"])


@pytest.mark.integration
async def test_no_digest_outside_the_users_digest_hour(task_db, user, celery_calls):
    from src.backend.tasks.digests import _send_digests
    from src.backend.notifications.schemas.notification import DigestFrequency
    await digest_preference(task_db, user)
    await old_notification(task_db, user, "Yangi post")

    with time_machine.travel(DIGEST_HOUR + timedelta(hours=3), tick=False):
        await _send_digests(DigestFrequency.daily)

    assert celery_calls.named("send_digest_email") == []


@pytest.mark.integration
async def test_digest_is_one_email_per_user_not_per_category(task_db, club_setup, celery_calls):
    # FR-NTF-05: one digest consolidating club activity. The club "weekly" level saves one row per category.
    from src.backend.tasks.digests import _send_digests
    from src.backend.notifications.schemas.notification import DigestFrequency
    member, club = club_setup.member, club_setup.club
    for category in ("mention", "poll_opening", "general"):
        await digest_preference(task_db, member, category=category, club=club, frequency="weekly")
        await old_notification(task_db, member, f"{category} news", category=category, club=club)

    with time_machine.travel(DIGEST_HOUR, tick=False):
        await _send_digests(DigestFrequency.weekly)

    sent = celery_calls.named("send_digest_email")
    assert len(sent) == 1
    assert sorted(sent[0][0][1]) == ["general news", "mention news", "poll_opening news"]


@pytest.mark.integration
async def test_digest_mode_does_not_also_send_instant_emails(task_db, club_setup, celery_calls):
    # The club "weekly" level stores email_enabled=True + digest_frequency=weekly: digest only.
    from src.backend.notifications.managers.notification import NotificationManager
    member, club = club_setup.member, club_setup.club
    await digest_preference(task_db, member, category="general", club=club, frequency="weekly")

    await NotificationManager(task_db).notify(member, category="general", kind="replied", params={"user": "ali", "club": club.name}, club_id=club.id)

    assert celery_calls.named("send_notification_email") == []
    assert await count(task_db, Notification, Notification.user_id == member.id) == 1  # still in-app


@pytest.mark.integration
async def test_deleted_or_suspended_users_get_no_digest(task_db, celery_calls):
    from src.backend.tasks.digests import _send_digests
    from src.backend.notifications.schemas.notification import DigestFrequency
    deleted = await factories.make_user(task_db, is_deleted=True, deleted_at=datetime.now(timezone.utc))
    suspended = await factories.make_user(task_db, is_active=False)
    for u in (deleted, suspended):
        await digest_preference(task_db, u)
        await old_notification(task_db, u, "Yangi post")

    with time_machine.travel(DIGEST_HOUR, tick=False):
        await _send_digests(DigestFrequency.daily)

    assert celery_calls.named("send_digest_email") == []


@pytest.mark.integration
async def test_muted_preference_gets_no_digest(task_db, user, celery_calls):
    from src.backend.tasks.digests import _send_digests
    from src.backend.notifications.schemas.notification import DigestFrequency
    await digest_preference(task_db, user, is_muted=True)
    await old_notification(task_db, user, "Yangi post")

    with time_machine.travel(DIGEST_HOUR, tick=False):
        await _send_digests(DigestFrequency.daily)

    assert celery_calls.named("send_digest_email") == []


# --------------------------------------------------------------------------- #
# Email and push delivery
# --------------------------------------------------------------------------- #

@pytest.mark.integration
async def test_notification_email_escapes_user_text(sent_emails):
    from src.backend.notifications.services.email import _send_notification_email

    await _send_notification_email("a@example.com", "<b>hi</b>", '<img src=x onerror="alert(1)">')

    html = sent_emails.call_args.args[2]
    assert "<img" not in html and "&lt;img" in html


@pytest.mark.integration
async def test_digest_email_escapes_titles(sent_emails):
    from src.backend.notifications.services.email import _send_digest_email

    await _send_digest_email("a@example.com", ['<a href="https://evil.example">Click</a> joined'])

    html = sent_emails.call_args.args[2]
    assert "<a href" not in html


@pytest.mark.unit
@pytest.mark.parametrize("task_path", [
    "src.backend.notifications.services.email.send_notification_email",
    "src.backend.notifications.services.email.send_digest_email",
    "src.backend.notifications.services.push.send_notification_push",
])
def test_delivery_tasks_retry_transient_failures(task_path):
    import importlib
    module, name = task_path.rsplit(".", 1)
    task = getattr(importlib.import_module(module), name)

    assert getattr(task, "autoretry_for", ()), f"{name} drops the message on a temporary SMTP/push failure"


@pytest.mark.integration
async def test_gone_push_subscription_is_removed(task_db, user):
    from src.backend.notifications.services.push import _remove_stale_subscription
    task_db.add(PushSubscription(user_id=user.id, endpoint="https://push.example/gone", p256dh="k", auth="a"))
    await task_db.flush()

    await _remove_stale_subscription("https://push.example/gone")

    assert await count(task_db, PushSubscription) == 0


@pytest.mark.unit
def test_push_task_removes_subscription_on_410(mocker):
    from pywebpush import WebPushException
    from src.backend.notifications.services import push
    response = MagicMock(status_code=410)
    mocker.patch.object(push, "webpush", side_effect=WebPushException("gone", response=response))
    remove = mocker.patch.object(push, "_remove_stale_subscription", new=MagicMock(return_value=None))
    mocker.patch.object(push.asyncio, "run")

    push.send_notification_push("https://push.example/gone", "k", "a", "Title", None)

    push.asyncio.run.assert_called_once()
    remove.assert_called_once_with("https://push.example/gone")


# --------------------------------------------------------------------------- #
# Regression checks for the fixes
# --------------------------------------------------------------------------- #

@pytest.mark.unit
def test_result_backend_comes_from_settings():
    from src.backend.core.settings import settings

    assert celery_app.conf.result_backend == settings.CELERY_RESULT_BACKEND


@pytest.mark.integration
async def test_club_event_reminder_is_sent_once(task_db, club_setup):
    from src.backend.tasks.event_reminders import _send_event_reminders
    await make_event(task_db, club_setup.club, club_setup.owner, start_at=in_three_days(hour=13))

    await _send_event_reminders()
    await _send_event_reminders()

    assert await count(task_db, Notification, Notification.user_id == club_setup.member.id) == 1


@pytest.mark.integration
async def test_three_days_is_counted_in_the_events_local_calendar(task_db, club_setup):
    from src.backend.tasks.event_reminders import _send_event_reminders
    # Now: Fri 20 Nov 10:00 in Tashkent. "In 3 days" = Mon 23 Nov, Tashkent calendar.
    now = datetime(2026, 11, 20, 5, 0, tzinfo=timezone.utc)
    await make_event(task_db, club_setup.club, club_setup.owner, title="Dushanba",
                     start_at=datetime(2026, 11, 22, 21, 0, tzinfo=timezone.utc))  # Mon 02:00 Tashkent
    await make_event(task_db, club_setup.club, club_setup.owner, title="Seshanba",
                     start_at=datetime(2026, 11, 23, 20, 30, tzinfo=timezone.utc))  # Tue 01:30 Tashkent

    with time_machine.travel(now, tick=False):
        await _send_event_reminders()

    [title] = await titles_for(task_db, club_setup.member)
    assert "«Dushanba», boshlanishi 2026-11-23 02:00" in title


@pytest.mark.integration
async def test_milestone_dates_follow_the_tashkent_calendar(task_db, club_setup):
    from src.backend.tasks.milestones import _send_milestone_notifications
    work = await factories.make_work(task_db)
    reading = await factories.make_reading_session(task_db, club_setup.club, work, club_setup.owner)
    # 20:30 UTC on 20 Nov is already 21 Nov in Tashkent, so "ends tomorrow" means 22 Nov.
    await factories.make_milestone(task_db, reading, order_index=0, target_date=date(2026, 11, 22))

    with time_machine.travel(datetime(2026, 11, 20, 20, 30, tzinfo=timezone.utc), tick=False):
        await _send_milestone_notifications()

    assert any("ertaga tugaydi" in t for t in await titles_for(task_db, club_setup.member))


@pytest.mark.unit
@pytest.mark.parametrize("status, outcome", [(503, "retry"), (429, "retry"), (400, "drop")])
def test_push_retries_temporary_errors_and_drops_permanent_ones(mocker, status, outcome):
    from pywebpush import WebPushException
    from src.backend.core.task import TransientDeliveryError
    from src.backend.notifications.services import push
    mocker.patch.object(push, "webpush", side_effect=WebPushException("err", response=MagicMock(status_code=status)))

    if outcome == "retry":
        with pytest.raises(TransientDeliveryError):
            push.send_notification_push.run("https://push.example/x", "k", "a", "T", None)
    else:
        push.send_notification_push.run("https://push.example/x", "k", "a", "T", None)  # logged, not raised


@pytest.mark.unit
def test_push_service_unreachable_is_retried(mocker):
    from requests import ConnectionError as RequestsConnectionError
    from src.backend.core.task import TransientDeliveryError
    from src.backend.notifications.services import push
    mocker.patch.object(push, "webpush", side_effect=RequestsConnectionError("down"))

    with pytest.raises(TransientDeliveryError):
        push.send_notification_push.run("https://push.example/x", "k", "a", "T", None)
