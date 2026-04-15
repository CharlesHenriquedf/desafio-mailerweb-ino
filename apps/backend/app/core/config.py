from dataclasses import dataclass
import os


@dataclass(frozen=True)
class Settings:
    app_name: str
    app_env: str
    app_port: int
    database_url: str
    cors_origins: list[str]


def load_settings() -> Settings:
    origins = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
        if origin.strip()
    ]

    return Settings(
        app_name=os.getenv("APP_NAME", "MailerWeb Booking Challenge API"),
        app_env=os.getenv("APP_ENV", "development"),
        app_port=int(os.getenv("APP_PORT", "8000")),
        database_url=os.getenv(
            "DATABASE_URL",
            "postgresql://mailerweb:mailerweb@postgres:5432/mailerweb_booking",
        ),
        cors_origins=origins,
    )


settings = load_settings()
