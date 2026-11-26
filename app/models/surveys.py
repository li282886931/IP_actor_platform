from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint, Index
from app.database import Base


class Survey(Base):
    __tablename__ = "surveys"
    id = Column(Integer, primary_key=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    public_token = Column(String(64), nullable=False, unique=True)
    status = Column(String(24), nullable=False, default="draft")
    revision = Column(Integer, nullable=False, default=1)
    draft_config = Column(JSON, nullable=False)
    published_version = Column(Integer)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    __mapper_args__ = {"version_id_col": revision}
    __table_args__ = (Index("ix_survey_owner", "tenant_id", "owner_id"),)


class SurveyVersion(Base):
    __tablename__ = "survey_versions"
    id = Column(Integer, primary_key=True)
    survey_id = Column(Integer, ForeignKey("surveys.id"), nullable=False)
    version = Column(Integer, nullable=False)
    config = Column(JSON, nullable=False)
    published_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    __table_args__ = (UniqueConstraint("survey_id", "version", name="uq_survey_version"),)


class SurveyParticipant(Base):
    __tablename__ = "survey_participants"
    id = Column(Integer, primary_key=True)
    survey_id = Column(Integer, ForeignKey("surveys.id"), nullable=False)
    phone_digest = Column(String(64), nullable=False)
    masked_phone = Column(String(24), nullable=False)
    submission_count = Column(Integer, nullable=False, default=0)
    __table_args__ = (UniqueConstraint("survey_id", "phone_digest", name="uq_survey_phone"),)


class SurveySubmission(Base):
    __tablename__ = "survey_submissions"
    id = Column(Integer, primary_key=True)
    survey_id = Column(Integer, ForeignKey("surveys.id"), nullable=False)
    participant_id = Column(Integer, ForeignKey("survey_participants.id"), nullable=False)
    version = Column(Integer, nullable=False)
    submission_key = Column(String(128), nullable=False)
    content_digest = Column(String(64), nullable=False)
    phone_verified = Column(Integer, nullable=False, default=0)
    status = Column(String(24), nullable=False, default="valid")
    invalid_reason = Column(String(1000), nullable=False, default="")
    receipt = Column(JSON, nullable=False)
    submitted_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    __table_args__ = (
        UniqueConstraint("survey_id", "submission_key", name="uq_survey_submission_key"),
        Index("ix_survey_submission_filter", "survey_id", "version", "status", "submitted_at"),
    )


class SurveyAnswer(Base):
    __tablename__ = "survey_answers"
    id = Column(Integer, primary_key=True)
    submission_id = Column(Integer, ForeignKey("survey_submissions.id"), nullable=False)
    question_id = Column(String(64), nullable=False)
    value = Column(JSON, nullable=False)
    __table_args__ = (UniqueConstraint("submission_id", "question_id", name="uq_survey_answer"),)


class SurveyAudit(Base):
    __tablename__ = "survey_audits"
    id = Column(Integer, primary_key=True)
    survey_id = Column(Integer, ForeignKey("surveys.id"), nullable=False)
    actor_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    action = Column(String(32), nullable=False)
    details = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
