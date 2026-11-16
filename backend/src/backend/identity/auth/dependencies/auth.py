from fastapi import Depends
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession


from src.backend.core.dependencies import get_db
from src.backend.core.exceptions import Unauthorized, Forbidden
from src.backend.identity.auth.managers.auth import AuthManager
from src.backend.identity.auth.managers.session import SessionManager
from src.backend.identity.auth.managers.two_factor import TwoFactorManager
from src.backend.identity.auth.models.auth import User, Session

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl="api/v1/auth/login"
)

optional_oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl="api/v1/auth/login",
    auto_error=False
)

async def get_current_user(
        token: str = Depends(oauth2_scheme),
        session: AsyncSession = Depends(get_db)
) -> User:
    """FastAPI dependency that resolves and returns the authenticated user from the Bearer token.

    Args:
        token: JWT access token extracted by OAuth2PasswordBearer.
        session: Async SQLAlchemy session injected by get_db.

    Returns:
        Authenticated User instance.

    Raises:
        InvalidTokenError: When the token is invalid or the user is not found.
    """
    manager = AuthManager(session)
    user = await manager.get_me(token)
    return user


async def get_current_user_or_none(
        token: str | None = Depends(optional_oauth2_scheme),
        session: AsyncSession = Depends(get_db)
) -> User | None:
    """FastAPI dependency that resolves the user for endpoints open to guests.

    Args:
        token: JWT access token, or None when the request has no Bearer token.
        session: Async SQLAlchemy session injected by get_db.

    Returns:
        Authenticated User instance, or None for a guest, an invalid token, or a suspended user.
    """
    if not token:
        return None
    try:
        return await AuthManager(session).get_me(token)
    except (Unauthorized, Forbidden):
        return None


async def get_auth_manager(
        session: AsyncSession = Depends(get_db)
):
    """FastAPI dependency that provides an AuthManager instance.

    Args:
        session: Async SQLAlchemy session injected by get_db.

    Returns:
        AuthManager bound to the current session.
    """
    return AuthManager(session)


async def get_session_manager(
        session: AsyncSession = Depends(get_db)
) -> SessionManager:
    """FastAPI dependency that provides a SessionManager instance.

    Args:
        session: Async SQLAlchemy session injected by get_db.

    Returns:
        SessionManager bound to the current session.
    """
    return SessionManager(session)


async def get_two_factor_manager(
        session: AsyncSession = Depends(get_db)
) -> TwoFactorManager:
    """FastAPI dependency that provides a TwoFactorManager instance.

    Args:
        session: Async SQLAlchemy session injected by get_db.

    Returns:
        TwoFactorManager bound to the current session.
    """
    return TwoFactorManager(session)


async def get_session_or_404(
        session_id: int,
        manager: SessionManager = Depends(get_session_manager)
) -> Session:
    """FastAPI dependency that resolves a Session by ID or raises a 404.

    Args:
        session_id: ID of the session to fetch.
        manager: SessionManager injected by get_session_manager.

    Returns:
        Matching Session instance.

    Raises:
        SessionNotFoundError: When no session matches the ID.
    """
    return await manager.get_session_by_id(session_id)