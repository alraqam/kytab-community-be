"""tasks/polls.py: automatic closing of polls past their deadline."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import func, select

from src.backend.celery_app import celery_app
from src.backend.clubs.voting.models.voting import VotingPoll
from src.backend.notifications.models.notification import Notification
from src.backend.tasks.polls import _close_expired_polls
from tests import factories

pytestmark = pytest.mark.integration


async def _poll(db_session, club, creator, *, closes_in, status="active"):
    poll = VotingPoll(club_id=club.id, created_by_id=creator.id, title="Next", status=status,
                      closes_at=datetime.now() + closes_in)
    db_session.add(poll)
    await db_session.flush()
    return poll


async def _closing_notes(db_session, user) -> int:
    return await db_session.scalar(select(func.count()).select_from(Notification).where(
        Notification.user_id == user.id, Notification.category == "poll_closing"))


async def test_expired_poll_is_closed_and_members_notified(db_session, task_db, club_setup):
    poll = await _poll(db_session, club_setup.club, club_setup.owner, closes_in=timedelta(minutes=-1))

    await _close_expired_polls()

    await db_session.refresh(poll)
    assert poll.status == "closed"
    for member in (club_setup.owner, club_setup.moderator, club_setup.member):
        assert await _closing_notes(db_session, member) == 1
    assert await _closing_notes(db_session, club_setup.outsider) == 0


async def test_poll_still_open_is_left_alone(db_session, task_db, club_setup):
    poll = await _poll(db_session, club_setup.club, club_setup.owner, closes_in=timedelta(minutes=5))

    await _close_expired_polls()

    await db_session.refresh(poll)
    assert poll.status == "active"
    assert await _closing_notes(db_session, club_setup.member) == 0


async def test_running_twice_closes_and_notifies_once(db_session, task_db, club_setup):
    await _poll(db_session, club_setup.club, club_setup.owner, closes_in=timedelta(minutes=-1))

    await _close_expired_polls()
    await _close_expired_polls()

    assert await _closing_notes(db_session, club_setup.member) == 1


async def test_already_closed_poll_is_not_announced_again(db_session, task_db, club_setup):
    await _poll(db_session, club_setup.club, club_setup.owner, closes_in=timedelta(minutes=-1), status="closed")

    await _close_expired_polls()

    assert await _closing_notes(db_session, club_setup.member) == 0


async def test_new_poll_can_be_opened_after_automatic_close(client, db_session, task_db, club_setup):
    await _poll(db_session, club_setup.club, club_setup.owner, closes_in=timedelta(minutes=-1))
    club_id = club_setup.club.id
    owner_headers = factories.auth_headers(club_setup.owner)

    await _close_expired_polls()
    response = await client.post(f"/api/v1/clubs/{club_id}/poll/", json={
        "title": "Yangi", "closes_at": (datetime.now() + timedelta(days=2)).isoformat()}, headers=owner_headers)

    assert response.status_code == 201, response.text


def test_task_is_registered_and_scheduled_every_minute():
    assert "src.backend.tasks.polls.check_expired_polls" in celery_app.tasks
    entry = celery_app.conf.beat_schedule["check-expired-polls"]
    assert entry["task"] == "src.backend.tasks.polls.check_expired_polls" and entry["schedule"] == 60.0
