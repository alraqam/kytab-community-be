from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[3]
print(BASE_DIR)


class Settings(BaseSettings):
    """Application configuration loaded from environment variables and the project .env file."""

    ACCESS_EXPIRES: int
    REFRESH_EXPIRES: int
    TOKEN_ALGORITHM: str
    TOKEN_SECRET_KEY: str

    ASYNC_DATABASE_URL: str

    DATABASE_URL: str

    BACKEND_URL: str

    GOOGLE_BOOKS_API_KEY: str
    # Contact address Open Library asks API clients to send in the User-Agent; optional.
    OPEN_LIBRARY_CONTACT_EMAIL: str | None = None

    RABBITMQ_URL: str

    SMTP_HOST: str
    SMTP_PORT: str
    SMTP_USER: str
    SMTP_PASSWORD: str
    SMTP_FROM_EMAIL: str
    FRONTEND_URL: str

    CLUB_INVITE_SECRET_KEY:str

    REDIS_URL: str
    CELERY_BROKER_URL: str
    CELERY_RESULT_BACKEND: str

    S3_ENDPOINT_URL: str
    S3_PUBLIC_ENDPOINT_URL: str
    S3_ACCESS_KEY: str
    S3_SECRET_KEY: str
    S3_BUCKET_NAME: str
    S3_REGION: str

    VAPID_PUBLIC_KEY: str
    VAPID_PRIVATE_KEY: str
    VAPID_CLAIM_EMAIL: str

    GOOGLE_CLIENT_ID: str
    APPLE_CLIENT_ID: str

    # Default admin, created on API startup by scripts/create_default_admin.py when username and
    # password are set. The email defaults to <username>@kytabdavra.uz.
    DEFAULT_ADMIN_USERNAME: str | None = None
    DEFAULT_ADMIN_PASSWORD: str | None = None
    DEFAULT_ADMIN_EMAIL: str | None = None

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env"
    )

settings = Settings()
