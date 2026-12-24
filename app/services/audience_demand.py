"""Audience-declared intent, independent of social heat or ticket purchases."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import case, func

from app.models import Artist, AudienceDemand, TenantMember, User
from app.schemas.audience_demand import current_month
from app.services.collaboration import fail, history, serialize


def require_audience(ctx):
    if ctx.user.group_code != "Audience":
        fail(403, "仅观众账号可查看和登记观演意向")


def set_intent(db, ctx, body):
    if body.action == "want" and body.month < current_month():
        fail(422, "想看意向请选择本月或未来月份")
    if not db.get(Artist, body.artist_id):
        fail(404, "艺人不存在")
    row = db.query(AudienceDemand).filter_by(
        tenant_id=ctx.tenant.id, user_id=ctx.user.id, artist_id=body.artist_id,
        city=body.city, month=body.month,
    ).first()
    target = "active" if body.action == "want" else "cancelled"
    if row is None and target == "cancelled":
        fail(404, "想看意向不存在")
    before = serialize(row) if row else {}
    if row is None:
        row = AudienceDemand(tenant_id=ctx.tenant.id, user_id=ctx.user.id,
                             artist_id=body.artist_id, city=body.city, month=body.month)
        db.add(row)
    if not before or row.status != target:
        row.status = target
        row.updated_at = datetime.utcnow()
        db.flush()
        history(db, ctx, "audience_demand", row.id, body.action, before, serialize(row))
    return serialize(row)


def eligible_intents(db, ctx):
    # EXISTS avoids multiplying counts if legacy memberships contain duplicates.
    membership = db.query(TenantMember.id).filter(
        TenantMember.tenant_id == ctx.tenant.id,
        TenantMember.user_id == AudienceDemand.user_id,
    ).exists()
    return db.query(AudienceDemand).join(User, User.id == AudienceDemand.user_id).filter(
        AudienceDemand.tenant_id == ctx.tenant.id, AudienceDemand.status == "active",
        User.status == "active", User.group_code == "Audience", membership,
    )


def board(db, ctx, city, month, limit):
    now = datetime.now(timezone.utc)
    valid = eligible_intents(db, ctx)
    counts = valid.filter(AudienceDemand.city == city, AudienceDemand.month == month).with_entities(
        AudienceDemand.artist_id.label("artist_id"),
        func.count(AudienceDemand.id).label("want_count"),
        func.sum(case((AudienceDemand.created_at >= now.replace(tzinfo=None) - timedelta(days=7), 1),
                      else_=0)).label("new_7d"),
    ).group_by(AudienceDemand.artist_id).subquery()
    total_intents, total_artists = db.query(
        func.coalesce(func.sum(counts.c.want_count), 0), func.count(counts.c.artist_id),
    ).one()
    rows = db.query(Artist, counts.c.want_count, counts.c.new_7d).join(
        counts, Artist.id == counts.c.artist_id,
    ).order_by(counts.c.want_count.desc(), counts.c.new_7d.desc(), Artist.id).limit(limit).all()
    wanted = {row[0] for row in valid.filter(
        AudienceDemand.user_id == ctx.user.id, AudienceDemand.city == city,
        AudienceDemand.month == month,
    ).with_entities(AudienceDemand.artist_id).all()}
    cities = [row[0] for row in valid.with_entities(AudienceDemand.city).distinct().order_by(
        AudienceDemand.city).all()]
    artists = db.query(Artist).order_by(Artist.name, Artist.id).all()
    return {
        "city": city, "month": month, "limit": limit, "source": "本站观众意向",
        "updated_at": now.isoformat(), "total_intents": int(total_intents),
        "total_artists": int(total_artists), "cities": cities,
        "artists": [{"id": artist.id, "name": artist.name, "tags": artist.tags} for artist in artists],
        "ranking": [{"rank": index + 1, "artist_id": artist.id, "artist_name": artist.name,
                     "tags": artist.tags, "want_count": int(count), "new_7d": int(recent),
                     "wanted": artist.id in wanted}
                    for index, (artist, count, recent) in enumerate(rows)],
    }
