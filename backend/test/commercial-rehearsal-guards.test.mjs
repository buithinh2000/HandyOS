import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../../deploy/internal/commercial-rehearse-015.sh",import.meta.url),"utf8");
test("commercial migration rehearsal never applies SQL to live DB",()=>{
 assert.match(source,/exec -T db pg_dump/);
 assert.doesNotMatch(source,/exec -T db psql/);
 assert.match(source,/--network none/);
 assert.match(source,/--pull=never/);
 assert.match(source,/pg_restore --exit-on-error/);
 assert.match(source,/pg_dump -U handyos_admin -d handyos/);
 assert.match(source,/OFF_HOST_S3_RESTORE=NOT_TESTED/);
});
test("migration applies only to disposable container and tests RLS",()=>{
 assert.match(source,/docker exec -i "\$container" psql/);
 assert.match(source,/commercial_source_documents/);
 assert.match(source,/commercial_payment_milestones/);
 assert.match(source,/relforcerowsecurity/);
 assert.match(source,/not has_table_privilege/);
 assert.match(source,/trap cleanup EXIT/);
 assert.match(source,/sudo -n docker volume rm/);
});
