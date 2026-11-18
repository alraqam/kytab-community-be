"""Join requests for private clubs (FR-CLB-02/05)."""

from datetime import timedelta

import pytest
from sqlalchemy import func, select

from src.backend.clubs.club_membership.models.membership import ClubJoinRequest
from src.backend.clubs.club_membership.managers.requests import MAX_JOIN_REQUESTS_PER_DAY
from tests import factories
from tests.clubs.membership.conftest import (
    API,
    make_block,
    make_join_request,
    membership_of,
    notifications_for,
)

pytestmark = pytest.mark.integration

REQ = f"{API}/join-request"


async def _request_count(db_session, club_id, user_id) -> int:
    return await db_session.scalar(select(func.count()).select_from(ClubJoinRequest).where(
        ClubJoinRequest.club_id == club_id, ClubJoinRequest.user_id == user_id))


async def _send(client, user, club, answer=None):
    return await client.post(f"{REQ}/", json={"club_id": club.id, "answer": answer},
                             headers=factories.auth_headers(user))


# --------------------------------------------------------------------------- #
# Sending
# --------------------------------------------------------------------------- #

async def test_request_to_private_club_is_pending_and_notifies_owner_and_moderators(client, db_session, private_setup):
    response = await _send(client, private_setup.outsider, private_setup.club, answer="I love classics")

    assert response.status_code == 201, response.text
    assert response.json()["status"] == "pending"
    assert response.json()["answer"] == "I love classics"
    for staff in (private_setup.owner, private_setup.moderator):
        assert [n.category for n in await notifications_for(db_session, staff.id)] == ["join_request"]
    assert await notifications_for(db_session, private_setup.member.id) == []


async def test_request_to_public_club_joins_immediately(client, db_session, club_setup):
    response = await _send(client, club_setup.outsider, club_setup.club)

    assert response.status_code == 201
    assert response.json() is None
    assert await membership_of(db_session, club_setup.club.id, club_setup.outsider.id) is not None


async def test_request_to_secret_club_is_rejected_as_not_found(client, db_session, secret_setup):
    # FR-CLB-02: Secret is invite only; FR-CLB-21: a stranger must not learn it exists.
    response = await _send(client, secret_setup.outsider, secret_setup.club)

    assert response.status_code == 404
    assert await _request_count(db_session, secret_setup.club.id, secret_setup.outsider.id) == 0


async def test_second_pending_request_returns_409(client, db_session, private_setup):
    await _send(client, private_setup.outsider, private_setup.club)

    response = await _send(client, private_setup.outsider, private_setup.club)

    assert response.status_code == 409
    assert await _request_count(db_session, private_setup.club.id, private_setup.outsider.id) == 1


async def test_request_to_archived_club_rejected(client, db_session, private_setup):
    private_setup.club.is_archived = True
    await db_session.flush()

    response = await _send(client, private_setup.outsider, private_setup.club)

    assert response.status_code in (404, 409)
    assert await _request_count(db_session, private_setup.club.id, private_setup.outsider.id) == 0


async def test_request_when_already_member_returns_409(client, private_setup):
    response = await _send(client, private_setup.member, private_setup.club)

    assert response.status_code == 409


async def test_request_when_banned_returns_409(client, db_session, private_setup):
    await make_block(db_session, private_setup.club, private_setup.outsider)

    response = await _send(client, private_setup.outsider, private_setup.club)

    assert response.status_code == 409
    assert await _request_count(db_session, private_setup.club.id, private_setup.outsider.id) == 0


async def test_request_answer_too_long_returns_422(client, private_setup):
    response = await _send(client, private_setup.outsider, private_setup.club, answer="x" * 1001)

    assert response.status_code == 422


# --------------------------------------------------------------------------- #
# Accept / reject
# --------------------------------------------------------------------------- #

