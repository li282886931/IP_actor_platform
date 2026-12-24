import importlib
from pathlib import Path
import re

from sqlalchemy.dialects import mysql
from sqlalchemy.schema import CreateIndex, CreateTable

import app.models  # noqa: F401
import app.models as models
import app.schemas as schemas
import app.services as services
from app.database import Base
from app.main import app


EXCLUDED_FRAMEWORK_PATHS = {
    "/openapi.json",
    "/docs",
    "/docs/oauth2-redirect",
    "/redoc",
}

EXPECTED_ROUTE_SIGNATURES = {
    ("GET", "/artist-entry/applications"),
    ("GET", "/artist-entry/card"),
    ("POST", "/artist-entry/card"),
    ("GET", "/artist-entry/manage/openings"),
    ("POST", "/artist-entry/manage/openings/{opening_id}"),
    ("GET", "/artist-entry/openings"),
    ("POST", "/artist-entry/openings"),
    ("GET", "/artist-entry/openings/{opening_id}"),
    ("POST", "/artist-entry/openings/{opening_id}/apply"),
    ("POST", "/artist-entry/openings/{opening_id}/approve"),
    ("GET", "/artist-entry/openings/{opening_id}/applications"),
    ("POST", "/artist-entry/openings/{opening_id}/applications/{application_id}"),
    ("POST", "/auth/miniapp-login"),
    ("GET", "/collaboration/brand-discovery"),
    ("POST", "/collaboration/brand-discovery/{project_id}"),
    ("POST", "/collaboration/brand-interests"),
    ("POST", "/collaboration/brand-interests/{interest_id}/review"),
    ("GET", "/projects/{project_id}/weather-forecast"),
    ("GET", "/workspaces/brand/audience"),
    ("GET", "/projects/{project_id}/ticket-scenarios"),
    ("POST", "/projects/{project_id}/ticket-scenarios"),
    ("GET", "/projects/{project_id}/supplement"),
    ("POST", "/projects/{project_id}/supplement/config"),
    ("POST", "/projects/{project_id}/supplement/assess"),
    ("POST", "/projects/{project_id}/supplement/dispatch"),
    ("POST", "/projects/{project_id}/supplement/verify"),
    ("GET", "/surveys"),
    ("POST", "/surveys"),
    ("GET", "/surveys/{survey_id}"),
    ("PATCH", "/surveys/{survey_id}"),
    ("POST", "/surveys/{survey_id}/publish"),
    ("POST", "/surveys/{survey_id}/state"),
    ("POST", "/surveys/{survey_id}/copy"),
    ("GET", "/surveys/{survey_id}/submissions"),
    ("GET", "/surveys/{survey_id}/stats"),
    ("GET", "/surveys/{survey_id}/export"),
    ("PATCH", "/surveys/{survey_id}/submissions/{submission_id}"),
    ("GET", "/public/surveys/{token}"),
    ("POST", "/public/surveys/{token}/identify"),
    ("POST", "/public/surveys/{token}/phone-challenges"),
    ("POST", "/public/surveys/{token}/verify-phone"),
    ("POST", "/public/surveys/{token}/submissions"),
    ("POST", "/public/surveys/{token}/submission-receipts"),
    ("GET", "/cities"),
    ("POST", "/cities"),
    ("GET", "/decision/workspace"),
    ("GET", "/decision/catalog"),
    ("POST", "/decision/catalog/install"),
    ("GET", "/decision/rules"),
    ("POST", "/decision/rules"),
    ("GET", "/decision/reports/{report_id}/replay"),
    ("POST", "/decision/reports/{report_id}/verify"),
    ("POST", "/decision/projects/{project_id}/stage"),
    ("POST", "/decision/projects/{project_id}/scenarios"),
    ("POST", "/decision/records"),
    ("POST", "/decision/records/{row_id}/verify"),
    ("GET", "/projects/{project_id}/report"),
    ("POST", "/projects/{project_id}/report"),
    ("PUT", "/projects/{project_id}/actuals"),
    ("POST", "/reports/{report_id}/calibrate"),
    ("GET", "/agent/sources"),
    ("GET", "/collaboration"),
    ("GET", "/collaboration/audience-demand"),
    ("POST", "/collaboration/audience-demand"),
    ("POST", "/collaboration/grants"),
    ("POST", "/collaboration/grants/{grant_id}/revoke"),
    ("POST", "/collaboration/items"),
    ("POST", "/collaboration/items/{item_id}/actions"),
    ("GET", "/collaboration/items/{item_id}/history"),
    ("POST", "/collaboration/personal"),
    ("POST", "/collaboration/reservations"),
    ("GET", "/collaboration/reservations/{order_id}/history"),
    ("GET", "/connector-definitions"),
    ("POST", "/collaboration/notifications/{notification_id}/read"),
    ("POST", "/collaboration/artist-binding"),
    ("POST", "/collaboration/show-binding"),
    ("POST", "/collaboration/shows/update"),
    ("GET", "/workspaces/admin"),
    ("GET", "/workspaces/source-review"),
    ("GET", "/workspaces/business"),
    ("GET", "/workspaces/brand"),
    ("GET", "/workspaces/government"),
    ("GET", "/workspaces/audience"),
    ("GET", "/workspaces/investor"),
    ("GET", "/workspaces/artist"),
    ("DELETE", "/users/{user_id}"),
    ("GET", "/alerts"),
    ("GET", "/analytics/dashboard"),
    ("GET", "/artists"),
    ("GET", "/artists/{artist_id}"),
    ("GET", "/assumptions"),
    ("GET", "/auth/captcha"),
    ("GET", "/case-outcomes"),
    ("GET", "/cases/search"),
    ("GET", "/conversion-assumptions"),
    ("GET", "/data-assets"),
    ("GET", "/data-records"),
    ("GET", "/data-sources"),
    ("GET", "/data-sources/{source_id}"),
    ("GET", "/data-sources/{source_id}/credential-status"),
    ("GET", "/evidences"),
    ("GET", "/evidences/{evidence_id}/download-url"),
    ("GET", "/document-parse-jobs/{job_id}"),
    ("GET", "/external-data/jobs"),
    ("GET", "/external-data/jobs/{job_id}"),
    ("GET", "/facts"),
    ("GET", "/gates"),
    ("GET", "/miniapp/entities/{entity_type}/{entity_id}"),
    ("GET", "/miniapp/screens/{screen_id}"),
    ("GET", "/miniapp/search"),
    ("GET", "/monitoring-rules"),
    ("GET", "/ping"),
    ("GET", "/projects"),
    ("GET", "/projects/{project_id}"),
    ("GET", "/projects/{project_id}/analysis-jobs/{job_id}"),
    ("GET", "/projects/{project_id}/data-context"),
    ("GET", "/projects/{project_id}/calibration"),
    ("GET", "/projects/{project_id}/decision-snapshots"),
    ("GET", "/projects/{project_id}/versions"),
    ("GET", "/projects/{project_id}/report-suites"),
    ("GET", "/projects/{project_id}/report-suites/{suite_id}/download"),
    ("GET", "/projects/{project_id}/work-plan"),
    ("GET", "/reports/files/{evidence_id}"),
    ("GET", "/risks"),
    ("GET", "/shows"),
    ("GET", "/shows/recommendations"),
    ("GET", "/shows/{show_id}"),
    ("GET", "/tasks"),
    ("GET", "/tenants"),
    ("GET", "/ticketing/summary"),
    ("GET", "/user-groups"),
    ("GET", "/users"),
    ("PATCH", "/users/{user_id}"),
    ("PATCH", "/connector-definitions/{definition_id}"),
    ("PATCH", "/data-sources/{source_id}"),
    ("POST", "/agent/chat"),
    ("POST", "/agent/harness"),
    ("POST", "/ai/generate"),
    ("POST", "/ai/generate/stream"),
    ("POST", "/ai/generate/image"),
    ("GET", "/ai/images/{image_id}"),
    ("POST", "/alerts/{alert_id}/acknowledge"),
    ("POST", "/alerts/{alert_id}/resolve"),
    ("POST", "/assumptions"),
    ("POST", "/auth/web-login"),
    ("POST", "/auth/wechat-login"),
    ("POST", "/calibration-candidates/{calibration_id}/approve"),
    ("POST", "/case-outcomes"),
    ("POST", "/conversion-assumptions"),
    ("POST", "/connector-definitions/custom"),
    ("POST", "/data-assets"),
    ("POST", "/data-quality-issues/{issue_id}/resolve"),
    ("POST", "/data-sources"),
    ("POST", "/data-sources/register"),
    ("POST", "/data-sources/{source_id}/activate"),
    ("POST", "/data-sources/{source_id}/disable"),
    ("POST", "/data-sources/{source_id}/health-check"),
    ("POST", "/data-sources/{source_id}/test"),
    ("POST", "/decisions"),
    ("POST", "/document-parse-jobs/{job_id}/confirm-mapping"),
    ("POST", "/document-parse-jobs/{job_id}/confirm-projects"),
    ("POST", "/document-parse-jobs/{job_id}/run"),
    ("POST", "/evidences/upload"),
    ("POST", "/evidences/{evidence_id}/parse-jobs"),
    ("POST", "/external-data/jobs"),
    ("POST", "/external-data/jobs/{job_id}/run"),
    ("POST", "/facts"),
    ("POST", "/facts/{fact_id}/verify"),
    ("POST", "/finance/breakeven"),
    ("POST", "/finance/calculate"),
    ("POST", "/finance/show-calculation"),
    ("POST", "/gates"),
    ("POST", "/monitoring-rules"),
    ("POST", "/monitoring-rules/{rule_id}/evaluate"),
    ("POST", "/oss/uploads/initiate"),
    ("POST", "/oss/uploads/{upload_id}/complete"),
    ("POST", "/projects"),
    ("POST", "/projects/{project_id}/analysis-jobs"),
    ("POST", "/projects/{project_id}/feasibility-report"),
    ("POST", "/projects/{project_id}/reference-decision-report"),
    ("POST", "/projects/{project_id}/versions"),
    ("POST", "/projects/{project_id}/report-suites/analyze"),
    ("POST", "/projects/{project_id}/report-suites/{suite_id}/retry"),
    ("POST", "/projects/{project_id}/work-events"),
    ("POST", "/projects/{project_id}/work-plan/refresh"),
    ("POST", "/reports/{project_id}/share"),
    ("POST", "/risks"),
    ("POST", "/shows/{show_id}/order"),
    ("POST", "/tasks"),
    ("POST", "/tasks/actions/batch"),
    ("POST", "/tasks/{task_id}/accept"),
    ("POST", "/tasks/{task_id}/submit"),
    ("POST", "/tenants/switch"),
    ("POST", "/users"),
}

