-- HandyOS Commercial Gate 1B: historical source document and accepted milestone
-- metadata only. Does NOT add a second payment/receipts ledger, alter existing
-- quotes/progress_claims/payments, or backfill any real customer record.
-- Production apply requires separate owner gate, verified off-host backup,
-- isolated restore, and schema preflight. SOURCE ONLY.
begin;
create table commercial_source_documents (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null,
 job_id uuid not null,
 version integer not null check(version between 1 and 10000),
 source_kind text not null check(source_kind in ('quotation','tax_invoice','contract','other')),
 source_number text not null check(length(trim(source_number)) between 1 and 80),
 source_date date not null,
 source_sha256 text not null check(source_sha256 ~ '^[a-f0-9]{64}$'),
 acceptance_provenance text not null default 'unknown'
  check(acceptance_provenance in ('unknown','owner_reported','verified_signed','verified_email','verified_message')),
 acceptance_recorded_on date,
 amount_ex_gst_cents bigint not null check(amount_ex_gst_cents>=0),
 gst_cents bigint not null check(gst_cents>=0),
 total_inc_gst_cents bigint not null check(total_inc_gst_cents>0),
 created_by text not null,
 created_at timestamptz not null default now(),
 constraint commercial_source_total_check
  check(amount_ex_gst_cents+gst_cents=total_inc_gst_cents),
 constraint commercial_acceptance_check
  check(acceptance_provenance not in ('verified_signed','verified_email','verified_message')
     or acceptance_recorded_on is not null),
 unique(tenant_id,id),
 unique(tenant_id,job_id,id),
 unique(tenant_id,job_id,version),
 constraint commercial_source_job_fk foreign key(tenant_id,job_id)
  references jobs(tenant_id,id)
);
create unique index commercial_source_unique_reference
 on commercial_source_documents(tenant_id,job_id,source_kind,source_number,source_sha256);
create index commercial_source_job_versions
 on commercial_source_documents(tenant_id,job_id,version desc);

create table commercial_payment_milestones (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null,
 job_id uuid not null,
 source_document_id uuid not null,
 ordinal smallint not null check(ordinal between 1 and 30),
 label text not null check(length(trim(label)) between 1 and 180),
 trigger_kind text not null
  check(trigger_kind in ('booking','calendar_date','before_procurement','progress','completion','other')),
 trigger_on date,
 gross_amount_cents bigint not null check(gross_amount_cents>0),
 -- Payment status is DERIVED from claim/receipt ledgers in future Gate 3,
 -- not independently mutable on the agreed schedule.
 created_at timestamptz not null default now(),
 unique(tenant_id,id),
 unique(tenant_id,source_document_id,ordinal),
 constraint commercial_milestone_job_fk foreign key(tenant_id,job_id)
  references jobs(tenant_id,id),
 constraint commercial_milestone_document_fk
  foreign key(tenant_id,job_id,source_document_id)
  references commercial_source_documents(tenant_id,job_id,id),
 constraint commercial_milestone_trigger_check
  check((trigger_kind='calendar_date' and trigger_on is not null) or
        (trigger_kind<>'calendar_date' and trigger_on is null))
);
create index commercial_milestone_by_document
 on commercial_payment_milestones(tenant_id,source_document_id,ordinal);

-- No INSERT/UPDATE/DELETE for runtime until the audited API and
-- validated atomic import of an entire version + exact total is implemented.
alter table commercial_source_documents enable row level security;
alter table commercial_source_documents force row level security;
create policy commercial_source_owner_read on commercial_source_documents
 for select to handyos_runtime
 using(tenant_id::text=nullif(current_setting('app.tenant_id',true),'')
  and nullif(current_setting('app.actor_role',true),'') in ('owner','manager'));
alter table commercial_payment_milestones enable row level security;
alter table commercial_payment_milestones force row level security;
create policy commercial_milestone_owner_read on commercial_payment_milestones
 for select to handyos_runtime
 using(tenant_id::text=nullif(current_setting('app.tenant_id',true),'')
  and nullif(current_setting('app.actor_role',true),'') in ('owner','manager'));
grant select on commercial_source_documents,commercial_payment_milestones to handyos_runtime;
commit;
