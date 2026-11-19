from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import desc, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.clubs.club_membership.models.membership import ClubInviteLink


@dataclass
class ClubInviteLinkRepository:
    """Data access layer for ClubInviteLink model operations."""

    session: AsyncSession

    async def create_link(
            self,
            club_id: int,
            created_by_id: int,
            code: str,
            max_uses: int | None = None,
            expires_in_days: int | None = None,
    ) -> ClubInviteLink:
        """Creates a new invite link.

        Args:
            club_id: ID of the club the link joins.
            created_by_id: ID of the user creating the link.
            code: Unique code used in the link URL.
            max_uses: How many times the link can be used, or None for unlimited.
            expires_in_days: Days until the link expires, or None for never.

        Returns:
            Newly created ClubInviteLink instance.
        """
        result = ClubInviteLink(
            club_id=club_id,
            created_by_id=created_by_id,
            code=code,
            max_uses=max_uses,
            uses=0,
            expires_at=datetime.now() + timedelta(days=expires_in_days) if expires_in_days else None,
        )
        self.session.add(result)
        await self.session.flush()
        return result

    async def get_link_by_id(
            self,
            link_id: int
    ) -> ClubInviteLink | None:
        """Fetches an invite link by its ID.

        Args:
            link_id: ID of the invite link.

        Returns:
            ClubInviteLink instance if found, None otherwise.
        """
        stmt = select(ClubInviteLink).where(ClubInviteLink.id == link_id)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_link_by_code(
            self,
            code: str
    ) -> ClubInviteLink | None:
        """Fetches an invite link by its code.

        Args:
            code: Code of the invite link.

        Returns:
            ClubInviteLink instance if found, None otherwise.
        """
        stmt = select(ClubInviteLink).where(ClubInviteLink.code == code)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def exists_code(
            self,
            code: str
    ) -> bool:
        """Checks whether an invite link with the given code exists.

        Args:
            code: Code to check.

        Returns:
            True if the code is taken.
        """
        return await self.get_link_by_code(code) is not None

    async def get_club_links(
            self,
            club_id: int
    ) -> list[ClubInviteLink]:
        """Lists all invite links of a club, newest first.

        Args:
            club_id: ID of the club.

        Returns:
            List of ClubInviteLink instances.
        """
        stmt = select(ClubInviteLink).where(ClubInviteLink.club_id == club_id).order_by(desc(ClubInviteLink.created_at))
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def revoke_link(
            self,
            link: ClubInviteLink
    ) -> None:
        """Marks an invite link as revoked.

        Args:
            link: ClubInviteLink instance to revoke.
        """
        link.revoked_at = datetime.now()
        self.session.add(link)
        await self.session.flush()

    async def claim_use(
            self,
            link: ClubInviteLink
    ) -> bool:
        """Counts one use of the link in a single UPDATE, only while it is under max_uses.

        Concurrent uses wait on the row and re-check the limit, so a one-use link admits one
        person and no use is lost.

        Args:
            link: ClubInviteLink instance being used.

        Returns:
            True if a use was claimed, False when the link is used up.
        """
        stmt = (
            update(ClubInviteLink)
            .where(
                ClubInviteLink.id == link.id,
                or_(ClubInviteLink.max_uses.is_(None), ClubInviteLink.uses < ClubInviteLink.max_uses),
            )
            .values(uses=ClubInviteLink.uses + 1)
            .returning(ClubInviteLink.uses)
            .execution_options(synchronize_session=False)
        )
        uses = (await self.session.execute(stmt)).scalar_one_or_none()
        if uses is None:
            return False
        link.uses = uses
        return True