EXPECTED_TABLE_NAMES = {
    "brand_discovery", "brand_interests",
    "artist_ranking_entries",
    "surveys", "survey_versions", "survey_participants",
    "survey_submissions", "survey_answers", "survey_audits",
    "city_profiles", "decision_rule_versions", "decision_reports", "operating_records",
    "project_grants", "collaboration_items", "collaboration_history",
    "collaboration_receipts", "personal_records", "show_project_bindings",
    "audience_demands",
    "connector_definitions",
    "agent_permissions",
    "ai_generations",
    "alert_events",
    "artists",
    "assumptions",
    "case_outcomes",
    "conversion_assumptions",
    "data_assets",
    "data_quality_issues",
    "data_records",
    "data_sources",
    "decision_snapshots",
    "decisions",
    "document_parse_jobs",
    "evidences",
    "external_data_jobs",
    "facts",
    "forecast_calibrations",
    "gates",
    "member_invitations",
    "monitoring_rules",
    "notifications",
    "orders",
    "oss_uploads",
    "privacy_consents",
    "project_actuals",
    "project_analysis_jobs",
    "project_drafts",
    "project_versions",
    "project_work_events",
    "project_work_plans",
    "projects",
    "report_shares",
    "risks",
    "shows",
    "tasks",
    "tenant_members",
    "tenants",
    "ticketing_snapshots",
    "tour_plans",
    "tour_stops",
    "user_groups",
    "user_settings",
    "users",
    "venues",
}


