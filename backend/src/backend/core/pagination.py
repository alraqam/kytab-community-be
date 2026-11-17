from sqlalchemy import select, func, Select
from sqlalchemy.ext.asyncio import AsyncSession

from src.backend.catalog.books.schemas import PageRequest


async def paginate(
        session: AsyncSession,
        stmt: Select,
        page_request: PageRequest,
) -> tuple[list, int]:
    """Runs a query for one page and counts all matching rows.

    Args:
        session: Async SQLAlchemy session.
        stmt: Filtered and sorted select statement.
        page_request: Page number and size.

    Returns:
        Tuple of (rows on the page, total number of matching rows).
    """
    total = (await session.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar_one()
    result = await session.execute(stmt.offset(page_request.offset).limit(page_request.limit))
    return list(result.scalars().all()), total
