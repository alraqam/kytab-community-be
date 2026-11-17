"""RateLimiter against an in-memory Redis (fakeredis via the autouse `fake_redis` fixture)."""

import pytest

from src.backend.core.exceptions import TooManyRequests
from src.backend.core.rate_limit import (
    BASE_LOCKOUT_SECONDS,
    FAILURE_WINDOW_SECONDS,
    MAX_ATTEMPTS,
    MAX_LOCKOUT_SECONDS,
    RateLimiter,
)

pytestmark = pytest.mark.unit

IP = "10.0.0.1"


async def _fail(limiter: RateLimiter, times: int, identifier: str = IP):
    for _ in range(times):
        await limiter.record_failure(identifier)


async def test_check_below_threshold_does_not_raise():
    limiter = RateLimiter("login")
    await _fail(limiter, MAX_ATTEMPTS - 1)

    await limiter.check(IP)


async def test_failures_below_threshold_expire_after_failure_window(fake_redis):
    limiter = RateLimiter("login")
    await _fail(limiter, 1)

    assert await fake_redis.ttl(f"ratelimit:login:{IP}") == FAILURE_WINDOW_SECONDS


async def test_check_at_threshold_raises_too_many_requests():
    limiter = RateLimiter("login")
    await _fail(limiter, MAX_ATTEMPTS)

    with pytest.raises(TooManyRequests):
        await limiter.check(IP)


@pytest.mark.parametrize(
    "failures, expected_lockout",
    [
        (MAX_ATTEMPTS, BASE_LOCKOUT_SECONDS),
        (MAX_ATTEMPTS + 1, BASE_LOCKOUT_SECONDS * 2),
        (MAX_ATTEMPTS + 2, BASE_LOCKOUT_SECONDS * 4),
        (MAX_ATTEMPTS + 4, BASE_LOCKOUT_SECONDS * 16),
        (MAX_ATTEMPTS + 5, MAX_LOCKOUT_SECONDS),   # 960 capped to 900
        (MAX_ATTEMPTS + 30, MAX_LOCKOUT_SECONDS),  # no overflow on long attacks
    ],
)
async def test_lockout_doubles_per_failure_and_is_capped(fake_redis, failures, expected_lockout):
    limiter = RateLimiter("login")
    await _fail(limiter, failures)

    assert await fake_redis.ttl(f"ratelimit:login:{IP}") == expected_lockout


async def test_lockout_message_tells_seconds_left():
    limiter = RateLimiter("login")
    await _fail(limiter, MAX_ATTEMPTS)

    with pytest.raises(TooManyRequests, match=rf"{BASE_LOCKOUT_SECONDS} seconds"):
        await limiter.check(IP)


async def test_reset_clears_lockout():
    limiter = RateLimiter("login")
    await _fail(limiter, MAX_ATTEMPTS + 3)

    await limiter.reset(IP)

    await limiter.check(IP)


async def test_lockout_is_per_identifier():
    limiter = RateLimiter("login")
    await _fail(limiter, MAX_ATTEMPTS, identifier="10.0.0.1")

    await limiter.check("10.0.0.2")


async def test_lockout_is_per_scope():
    await _fail(RateLimiter("login"), MAX_ATTEMPTS)

    await RateLimiter("two_factor").check(IP)


async def test_check_after_lockout_expired_does_not_raise(fake_redis):
    limiter = RateLimiter("login")
    await _fail(limiter, MAX_ATTEMPTS)
    await fake_redis.expire(f"ratelimit:login:{IP}", 0)  # simulate the TTL running out

    await limiter.check(IP)