def iter_routes(routes):
    for route in routes:
        original_router = getattr(route, "original_router", None)
        if original_router is not None:
            yield from iter_routes(original_router.routes)
        else:
            yield route


def route_signatures():
    return [
        (method, route.path)
        for route in iter_routes(app.routes)
        for method in (getattr(route, "methods", None) or set())
        if route.path not in EXCLUDED_FRAMEWORK_PATHS
    ]


def test_stable_backend_packages_are_importable():
    for name in (
        "app.config",
        "app.database",
        "app.models",
        "app.schemas",
        "app.services",
        "app.routes",
        "app.main",
    ):
        assert importlib.import_module(name) is not None


def test_leaf_modules_use_canonical_package_paths():
    modules = (
        "app.core.responses",
        "app.datasets.market_dossier",
        "app.documents.parsers",
        "app.documents.feasibility",
        "app.infrastructure.cache",
        "app.integrations.connectors",
    )
    for name in modules:
        assert importlib.import_module(name) is not None


def test_repository_and_package_entrypoints_share_the_application():
    repository_main = importlib.import_module("main")
    package_main = importlib.import_module("app.main")
    assert repository_main.app is package_main.app


def test_route_registrations_are_unique():
    signatures = route_signatures()
    assert len(signatures) == len(set(signatures))


