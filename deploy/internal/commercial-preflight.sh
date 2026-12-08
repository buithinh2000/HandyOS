#!/usr/bin/env bash
# HandyOS Commercial Gate 2 deployment preflight. STRICTLY READ-ONLY.
# No migration, backup, file upload, secrets, restart, Git fetch or DB write.
# Print catalog booleans and candidate counts only, never customer/job details.
set -Eeuo pipefail
cd "${HANDYOS_REPO_DIR:-/home/ubuntu/HandyOS}"
fail(){ printf 'COMMERCIAL_PREFLIGHT_BLOCKED=%s\n' "$1" >&2; exit 1; }
[[ -f deploy/internal/.env && -f deploy/internal/private/app.env ]] ||
 fail "HANDYOS_CONFIG_MISSING"
[[ -f backend/migrations/015_commercial_source_and_milestones.sql ]] ||
 fail "MIGRATION_015_SOURCE_MISSING"
for cmd in sudo docker git;do command -v "$cmd" >/dev/null 2>&1 || fail "MISSING_TOOL";done
dc=(sudo -n docker compose --env-file deploy/internal/.env -f deploy/internal/compose.yaml)
"${dc[@]}" config --quiet || fail "COMPOSE_INVALID"
db="$("${dc[@]}" ps -q db)"
[[ -n "$db" ]] || fail "DATABASE_CONTAINER_MISSING"
[[ "$(sudo -n docker inspect -f '{{.State.Health.Status}}' "$db")" == "healthy" ]] ||
 fail "DATABASE_NOT_HEALTHY"
echo '=== HANDYOS COMMERCIAL READ-ONLY PREFLIGHT ==='
echo "SOURCE_SHA=$(git rev-parse HEAD)"
echo 'PRODUCTION_MUTATION=NONE'
# -X disables psqlrc, -A -t produces machine-readable output, ON_ERROR_STOP
# causes fail-closed errors. Explicit read-only txn blocks accidental DML.
sql="BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
select 'SCHEMA_015_DOCUMENTS='||case when to_regclass('public.commercial_source_documents') is null then 'ABSENT' else 'PRESENT' end;
select 'SCHEMA_015_MILESTONES='||case when to_regclass('public.commercial_payment_milestones') is null then 'ABSENT' else 'PRESENT' end;
select 'LEGACY_QUOTES='||case when to_regclass('public.quotes') is null then 'MISSING' else 'PRESENT' end;
select 'LEGACY_CLAIMS='||case when to_regclass('public.progress_claims') is null then 'MISSING' else 'PRESENT' end;
select 'LEGACY_PAYMENTS='||case when to_regclass('public.payments') is null then 'MISSING' else 'PRESENT' end;
select 'CONTRACT_RECEIPTS='||case when to_regclass('public.job_contract_receipts') is null then 'MISSING' else 'PRESENT' end;
select 'COMMERCIAL_MIGRATION_SOURCE_SHA256='||encode(digest(pg_read_file('backend/migrations/015_commercial_source_and_milestones.sql')::bytea,'sha256'),'hex');"
# Do not let the DB process read the host filesystem; hash the migration only
# on the host, then use read-only SQL for catalog and aggregate counts.
sql="${sql%%select 'COMMERCIAL_MIGRATION_SOURCE_SHA256='*}"
sql+="select 'JOBS_COUNT='||count(*)::text from jobs;
select 'WILLIAM_NAME_CANDIDATES='||count(*)::text from jobs
 where name ilike '%james%' or name ilike '%stradale%' or name ilike '%stardale%';
COMMIT;"
printf 'MIGRATION_015_SHA256=%s\n' "$(sha256sum backend/migrations/015_commercial_source_and_milestones.sql | cut -d' ' -f1)"
"${dc[@]}" exec -T db psql -X -U handyos_admin -d handyos -A -t -v ON_ERROR_STOP=1 -c "$sql" ||
 fail "CATALOG_READ_FAILED"
echo 'WILLIAM_JOB_ID=NOT_SELECTED'
echo 'PAYMENT_RECONCILIATION=NOT_VERIFIED'
echo 'OFF_HOST_BACKUP_RESTORE=NOT_VERIFIED_BY_THIS_PREFLIGHT'
echo 'MIGRATION_015_APPLIED_BY_THIS_SCRIPT=NO'
echo 'COMMERCIAL_READONLY_PREFLIGHT_DONE'
