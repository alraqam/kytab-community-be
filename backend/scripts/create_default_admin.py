"""Creates the default admin account from the environment; runs on every API start (docker-compose.yml).

Settings (backend/.env):
    DEFAULT_ADMIN_USERNAME   required, else the script does nothing
    DEFAULT_ADMIN_PASSWORD   required, else the script does nothing (same strength rules as sign-up)
    DEFAULT_ADMIN_EMAIL      optional, defaults to <username>@kytabdavra.uz

The account is created like a sign-up (profile and default shelves), already verified, with the
admin role. If the username already exists, the account is made an active, verified admin, but its
password is left alone, so a password changed in the app survives restarts.

Run by hand inside the api container:

    docker compose exec api python scripts/create_default_admin.py

Exits 0 when the admin exists afterwards or nothing is configured, 1 on a configuration or database
problem (the API still starts: docker-compose.yml does not chain on the exit code).
"""
import asyncio
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # run as a file from /app: make `src` importable

from pydantic import ValidationError  # noqa: E402
from sqlalchemy.exc import SQLAlchemyError  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

import src.backend.main  # noqa: E402,F401  (registers every model)
from src.backend.core.exceptions import BadRequest  # noqa: E402
from src.backend.core.settings import settings  # noqa: E402
from src.backend.core.storage import StorageService  # noqa: E402
from src.backend.identity.auth.schemas.auth import UserRegister  # noqa: E402
from src.backend.identity.auth.services.security import PasswordService  # noqa: E402
from src.backend.identity.profile.managers.profile import ProfileManager  # noqa: E402
from src.backend.identity.profile.schemas.profile import CreateProfile  # noqa: E402
from src.backend.identity.users.repository.user import UserRepository  # noqa: E402
from src.backend.library.shelf.managers.shelf import ShelfManager  # noqa: E402

logger = logging.getLogger("create_default_admin")

DEFAULT_EMAIL_DOMAIN = "kytabdavra.uz"
ADMIN_FULLNAME = "Administrator"


class AdminConfigError(Exception):
    """The configured default admin cannot be created (invalid values or a clash with another account)."""


async def ensure_default_admin(session: AsyncSession, username: str, password: str, email: str | None = None) -> str:
    """Creates the admin account, or makes the existing account with that username an admin.

    Args:
        session: Async SQLAlchemy session (committed here).
        username: Admin username.
        password: Admin password, used only when the account is created.
        email: Admin email; defaults to <username>@kytabdavra.uz.

    Returns:
        "created", "promoted" (existing account made an active, verified admin) or "exists".

    Raises:
        AdminConfigError: When the values fail the sign-up rules or the email belongs to another account.
    """
    try:
        data = UserRegister(
            username=username.strip(),
            email=(email or f"{username.strip().lower()}@{DEFAULT_EMAIL_DOMAIN}").strip(),
            password=password,
            fullname=ADMIN_FULLNAME,
        )
    except ValidationError as exc:
        problems = "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors())
        raise AdminConfigError(f"invalid default admin settings ({problems})") from None
    except BadRequest as exc:  # the sign-up validators raise InvalidUsernameError / WeakPasswordError
        raise AdminConfigError(f"invalid default admin settings ({exc.__class__.__name__}: {exc})") from None

    users = UserRepository(session)
    user = await users.get_user_by_username(data.username)
    if user:
        if user.role == "admin" and user.is_active and user.is_verified and not user.is_deleted:
            return "exists"
        user.role = "admin"
        user.is_active = True
        user.is_verified = True
        user.is_deleted = False
        user.deleted_at = None
        await session.commit()
        return "promoted"

    other = await users.get_user_by_email(str(data.email))
    if other:
        raise AdminConfigError(f"email {data.email} already belongs to user {other.username!r}")

    user = await users.create(
        username=data.username,
        email=str(data.email),
        hashed_password=PasswordService().hash(data.password),
        role="admin",
    )
    user.is_verified = True  # no verification email: the address may not even be a real mailbox
    await ProfileManager(session, StorageService()).create(CreateProfile(user_id=user.id, fullname=data.fullname))
    await ShelfManager(session).create_default_shelves(user)
    await session.commit()
    return "created"


async def main() -> int:
    username = (settings.DEFAULT_ADMIN_USERNAME or "").strip()
    password = settings.DEFAULT_ADMIN_PASSWORD or ""
    if not username or not password:
        logger.info("DEFAULT_ADMIN_USERNAME / DEFAULT_ADMIN_PASSWORD not set: no default admin created")
        return 0

    from src.backend.core.session import async_session
    try:
        async with async_session() as session:
            result = await ensure_default_admin(session, username, password, settings.DEFAULT_ADMIN_EMAIL)
    except AdminConfigError as exc:
        logger.error("Default admin not created: %s", exc)
        return 1
    except SQLAlchemyError as exc:
        logger.error("Default admin not created (database not ready or not migrated? run `alembic upgrade head`): %s",
                     exc.__class__.__name__)
        return 1

    messages = {
        "created": "Default admin %r created",
        "promoted": "Existing user %r made an active admin (password unchanged)",
        "exists": "Default admin %r already exists",
    }
    logger.info(messages[result], username.lower())
    return 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s [%(name)s] %(message)s")
    sys.exit(asyncio.run(main()))