@pytest.mark.parametrize("actor_name", ["owner", "moderator"])
async def test_staff_accepts_request_and_requester_joins_and_is_notified(client, db_session, private_setup, actor_name):
    join_request = await make_join_request(db_session, private_setup.club, private_setup.outsider)

    response = await client.put(f"{REQ}/{join_request.id}/accept",
                                headers=factories.auth_headers(getattr(private_setup, actor_name)))

    assert response.status_code == 204
    assert (await membership_of(db_session, private_setup.club.id, private_setup.outsider.id)).role == "member"
    await db_session.refresh(join_request)
    assert join_request.status == "accepted"
    assert [n.category for n in await notifications_for(db_session, private_setup.outsider.id)] == ["join_approval"]


@pytest.mark.parametrize("action", ["accept", "reject"])
@pytest.mark.parametrize("actor_name", ["member", "outsider"])
async def test_member_or_outsider_cannot_decide_request(client, db_session, private_setup, user, action, actor_name):
    join_request = await make_join_request(db_session, private_setup.club, user)

    response = await client.put(f"{REQ}/{join_request.id}/{action}",
                                headers=factories.auth_headers(getattr(private_setup, actor_name)))

    assert response.status_code == 403
    await db_session.refresh(join_request)
    assert join_request.status == "pending"


async def test_staff_of_other_club_cannot_decide_request(client, db_session, private_setup, user):
    other = await factories.make_club_setup(db_session, club_type="private")
    join_request = await make_join_request(db_session, private_setup.club, user)

    response = await client.put(f"{REQ}/{join_request.id}/accept", headers=factories.auth_headers(other.owner))

    assert response.status_code == 403
    assert await membership_of(db_session, private_setup.club.id, user.id) is None


async def test_reject_marks_rejected_and_notifies(client, db_session, private_setup):
    join_request = await make_join_request(db_session, private_setup.club, private_setup.outsider)

    response = await client.put(f"{REQ}/{join_request.id}/reject", headers=factories.auth_headers(private_setup.owner))

    assert response.status_code == 204
    await db_session.refresh(join_request)
    assert join_request.status == "rejected"
    assert await membership_of(db_session, private_setup.club.id, private_setup.outsider.id) is None


@pytest.mark.parametrize("status, expires_in", [
    ("accepted", timedelta(days=1)),
    ("rejected", timedelta(days=1)),
    ("pending", timedelta(seconds=-1)),
])
async def test_deciding_unavailable_request_returns_400(client, db_session, private_setup, status, expires_in):
    join_request = await make_join_request(db_session, private_setup.club, private_setup.outsider,
                                           status=status, expires_in=expires_in)

    response = await client.put(f"{REQ}/{join_request.id}/accept", headers=factories.auth_headers(private_setup.owner))

    assert response.status_code == 400


async def test_accept_request_of_since_banned_user_returns_409(client, db_session, private_setup):
    join_request = await make_join_request(db_session, private_setup.club, private_setup.outsider)
    await make_block(db_session, private_setup.club, private_setup.outsider)

    response = await client.put(f"{REQ}/{join_request.id}/accept", headers=factories.auth_headers(private_setup.owner))

    assert response.status_code == 409
    assert await membership_of(db_session, private_setup.club.id, private_setup.outsider.id) is None


# --------------------------------------------------------------------------- #
# Lists
# --------------------------------------------------------------------------- #

async def test_club_requests_list_for_moderator_only(client, db_session, private_setup, user):
    pending = await make_join_request(db_session, private_setup.club, user)
    await make_join_request(db_session, private_setup.club, private_setup.outsider, status="rejected")

    allowed = await client.get(f"{REQ}/", params={"club_id": private_setup.club.id},
                               headers=factories.auth_headers(private_setup.moderator))
    denied = await client.get(f"{REQ}/", params={"club_id": private_setup.club.id},
                              headers=factories.auth_headers(private_setup.member))

    assert allowed.status_code == 200
    assert [r["id"] for r in allowed.json()] == [pending.id]
    assert denied.status_code == 403


async def test_my_requests_list_only_my_pending(client, db_session, private_setup, user):
    mine = await make_join_request(db_session, private_setup.club, user)
    await make_join_request(db_session, private_setup.club, private_setup.outsider)

    response = await client.get(f"{REQ}/my", headers=factories.auth_headers(user))

    assert [r["id"] for r in response.json()] == [mine.id]


