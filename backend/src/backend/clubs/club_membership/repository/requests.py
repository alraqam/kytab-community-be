from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select, and_, func
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.club_membership.models.membership import ClubJoinRequest
from src.backend.clubs.club_membership.schemas.membership import JoinRequestStatus


@dataclass
class ClubJoinRequestRepository:
    """Data access layer for ClubJoinRequest model operations."""

    session: AsyncSession

    async def create_request(
            self,
            club_id: int,
            user_id: int,
            answer: str | None = None,
    ) -> ClubJoinRequest:
        """Creates a new join request with a 7-day expiry.

        Args:
            club_id: ID of the club the user wants to join.
            user_id: ID of the user sending the request.
            answer: Answer to the club's join question, if any.

        Returns:
            Newly created ClubJoinRequest instance.
        """
        result = ClubJoinRequest(
            club_id=club_id,
            user_id=user_id,
            answer=answer,
            expires_at=datetime.now() + timedelta(days=7)
        )
        self.session.add(result)
        await self.session.flush()
        return result

    async def update_request_status(
            self,
            request: ClubJoinRequest,
            status: str
    ) -> None:
        """Updates the status of a join request and flushes the session.

        Args:
            request: ClubJoinRequest instance to update.
            status: New status string.
        """
        request.status = status
        self.session.add(request)
        await self.session.flush()

    async def get_request_by_id(
            self,
            request_id: int,
    ) -> ClubJoinRequest | None:
        """Fetches a join request by its ID.

        Args:
            request_id: ID of the join request.

        Returns:
            ClubJoinRequest instance if found, None otherwise.
        """
        stmt = select(ClubJoinRequest).where(ClubJoinRequest.id == request_id)
        result = await self.session.execute(stmt)
        request = result.scalar_one_or_none()
        return request

    async def get_user_pending_request(
            self,
            club_id: int,
            user_id: int,
    ) -> ClubJoinRequest | None:
        """Returns the user's pending, unexpired request to the club, if any.

        Args:
            club_id: ID of the club.
            user_id: ID of the requester.

        Returns:
            The pending ClubJoinRequest, or None.
        """
        stmt = select(ClubJoinRequest).where(
            and_(
                ClubJoinRequest.club_id == club_id,
                ClubJoinRequest.user_id == user_id,
                ClubJoinRequest.status == JoinRequestStatus.pending,
                ClubJoinRequest.expires_at >= datetime.now(),
            )
        ).limit(1)
        return await self.session.scalar(stmt)

    async def count_user_requests_since(
            self,
            club_id: int,
            user_id: int,
            since: datetime,
    ) -> int:
        """Counts the join requests (any status) the user sent to the club since a moment.

        Args:
            club_id: ID of the club.
            user_id: ID of the requester.
            since: Start of the counting window.

        Returns:
            Number of requests created after `since`.
        """
        stmt = select(func.count()).select_from(ClubJoinRequest).where(
            and_(
                ClubJoinRequest.club_id == club_id,
                ClubJoinRequest.user_id == user_id,
                ClubJoinRequest.created_at >= since,
            )
        )
        return (await self.session.execute(stmt)).scalar_one()

    async def get_club_requests(
            self,
            club_id: int
    ) -> list[ClubJoinRequest]:
        """Returns all pending, non-expired join requests for a club.

        Args:
            club_id: ID of the club.

        Returns:
            List of pending ClubJoinRequest instances.
        """
        stmt = select(ClubJoinRequest).where(
            and_(
                ClubJoinRequest.club_id == club_id,
                ClubJoinRequest.status == JoinRequestStatus.pending,
                ClubJoinRequest.expires_at >= datetime.now()
            ))
        result = await self.session.execute(stmt)
        request = result.scalars().all()
        return request

    async def get_user_requests(
            self,
            user_id: int
    ) -> list[ClubJoinRequest]:
        """Returns all pending, non-expired join requests sent by a user.

        Args:
            user_id: ID of the user.

        Returns:
            List of pending ClubJoinRequest instances.
        """
        stmt = select(ClubJoinRequest).where(
            and_(
                ClubJoinRequest.user_id == user_id,
                ClubJoinRequest.status == JoinRequestStatus.pending,
                ClubJoinRequest.expires_at >= datetime.now()
            ))
        result = await self.session.execute(stmt)
        return list(result.scalars().all())
