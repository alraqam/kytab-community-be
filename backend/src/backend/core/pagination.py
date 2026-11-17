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
    # Always end the ordering on the primary key: without a unique tiebreaker Postgres may
    # return rows in a different order per request, so pages repeat or skip rows.
    entity = stmt.column_descriptions[0].get("entity") if stmt.column_descriptions else None
    if entity is not None and hasattr(entity, "id"):
        stmt = stmt.order_by(entity.id)
    result = await session.execute(stmt.offset(page_request.offset).limit(page_request.limit))
    return list(result.scalars().all()), total
