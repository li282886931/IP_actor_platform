-- Ruiyinchang backend schema generated from app.models SQLAlchemy metadata.
-- Target dialect: MySQL 8 / InnoDB / utf8mb4.
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE city_profiles (
 id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
 tenant_id INTEGER NOT NULL,
 name VARCHAR(128) NOT NULL,
 profile JSON NOT NULL,
 created_by INTEGER NOT NULL,
 revision INTEGER NOT NULL,
 CONSTRAINT uq_city_profile_name UNIQUE (tenant_id, name),
 FOREIGN KEY (tenant_id) REFERENCES tenants (id),
 FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE decision_rule_versions (
 id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
 tenant_id INTEGER NOT NULL,
 version_no INTEGER NOT NULL,
 name VARCHAR(255) NOT NULL,
 config JSON NOT NULL,
 source TEXT NOT NULL,
 status VARCHAR(32) NOT NULL,
 parent_id INTEGER,
 created_by INTEGER NOT NULL,
 created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT uq_decision_rule_version UNIQUE (tenant_id, version_no),
 FOREIGN KEY (tenant_id) REFERENCES tenants (id),
 FOREIGN KEY (parent_id) REFERENCES decision_rule_versions (id),
 FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE decision_reports (
 id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
 tenant_id INTEGER NOT NULL,
 project_id INTEGER NOT NULL,
 project_version_id INTEGER,
 rule_version_id INTEGER NOT NULL,
 fingerprint VARCHAR(64) NOT NULL,
 inputs JSON NOT NULL,
 rule_snapshot JSON NOT NULL,
 result JSON NOT NULL,
 verification_status VARCHAR(32) NOT NULL,
 created_by INTEGER NOT NULL,
 created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT uq_decision_report_inputs UNIQUE (project_id, fingerprint),
 FOREIGN KEY (tenant_id) REFERENCES tenants (id),
 FOREIGN KEY (project_id) REFERENCES projects (id),
 FOREIGN KEY (project_version_id) REFERENCES project_versions (id),
 FOREIGN KEY (rule_version_id) REFERENCES decision_rule_versions (id),
 FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE operating_records (
 id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
 tenant_id INTEGER NOT NULL,
 owner_id INTEGER NOT NULL,
 project_id INTEGER,
 kind VARCHAR(32) NOT NULL,
 record_key VARCHAR(128) NOT NULL,
 title VARCHAR(255) NOT NULL,
 payload JSON NOT NULL,
 result JSON,
 status VARCHAR(32) NOT NULL,
 revision INTEGER NOT NULL,
 created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT uq_operating_record_owner UNIQUE (tenant_id, owner_id, kind, record_key),
 FOREIGN KEY (tenant_id) REFERENCES tenants (id),
 FOREIGN KEY (owner_id) REFERENCES users (id),
 FOREIGN KEY (project_id) REFERENCES projects (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE project_grants (
 id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
 tenant_id INTEGER NOT NULL,
 project_id INTEGER NOT NULL,
 user_id INTEGER NOT NULL,
 group_code VARCHAR(64) NOT NULL,
 duties JSON,
 status VARCHAR(32),
 revision INTEGER NOT NULL,
 CONSTRAINT uq_project_grant_user UNIQUE (project_id, user_id),
 FOREIGN KEY (tenant_id) REFERENCES tenants(id),
 FOREIGN KEY (project_id) REFERENCES projects(id),
 FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE collaboration_items (
 id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
 tenant_id INTEGER NOT NULL,
 project_id INTEGER,
 version_id INTEGER,
 task_id INTEGER,
 owner_id INTEGER NOT NULL,
 recipient_id INTEGER NOT NULL,
 kind VARCHAR(64) NOT NULL,
 title VARCHAR(255) NOT NULL,
 payload JSON,
 status VARCHAR(64) NOT NULL,
 revision INTEGER NOT NULL,
 created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (tenant_id) REFERENCES tenants(id),
 FOREIGN KEY (project_id) REFERENCES projects(id),
 FOREIGN KEY (version_id) REFERENCES project_versions(id),
 FOREIGN KEY (task_id) REFERENCES tasks(id),
 FOREIGN KEY (owner_id) REFERENCES users(id),
 FOREIGN KEY (recipient_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE collaboration_history (
 id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
 tenant_id INTEGER NOT NULL,
 actor_id INTEGER NOT NULL,
 subject_type VARCHAR(64) NOT NULL,
 subject_id INTEGER NOT NULL,
 action VARCHAR(64) NOT NULL,
 `before` JSON,
 `after` JSON,
 created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (tenant_id) REFERENCES tenants(id),
 FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE collaboration_receipts (
 id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
 tenant_id INTEGER NOT NULL,
 user_id INTEGER NOT NULL,
 request_key VARCHAR(128) NOT NULL,
 fingerprint VARCHAR(64) NOT NULL,
 result JSON NOT NULL,
 CONSTRAINT uq_collaboration_request UNIQUE (tenant_id, user_id, request_key),
 FOREIGN KEY (tenant_id) REFERENCES tenants(id),
 FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE personal_records (
 id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
 tenant_id INTEGER NOT NULL,
 user_id INTEGER NOT NULL,
 type VARCHAR(32) NOT NULL,
 record_key VARCHAR(128) NOT NULL,
 payload JSON,
 revision INTEGER NOT NULL,
 CONSTRAINT uq_personal_record UNIQUE (tenant_id, user_id, type, record_key),
 FOREIGN KEY (tenant_id) REFERENCES tenants(id),
 FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE show_project_bindings (
 id INTEGER NOT NULL AUTO_INCREMENT PRIMARY KEY,
 tenant_id INTEGER NOT NULL,
 project_id INTEGER NOT NULL,
 show_id INTEGER NOT NULL,
 CONSTRAINT uq_bound_show UNIQUE (show_id),
 FOREIGN KEY (tenant_id) REFERENCES tenants(id),
 FOREIGN KEY (project_id) REFERENCES projects(id),
 FOREIGN KEY (show_id) REFERENCES shows(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ai_generations (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER,
	user_id INTEGER,
	type VARCHAR(64) NOT NULL,
	prompt TEXT NOT NULL,
	result TEXT NOT NULL,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_ai_generations_id ON ai_generations (id);

CREATE TABLE artists (
	id INTEGER NOT NULL AUTO_INCREMENT,
	name VARCHAR(255),
	tags VARCHAR(255),
	heat_score INTEGER,
	fan_count VARCHAR(64),
	risk_level INTEGER,
	profile JSON,
	PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_artists_name ON artists (name);
CREATE INDEX ix_artists_id ON artists (id);

CREATE TABLE artist_ranking_entries (
	id INTEGER NOT NULL AUTO_INCREMENT,
	source_key VARCHAR(128) NOT NULL,
	artist_id INTEGER NOT NULL,
	ranking_date DATE NOT NULL,
	display_name VARCHAR(255) NOT NULL,
	active BOOL NOT NULL,
	last_attempt_date DATE,
	last_success_date DATE,
	PRIMARY KEY (id),
	UNIQUE (source_key),
	UNIQUE (artist_id),
	FOREIGN KEY(artist_id) REFERENCES artists (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_artist_ranking_entries_last_attempt_date ON artist_ranking_entries (last_attempt_date);

CREATE TABLE tenants (
	id INTEGER NOT NULL AUTO_INCREMENT,
	name VARCHAR(255) NOT NULL,
	status VARCHAR(64),
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_tenants_id ON tenants (id);

CREATE TABLE shows (
	id INTEGER NOT NULL AUTO_INCREMENT,
	title VARCHAR(255),
	artist_id INTEGER,
	artist_name VARCHAR(255),
	city VARCHAR(128),
	date VARCHAR(64),
	venue VARCHAR(255),
	price VARCHAR(64),
	status VARCHAR(64),
	description TEXT,
	poster_url TEXT,
	PRIMARY KEY (id),
	FOREIGN KEY(artist_id) REFERENCES artists (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_shows_title ON shows (title);
CREATE INDEX ix_shows_id ON shows (id);

CREATE TABLE user_groups (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	name VARCHAR(255) NOT NULL,
	description TEXT,
	permission_set JSON,
	data_scope VARCHAR(64),
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_user_groups_id ON user_groups (id);

CREATE TABLE orders (
	id INTEGER NOT NULL AUTO_INCREMENT,
	show_id INTEGER,
	name VARCHAR(255),
	phone VARCHAR(64),
	tenant_id INTEGER,
	user_id INTEGER,
	status VARCHAR(32) NOT NULL DEFAULT 'registered',
	CONSTRAINT uq_orders_owner_show UNIQUE (tenant_id, user_id, show_id),
	PRIMARY KEY (id),
	FOREIGN KEY(show_id) REFERENCES shows (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_orders_id ON orders (id);

CREATE TABLE users (
	id INTEGER NOT NULL AUTO_INCREMENT,
	openid VARCHAR(128),
	unionid VARCHAR(128),
	account VARCHAR(255),
	name VARCHAR(255) NOT NULL,
	password_hash VARCHAR(128),
	phone VARCHAR(64),
	group_id INTEGER,
	group_code VARCHAR(64),
	artist_id INTEGER,
	status VARCHAR(64),
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	UNIQUE (openid),
	UNIQUE (unionid),
	UNIQUE (account),
	FOREIGN KEY(group_id) REFERENCES user_groups (id),
	FOREIGN KEY(artist_id) REFERENCES artists (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_users_id ON users (id);

CREATE TABLE projects (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	name VARCHAR(255) NOT NULL,
	type VARCHAR(64),
	status VARCHAR(64),
	artist_id INTEGER,
	artist_name VARCHAR(255),
	city VARCHAR(128),
	venue_id INTEGER,
	venue VARCHAR(255),
	source_project_id INTEGER,
	schedule VARCHAR(64),
	expected_attendance INTEGER,
	avg_ticket_price INTEGER,
	artist_fee INTEGER,
	venue_cost INTEGER,
	marketing_cost INTEGER,
	production_cost INTEGER,
	available_funds INTEGER,
	venue_capacity INTEGER,
	ticket_tiers JSON,
	conservative_occupancy_rate INTEGER,
	neutral_occupancy_rate INTEGER,
	optimistic_occupancy_rate INTEGER,
	current_version_id INTEGER,
	created_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(artist_id) REFERENCES artists (id),
	FOREIGN KEY(venue_id) REFERENCES venues (id),
	FOREIGN KEY(source_project_id) REFERENCES projects (id),
	FOREIGN KEY(created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_projects_id ON projects (id);

CREATE TABLE tenant_members (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	user_id INTEGER NOT NULL,
	`role` VARCHAR(64),
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_tenant_members_id ON tenant_members (id);

CREATE TABLE assumptions (
	id INTEGER NOT NULL AUTO_INCREMENT,
	project_id INTEGER NOT NULL,
	title VARCHAR(255) NOT NULL,
	content TEXT,
	confidence INTEGER,
	status VARCHAR(64),
	created_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_assumptions_id ON assumptions (id);

CREATE TABLE external_data_jobs (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	project_id INTEGER,
	source_type VARCHAR(64) NOT NULL,
	provider VARCHAR(64),
	query TEXT NOT NULL,
	purpose VARCHAR(128),
	status VARCHAR(64),
	parameters JSON,
	result JSON,
	error_message TEXT,
	requested_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	started_at DATETIME,
	completed_at DATETIME,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(requested_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_external_data_jobs_id ON external_data_jobs (id);

CREATE TABLE connector_definitions (
	id INTEGER NOT NULL AUTO_INCREMENT,
	`key` VARCHAR(128) NOT NULL,
	name VARCHAR(255) NOT NULL,
	source_kind VARCHAR(32) NOT NULL,
	domain VARCHAR(64) NOT NULL,
	description TEXT,
	builtin INTEGER NOT NULL DEFAULT 0,
	tenant_id INTEGER,
	auth_type VARCHAR(32) NOT NULL DEFAULT 'none',
	config_schema JSON,
	capabilities JSON,
	adapter_key VARCHAR(128),
	availability VARCHAR(32) NOT NULL DEFAULT 'adapter_required',
	human_verification_required INTEGER NOT NULL DEFAULT 1,
	version INTEGER NOT NULL DEFAULT 1,
	enabled INTEGER NOT NULL DEFAULT 1,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_connector_definitions_tenant_key UNIQUE (tenant_id, `key`),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_connector_definitions_id ON connector_definitions (id);
CREATE INDEX ix_connector_definitions_key ON connector_definitions (`key`);

CREATE TABLE data_sources (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	name VARCHAR(255) NOT NULL,
	source_kind VARCHAR(64) NOT NULL,
	connector_key VARCHAR(64) NOT NULL,
	definition_id INTEGER,
	status VARCHAR(64),
	credential_ref VARCHAR(512),
	schedule_config JSON,
	scope_config JSON,
	last_test_at DATETIME,
	last_test_result JSON,
	activated_at DATETIME,
	created_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_data_sources_tenant_name UNIQUE (tenant_id, name),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(definition_id) REFERENCES connector_definitions (id),
	FOREIGN KEY(created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_data_sources_id ON data_sources (id);

CREATE TABLE data_assets (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	project_id INTEGER,
	data_source_id INTEGER NOT NULL,
	asset_type VARCHAR(64) NOT NULL,
	source_uri TEXT,
	content_hash VARCHAR(255),
	captured_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	effective_until DATETIME,
	visibility VARCHAR(64),
	status VARCHAR(64),
	raw_payload_ref TEXT,
	created_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(data_source_id) REFERENCES data_sources (id),
	FOREIGN KEY(created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_data_assets_id ON data_assets (id);

CREATE TABLE data_records (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	asset_id INTEGER NOT NULL,
	entity_type VARCHAR(64) NOT NULL,
	entity_id VARCHAR(128) NOT NULL,
	metric_key VARCHAR(128) NOT NULL,
	value_json JSON,
	unit VARCHAR(64),
	observed_at DATETIME,
	confidence INTEGER,
	record_status VARCHAR(64),
	lineage JSON,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(asset_id) REFERENCES data_assets (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_data_records_id ON data_records (id);

CREATE TABLE data_quality_issues (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	asset_id INTEGER,
	record_id INTEGER,
	issue_type VARCHAR(64) NOT NULL,
	severity VARCHAR(64),
	details JSON,
	status VARCHAR(64),
	resolved_by INTEGER,
	resolved_at DATETIME,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(asset_id) REFERENCES data_assets (id),
	FOREIGN KEY(record_id) REFERENCES data_records (id),
	FOREIGN KEY(resolved_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_data_quality_issues_id ON data_quality_issues (id);

CREATE TABLE monitoring_rules (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	name VARCHAR(255) NOT NULL,
	rule_type VARCHAR(64) NOT NULL,
	condition_json JSON,
	severity_policy VARCHAR(64),
	notification_policy JSON,
	enabled INTEGER,
	version INTEGER,
	created_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_monitoring_rules_id ON monitoring_rules (id);

CREATE TABLE alert_events (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	project_id INTEGER,
	rule_id INTEGER NOT NULL,
	business_key VARCHAR(255) NOT NULL,
	severity VARCHAR(64),
	title VARCHAR(255) NOT NULL,
	summary TEXT,
	context JSON,
	status VARCHAR(64),
	source_record_ids JSON,
	dedupe_key VARCHAR(255) NOT NULL,
	triggered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	resolved_at DATETIME,
	PRIMARY KEY (id),
	CONSTRAINT uq_alert_events_tenant_dedupe_key UNIQUE (tenant_id, dedupe_key),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(rule_id) REFERENCES monitoring_rules (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_alert_events_id ON alert_events (id);

CREATE TABLE decision_snapshots (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	project_id INTEGER NOT NULL,
	project_version_id INTEGER,
	snapshot_type VARCHAR(64),
	input_lineage JSON,
	finance_result JSON,
	risk_summary JSON,
	alert_summary JSON,
	recommendation TEXT,
	created_by_type VARCHAR(64),
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(project_version_id) REFERENCES project_versions (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_decision_snapshots_id ON decision_snapshots (id);

CREATE TABLE project_work_events (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	project_id INTEGER NOT NULL,
	event_type VARCHAR(64) NOT NULL,
	business_key VARCHAR(255) NOT NULL,
	payload JSON,
	source_asset_id INTEGER,
	alert_event_id INTEGER,
	decision_snapshot_id INTEGER,
	status VARCHAR(64),
	processed_at DATETIME,
	idempotency_key VARCHAR(255) NOT NULL,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_project_work_events_tenant_idempotency UNIQUE (tenant_id, idempotency_key),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(source_asset_id) REFERENCES data_assets (id),
	FOREIGN KEY(alert_event_id) REFERENCES alert_events (id),
	FOREIGN KEY(decision_snapshot_id) REFERENCES decision_snapshots (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_project_work_events_id ON project_work_events (id);

CREATE TABLE project_work_plans (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	project_id INTEGER NOT NULL,
	version_no INTEGER NOT NULL,
	status VARCHAR(64),
	plan_json JSON,
	decision_snapshot_id INTEGER,
	created_from_event_id INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_project_work_plans_project_version UNIQUE (project_id, version_no),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(decision_snapshot_id) REFERENCES decision_snapshots (id),
	FOREIGN KEY(created_from_event_id) REFERENCES project_work_events (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_project_work_plans_id ON project_work_plans (id);

CREATE TABLE conversion_assumptions (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	scope_type VARCHAR(64) NOT NULL,
	scope_id VARCHAR(128) NOT NULL,
	funnel_stage_from VARCHAR(64) NOT NULL,
	funnel_stage_to VARCHAR(64) NOT NULL,
	rate JSON NOT NULL,
	segment JSON,
	evidence_ids JSON,
	confidence INTEGER,
	status VARCHAR(64),
	effective_from DATETIME,
	effective_until DATETIME,
	version_no INTEGER,
	created_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_conversion_assumptions_id ON conversion_assumptions (id);

CREATE TABLE case_outcomes (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	title VARCHAR(255) NOT NULL,
	artist_id INTEGER,
	city VARCHAR(128),
	venue_id INTEGER,
	outcome_label VARCHAR(64) NOT NULL,
	scenario JSON,
	revenue INTEGER,
	cost INTEGER,
	profit INTEGER,
	occupancy_rate JSON,
	failure_reason TEXT,
	evidence_ids JSON,
	created_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(artist_id) REFERENCES artists (id),
	FOREIGN KEY(venue_id) REFERENCES venues (id),
	FOREIGN KEY(created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_case_outcomes_id ON case_outcomes (id);

CREATE TABLE forecast_calibrations (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	project_id INTEGER NOT NULL,
	conversion_assumption_id INTEGER,
	forecast_metric VARCHAR(128) NOT NULL,
	forecast_value JSON,
	actual_value JSON,
	error_value JSON,
	segment JSON,
	status VARCHAR(64),
	candidate_rate JSON,
	approved_by INTEGER,
	approved_at DATETIME,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(conversion_assumption_id) REFERENCES conversion_assumptions (id),
	FOREIGN KEY(approved_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_forecast_calibrations_id ON forecast_calibrations (id);

CREATE TABLE facts (
	id INTEGER NOT NULL AUTO_INCREMENT,
	project_id INTEGER NOT NULL,
	title VARCHAR(255) NOT NULL,
	content TEXT,
	source VARCHAR(128),
	status VARCHAR(64),
	verified_by INTEGER,
	verified_comment TEXT,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	verified_at DATETIME,
	PRIMARY KEY (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(verified_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_facts_id ON facts (id);

CREATE TABLE gates (
	id INTEGER NOT NULL AUTO_INCREMENT,
	project_id INTEGER NOT NULL,
	name VARCHAR(255) NOT NULL,
	status VARCHAR(64),
	required_evidence TEXT,
	owner_group VARCHAR(64),
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(project_id) REFERENCES projects (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_gates_id ON gates (id);

CREATE TABLE project_versions (
	id INTEGER NOT NULL AUTO_INCREMENT,
	project_id INTEGER NOT NULL,
	version_no INTEGER NOT NULL,
	input_snapshot JSON NOT NULL,
	finance_result JSON,
	status VARCHAR(64),
	created_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_project_versions_id ON project_versions (id);

CREATE TABLE risks (
	id INTEGER NOT NULL AUTO_INCREMENT,
	project_id INTEGER NOT NULL,
	title VARCHAR(255) NOT NULL,
	level VARCHAR(64),
	mitigation TEXT,
	status VARCHAR(64),
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(project_id) REFERENCES projects (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_risks_id ON risks (id);

CREATE TABLE tasks (
	id INTEGER NOT NULL AUTO_INCREMENT,
	project_id INTEGER NOT NULL,
	assignee_id INTEGER,
	title VARCHAR(255) NOT NULL,
	description TEXT,
	due_date VARCHAR(64),
	status VARCHAR(64),
	result TEXT,
	evidence_ids JSON,
	rejection_reason TEXT,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(assignee_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_tasks_id ON tasks (id);

CREATE TABLE decisions (
	id INTEGER NOT NULL AUTO_INCREMENT,
	project_id INTEGER NOT NULL,
	version_id INTEGER NOT NULL,
	decision_type VARCHAR(64) NOT NULL,
	conditions TEXT,
	decided_by INTEGER,
	decided_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(version_id) REFERENCES project_versions (id),
	FOREIGN KEY(decided_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_decisions_id ON decisions (id);

CREATE TABLE evidences (
	id INTEGER NOT NULL AUTO_INCREMENT,
	project_id INTEGER NOT NULL,
	fact_id INTEGER,
	name VARCHAR(255) NOT NULL,
	file_url TEXT NOT NULL,
	evidence_type VARCHAR(64),
	source VARCHAR(128),
	status VARCHAR(64),
	meta JSON,
	uploaded_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(fact_id) REFERENCES facts (id),
	FOREIGN KEY(uploaded_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_evidences_id ON evidences (id);

CREATE TABLE oss_uploads (
	id INTEGER NOT NULL AUTO_INCREMENT,
	project_id INTEGER NOT NULL,
	fact_id INTEGER,
	provider VARCHAR(64),
	bucket VARCHAR(255),
	object_key VARCHAR(512) NOT NULL,
	file_name VARCHAR(255) NOT NULL,
	content_type VARCHAR(128),
	evidence_type VARCHAR(64),
	source VARCHAR(128),
	status VARCHAR(64),
	file_url TEXT,
	size INTEGER,
	checksum VARCHAR(255),
	meta JSON,
	created_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	completed_at DATETIME,
	PRIMARY KEY (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(fact_id) REFERENCES facts (id),
	FOREIGN KEY(created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_oss_uploads_id ON oss_uploads (id);

CREATE TABLE project_analysis_jobs (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	project_id INTEGER NOT NULL,
	version_id INTEGER,
	purpose VARCHAR(128),
	status VARCHAR(64),
	parameters JSON,
	result JSON,
	error_message TEXT,
	requested_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	started_at DATETIME,
	completed_at DATETIME,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(version_id) REFERENCES project_versions (id),
	FOREIGN KEY(requested_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_project_analysis_jobs_id ON project_analysis_jobs (id);

CREATE TABLE report_shares (
	id INTEGER NOT NULL AUTO_INCREMENT,
	project_id INTEGER NOT NULL,
	version_id INTEGER,
	token VARCHAR(128) NOT NULL,
	expires_in_days INTEGER,
	created_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(version_id) REFERENCES project_versions (id),
	UNIQUE (token),
	FOREIGN KEY(created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_report_shares_id ON report_shares (id);

CREATE TABLE document_parse_jobs (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	project_id INTEGER NOT NULL,
	evidence_id INTEGER NOT NULL,
	file_name VARCHAR(255) NOT NULL,
	file_kind VARCHAR(64),
	parse_scope VARCHAR(64),
	purpose VARCHAR(128),
	status VARCHAR(64),
	parameters JSON,
	result JSON,
	created_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	started_at DATETIME,
	completed_at DATETIME,
	PRIMARY KEY (id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(evidence_id) REFERENCES evidences (id),
	FOREIGN KEY(created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_document_parse_jobs_id ON document_parse_jobs (id);

CREATE TABLE venues (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	name VARCHAR(255) NOT NULL,
	city VARCHAR(128) NOT NULL,
	address VARCHAR(512),
	capacity INTEGER,
	quote INTEGER,
	fire_safety_status VARCHAR(64),
	transport_notes TEXT,
	source VARCHAR(128),
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_venues_tenant_city_name UNIQUE (tenant_id, city, name),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_venues_id ON venues (id);

CREATE TABLE tour_plans (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	name VARCHAR(255) NOT NULL,
	status VARCHAR(64),
	created_by INTEGER,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_tour_plans_tenant_name UNIQUE (tenant_id, name),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(created_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_tour_plans_id ON tour_plans (id);

CREATE TABLE tour_stops (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tour_plan_id INTEGER NOT NULL,
	project_id INTEGER,
	venue_id INTEGER,
	city VARCHAR(128) NOT NULL,
	sequence INTEGER NOT NULL,
	scheduled_at VARCHAR(64),
	status VARCHAR(64),
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_tour_stops_plan_sequence UNIQUE (tour_plan_id, sequence),
	FOREIGN KEY(tour_plan_id) REFERENCES tour_plans (id),
	FOREIGN KEY(project_id) REFERENCES projects (id),
	FOREIGN KEY(venue_id) REFERENCES venues (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_tour_stops_id ON tour_stops (id);

CREATE TABLE notifications (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	user_id INTEGER NOT NULL,
	business_key VARCHAR(255) NOT NULL,
	notification_type VARCHAR(64),
	title VARCHAR(255) NOT NULL,
	content TEXT,
	status VARCHAR(64),
	context JSON,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	read_at DATETIME,
	PRIMARY KEY (id),
	CONSTRAINT uq_notifications_recipient_key UNIQUE (tenant_id, user_id, business_key),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_notifications_id ON notifications (id);

CREATE TABLE project_actuals (
	id INTEGER NOT NULL AUTO_INCREMENT,
	project_id INTEGER NOT NULL,
	actual_attendance INTEGER,
	actual_revenue INTEGER,
	actual_cost INTEGER,
	actual_profit INTEGER,
	status VARCHAR(64),
	notes TEXT,
	settled_at DATETIME,
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_project_actuals_project UNIQUE (project_id),
	FOREIGN KEY(project_id) REFERENCES projects (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_project_actuals_id ON project_actuals (id);

CREATE TABLE ticketing_snapshots (
	id INTEGER NOT NULL AUTO_INCREMENT,
	project_id INTEGER NOT NULL,
	captured_at DATETIME NOT NULL,
	sold_count INTEGER NOT NULL,
	gross_revenue INTEGER,
	source VARCHAR(128) NOT NULL,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_ticketing_snapshots_project_time_source UNIQUE (project_id, captured_at, source),
	FOREIGN KEY(project_id) REFERENCES projects (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_ticketing_snapshots_id ON ticketing_snapshots (id);

CREATE TABLE user_settings (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	user_id INTEGER NOT NULL,
	locale VARCHAR(32),
	theme VARCHAR(32),
	notification_preferences JSON,
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_user_settings_tenant_user UNIQUE (tenant_id, user_id),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_user_settings_id ON user_settings (id);

CREATE TABLE privacy_consents (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	user_id INTEGER NOT NULL,
	scope VARCHAR(128) NOT NULL,
	granted INTEGER,
	policy_version VARCHAR(64),
	granted_at DATETIME,
	revoked_at DATETIME,
	PRIMARY KEY (id),
	CONSTRAINT uq_privacy_consents_tenant_user_scope UNIQUE (tenant_id, user_id, scope),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_privacy_consents_id ON privacy_consents (id);

CREATE TABLE member_invitations (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	invitee VARCHAR(255) NOT NULL,
	`role` VARCHAR(64),
	token VARCHAR(128) NOT NULL,
	status VARCHAR(64),
	invited_by INTEGER,
	expires_at DATETIME NOT NULL,
	created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_member_invitations_active_invitee UNIQUE (tenant_id, invitee, status),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	UNIQUE (token),
	FOREIGN KEY(invited_by) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_member_invitations_id ON member_invitations (id);

CREATE TABLE agent_permissions (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	user_id INTEGER NOT NULL,
	capability VARCHAR(128) NOT NULL,
	enabled INTEGER,
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_agent_permissions_tenant_user_capability UNIQUE (tenant_id, user_id, capability),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_agent_permissions_id ON agent_permissions (id);

CREATE TABLE project_drafts (
	id INTEGER NOT NULL AUTO_INCREMENT,
	tenant_id INTEGER NOT NULL,
	user_id INTEGER NOT NULL,
	draft_key VARCHAR(128) NOT NULL,
	payload JSON,
	current_step INTEGER,
	updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (id),
	CONSTRAINT uq_project_drafts_tenant_user_key UNIQUE (tenant_id, user_id, draft_key),
	FOREIGN KEY(tenant_id) REFERENCES tenants (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_project_drafts_id ON project_drafts (id);

CREATE TABLE audience_demands (
  id INTEGER NOT NULL AUTO_INCREMENT,
  tenant_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  artist_id INTEGER NOT NULL,
  city VARCHAR(128) NOT NULL,
  month VARCHAR(7) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CONSTRAINT uq_audience_demand_scope UNIQUE (tenant_id, user_id, artist_id, city, month),
  FOREIGN KEY (tenant_id) REFERENCES tenants (id),
  FOREIGN KEY (user_id) REFERENCES users (id),
  FOREIGN KEY (artist_id) REFERENCES artists (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_audience_demand_board ON audience_demands (tenant_id, city, month, status);

CREATE TABLE surveys (
  id INTEGER NOT NULL AUTO_INCREMENT,
  tenant_id INTEGER NOT NULL,
  owner_id INTEGER NOT NULL,
  public_token VARCHAR(64) NOT NULL,
  status VARCHAR(24) NOT NULL,
  revision INTEGER NOT NULL,
  draft_config JSON NOT NULL,
  published_version INTEGER,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  FOREIGN KEY(tenant_id) REFERENCES tenants (id),
  FOREIGN KEY(owner_id) REFERENCES users (id),
  UNIQUE (public_token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_survey_owner ON surveys (tenant_id, owner_id);

CREATE TABLE survey_versions (
  id INTEGER NOT NULL AUTO_INCREMENT,
  survey_id INTEGER NOT NULL,
  version INTEGER NOT NULL,
  config JSON NOT NULL,
  published_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT uq_survey_version UNIQUE (survey_id, version),
  FOREIGN KEY(survey_id) REFERENCES surveys (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE survey_participants (
  id INTEGER NOT NULL AUTO_INCREMENT,
  survey_id INTEGER NOT NULL,
  phone_digest VARCHAR(64) NOT NULL,
  masked_phone VARCHAR(24) NOT NULL,
  submission_count INTEGER NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT uq_survey_phone UNIQUE (survey_id, phone_digest),
  FOREIGN KEY(survey_id) REFERENCES surveys (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE survey_submissions (
  id INTEGER NOT NULL AUTO_INCREMENT,
  survey_id INTEGER NOT NULL,
  participant_id INTEGER NOT NULL,
  version INTEGER NOT NULL,
  submission_key VARCHAR(128) NOT NULL,
  content_digest VARCHAR(64) NOT NULL,
  phone_verified INTEGER NOT NULL,
  status VARCHAR(24) NOT NULL,
  invalid_reason VARCHAR(1000) NOT NULL,
  receipt JSON NOT NULL,
  submitted_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT uq_survey_submission_key UNIQUE (survey_id, submission_key),
  FOREIGN KEY(survey_id) REFERENCES surveys (id),
  FOREIGN KEY(participant_id) REFERENCES survey_participants (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_survey_submission_filter ON survey_submissions (survey_id, version, status, submitted_at);

CREATE TABLE survey_answers (
  id INTEGER NOT NULL AUTO_INCREMENT,
  submission_id INTEGER NOT NULL,
  question_id VARCHAR(64) NOT NULL,
  value JSON NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT uq_survey_answer UNIQUE (submission_id, question_id),
  FOREIGN KEY(submission_id) REFERENCES survey_submissions (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE survey_audits (
  id INTEGER NOT NULL AUTO_INCREMENT,
  survey_id INTEGER NOT NULL,
  actor_id INTEGER NOT NULL,
  action VARCHAR(32) NOT NULL,
  details JSON NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  FOREIGN KEY(survey_id) REFERENCES surveys (id),
  FOREIGN KEY(actor_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE brand_discovery (
  project_id INTEGER NOT NULL,
  tenant_id INTEGER NOT NULL,
  scope VARCHAR(24) NOT NULL,
  brand_user_ids JSON NOT NULL,
  rights_types JSON NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (project_id),
  FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE CASCADE,
  FOREIGN KEY(tenant_id) REFERENCES tenants (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_brand_discovery_tenant_id ON brand_discovery (tenant_id);

CREATE TABLE brand_interests (
  id INTEGER NOT NULL AUTO_INCREMENT,
  tenant_id INTEGER NOT NULL,
  project_id INTEGER NOT NULL,
  brand_user_id INTEGER NOT NULL,
  note VARCHAR(1000) NOT NULL,
  status VARCHAR(24) NOT NULL,
  review_note VARCHAR(500) NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT uq_brand_interest_project_user UNIQUE (project_id, brand_user_id),
  FOREIGN KEY(tenant_id) REFERENCES tenants (id),
  FOREIGN KEY(project_id) REFERENCES projects (id) ON DELETE CASCADE,
  FOREIGN KEY(brand_user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_brand_interests_tenant_id ON brand_interests (tenant_id);

SET FOREIGN_KEY_CHECKS = 1;
