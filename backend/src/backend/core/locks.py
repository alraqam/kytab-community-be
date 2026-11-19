"""Row and advisory locks against races between concurrent requests.

Many rules are "check, then write" (member cap, one active reading, "only pending can be decided").
Two requests can both pass the check before either writes. Taking a lock first makes the second
request wait until the first commits, then re-read the current state and decide on that.

Locks are transaction-scoped: they are released by the request's commit or rollback.
"""

from enum import IntEnum

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession


class LockNamespace(IntEnum):
    """Namespaces for advisory locks, so keys of different kinds never collide."""

    status_shelves = 1


async def lock_row(session: AsyncSession, instance) -> None:
    """Locks the instance's row (SELECT ... FOR UPDATE) and reloads it with the committed values.

    Args:
        session: Session of the current request.
        instance: ORM instance with an `id` (its attributes are refreshed in place).
    """
    model = type(instance)
    await session.execute(
        select(model).where(model.id == instance.id).with_for_update().execution_options(populate_existing=True)
    )


async def advisory_xact_lock(session: AsyncSession, namespace: LockNamespace, key: int) -> None:
    """Takes a transaction-scoped advisory lock on (namespace, key), for rules spanning several rows.

    Args:
        session: Session of the current request.
        namespace: Kind of thing being locked.
        key: ID within that namespace (e.g. a user ID).
    """
    await session.execute(text("SELECT pg_advisory_xact_lock(:namespace, :key)"),
                          {"namespace": int(namespace), "key": int(key)})
