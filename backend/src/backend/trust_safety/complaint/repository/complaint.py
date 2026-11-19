from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import select, and_, or_
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.schemas import PageRequest
from src.backend.clubs.thread.models.thread import Thread, Post
from src.backend.core.pagination import paginate
from src.backend.trust_safety.complaint.filters.complaint import ComplaintFilter
from src.backend.trust_safety.complaint.models.complaint import Complaint
from src.backend.trust_safety.complaint.schemas.complaint import ComplaintObjectType
from src.backend.core.locks import lock_row


@dataclass
class ComplaintRepository:
    """Data-access layer for complaint persistence and queries."""

    session: AsyncSession

    async def create_complaint(
            self,
            reporter_id: int,
            object_type: str,
            object_id: int,
            category: str,
            comment: str,
    ) -> Complaint:
        """Inserts a new pending complaint.

        Args:
            reporter_id: ID of the user filing the complaint.
            object_type: Type of entity being reported.
            object_id: ID of the entity being reported.
            category: Reason for the complaint.
            comment: Free-text details from the reporter.

        Returns:
            Newly created Complaint instance.
        """
        result = Complaint(
            reporter_id=reporter_id,
            object_type=object_type,
            object_id=object_id,
            category=category,
            comment=comment,
            resolved_by_id=None,
            resolved_at=None,
        )
        self.session.add(result)
        await self.session.flush()
        return result

    async def update_complaint_status(
            self,
            complaint: Complaint,
            status: str
    ) -> None:
        """Sets a complaint's status.

        Args:
            complaint: Complaint instance to update.
            status: New status value.
        """
        complaint.status = status
        self.session.add(complaint)
        await self.session.flush()

    async def resolve_complaint(
            self,
            user_id: int,
            complaint: Complaint,
    ) -> None:
        """Stamps a complaint with the resolving moderator and resolution time.

        Args:
            user_id: ID of the moderator resolving the complaint.
            complaint: Complaint instance to update.
        """
        complaint.resolved_by_id = user_id
        complaint.resolved_at = datetime.now()
        self.session.add(complaint)
        await self.session.flush()

    async def update_escalated(
            self,
            complaint: Complaint,
            is_escalated: bool,
    ) -> None:
        """Sets a complaint's escalation flag.

        Args:
            complaint: Complaint instance to update.
            is_escalated: New escalation state.
        """
        complaint.is_escalated = is_escalated
        self.session.add(complaint)
        await self.session.flush()

    @staticmethod
    def _club_condition(club_id: int):
        """Builds the condition "about the club itself or about a post in its threads".

        Args:
            club_id: ID of the club.

        Returns:
            SQLAlchemy condition on Complaint.
        """
        club_post_ids = (
            select(Post.id)
            .join(Thread, Thread.id == Post.thread_id)
            .where(Thread.club_id == club_id)
        )
        return or_(
            and_(Complaint.object_type == ComplaintObjectType.club, Complaint.object_id == club_id),
            and_(Complaint.object_type == ComplaintObjectType.post, Complaint.object_id.in_(club_post_ids)),
        )

    async def get_club_complaints(
            self,
            club_id: int,
    ) -> list[Complaint]:
        """Lists complaints filed against a club or against posts within that club.

        Args:
            club_id: ID of the club to fetch complaints for.

        Returns:
            List of matching Complaint instances.
        """
        stmt = select(Complaint).where(self._club_condition(club_id))
        result = await self.session.execute(stmt)
        return result.scalars().all()

    async def get_complaints(
            self,
            filters: ComplaintFilter,
            page_request: PageRequest,
            club_id: int | None = None,
    ) -> tuple[list[Complaint], int]:
        """Returns one page of complaints, optionally filtered and sorted.

        `q` matches the complaint or reported object ID, the reporter's comment, or the
        reporter's username.

        Args:
            filters: ComplaintFilter to apply, or None for no filtering.
            page_request: Page number and size.
            club_id: Only complaints about this club or posts in its threads, or None for all.

        Returns:
            Tuple of (complaints on the page, total number of matching complaints).
        """
        stmt = select(Complaint)
        if club_id is not None:
            stmt = stmt.where(self._club_condition(club_id))
        if filters and filters.q:
            term = filters.q.strip().lstrip("@")
            conditions = [Complaint.comment.ilike(f"%{term}%"), Complaint.reporter_username.ilike(f"%{term}%")]
            if term.isdigit():
                conditions += [Complaint.id == int(term), Complaint.object_id == int(term)]
            stmt = stmt.where(or_(*conditions))
            filters.q = None
        if filters:
            stmt = filters.filter(stmt)
            stmt = filters.sort(stmt)
        return await paginate(self.session, stmt, page_request)

    async def get_complaint_by_id(
            self,
            complaint_id: int
    ) -> Complaint | None:
        """Fetches a single complaint by ID.

        Args:
            complaint_id: ID of the complaint to fetch.

        Returns:
            Matching Complaint instance, or None if not found.
        """
        stmt = select(Complaint).where(Complaint.id == complaint_id)
        result = await self.session.execute(stmt)
        complaint = result.scalar_one_or_none()
        return complaint

    async def lock(
            self,
            complaint: Complaint,
    ) -> None:
        """Locks the complaint row until the request commits and reloads it, so a concurrent request
        deciding on the same complaint waits and then sees the outcome.

        Args:
            complaint: Complaint instance to lock.
        """
        await lock_row(self.session, complaint)
