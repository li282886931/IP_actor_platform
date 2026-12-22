"""Run the daily public-data collection schedule outside HTTP request workers."""
import argparse
import logging
import os
import time
from datetime import date, datetime, timezone

from app.database import SessionLocal
from fastapi import HTTPException
from sqlalchemy.exc import SQLAlchemyError

from app.models import ExternalDataJob, Project, ProjectWorkEvent
from app.services.artist_collection import run_artist_collection
from app.services.public_collection import LOCAL_ACTIVITY, local_activity_job_ids, local_activity_scope, plan_daily_collection

LOG = logging.getLogger(__name__)


def run_collection_job(db, job_id: int):
    from app.routes.intelligence import _run_external_data_job

    job = db.get(ExternalDataJob, job_id)
    return _run_external_data_job(job_id, db, job.tenant_id)["data"]


def run_due_public_collections(db, run_date: date | None = None, *, project_ids=None, activity_only=False):
    run_day = run_date or datetime.now(timezone.utc).date()
    query = db.query(Project).order_by(Project.id.asc())
    if activity_only:
        query = query.filter(Project.type == "concert")
    if project_ids is not None:
        query = query.filter(Project.id.in_(project_ids))
    projects = query.all()
    result = {"created": 0, "completed": 0, "failed": 0, "skipped": 0}

    for project in projects:
        before = {
            event.id for event in db.query(ProjectWorkEvent.id).filter(
                ProjectWorkEvent.project_id == project.id,
                ProjectWorkEvent.event_type == "public_collection",
            ).all()
        }
        jobs = plan_daily_collection(db, project, run_day, activity_only=activity_only)
        db.commit()
        created_events = db.query(ProjectWorkEvent).filter(
            ProjectWorkEvent.project_id == project.id,
            ProjectWorkEvent.event_type == "public_collection",
        ).all()
        result["skipped"] += sum(
            1 for event in created_events
            if event.id not in before and (event.payload or {}).get("skip_reason")
        )
        result["created"] += len(jobs)
        queued_ids = {job.id for job in jobs}
        scope = local_activity_scope(project)
        pending = db.query(ExternalDataJob).filter(
            ExternalDataJob.project_id == project.id, ExternalDataJob.tenant_id == project.tenant_id,
            ExternalDataJob.status == "queued", ExternalDataJob.purpose == LOCAL_ACTIVITY,
            ExternalDataJob.id.in_(local_activity_job_ids(db, project, run_day)),
        ) if scope and project.type == "concert" else ()
        for row in pending:
            parameters = row.parameters or {}
            if all(parameters.get(k) == v for k, v in scope.items()) and parameters.get("run_date") == run_day.isoformat():
                queued_ids.add(row.id)
        for job_id in sorted(queued_ids):
            try:
                payload = run_collection_job(db, job_id)
            except HTTPException:
                db.rollback()
                result["failed"] += 1
                LOG.warning("Public collection job %s could not be executed", job_id)
                continue
            if payload["status"] == "completed":
                result["completed"] += 1
            elif payload["status"] == "failed":
                result["failed"] += 1
    return result


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--activity-only", action="store_true")
    args = parser.parse_args(argv)
    poll_seconds = max(60, int(os.environ.get("PUBLIC_COLLECTION_POLL_SECONDS", "3600")))
    while True:
        for collect in (run_due_public_collections, run_artist_collection):
            try:
                with SessionLocal() as db:
                    if collect is run_due_public_collections:
                        collect(db, activity_only=args.activity_only)
                    else:
                        collect(db)
            except (SQLAlchemyError, OSError, ValueError, TypeError, KeyError):
                LOG.exception("Scheduled collection failed: %s", collect.__name__)
                if args.once:
                    raise
        if args.once:
            return
        time.sleep(poll_seconds)


if __name__ == "__main__":
    main()
