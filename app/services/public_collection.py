"""Plan safe, reviewable public-data collection from persisted project fields."""
import hashlib
import json
import re
from datetime import date, datetime, timezone
from urllib.parse import urlsplit

from app.models import DataSource, Evidence, ExternalDataJob, Project, ProjectWorkEvent


TRUSTED_PUBLIC_DOMAINS = frozenset({
    "damai.cn",
    "maoyan.com",
    "showstart.com",
    "xiudong.com",
    "gov.cn",
    "xinhuanet.com",
    "people.com.cn",
    "cctv.com",
    "chinanews.com.cn",
    "thepaper.cn",
})


def is_trusted_public_url(url: str) -> bool:
    parsed = urlsplit(url)
    if parsed.scheme not in {"http", "https"}:
        return False
    host = (parsed.hostname or "").lower()
    return any(host == domain or host.endswith(f".{domain}") for domain in TRUSTED_PUBLIC_DOMAINS)


def build_search_query(project: Project) -> str:
    terms = [
        (project.artist_name or "").strip(),
        (project.city or "").strip(),
        (project.venue or "").strip(),
        (project.schedule or "").strip(),
    ]
    return " ".join(term for term in terms if term)


def project_search_keywords(project: Project) -> list[str]:
    """Names and locations are independent search terms; dates are a last resort."""
    title = (project.name or "").strip()
    title = re.sub(r"(?:市场分析|项目概算|可行性研究报告|可研报告|可研|项目)$", "", title).strip() or title
    short_title = re.sub(
        r"(?:云南|四川|贵州|重庆|北京|天津|上海|广东|广西|湖北|湖南|江西|浙江|江苏|安徽|福建|山东|山西|河南|河北|"
        r"陕西|甘肃|青海|宁夏|新疆|内蒙古|西藏|辽宁|吉林|黑龙江|海南|香港|澳门|台湾)(?:省|市)?站$",
        "", title,
    ).strip()
    if len(short_title) >= 2:
        title = short_title
    terms = [(value or "").strip()[:80] for value in
             (title, project.artist_name, project.venue, project.city)]
    keywords = list(dict.fromkeys(term for term in terms if term))
    schedule = (project.schedule or "").strip()[:80]
    return keywords or ([schedule] if schedule else [])


def _run_date(run_date: date | None) -> date:
    return run_date or datetime.now(timezone.utc).date()


def _event_key(project: Project, connector_key: str, run_day: date) -> str:
    return f"public_collection:{project.id}:{connector_key}:{run_day.isoformat()}"


def _reserve_event(db, project: Project, source: DataSource, trigger: str, run_day: date, payload: dict,
                   lane=""):
    key = _event_key(project, source.connector_key + lane, run_day)
    existing = db.query(ProjectWorkEvent).filter(
        ProjectWorkEvent.tenant_id == project.tenant_id,
        ProjectWorkEvent.idempotency_key == key,
    ).first()
    if existing:
        return None
    event = ProjectWorkEvent(
        tenant_id=project.tenant_id,
        project_id=project.id,
        event_type="public_collection",
        business_key=f"{source.connector_key}{lane}:{run_day.isoformat()}",
        payload=payload,
        status="queued",
        idempotency_key=key,
    )
    db.add(event)
    db.flush()
    return event


def _schedule_date(schedule: str) -> date | None:
    value = (schedule or "").strip()
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return None


def local_activity_scope(project):
    schedule = _schedule_date(project.schedule)
    city = (project.city or "").strip()
    if not city or not schedule:
        return None
    return {"city": city, "venue": (project.venue or "").strip(), "performance": schedule.isoformat()}


LOCAL_ACTIVITY = "local_public_activity"


def local_activity_job_ids(db, project, run_day=None):
    query = db.query(ProjectWorkEvent).filter(
        ProjectWorkEvent.tenant_id == project.tenant_id,
        ProjectWorkEvent.project_id == project.id,
        ProjectWorkEvent.event_type == "public_collection",
        ProjectWorkEvent.business_key.like("baidu_search:activity:%"),
    )
    if run_day:
        query = query.filter(ProjectWorkEvent.business_key.like(f"%:{run_day.isoformat()}"))
    return [(row.payload or {}).get("job_id") for row in query]


def local_activity_context(db, project):
    scope = local_activity_scope(project)
    result = {"title": "当地政务活动与公共管理措施", "scope": scope, "references": [],
              "review": "核验演出及搭撤台日期和场馆周边的审批、交通、安保及临时场地限制。"}
    if not scope:
        return {**result, "status": "missing_scope", "message": "请补齐演出城市及明确日期后排查当地政务活动。"}
    jobs = db.query(ExternalDataJob).filter_by(
        project_id=project.id, tenant_id=project.tenant_id, purpose=LOCAL_ACTIVITY,
    ).filter(ExternalDataJob.id.in_(local_activity_job_ids(db, project))).order_by(ExternalDataJob.id.desc())
    job = next((row for row in jobs if all((row.parameters or {}).get(k) == v for k, v in scope.items())), None)
    if not job:
        return {**result, "status": "unchecked", "message": "当前城市、场馆和档期尚未采集政务活动公告。"}
    if job.status != "completed":
        message = ("正在等待采集当地政务活动公告。" if job.status in {"queued", "running"}
                   else "当地政务活动公告采集失败，请核对当地政府、公安交管及场馆的通知。")
        return {**result, "status": job.status, "message": message}
    evidence = db.query(Evidence).filter_by(project_id=project.id,
                                           id=(job.result or {}).get("evidence_id")).first()
    for item in ((evidence.meta or {}).get("references") or []) if evidence else []:
        url = item.get("source_url", "")
        host = (urlsplit(url).hostname or "").lower()
        if url and is_trusted_public_url(url) and (host == "gov.cn" or host.endswith(".gov.cn")):
            result["references"].append({key: item.get(key) for key in
                                         ("source_url", "title", "summary", "published_at", "captured_at")})
    return {**result, "status": "needs_review" if result["references"] else "no_match",
            "checked_on": (job.parameters or {}).get("run_date"),
            "message": ("查到官方公告候选，是否涉及项目须核对活动时间、地点及管控范围。"
                        if result["references"] else "本次未检索到匹配公告，不能排除未公布或临时调整。")}


