"""Invite links (FR-CLB-04) and bans (FR-CLB-06)."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import func, select

from src.backend.clubs.club_membership.models.membership import ClubBlocked, ClubInviteLink, ClubJoinRequest
from tests import factories
from tests.clubs.membership.conftest import (
    API,
    club_url,
    make_block,
    make_invitation,
    make_join_request,
    make_link,
    membership_of,
)

pytestmark = pytest.mark.integration


# --------------------------------------------------------------------------- #
# Creating / listing / revoking links
# --------------------------------------------------------------------------- #

@pytest.mark.parametrize("actor_name", ["owner", "moderator", "member"])
async def test_create_link_by_allowed_roles(client, club_setup, actor_name):
    response = await client.post(club_url(club_setup.club.id, "/invite-link/"), json={"max_uses": 5},
                                 headers=factories.auth_headers(getattr(club_setup, actor_name)))

    assert response.status_code == 201, response.text
    assert response.json()["status"] == "active" and response.json()["max_uses"] == 5


async def test_create_link_defaults_to_14_day_expiry(client, club_setup):
    # FR-CLB-04: "revocable expiring links (default 14 days)".
    response = await client.post(club_url(club_setup.club.id, "/invite-link/"), json={},
                                 headers=factories.auth_headers(club_setup.owner))

    expires_at = response.json()["expires_at"]
    assert expires_at is not None
    assert datetime.fromisoformat(expires_at).replace(tzinfo=None) - datetime.now() == pytest.approx(
        timedelta(days=14), abs=timedelta(minutes=1))


async def test_create_link_with_explicit_null_never_expires(client, club_setup):
    response = await client.post(club_url(club_setup.club.id, "/invite-link/"), json={"expires_in_days": None},
                                 headers=factories.auth_headers(club_setup.owner))

    assert response.status_code == 201
    assert response.json()["expires_at"] is None


async def test_member_cannot_create_link_when_club_disallows(client, db_session, club_setup):
    club_setup.club.members_can_invite = False
    await db_session.flush()

    response = await client.post(club_url(club_setup.club.id, "/invite-link/"), json={},
                                 headers=factories.auth_headers(club_setup.member))

    assert response.status_code == 403


async def test_outsider_cannot_create_or_list_links(client, club_setup):
    headers = factories.auth_headers(club_setup.outsider)

    created = await client.post(club_url(club_setup.club.id, "/invite-link/"), json={}, headers=headers)
    listed = await client.get(club_url(club_setup.club.id, "/invite-link/"), headers=headers)

    assert created.status_code == listed.status_code == 403


@pytest.mark.parametrize("field, value", [("max_uses", 0), ("max_uses", 1001), ("expires_in_days", 0),
                                          ("expires_in_days", 366)])
async def test_create_link_out_of_range_values_422(client, club_setup, field, value):
    response = await client.post(club_url(club_setup.club.id, "/invite-link/"), json={field: value},
                                 headers=factories.auth_headers(club_setup.owner))

    assert response.status_code == 422


@pytest.mark.parametrize("actor_name", ["owner", "moderator"])
async def test_staff_revokes_any_link(client, db_session, club_setup, actor_name):
    link = await make_link(db_session, club_setup.club, club_setup.member)

    response = await client.delete(club_url(club_setup.club.id, f"/invite-link/{link.id}"),
                                   headers=factories.auth_headers(getattr(club_setup, actor_name)))

    assert response.status_code == 204
    await db_session.refresh(link)
    assert link.revoked_at is not None


async def test_member_revokes_own_link_but_not_others(client, db_session, club_setup):
    own = await make_link(db_session, club_setup.club, club_setup.member)
    others = await make_link(db_session, club_setup.club, club_setup.moderator)
    headers = factories.auth_headers(club_setup.member)

    own_response = await client.delete(club_url(club_setup.club.id, f"/invite-link/{own.id}"), headers=headers)
    other_response = await client.delete(club_url(club_setup.club.id, f"/invite-link/{others.id}"), headers=headers)

    assert own_response.status_code == 204
    assert other_response.status_code == 403
    await db_session.refresh(others)
    assert others.revoked_at is None


async def test_revoke_link_through_other_club_returns_404(client, db_session, club_setup, user):
    other_club = await factories.make_club(db_session, user)
    link = await make_link(db_session, club_setup.club, club_setup.owner)

    response = await client.delete(club_url(other_club.id, f"/invite-link/{link.id}"), headers=factories.auth_headers(user))

    assert response.status_code == 404
    await db_session.refresh(link)
    assert link.revoked_at is None


# --------------------------------------------------------------------------- #
# Landing + using a link
# --------------------------------------------------------------------------- #

async def test_landing_is_public_and_shows_preview_only(client, db_session, secret_setup):
    link = await make_link(db_session, secret_setup.club, secret_setup.owner)

    response = await client.get(f"{API}/invite-link/{link.code}")

    assert response.status_code == 200
    body = response.json()
    assert body["club"]["id"] == secret_setup.club.id
    assert body["link"]["status"] == "active"


async def test_landing_of_archived_club_returns_404(client, db_session, club_setup):
    link = await make_link(db_session, club_setup.club, club_setup.owner)
    club_setup.club.is_archived = True
    await db_session.flush()

    assert (await client.get(f"{API}/invite-link/{link.code}")).status_code == 404


async def test_unknown_code_returns_404(client):
    assert (await client.get(f"{API}/invite-link/nope")).status_code == 404


@pytest.mark.parametrize("club_type", ["public", "secret"])
async def test_use_link_of_public_or_secret_club_joins_directly(client, db_session, club_type):
    setup = await factories.make_club_setup(db_session, club_type=club_type)
    link = await make_link(db_session, setup.club, setup.owner)

    response = await client.post(f"{API}/invite-link/{link.code}/use", json={},
                                 headers=factories.auth_headers(setup.outsider))

    assert response.status_code in (200, 201), response.text
    assert response.json()["result"] == "member"
    assert await membership_of(db_session, setup.club.id, setup.outsider.id) is not None
    await db_session.refresh(link)
    assert link.uses == 1


async def test_use_link_of_private_club_creates_join_request_with_answer(client, db_session, private_setup):
    link = await make_link(db_session, private_setup.club, private_setup.owner)

    response = await client.post(f"{API}/invite-link/{link.code}/use", json={"answer": "Hi!"},
                                 headers=factories.auth_headers(private_setup.outsider))

    assert response.json()["result"] == "pending"
    assert await membership_of(db_session, private_setup.club.id, private_setup.outsider.id) is None
    request = await db_session.scalar(select(ClubJoinRequest).where(ClubJoinRequest.user_id == private_setup.outsider.id))
    assert request.answer == "Hi!" and request.status == "pending"


@pytest.mark.parametrize("link_kwargs", [
    {"revoked": True},
    {"expires_in": timedelta(seconds=-1)},
    {"max_uses": 2, "uses": 2},
])
async def test_use_unavailable_link_returns_409(client, db_session, club_setup, link_kwargs):
    link = await make_link(db_session, club_setup.club, club_setup.owner, **link_kwargs)

    response = await client.post(f"{API}/invite-link/{link.code}/use", json={},
                                 headers=factories.auth_headers(club_setup.outsider))

    assert response.status_code == 409
    assert await membership_of(db_session, club_setup.club.id, club_setup.outsider.id) is None


async def test_use_link_when_banned_returns_409_and_does_not_count(client, db_session, club_setup):
    link = await make_link(db_session, club_setup.club, club_setup.owner, max_uses=1)
    await make_block(db_session, club_setup.club, club_setup.outsider)

    response = await client.post(f"{API}/invite-link/{link.code}/use", json={},
                                 headers=factories.auth_headers(club_setup.outsider))

    assert response.status_code == 409
    await db_session.refresh(link)
    assert link.uses == 0


async def test_use_link_without_auth_returns_401(client, db_session, club_setup):
    link = await make_link(db_session, club_setup.club, club_setup.owner)

    assert (await client.post(f"{API}/invite-link/{link.code}/use", json={})).status_code == 401


# --------------------------------------------------------------------------- #
# Bans (FR-CLB-06: owner and moderators; ban blocks rejoining via any path)
# --------------------------------------------------------------------------- #

async def _ban(client, club_id, actor, target):
    return await client.post(club_url(club_id, "/block/"), json={"user_id": target.id},
                             headers=factories.auth_headers(actor))


async def test_owner_bans_member_removes_membership(client, db_session, club_setup):
    response = await _ban(client, club_setup.club.id, club_setup.owner, club_setup.member)

    assert response.status_code == 201
    assert await membership_of(db_session, club_setup.club.id, club_setup.member.id) is None
    assert await db_session.scalar(select(func.count()).select_from(ClubBlocked).where(
        ClubBlocked.user_id == club_setup.member.id)) == 1


async def test_moderator_bans_plain_member(client, db_session, club_setup):
    response = await _ban(client, club_setup.club.id, club_setup.moderator, club_setup.member)

    assert response.status_code == 201
    assert await membership_of(db_session, club_setup.club.id, club_setup.member.id) is None


async def test_moderator_bans_non_member_preemptively(client, db_session, club_setup):
    response = await _ban(client, club_setup.club.id, club_setup.moderator, club_setup.outsider)

    assert response.status_code == 201


async def test_moderator_cannot_ban_moderator_and_nobody_bans_owner(client, db_session, club_setup):
    other_mod = await factories.make_user(db_session)
    await factories.add_member(db_session, club_setup.club, other_mod, role="club_moderator")

    mod_vs_mod = await _ban(client, club_setup.club.id, club_setup.moderator, other_mod)
    owner_ban = await _ban(client, club_setup.club.id, club_setup.owner, club_setup.owner)

    assert mod_vs_mod.status_code in (403, 409)
    assert owner_ban.status_code == 409
    assert await membership_of(db_session, club_setup.club.id, other_mod.id) is not None


async def test_member_cannot_ban(client, db_session, club_setup):
    response = await _ban(client, club_setup.club.id, club_setup.member, club_setup.outsider)

    assert response.status_code == 403


async def test_ban_twice_returns_409(client, db_session, club_setup):
    await make_block(db_session, club_setup.club, club_setup.outsider)

    response = await _ban(client, club_setup.club.id, club_setup.owner, club_setup.outsider)

    assert response.status_code == 409


async def test_banned_user_pending_invitations_and_requests_stop_working(client, db_session, private_setup):
    invitation = await make_invitation(db_session, private_setup.club, private_setup.owner, private_setup.outsider)
    await _ban(client, private_setup.club.id, private_setup.owner, private_setup.outsider)

    response = await client.put(f"{API}/invitation/{invitation.id}/accept",
                                headers=factories.auth_headers(private_setup.outsider))

    assert response.status_code == 409
    assert await membership_of(db_session, private_setup.club.id, private_setup.outsider.id) is None


@pytest.mark.parametrize("viewer_name", ["owner", "moderator"])
async def test_ban_list_visible_to_owner_and_moderators(client, db_session, club_setup, user, viewer_name):
    await make_block(db_session, club_setup.club, user)

    response = await client.get(club_url(club_setup.club.id, "/block/"),
                                headers=factories.auth_headers(getattr(club_setup, viewer_name)))

    assert response.status_code == 200
    assert [b["user_id"] for b in response.json()] == [user.id]


@pytest.mark.parametrize("viewer_name", ["member", "outsider"])
async def test_ban_list_hidden_from_members_and_outsiders(client, db_session, club_setup, user, viewer_name):
    await make_block(db_session, club_setup.club, user)

    response = await client.get(club_url(club_setup.club.id, "/block/"),
                                headers=factories.auth_headers(getattr(club_setup, viewer_name)))

    assert response.status_code in (403, 404)


async def test_moderator_unbans(client, db_session, club_setup, user):
    block = await make_block(db_session, club_setup.club, user)

    response = await client.delete(club_url(club_setup.club.id, "/block/"), params={"block_id": block.id},
                                   headers=factories.auth_headers(club_setup.moderator))

    assert response.status_code == 204
    assert await db_session.scalar(select(func.count()).select_from(ClubBlocked)) == 0


async def test_member_cannot_unban(client, db_session, club_setup, user):
    block = await make_block(db_session, club_setup.club, user)

    response = await client.delete(club_url(club_setup.club.id, "/block/"), params={"block_id": block.id},
                                   headers=factories.auth_headers(club_setup.member))

    assert response.status_code == 403


async def test_moderator_cannot_unban_in_another_club(client, db_session, club_setup, user):
    other = await factories.make_club_setup(db_session)
    foreign_block = await make_block(db_session, other.club, user)

    response = await client.delete(club_url(club_setup.club.id, "/block/"), params={"block_id": foreign_block.id},
                                   headers=factories.auth_headers(club_setup.moderator))

    assert response.status_code in (403, 404)
    assert await db_session.scalar(select(func.count()).select_from(ClubBlocked).where(
        ClubBlocked.id == foreign_block.id)) == 1


async def test_banned_user_cannot_rejoin_via_invite_link(client, db_session, club_setup):
    link = await make_link(db_session, club_setup.club, club_setup.owner)
    await _ban(client, club_setup.club.id, club_setup.moderator, club_setup.member)

    response = await client.post(f"{API}/invite-link/{link.code}/use", json={},
                                 headers=factories.auth_headers(club_setup.member))

    assert response.status_code == 409
    assert await membership_of(db_session, club_setup.club.id, club_setup.member.id) is None


async def test_staff_with_club_access_sees_ban_list(client, db_session, club_setup, admin, user):
    await make_block(db_session, club_setup.club, user)

    response = await client.get(club_url(club_setup.club.id, "/block/"), headers=factories.auth_headers(admin))

    assert response.status_code == 200


async def test_failed_join_does_not_use_up_a_one_use_link(client, db_session, club_setup):
    # The use is claimed before joining and rolled back when the join fails.
    link = await make_link(db_session, club_setup.club, club_setup.owner, max_uses=1)
    await make_block(db_session, club_setup.club, club_setup.outsider)
    newcomer = await factories.make_user(db_session)
    link_id, code = link.id, link.code

    blocked = await client.post(f"{API}/invite-link/{code}/use", headers=factories.auth_headers(club_setup.outsider), json={})
    uses_after_block = await db_session.scalar(
        select(ClubInviteLink.uses).where(ClubInviteLink.id == link_id).execution_options(populate_existing=True))
    joined = await client.post(f"{API}/invite-link/{code}/use", headers=factories.auth_headers(newcomer), json={})

    assert blocked.status_code == 409  # MemberBlockedError
    assert uses_after_block == 0
    assert joined.status_code in (200, 201), joined.text
