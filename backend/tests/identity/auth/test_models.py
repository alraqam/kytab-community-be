from datetime import datetime, timedelta, timezone

import pytest
import time_machine

from src.backend.identity.auth.models.auth import Session

pytestmark = pytest.mark.integration


async def test_session_last_active_at_defaults_to_insert_time(db_session, user):
    insert_time = datetime(2031, 1, 1, 12, 0, tzinfo=timezone.utc)

    with time_machine.travel(insert_time, tick=False):
        session_row = Session(
            user_id=user.id,
            refresh_token_hash="hash-1",
            expires_at=insert_time + timedelta(days=7),
        )
        db_session.add(session_row)
        await db_session.flush()
    await db_session.refresh(session_row)

    assert session_row.last_active_at == insert_time
