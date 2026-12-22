from sqlalchemy import JSON, Boolean, Column, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import relationship

from app.database import Base


class Artist(Base):
    __tablename__ = 'artists'

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), index=True)
    tags = Column(String(255), default='')
    heat_score = Column(Integer, default=0)
    fan_count = Column(String(64), default='0')
    risk_level = Column(Integer, default=0)
    profile = Column(JSON, default=dict)


class ArtistRankingEntry(Base):
    __tablename__ = 'artist_ranking_entries'

    id = Column(Integer, primary_key=True)
    source_key = Column(String(128), unique=True, nullable=False)
    artist_id = Column(Integer, ForeignKey('artists.id'), unique=True, nullable=False)
    ranking_date = Column(Date, nullable=False)
    display_name = Column(String(255), nullable=False)
    active = Column(Boolean, nullable=False, default=True)
    last_attempt_date = Column(Date, index=True)
    last_success_date = Column(Date)


class Show(Base):
    __tablename__ = 'shows'

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), index=True)
    artist_id = Column(Integer, ForeignKey('artists.id'), nullable=True)
    artist_name = Column(String(255), default='')
    city = Column(String(128), default='')
    date = Column(String(64), default='')
    venue = Column(String(255), default='')
    price = Column(String(64), default='')
    status = Column(String(64), default='on_sale')
    description = Column(Text, default='')
    poster_url = Column(Text, default='')
    artist = relationship('Artist')


class Order(Base):
    __tablename__ = 'orders'
    __table_args__ = (UniqueConstraint('tenant_id', 'user_id', 'show_id', name='uq_orders_owner_show'),)

    id = Column(Integer, primary_key=True, index=True)
    show_id = Column(Integer, ForeignKey('shows.id'))
    name = Column(String(255))
    phone = Column(String(64))
    tenant_id = Column(Integer, ForeignKey('tenants.id'), nullable=True)
    user_id = Column(Integer, ForeignKey('users.id'), nullable=True)
    status = Column(String(32), nullable=False, default='registered', server_default='registered')


class AIGeneration(Base):
    __tablename__ = 'ai_generations'

    id = Column(Integer, primary_key=True, index=True)
    # Legacy records have no verifiable owner and retain NULL ownership.
    tenant_id = Column(Integer, ForeignKey('tenants.id'), nullable=True)
    user_id = Column(Integer, ForeignKey('users.id'), nullable=True)
    type = Column(String(64), nullable=False)
    prompt = Column(Text, nullable=False)
    result = Column(Text, nullable=False)
    created_at = Column(DateTime, server_default=func.current_timestamp())
