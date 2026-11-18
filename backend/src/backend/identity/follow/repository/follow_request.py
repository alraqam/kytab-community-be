from dataclasses import dataclass

from sqlalchemy import select, and_, desc, delete
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.identity.follow.models.follow import FollowRequest


@dataclass
class FollowRequestRepository:
    """Data-access layer for follow requests."""

    session: AsyncSession

    async def create_request(
            self,
            requester_id: int,
            target_id: int
    ) -> FollowRequest:
        """Inserts a new follow request.

        Args:
            requester_id: ID of the user asking to follow.
            target_id: ID of the user being asked.

        Returns:
            Newly created FollowRequest instance.
        """
        result = FollowRequest(requester_id=requester_id, target_id=target_id)
        self.session.add(result)
        await self.session.flush()
        return result

    async def get_request_by_id(
            self,
            request_id: int
    ) -> FollowRequest | None:
        """Fetches a follow request by its ID.

        Args:
            request_id: ID of the follow request.

        Returns:
            FollowRequest instance if found, None otherwise.
        """
        result = await self.session.execute(select(FollowRequest).where(FollowRequest.id == request_id))
        return result.scalar_one_or_none()

    async def get_request(
            self,
            requester_id: int,
            target_id: int
    ) -> FollowRequest | None:
        """Fetches the follow request between two users, if one is waiting.

        Args:
            requester_id: ID of the user asking to follow.
            target_id: ID of the user being asked.

        Returns:
            FollowRequest instance if found, None otherwise.
        """
        stmt = select(FollowRequest).where(
            and_(
                FollowRequest.requester_id == requester_id,
                FollowRequest.target_id == target_id,
            ))
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_incoming_requests(
            self,
            target_id: int
    ) -> list[FollowRequest]:
        """Lists the requests waiting for a user, newest first.

        Args:
            target_id: ID of the user being asked.

        Returns:
            List of FollowRequest instances.
        """
        stmt = select(FollowRequest).where(FollowRequest.target_id == target_id).order_by(desc(FollowRequest.created_at))
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def delete_request(
            self,
            request: FollowRequest
    ) -> None:
        """Deletes a follow request.

        Args:
            request: FollowRequest instance to delete.
        """
        await self.session.delete(request)
        await self.session.flush()

    async def delete_between(
            self,
            user_a_id: int,
            user_b_id: int,
    ) -> None:
        """Deletes follow requests between two users in both directions.

        Args:
            user_a_id: ID of one user.
            user_b_id: ID of the other user.
        """
        pair = (user_a_id, user_b_id)
        await self.session.execute(
            delete(FollowRequest).where(FollowRequest.requester_id.in_(pair), FollowRequest.target_id.in_(pair))
        )
        await self.session.flush()
