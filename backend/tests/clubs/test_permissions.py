"""Pure club permission helpers (no DB): plain objects stand in for loaded models."""

from types import SimpleNamespace

import pytest

from src.backend.clubs.club_membership.exceptions.membership import IsNotClubOwnerError
from src.backend.clubs.club_membership.permissions.membership import (
    bypasses_spoiler_gate,
    can_invite,
    ensure_staff_club_access,
    get_user_role_in_club,
    has_staff_club_access,
    is_club_owner,
    is_owner_or_moderator,
)
from src.backend.identity.users.exceptions.user import PermissionDeniedError

pytestmark = pytest.mark.unit

OWNER, MOD, MEMBER, OUTSIDER = 1, 2, 3, 4


def _club(members_can_invite=True, platform_manager_id=None, owner_id=OWNER):
    members = [
        SimpleNamespace(user_id=OWNER, role="club_owner"),
        SimpleNamespace(user_id=MOD, role="club_moderator"),
        SimpleNamespace(user_id=MEMBER, role="member"),
    ]
    return SimpleNamespace(
        id=10, owner_id=owner_id, members=members,
        members_can_invite=members_can_invite, platform_manager_id=platform_manager_id,
    )


def _user(user_id, role="user"):
    return SimpleNamespace(id=user_id, role=role)


@pytest.mark.parametrize(
    "user_id, expected",
    [(OWNER, "club_owner"), (MOD, "club_moderator"), (MEMBER, "member"), (OUTSIDER, None)],
)
def test_get_user_role_in_club(user_id, expected):
    assert get_user_role_in_club(_club(), user_id) == expected


@pytest.mark.parametrize("user_id", [OWNER, MOD])
def test_is_owner_or_moderator_allows_owner_and_moderator(user_id):
    assert is_owner_or_moderator(_club(), user_id) is True


@pytest.mark.parametrize("user_id", [MEMBER, OUTSIDER])
def test_is_owner_or_moderator_rejects_member_and_outsider(user_id):
    with pytest.raises(IsNotClubOwnerError):
        is_owner_or_moderator(_club(), user_id)


@pytest.mark.parametrize(
    "user_id, members_can_invite, allowed",
    [
        (OWNER, False, True),
        (MOD, False, True),
        (MEMBER, True, True),
        (MEMBER, False, False),
        (OUTSIDER, True, False),
        (OUTSIDER, False, False),
    ],
)
def test_can_invite_matrix(user_id, members_can_invite, allowed):
    club = _club(members_can_invite=members_can_invite)

    if allowed:
        assert can_invite(club, user_id) is True
    else:
        with pytest.raises(IsNotClubOwnerError):
            can_invite(club, user_id)


def test_is_club_owner_allows_only_owner_id():
    assert is_club_owner(_club(), _user(OWNER)) is True
    with pytest.raises(IsNotClubOwnerError):
        is_club_owner(_club(), _user(MOD))


@pytest.mark.parametrize(
    "role, platform_manager_id, allowed",
    [
        ("admin", None, True),
        ("admin", 999, True),
        ("moderator", OUTSIDER, True),   # assigned to this club
        ("moderator", 999, False),       # assigned to someone else
        ("moderator", None, False),      # unassigned club
        ("librarian", OUTSIDER, False),
        ("user", OUTSIDER, False),
    ],
)
def test_has_staff_club_access_matrix(role, platform_manager_id, allowed):
    club = _club(platform_manager_id=platform_manager_id)
    user = _user(OUTSIDER, role)

    assert has_staff_club_access(club, user) is allowed
    if allowed:
        ensure_staff_club_access(club, user)
    else:
        with pytest.raises(PermissionDeniedError):
            ensure_staff_club_access(club, user)


@pytest.mark.parametrize(
    "user_id, role, platform_manager_id, bypass",
    [
        (OUTSIDER, "admin", None, True),          # non-member admin moderates everything
        (MEMBER, "admin", None, False),           # admin who is reading keeps spoiler protection
        (OUTSIDER, "moderator", OUTSIDER, True),  # assigned platform moderator
        (OUTSIDER, "moderator", 999, False),
        (OUTSIDER, "user", None, False),
        (OWNER, "user", None, False),
    ],
)
def test_bypasses_spoiler_gate_matrix(user_id, role, platform_manager_id, bypass):
    club = _club(platform_manager_id=platform_manager_id)

    assert bypasses_spoiler_gate(club, _user(user_id, role)) is bypass
