from uuid import UUID

from pydantic import BaseModel, ConfigDict, field_validator


class AuthLoginRequest(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str
    user: UserResponse
