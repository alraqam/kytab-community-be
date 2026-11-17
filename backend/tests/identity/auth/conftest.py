import pyotp
import pytest
import pytest_asyncio

from tests import factories

API = "/api/v1/auth"


async def login(client, username, password=factories.DEFAULT_PASSWORD, **headers):
    return await client.post(
        f"{API}/login",
        data={"username": username, "password": password},
        headers=headers or None,
    )


@pytest.fixture
def do_login(client):
    async def _login(username, password=factories.DEFAULT_PASSWORD, **headers):
        return await login(client, username, password, **headers)
    return _login


@pytest_asyncio.fixture
async def logged_in(client, user):
    """Real login through the API: returns the token pair (creates a Session row)."""
    response = await login(client, user.username)
    assert response.status_code == 200, response.text
    return response.json()


@pytest_asyncio.fixture
async def user_2fa(db_session):
    secret = pyotp.random_base32()
    user = await factories.make_user(db_session, totp_secret=secret, is_2fa_enabled=True)
    return user