def test_route_contract_matches_pre_refactor_snapshot():
    assert set(route_signatures()) == EXPECTED_ROUTE_SIGNATURES


def test_all_model_tables_are_registered():
    assert set(Base.metadata.tables) == EXPECTED_TABLE_NAMES


def test_survey_mysql_schema_snapshot_matches_model_metadata():
    schema = (Path(__file__).resolve().parents[1] / "app/database/schema.sql").read_text()
    dialect = mysql.dialect()
    for name in (
        "surveys", "survey_versions", "survey_participants",
        "survey_submissions", "survey_answers", "survey_audits",
    ):
        table = Base.metadata.tables[name]
        statements = re.findall(rf"CREATE TABLE {name} \(.*?;", schema, flags=re.DOTALL)
        assert len(statements) == 1, name
        ddl = statements[0]
        assert "ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;" in ddl
        table_ddl = ddl.split(" ENGINE=InnoDB", 1)[0]
        assert re.sub(r"\s+", " ", table_ddl).strip() == re.sub(
            r"\s+", " ", str(CreateTable(table).compile(dialect=dialect)),
        ).strip(), name
        for index in table.indexes:
            index_ddl = str(CreateIndex(index).compile(dialect=dialect))
            assert index_ddl + ";" in schema, index.name


def test_model_package_exports_registered_classes():
    for model in (
        models.Artist,
        models.User,
        models.Project,
        models.Evidence,
        models.DataAsset,
        models.Venue,
    ):
        assert Base.metadata.tables[model.__tablename__] is model.__table__


def test_representative_models_have_focused_module_owners():
    assert models.Artist.__module__ == "app.models.commerce"
    assert models.User.__module__ == "app.models.identity"
    assert models.Project.__module__ == "app.models.projects"
    assert models.Evidence.__module__ == "app.models.evidence"
    assert models.DataAsset.__module__ == "app.models.intelligence"
    assert models.Venue.__module__ == "app.models.operations"


def test_schema_package_keeps_public_contracts():
    expected = {
        "MiniappScreenData",
        "MiniappEntityDetail",
        "WebLoginIn",
        "ProjectIn",
        "FinanceCalculateIn",
        "DecisionIn",
        "DataAssetIn",
    }
    assert expected <= set(dir(schemas))


def test_representative_schemas_have_focused_module_owners():
    assert schemas.MiniappScreenData.__module__ == "app.schemas.miniapp"
    assert schemas.WebLoginIn.__module__ == "app.schemas.auth"
    assert schemas.ProjectIn.__module__ == "app.schemas.projects"
    assert schemas.FinanceCalculateIn.__module__ == "app.schemas.finance"
    assert schemas.DecisionIn.__module__ == "app.schemas.decisions"
    assert schemas.DataAssetIn.__module__ == "app.schemas.intelligence"


def test_service_package_keeps_public_exports():
    for name in (
        "resolve_request_context",
        "create_session_token",
        "calculate_finance_result",
        "serialize_project",
        "seed_initial_data",
        "init_db",
    ):
        assert callable(getattr(services, name))


def test_representative_services_have_focused_module_owners():
    assert services.resolve_request_context.__module__ == "app.services.auth"
    assert services.calculate_finance_result.__module__ == "app.services.finance"
    assert services.serialize_project.__module__ == "app.services.serializers"
    assert services.connector_health.__module__ == "app.services.intelligence"
    assert services.init_db.__module__ == "app.services.seeding"
