from typing import Literal

from pydantic import Field, model_validator

from app.schemas.collaboration import RequestIn


class DiscoveryIn(RequestIn):
    scope: Literal["closed", "space", "selected"]
    brand_user_ids: list[int] = Field(default_factory=list, max_length=100)
    rights_types: list[Literal["冠名", "现场", "内容", "门票"]] = Field(default_factory=list, max_length=4)
    revision: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def validate_scope(self):
        if (self.scope == "selected") != bool(self.brand_user_ids):
            raise ValueError("仅指定品牌范围需要选择品牌账号")
        return self


class InterestIn(RequestIn):
    project_id: int = Field(gt=0)
    note: str = Field(min_length=1, max_length=1000)


class ReviewInterestIn(RequestIn):
    decision: Literal["approve", "decline"]
    revision: int = Field(ge=1)
    note: str = Field(default="", max_length=500)
