from dataclasses import dataclass
import os


@dataclass(frozen=True)
class Settings:
    app_name: str
    app_env: str
    app_port: int
    database_url: str
    cors_origins: list[str]
    jwt_secret: str
    jwt_expires_minutes: int
    seed_user_email: str
    seed_user_password: str
    mail_host: str
    mail_port: int
    mail_from: str
    mail_timeout_seconds: int
    worker_poll_interval_seconds: int
    worker_batch_size: int


def load_settings() -> Settings:
    origins = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
        if origin.strip()
    ]

    database_url = os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg://mailerweb:mailerweb@postgres:5432/mailerweb_booking",
    )
    if database_url.startswith("postgresql://"):
        database_url = database_url.replace("postgresql://", "postgresql+psycopg://", 1)

    return Settings(
        app_name=os.getenv("APP_NAME", "MailerWeb Booking Challenge API"),
        app_env=os.getenv("APP_ENV", "development"),
        app_port=int(os.getenv("APP_PORT", "8000")),
        database_url=database_url,
        cors_origins=origins,
        jwt_secret=os.getenv("JWT_SECRET", "change-me-in-real-environments"),
        jwt_expires_minutes=int(os.getenv("JWT_EXPIRES_MINUTES", "60")),
        seed_user_email=os.getenv("SEED_USER_EMAIL", "user@example.com").strip().lower(),
        seed_user_password=os.getenv("SEED_USER_PASSWORD", "secret"),
        mail_host=os.getenv("MAIL_HOST", "mailpit"),
        mail_port=int(os.getenv("MAIL_PORT", "1025")),
        mail_from=os.getenv("MAIL_FROM", "no-reply@mailerweb.local"),
        mail_timeout_seconds=int(os.getenv("MAIL_TIMEOUT_SECONDS", "10")),
        worker_poll_interval_seconds=int(os.getenv("WORKER_POLL_INTERVAL_SECONDS", "5")),
        worker_batch_size=int(os.getenv("WORKER_BATCH_SIZE", "10")),
    )


settings = load_settings()
