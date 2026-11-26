from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint

from app.database import Base


class AudienceDemand(Base):
    __tablename__ = "audience_demands"
    __table_args__ = (
        UniqueConstraint("tenant_id", "user_id", "artist_id", "city", "month",
                         name="uq_audience_demand_scope"),
        Index("ix_audience_demand_board", "tenant_id", "city", "month", "status"),
    )
    id = Column(Integer, primary_key=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    artist_id = Column(Integer, ForeignKey("artists.id"), nullable=False)
    city = Column(String(128), nullable=False)
    month = Column(String(7), nullable=False)
    status = Column(String(32), nullable=False, default="active")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    revision = Column(Integer, nullable=False, default=1)
    __mapper_args__ = {"version_id_col": revision}
