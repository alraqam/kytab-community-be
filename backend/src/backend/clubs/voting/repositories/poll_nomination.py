from dataclasses import dataclass

from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.voting.models.voting import PollNomination, PollCandidate


@dataclass
class PollNominationRepository:
    """Data access layer for PollNomination model operations."""

    session: AsyncSession

    async def create_nomination(
            self,
            poll_id: int,
            work_id: int,
            nominated_by_id: int,
    ) -> PollNomination:
        """Creates and persists a new pending nomination.

        Args:
            poll_id: ID of the voting poll.
            work_id: ID of the proposed work.
            nominated_by_id: ID of the member proposing it.

        Returns:
            Newly created PollNomination instance.
        """
        result = PollNomination(
            poll_id=poll_id,
            work_id=work_id,
            nominated_by_id=nominated_by_id,
        )
        self.session.add(result)
        await self.session.flush()
        return result

    async def get_poll_nominations(
            self,
            poll_id: int,
    ) -> list[PollNomination]:
        """Returns all nominations for a poll, oldest first.

        Args:
            poll_id: ID of the voting poll.

        Returns:
            List of PollNomination instances.
        """
        stmt = select(PollNomination).where(PollNomination.poll_id == poll_id).order_by(PollNomination.created_at)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_nomination_by_id(
            self,
            nomination_id: int,
    ) -> PollNomination | None:
        """Fetches a nomination by its ID.

        Args:
            nomination_id: ID of the nomination.

        Returns:
            PollNomination instance if found, None otherwise.
        """
        stmt = select(PollNomination).where(PollNomination.id == nomination_id)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def update_nomination_status(
            self,
            nomination: PollNomination,
            status: str,
            candidate_id: int | None = None,
    ) -> None:
        """Updates a nomination's status and, when approved, links its candidate.

        Args:
            nomination: PollNomination instance to update.
            status: New status string.
            candidate_id: ID of the candidate created from the nomination, if any.
        """
        nomination.status = status
        if candidate_id is not None:
            nomination.candidate_id = candidate_id
        self.session.add(nomination)
        await self.session.flush()

    async def get_candidate_by_work(
            self,
            poll_id: int,
            work_id: int,
    ) -> PollCandidate | None:
        """Fetches the poll's candidate for a work, if the work is already on the ballot.

        Args:
            poll_id: ID of the voting poll.
            work_id: ID of the work.

        Returns:
            PollCandidate instance if found, None otherwise.
        """
        stmt = select(PollCandidate).where(
            and_(
                PollCandidate.poll_id == poll_id,
                PollCandidate.work_id == work_id,
            ))
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()
