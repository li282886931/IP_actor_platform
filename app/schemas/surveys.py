from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator, field_validator


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Option(StrictModel):
    id: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    label: str = Field(min_length=1, max_length=300)


class Question(StrictModel):
    id: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    type: Literal["single", "multiple", "short_text", "long_text", "number", "rating"]
    title: str = Field(min_length=1, max_length=500)
    description: str = Field(default="", max_length=2000)
    required: bool = True
    options: list[Option] = Field(default_factory=list, max_length=100)
    min_select: int | None = Field(default=None, ge=0, le=100)
    max_select: int | None = Field(default=None, ge=1, le=100)
    max_length: int = Field(default=2000, ge=1, le=10000)
    min_value: float | None = Field(default=None, allow_inf_nan=False)
    max_value: float | None = Field(default=None, allow_inf_nan=False)
    integer_only: bool = False
    unit: str = Field(default="", max_length=40)

    @model_validator(mode="after")
    def validate_rules(self):
        if len({o.id for o in self.options}) != len(self.options):
            raise ValueError("选项编号不能重复")
        if self.type in ("single", "multiple") and len(self.options) < 2:
            raise ValueError("选择题至少需要两个选项")
        if self.type not in ("single", "multiple") and self.options:
            raise ValueError("该题型不支持选项")
        if self.min_value is not None and self.max_value is not None and self.min_value > self.max_value:
            raise ValueError("数字下限不能大于上限")
        if self.type == "multiple":
            maximum = self.max_select if self.max_select is not None else len(self.options)
            if (self.min_select or 0) > maximum or maximum > len(self.options):
                raise ValueError("多选数量范围不正确")
        if self.type == "rating":
            low, high = self.min_value if self.min_value is not None else 1, self.max_value if self.max_value is not None else 5
            if int(low) != low or int(high) != high or low < 0 or high > 10 or low >= high:
                raise ValueError("评分范围必须为 0 到 10 的整数")
        return self


class SurveyConfig(StrictModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=5000)
    end_message: str = Field(default="感谢您的填写。", max_length=2000)
    project_id: int | None = Field(default=None, gt=0)
    phone_mode: Literal["sms", "self"] = "sms"
    phone_limit: int = Field(default=1, ge=1, le=100)
    start_at: datetime | None = None
    end_at: datetime | None = None
    questions: list[Question] = Field(default_factory=list, max_length=100)

    @field_validator("start_at", "end_at")
    @classmethod
    def utc(cls, value):
        return value.replace(tzinfo=timezone.utc) if value and value.tzinfo is None else value

    @model_validator(mode="after")
    def validate_config(self):
        if self.start_at and self.end_at and self.start_at >= self.end_at:
            raise ValueError("结束时间必须晚于开始时间")
        if len({q.id for q in self.questions}) != len(self.questions):
            raise ValueError("题目编号不能重复")
        return self


class EditSurvey(StrictModel):
    revision: int = Field(gt=0)
    config: SurveyConfig


class Revision(StrictModel):
    revision: int = Field(gt=0)


class StateAction(Revision):
    action: Literal["pause", "resume", "close", "archive"]


class PhoneIdentity(StrictModel):
    phone: str = Field(min_length=1, max_length=32)
    consent: Literal[True]


class VerifyPhone(StrictModel):
    challenge_id: str = Field(min_length=20, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    code: str = Field(pattern=r"^\d{6}$")


class SubmitAnswers(StrictModel):
    version: int = Field(gt=0)
    identity_token: str = Field(min_length=1, max_length=4096)
    submission_key: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_-]+$")
    answers: dict = Field(max_length=100)


class ReceiptQuery(StrictModel):
    receipt_token: str = Field(min_length=1, max_length=4096)