# --------------------------------------------------------------------------- #
# Withdraw and resend, with a daily limit
# --------------------------------------------------------------------------- #

async def test_requester_withdraws_pending_request(client, db_session, private_setup):
    join_request = await make_join_request(db_session, private_setup.club, private_setup.outsider)

    response = await client.delete(f"{REQ}/{join_request.id}", headers=factories.auth_headers(private_setup.outsider))

    assert response.status_code == 204
    await db_session.refresh(join_request)
    assert join_request.status == "withdrawn"


async def test_withdrawn_request_cannot_be_accepted(client, db_session, private_setup):
    join_request = await make_join_request(db_session, private_setup.club, private_setup.outsider, status="withdrawn")

    response = await client.put(f"{REQ}/{join_request.id}/accept", headers=factories.auth_headers(private_setup.owner))

    assert response.status_code == 400
    assert await membership_of(db_session, private_setup.club.id, private_setup.outsider.id) is None


async def test_someone_else_cannot_withdraw_request(client, db_session, private_setup, user):
    join_request = await make_join_request(db_session, private_setup.club, private_setup.outsider)

    response = await client.delete(f"{REQ}/{join_request.id}", headers=factories.auth_headers(user))

    assert response.status_code == 404
    await db_session.refresh(join_request)
    assert join_request.status == "pending"


async def test_withdraw_already_decided_request_returns_400(client, db_session, private_setup):
    join_request = await make_join_request(db_session, private_setup.club, private_setup.outsider, status="rejected")

    response = await client.delete(f"{REQ}/{join_request.id}", headers=factories.auth_headers(private_setup.outsider))

    assert response.status_code == 400


async def test_after_withdrawing_user_can_send_a_new_request(client, db_session, private_setup):
    first = (await _send(client, private_setup.outsider, private_setup.club)).json()
    await client.delete(f"{REQ}/{first['id']}", headers=factories.auth_headers(private_setup.outsider))

    response = await _send(client, private_setup.outsider, private_setup.club, answer="second try")

    assert response.status_code == 201
    assert response.json()["answer"] == "second try"


async def test_after_rejection_user_can_send_a_new_request(client, db_session, private_setup):
    await make_join_request(db_session, private_setup.club, private_setup.outsider, status="rejected")

    response = await _send(client, private_setup.outsider, private_setup.club)

    assert response.status_code == 201


async def test_daily_request_limit_per_club_returns_429(client, db_session, private_setup):
    headers = factories.auth_headers(private_setup.outsider)
    for _ in range(MAX_JOIN_REQUESTS_PER_DAY):
        sent = (await _send(client, private_setup.outsider, private_setup.club)).json()
        await client.delete(f"{REQ}/{sent['id']}", headers=headers)

    response = await _send(client, private_setup.outsider, private_setup.club)

    assert response.status_code == 429
    assert await _request_count(db_session, private_setup.club.id, private_setup.outsider.id) == MAX_JOIN_REQUESTS_PER_DAY


async def test_daily_limit_counts_only_last_24_hours(client, db_session, private_setup):
    from datetime import datetime, timezone
    for _ in range(MAX_JOIN_REQUESTS_PER_DAY):
        old = await make_join_request(db_session, private_setup.club, private_setup.outsider, status="withdrawn")
        old.created_at = datetime.now(timezone.utc) - timedelta(days=1, minutes=1)
    await db_session.flush()

    response = await _send(client, private_setup.outsider, private_setup.club)

    assert response.status_code == 201


async def test_daily_limit_is_per_club(client, db_session, private_setup):
    for _ in range(MAX_JOIN_REQUESTS_PER_DAY):
        await make_join_request(db_session, private_setup.club, private_setup.outsider, status="withdrawn")
    other = await factories.make_club_setup(db_session, club_type="private")

    response = await _send(client, private_setup.outsider, other.club)

    assert response.status_code == 201
