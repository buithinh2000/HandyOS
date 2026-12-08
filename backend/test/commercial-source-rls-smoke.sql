-- CI only. Synthetic fixtures prove immutable commercial source/milestone
-- documents are scoped to the existing Job; no payment ledger writes.
begin;
insert into commercial_source_documents
(tenant_id,job_id,version,source_kind,source_number,source_date,
 source_sha256,acceptance_provenance,amount_ex_gst_cents,gst_cents,
 total_inc_gst_cents,created_by)
values
('11111111-1111-4111-8111-111111111111',
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',1,
 'tax_invoice','TEST-001','2026-12-04',repeat('a',64),
 'owner_reported',3000000,300000,3300000,'synthetic-test');
insert into commercial_payment_milestones
(tenant_id,job_id,source_document_id,ordinal,label,trigger_kind,trigger_on,gross_amount_cents)
select tenant_id,job_id,id,1,'Booking','booking',null,100000
from commercial_source_documents where source_number='TEST-001';
insert into commercial_payment_milestones
(tenant_id,job_id,source_document_id,ordinal,label,trigger_kind,trigger_on,gross_amount_cents)
select tenant_id,job_id,id,2,'Procurement','calendar_date','2026-12-30',890000
from commercial_source_documents where source_number='TEST-001';
insert into commercial_payment_milestones
(tenant_id,job_id,source_document_id,ordinal,label,trigger_kind,trigger_on,gross_amount_cents)
select tenant_id,job_id,id,3,'Walls and painting','progress',null,990000
from commercial_source_documents where source_number='TEST-001';
insert into commercial_payment_milestones
(tenant_id,job_id,source_document_id,ordinal,label,trigger_kind,trigger_on,gross_amount_cents)
select tenant_id,job_id,id,4,'Completion','completion',null,1320000
from commercial_source_documents where source_number='TEST-001';
do $$
begin
 if (select count(*) from commercial_source_documents)<>1 then raise exception 'Source not inserted';end if;
 if (select sum(gross_amount_cents) from commercial_payment_milestones)<>3300000
 then raise exception 'Milestones mismatch';end if;
 if (select count(*) from quotes)<>0 or
    (select count(*) from progress_claims)<>0 or
    (select count(*) from payments)<>0
 then raise exception 'Schema wrote legacy billing data';end if;
 -- A document with the wrong tenant/job must fail at the composite FK.
 begin
  insert into commercial_source_documents
   (tenant_id,job_id,version,source_kind,source_number,source_date,
    source_sha256,amount_ex_gst_cents,gst_cents,total_inc_gst_cents,created_by)
  values('11111111-1111-4111-8111-111111111111',
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',2,'quotation','WRONG-TENANT',
   '2026-12-04',repeat('b',64),100,10,110,'synthetic-test');
  raise exception 'Cross-tenant job was permitted';
 exception when foreign_key_violation then null;
 end;
 begin
  insert into commercial_payment_milestones
  (tenant_id,job_id,source_document_id,ordinal,label,trigger_kind,gross_amount_cents)
  select '22222222-2222-4222-8222-222222222222',job_id,id,5,'WRONG','other',100
   from commercial_source_documents where source_number='TEST-001';
  raise exception 'Cross-tenant milestone was permitted';
 exception when foreign_key_violation then null;
 end;
 begin
  insert into commercial_source_documents
   (tenant_id,job_id,version,source_kind,source_number,source_date,
    source_sha256,amount_ex_gst_cents,gst_cents,total_inc_gst_cents,created_by)
  values('11111111-1111-4111-8111-111111111111',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',2,'quotation','BAD-TOTAL',
   '2026-12-04',repeat('b',64),100,10,100,'synthetic-test');
  raise exception 'Wrong GST total permitted';
 exception when check_violation then null;
 end;
end $$;
set local role handyos_runtime;
select set_config('app.actor_sub','test-owner-123',true);
select set_config('app.tenant_id','11111111-1111-4111-8111-111111111111',true);
select set_config('app.actor_role','owner',true);
do $$ begin
 if (select count(*) from commercial_source_documents)<>1 then
  raise exception 'Owner cannot read own commercial document';end if;
 if (select count(*) from commercial_payment_milestones)<>4 then
  raise exception 'Owner cannot read own milestone schedule';end if;
 if has_table_privilege('handyos_runtime','commercial_source_documents','INSERT')
  or has_table_privilege('handyos_runtime','commercial_payment_milestones','INSERT')
  or has_table_privilege('handyos_runtime','commercial_source_documents','UPDATE')
  or has_table_privilege('handyos_runtime','commercial_payment_milestones','DELETE')
 then raise exception 'Runtime may write source metadata prematurely';end if;
end $$;
select set_config('app.actor_role','worker',true);
do $$ begin
 if (select count(*) from commercial_source_documents)<>0 or
    (select count(*) from commercial_payment_milestones)<>0
 then raise exception 'Worker saw private commercial documents';end if;
end $$;
select set_config('app.actor_role','homeowner',true);
do $$ begin
 if (select count(*) from commercial_source_documents)<>0 or
    (select count(*) from commercial_payment_milestones)<>0
 then raise exception 'Homeowner saw private commercial documents';end if;
end $$;
select set_config('app.actor_role','manager',true);
do $$ begin
 if (select count(*) from commercial_source_documents)<>1 then
  raise exception 'Manager own-tenant read failed';end if;
end $$;
select set_config('app.tenant_id','22222222-2222-4222-8222-222222222222',true);
do $$ begin
 if (select count(*) from commercial_source_documents)<>0 or
    (select count(*) from commercial_payment_milestones)<>0
 then raise exception 'Cross-tenant source leaked';end if;
end $$;
rollback;
