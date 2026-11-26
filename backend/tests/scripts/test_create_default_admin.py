"""scripts/create_default_admin.py: the default admin from DEFAULT_ADMIN_* settings, created on API start."""

import importlib.util
from pathlib import Path

import pytest
from sqlalchemy import func, select

from src.backend.core.settings import settings
from src.backend.identity.auth.models.auth import User
from src.backend.identity.auth.services.security import PasswordService
from src.backend.identity.profile.models.profile import Profile
from src.backend.library.shelf.models.shelf import Shelf
from tests import factories

pytestmark = pytest.mark.integration

API = "/api/v1"
PASSWORD = "Kitob2026!"

_spec = importlib.util.spec_from_file_location(
    "create_default_admin", Path(__file__).resolve().parents[2] / "scripts" / "create_default_admin.py")
script = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(script)


async def user_named(db_session, username):
    return await db_session.scalar(select(User).where(User.username == username))


async def test_creates_a_verified_admin_with_profile_and_shelves(client, db_session):
    result = await script.ensure_default_admin(db_session, "Bosh_Admin", PASSWORD)

    user = await user_named(db_session, "bosh_admin")
    assert result == "created"
    assert (user.role, user.is_verified, user.is_active, user.email) == ("admin", True, True, "bosh_admin@kytabdavra.uz")
    assert await db_session.scalar(select(func.count()).select_from(Profile).where(Profile.user_id == user.id)) == 1
    assert await db_session.scalar(select(func.count()).select_from(Shelf).where(Shelf.user_id == user.id)) >= 1
    login = await client.post(f"{API}/auth/login", data={"username": "bosh_admin", "password": PASSWORD})
    assert login.status_code == 200, login.text


async def test_running_again_changes_nothing(db_session):
    await script.ensure_default_admin(db_session, "bosh_admin", PASSWORD, "boss@example.org")

    again = await script.ensure_default_admin(db_session, "bosh_admin", "Boshqa2026!", "boss@example.org")

    user = await user_named(db_session, "bosh_admin")
    assert again == "exists"
    assert PasswordService().verify(PASSWORD, user.hashed_password)  # a changed env password does not overwrite it
    assert await db_session.scalar(select(func.count()).select_from(User).where(User.username == "bosh_admin")) == 1


async def test_existing_user_is_made_admin_without_touching_the_password(db_session):
    existing = await factories.make_user(db_session, username="eski_user", role="user", is_verified=False)
    old_hash = existing.hashed_password

    result = await script.ensure_default_admin(db_session, "eski_user", PASSWORD)

    await db_session.refresh(existing)
    assert result == "promoted"
    assert (existing.role, existing.is_verified, existing.hashed_password) == ("admin", True, old_hash)


@pytest.mark.parametrize("username, password, error", [
    ("1admin", PASSWORD, "Username"),
    ("bosh_admin", "short", "WeakPassword"),
    ("ab", PASSWORD, "username"),
])
async def test_invalid_settings_are_reported(db_session, username, password, error):
    with pytest.raises(script.AdminConfigError, match=error):
        await script.ensure_default_admin(db_session, username, password)


async def test_email_of_another_account_is_reported(db_session):
    await factories.make_user(db_session, username="boshqa", email="taken@example.org")

    with pytest.raises(script.AdminConfigError, match="taken@example.org"):
        await script.ensure_default_admin(db_session, "bosh_admin", PASSWORD, "taken@example.org")


async def test_nothing_happens_without_settings(monkeypatch):
    monkeypatch.setattr(settings, "DEFAULT_ADMIN_USERNAME", None)
    monkeypatch.setattr(settings, "DEFAULT_ADMIN_PASSWORD", None)

    assert await script.main() == 0
