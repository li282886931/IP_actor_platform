from datetime import datetime
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import Field, field_validator

from app.schemas.collaboration import RequestIn


def current_month():
    return datetime.now(ZoneInfo("Asia/Shanghai")).strftime("%Y-%m")


class AudienceDemandIn(RequestIn):
    artist_id: int = Field(gt=0)
    city: str = Field(min_length=1, max_length=128)
    month: str = Field(pattern=r"^[1-9][0-9]{3}-(0[1-9]|1[0-2])$")
    action: Literal["want", "cancel"]

    @field_validator("city")
    @classmethod
    def normalize_city(cls, value):
        # Keep the viewer's chosen city rather than guessing it from location.
        if any(ord(char) < 32 for char in value):
            raise ValueError("请填写有效城市名称")
        return value
