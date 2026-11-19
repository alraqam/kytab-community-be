"""In-app and email invitations (FR-CLB-04)."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import func, select

from src.backend.clubs.club_membership.models.membership import ClubInvitation
from src.backend.clubs.club_membership.services.email import decode_club_invite_token
from src.backend.notifications.models.notification import NotificationPreference
from tests import factories
from tests.clubs.membership.conftest import (
    API,
    make_block,
    make_invitation,
    membership_of,
    notifications_for,
)

pytestmark = pytest.mark.integration

INVITE = f"{API}/invitation"


async def _send(client, actor, club, invitee, path="/"):
    return await client.post(f"{INVITE}{path}", json={"club_id": club.id, "user_id": invitee.id},
                             headers=factories.auth_headers(actor))


async def _invitation_count(db_session, club_id, user_id) -> int:
    return await db_session.scalar(select(func.count()).select_from(ClubInvitation).where(
        ClubInvitation.club_id == club_id, ClubInvitation.invited_user_id == user_id))


# --------------------------------------------------------------------------- #
# Sending
# --------------------------------------------------------------------------- #

@pytest.mark.parametrize("actor_name", ["owner", "moderator", "member"])
async def test_send_invitation_by_allowed_roles_creates_pending_and_notifies(client, db_session, club_setup, actor_name):
    response = await _send(client, getattr(club_setup, actor_name), club_setup.club, club_setup.outsider)

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["status"] == "pending" and body["invited_user_id"] == club_setup.outsider.id
    assert datetime.fromisoformat(body["expires_at"]).replace(tzinfo=None) - datetime.now() == pytest.approx(
        timedelta(days=14), abs=timedelta(minutes=1))
    assert [n.category for n in await notifications_for(db_session, club_setup.outsider.id)] == ["club_invite"]


async def test_member_cannot_invite_when_club_disallows_it(client, db_session, club_setup):
    club_setup.club.members_can_invite = False
    await db_session.flush()

    response = await _send(client, club_setup.member, club_setup.club, club_setup.outsider)

    assert response.status_code == 403
    assert await _invitation_count(db_session, club_setup.club.id, club_setup.outsider.id) == 0


async def test_outsider_cannot_invite(client, db_session, club_setup, user):
    response = await _send(client, club_setup.outsider, club_setup.club, user)

    assert response.status_code == 403


async def test_invite_existing_member_returns_409(client, club_setup):
    response = await _send(client, club_setup.owner, club_setup.club, club_setup.member)

    assert response.status_code == 409


async def test_invite_banned_user_returns_409(client, db_session, club_setup):
    await make_block(db_session, club_setup.club, club_setup.outsider)

    response = await _send(client, club_setup.owner, club_setup.club, club_setup.outsider)

    assert response.status_code == 409


async def test_second_pending_invitation_returns_409(client, db_session, club_setup):
    await _send(client, club_setup.owner, club_setup.club, club_setup.outsider)

    response = await _send(client, club_setup.moderator, club_setup.club, club_setup.outsider)

    assert response.status_code == 409
    assert await _invitation_count(db_session, club_setup.club.id, club_setup.outsider.id) == 1


async def test_invite_unknown_user_returns_404(client, club_setup):
    response = await client.post(f"{INVITE}/", json={"club_id": club_setup.club.id, "user_id": 999999},
                                 headers=factories.auth_headers(club_setup.owner))

    assert response.status_code == 404


async def test_email_invitation_queues_email_with_valid_token(client, db_session, club_setup, celery_calls):
    response = await _send(client, club_setup.owner, club_setup.club, club_setup.outsider, path="/email")

    assert response.status_code == 201, response.text
    (args, _), = celery_calls.named("send_club_invite_email")
    assert args[0] == club_setup.outsider.email
    assert await decode_club_invite_token(args[1]) == response.json()["id"]


async def test_email_invitation_when_invitee_disabled_email_returns_409(client, db_session, club_setup, celery_calls):
    db_session.add(NotificationPreference(user_id=club_setup.outsider.id, club_id=None, category="club_invite",
                                          email_enabled=False))
    await db_session.flush()

    response = await _send(client, club_setup.owner, club_setup.club, club_setup.outsider, path="/email")

    assert response.status_code == 409
    assert celery_calls.named("send_club_invite_email") == []


# --------------------------------------------------------------------------- #
# Accept / decline
# --------------------------------------------------------------------------- #

async def test_invitee_accepts_and_joins_and_inviter_is_notified(client, db_session, private_setup):
    invitation = await make_invitation(db_session, private_setup.club, private_setup.moderator, private_setup.outsider)

    response = await client.put(f"{INVITE}/{invitation.id}/accept", headers=factories.auth_headers(private_setup.outsider))

    assert response.status_code == 204
    assert (await membership_of(db_session, private_setup.club.id, private_setup.outsider.id)).role == "member"
    await db_session.refresh(invitation)
    assert invitation.status == "accepted"
    assert any(n.kind == "invite_accepted" for n in await notifications_for(db_session, private_setup.moderator.id))


@pytest.mark.parametrize("action", ["accept", "decline"])
async def test_other_user_cannot_answer_someone_elses_invitation(client, db_session, private_setup, user, action):
    invitation = await make_invitation(db_session, private_setup.club, private_setup.owner, private_setup.outsider)

    response = await client.put(f"{INVITE}/{invitation.id}/{action}", headers=factories.auth_headers(user))

    assert response.status_code in (403, 404)
    await db_session.refresh(invitation)
    assert invitation.status == "pending"
    assert await membership_of(db_session, private_setup.club.id, private_setup.outsider.id) is None


async def test_invitee_declines(client, db_session, private_setup):
    invitation = await make_invitation(db_session, private_setup.club, private_setup.owner, private_setup.outsider)

    response = await client.put(f"{INVITE}/{invitation.id}/decline", headers=factories.auth_headers(private_setup.outsider))

    assert response.status_code == 204
    await db_session.refresh(invitation)
    assert invitation.status == "declined"
    assert await membership_of(db_session, private_setup.club.id, private_setup.outsider.id) is None


@pytest.mark.parametrize("status, expires_in", [
    ("accepted", timedelta(days=1)),
    ("declined", timedelta(days=1)),
    ("expired", timedelta(days=1)),
    ("pending", timedelta(seconds=-1)),   # past expiry, not yet swept by the job
])
@pytest.mark.parametrize("action", ["accept", "decline"])
async def test_answering_unavailable_invitation_returns_400(client, db_session, private_setup, status, expires_in, action):
    invitation = await make_invitation(db_session, private_setup.club, private_setup.owner, private_setup.outsider,
                                       status=status, expires_in=expires_in)

    response = await client.put(f"{INVITE}/{invitation.id}/{action}", headers=factories.auth_headers(private_setup.outsider))

    assert response.status_code == 400
    assert await membership_of(db_session, private_setup.club.id, private_setup.outsider.id) is None


async def test_accept_after_being_banned_returns_409(client, db_session, private_setup):
    invitation = await make_invitation(db_session, private_setup.club, private_setup.owner, private_setup.outsider)
    await make_block(db_session, private_setup.club, private_setup.outsider)

    response = await client.put(f"{INVITE}/{invitation.id}/accept", headers=factories.auth_headers(private_setup.outsider))

    assert response.status_code == 409
    assert await membership_of(db_session, private_setup.club.id, private_setup.outsider.id) is None


async def test_accept_when_club_full_returns_409(client, db_session, private_setup):
    invitation = await make_invitation(db_session, private_setup.club, private_setup.owner, private_setup.outsider)
    private_setup.club.member_cap = 3
    await db_session.flush()

    response = await client.put(f"{INVITE}/{invitation.id}/accept", headers=factories.auth_headers(private_setup.outsider))

    assert response.status_code == 409


async def test_accept_unknown_invitation_returns_404(client, auth_headers):
    response = await client.put(f"{INVITE}/999999/accept", headers=auth_headers)

    assert response.status_code == 404


async def test_my_invitations_list_only_mine(client, db_session, private_setup, user):
    mine = await make_invitation(db_session, private_setup.club, private_setup.owner, private_setup.outsider)
    await make_invitation(db_session, private_setup.club, private_setup.owner, user)

    response = await client.get(f"{INVITE}/", headers=factories.auth_headers(private_setup.outsider))

    assert response.status_code == 200
    assert [i["id"] for i in response.json()] == [mine.id]


async def test_accepting_invitation_to_archived_club_rejected(client, db_session, private_setup):
    invitation = await make_invitation(db_session, private_setup.club, private_setup.owner, private_setup.outsider)
    private_setup.club.is_archived = True
    await db_session.flush()

    response = await client.put(f"{INVITE}/{invitation.id}/accept", headers=factories.auth_headers(private_setup.outsider))

    assert response.status_code == 404
    assert await membership_of(db_session, private_setup.club.id, private_setup.outsider.id) is None