def _job_parameters(project: Project, source: DataSource, connector_key: str, run_day: date):
    parameters = {
        "data_source_id": source.id,
        "trigger": "public_collection",
        "run_date": run_day.isoformat(),
        "artist": (project.artist_name or "").strip(),
        "city": (project.city or "").strip(),
        "venue": (project.venue or "").strip(),
        "schedule": (project.schedule or "").strip(),
        "requires_human_verification": True,
    }
    if connector_key in {"baidu_search", "volcengine_search"}:
        parameters.update({
            "query": build_search_query(project) or (project.name or "").strip(),
            "search_keywords": project_search_keywords(project),
            "allowed_domains": sorted(TRUSTED_PUBLIC_DOMAINS),
        })
    elif connector_key == "amap":
        parameters.update({
            "keywords": (project.venue or "").strip() or "演出场馆",
            "city": (project.city or "").strip(),
        })
    elif connector_key == "qweather":
        parameters["location"] = (project.city or "").strip()
    return parameters


def _skip_reason(project: Project, connector_key: str, run_day: date) -> str:
    if connector_key in {"baidu_search", "volcengine_search"} and not project_search_keywords(project):
        return "project name, artist, city, venue, or schedule is required"
    if connector_key == "amap" and not ((project.city or "").strip() or (project.venue or "").strip()):
        return "city or venue is required"
    if connector_key == "qweather":
        schedule = _schedule_date(project.schedule)
        if not (project.city or "").strip():
            return "city is required"
        if not schedule:
            return "schedule date is required"
        if not 0 <= (schedule - run_day).days <= 3:
            return "schedule must be within the weather forecast window"
    return ""


def plan_project_collection(db, project: Project, *, trigger: str, run_date: date | None = None,
                            activity_only=False):
    """Reserve eligible source work once per project, connector and UTC day."""
    run_day = _run_date(run_date)
    sources = db.query(DataSource).filter(
        DataSource.tenant_id == project.tenant_id,
        DataSource.status == "active",
        DataSource.connector_key.in_(("amap", "baidu_search", "volcengine_search", "qweather")),
    ).order_by(DataSource.connector_key.asc(), DataSource.id.asc()).all()
    jobs = []
    for source in (() if activity_only else sources):
        connector_key = source.connector_key
        allowed_projects = (source.scope_config or {}).get("project_ids")
        if allowed_projects and project.id not in allowed_projects:
            continue
        skip_reason = _skip_reason(project, connector_key, run_day)
        event = _reserve_event(db, project, source, trigger, run_day, {
            "trigger": trigger,
            "run_date": run_day.isoformat(),
            "connector_key": connector_key,
            **({"skip_reason": skip_reason} if skip_reason else {}),
        })
        if not event or skip_reason:
            continue
        parameters = _job_parameters(project, source, connector_key, run_day)
        job = ExternalDataJob(
            tenant_id=project.tenant_id,
            project_id=project.id,
            source_type=source.source_kind,
            provider=connector_key,
            query=parameters.get("query") or parameters.get("keywords") or parameters.get("location") or connector_key,
            purpose="public_collection",
            status="queued",
            parameters=parameters,
            result={},
            requested_by=project.created_by,
        )
        db.add(job)
        db.flush()
        event.payload = {**(event.payload or {}), "job_id": job.id}
        jobs.append(job)
    scope = local_activity_scope(project)
    source = next((row for row in sources if row.connector_key == "baidu_search"), None)
    if (source and scope and project.type == "concert"
            and date.fromisoformat(scope["performance"]) >= run_day):
        scope_code = hashlib.sha256(json.dumps(scope, sort_keys=True).encode()).hexdigest()[:12]
        event = _reserve_event(db, project, source, trigger, run_day,
                               {"trigger": trigger, "run_date": run_day.isoformat(),
                                "connector_key": source.connector_key, "topic": LOCAL_ACTIVITY},
                               lane=f":activity:{scope_code}")
        if event:
            query = (f'{scope["city"]} {scope["venue"]} {scope["performance"]} '
                     '政府会议 重大政务活动 公安交通管制 大型活动 审批 临时场馆限制 公告')
            job = ExternalDataJob(
                tenant_id=project.tenant_id, project_id=project.id, source_type=source.source_kind,
                provider=source.connector_key, purpose=LOCAL_ACTIVITY, query=query, status="queued",
                parameters={**scope, "data_source_id": source.id, "query": query,
                            "run_date": run_day.isoformat(), "allowed_domains": ["gov.cn"], "top_k": 10},
                result={}, requested_by=project.created_by,
            )
            db.add(job)
            db.flush()
            event.payload = {**event.payload, "job_id": job.id}
            jobs.append(job)
    return jobs


def plan_daily_collection(db, project: Project, run_date: date | None = None, *, activity_only=False):
    return plan_project_collection(db, project, trigger="daily", run_date=run_date, activity_only=activity_only)
