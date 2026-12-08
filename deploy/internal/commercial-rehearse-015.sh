#!/usr/bin/env bash
# HandyOS Commercial schema rehearsal on an OFFLINE RESTORED COPY ONLY.
# Reads production via pg_dump; never connects to production with psql.
# Writes migration 015 solely to disposable PostgreSQL with --network none.
# Does NOT count as off-host S3 recoverability evidence.
set -Eeuo pipefail
umask 077
cd "${HANDYOS_REPO_DIR:-/home/ubuntu/HandyOS}"
fail(){ echo "HANDYOS_COMMERCIAL_REHEARSAL_BLOCKED: $1" >&2; exit 1; }
for bin in sudo docker mktemp sha256sum;do command -v "$bin" >/dev/null || fail "Missing dependency";done
[[ -f deploy/internal/.env && -f deploy/internal/private/app.env ]] || fail "HandyOS configuration missing"
migration="backend/migrations/015_commercial_source_and_milestones.sql"
[[ -f "$migration" ]] || fail "Migration 015 source missing"
dc=(sudo -n docker compose --env-file deploy/internal/.env -f deploy/internal/compose.yaml)
"${dc[@]}" config --quiet || fail "Compose config invalid"
prod_id="$("${dc[@]}" ps -q db)"
[[ -n "$prod_id" ]] || fail "Production DB container missing"
[[ "$(sudo -n docker inspect -f '{{.State.Health.Status}}' "$prod_id")" == "healthy" ]] ||
 fail "Production DB unhealthy"
sudo -n docker image inspect postgres:16-alpine >/dev/null ||
 fail "Postgres 16-alpine image must already exist; no pull on production"
temp="$(mktemp -d /tmp/handyos-commercial-rehearsal-XXXXXXXX)"
container="handyos-commercial-rehearsal-$$"
volume="handyos-commercial-rehearsal-data-$$"
started=0
vol_created=0
cleanup(){
 local code="$?"
 trap - EXIT
 if [[ "$started" == 1 ]];then sudo -n docker rm -f "$container" >/dev/null 2>&1 || code=1;fi
 if [[ "$vol_created" == 1 ]];then sudo -n docker volume rm "$volume" >/dev/null 2>&1 || code=1;fi
 rm -f "$temp/backup.dump" || code=1
 rmdir "$temp" || code=1
 if [[ "$code" == 0 ]];then
  echo "HANDYOS_COMMERCIAL_015_ISOLATED_REHEARSAL_PASS"
  echo "TEMP_DUMP_AND_VOLUME_REMOVED=YES"
 else
  echo "HANDYOS_COMMERCIAL_015_ISOLATED_REHEARSAL_NOT_VERIFIED" >&2
 fi
 exit "$code"
}
trap cleanup EXIT
echo "HANDYOS_COMMERCIAL_REHEARSAL_STARTED"
echo "MIGRATION_SHA256=$(sha256sum "$migration" | cut -d' ' -f1)"
# No persistent data beyond the encrypted/limited host temporary directory.
"${dc[@]}" exec -T db pg_dump -U handyos_admin -d handyos \
 --format=custom --no-owner --no-acl > "$temp/backup.dump" ||
 fail "Production read-only dump failed"
[[ "$(stat -c%s "$temp/backup.dump")" -gt 1024 ]] || fail "Dump incomplete"
sudo -n docker volume create "$volume" >/dev/null || fail "Temporary volume creation failed"
vol_created=1
sudo -n docker run -d --rm --pull=never --name "$container" --network none \
 --security-opt no-new-privileges -e POSTGRES_HOST_AUTH_METHOD=trust \
 -v "$volume:/var/lib/postgresql/data" \
 -v "$temp/backup.dump:/restore.dump:ro" postgres:16-alpine >/dev/null ||
 fail "Offline restore container start failed"
started=1
ready=0
for _ in $(seq 1 30);do
 if sudo -n docker exec "$container" pg_isready -U postgres -d postgres >/dev/null 2>&1;then ready=1;break;fi
 sleep 1
done
[[ "$ready" == 1 ]] || fail "Offline restore DB not ready"
sudo -n docker exec "$container" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 \
 -c 'CREATE ROLE handyos_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS' >/dev/null ||
 fail "Restore-only role setup failed"
sudo -n docker exec "$container" pg_restore --exit-on-error --no-owner --no-acl \
 -U postgres -d postgres /restore.dump >/dev/null || fail "Offline restore failed"
# Fail closed if the source backup is already at migration 015; never apply twice.
absent="$(sudo -n docker exec "$container" psql -X -U postgres -d postgres -At \
 -v ON_ERROR_STOP=1 -c "select case when to_regclass('public.commercial_source_documents') is null and to_regclass('public.commercial_payment_milestones') is null then 'YES' else 'NO' end")" ||
 fail "Offline schema preflight failed"
[[ "$absent" == "YES" ]] || fail "Migration 015 already present in restored copy; not a first-application rehearsal"
# Supply the reviewed migration from the HOST over stdin, to OFFLINE container only.
sudo -n docker exec -i "$container" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 \
 -f - < "$migration" >/dev/null || fail "Migration 015 failed in offline restore"
# Only schema/catalog metadata. No production user or customer rows output.
proof="$(sudo -n docker exec "$container" psql -X -U postgres -d postgres -At \
 -v ON_ERROR_STOP=1 -c "select
  case when to_regclass('public.commercial_source_documents') is not null
    and to_regclass('public.commercial_payment_milestones') is not null
    and (select relrowsecurity and relforcerowsecurity from pg_class where oid='public.commercial_source_documents'::regclass)
    and (select relrowsecurity and relforcerowsecurity from pg_class where oid='public.commercial_payment_milestones'::regclass)
    and has_table_privilege('handyos_runtime','commercial_source_documents','SELECT')
    and has_table_privilege('handyos_runtime','commercial_payment_milestones','SELECT')
    and not has_table_privilege('handyos_runtime','commercial_source_documents','INSERT')
    and not has_table_privilege('handyos_runtime','commercial_payment_milestones','INSERT')
    and not has_table_privilege('handyos_runtime','commercial_source_documents','UPDATE')
    and not has_table_privilege('handyos_runtime','commercial_payment_milestones','UPDATE')
    and not has_table_privilege('handyos_runtime','commercial_source_documents','DELETE')
    and not has_table_privilege('handyos_runtime','commercial_payment_milestones','DELETE')
    then 'PASS' else 'FAIL' end")" ||
 fail "Offline catalog proof failed"
[[ "$proof" == "PASS" ]] || fail "Offline commercial schema/permissions invalid"
echo "OFFLINE_MIGRATION_015=PASS"
echo "RLS_AND_RUNTIME_READONLY=PASS"
echo "RESTORE_NETWORK=NONE"
echo "PRODUCTION_SQL_WRITES=NONE"
echo "OFF_HOST_S3_RESTORE=NOT_TESTED"
