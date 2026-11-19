import asyncio
from datetime import timedelta, timezone, datetime

from jose import jwt, JWTError

from src.backend.celery_app import celery_app
from src.backend.clubs.club_membership.models.membership import ClubInvitation
from src.backend.core.email_messages import render_email
from src.backend.core.services import _send_email_sync
from src.backend.core.task import DELIVERY_RETRY
from src.backend.core.settings import settings
from src.backend.identity.auth.exceptions.auth import InvalidTokenError


def create_club_invite_token(invitation: ClubInvitation) -> str:
    """Creates a signed JWT encoding a club invitation, expiring in 14 days.

    Args:
        invitation: ClubInvitation instance to encode.

    Returns:
        Encoded JWT string.
    """
    payload = {
        "inv": str(invitation.id),
        "club_id": str(invitation.club_id),
        "type": "club_invite",
        "exp": datetime.now(timezone.utc) + timedelta(days=14),
    }
    return jwt.encode(payload, settings.CLUB_INVITE_SECRET_KEY, algorithm="HS256")

async def decode_club_invite_token(token: str) -> int:
    """Decodes and validates a club invite token, returning the invitation ID.

    Args:
        token: JWT string previously issued by create_club_invite_token.

    Returns:
        ID of the invitation encoded in the token.

    Raises:
        InvalidTokenError: When the token is expired, malformed, of the wrong type, or missing its payload.
    """
    try:
        payload = jwt.decode(token, settings.CLUB_INVITE_SECRET_KEY, algorithms=["HS256"])
    except JWTError:
        raise InvalidTokenError("Invalid or expired token")

    if payload.get("type") != "club_invite":
        raise InvalidTokenError("Invalid token")

    try:
        return int(payload["inv"])
    except (KeyError, ValueError):
        raise InvalidTokenError("Invalid token")

@celery_app.task(**DELIVERY_RETRY)
def send_club_invite_email(to_email: str, token: str) -> None:
    """Celery task that sends a club invitation email.

    Args:
        to_email: Recipient email address.
        token: Club invite JWT included in the email link.
    """
    asyncio.run(_send_club_invite_email(to_email, token))

async def _send_club_invite_email(to_email: str, token: str) -> None:
    """Builds and sends the club invitation email in a background thread.

    Args:
        to_email: Recipient email address.
        token: Club invite JWT included in the email link.
    """
    link = f"{settings.FRONTEND_URL}/club_invite?token={token}"
    subject, html = render_email("club_invite", {"link": link})
    await asyncio.to_thread(_send_email_sync, to_email, subject, html)