// HandyOS Commercial Gate 2: authenticated tenant-scoped READ ONLY.
// Source evidence and agreed schedule; no assumed payment status, no new ledger.
// The RLS-protected commercial schema migration 015 is a required prerequisite.
import {HttpError,ensureUuid} from "./domain.mjs";
const ROUTE=/^\/v1\/jobs\/([0-9a-f-]{36})\/commercial$/i;
function audCents(value){
 const num=Number(value);
 if(!Number.isSafeInteger(num)||num<0||num>100000000000)throw new HttpError(503,"Invalid commercial amount");
 return num;
}
function day(value){
 if(value instanceof Date)return value.toISOString().slice(0,10);
 if(typeof value==="string"&&/^\d{4}-\d{2}-\d{2}/.test(value))return value.slice(0,10);
 throw new HttpError(503,"Invalid commercial date");
}
function mapSource(row){
 const amounts={exGstCents:audCents(row.amount_ex_gst_cents),
  gstCents:audCents(row.gst_cents),incGstCents:audCents(row.total_inc_gst_cents)};
 if(amounts.exGstCents+amounts.gstCents!==amounts.incGstCents)
  throw new HttpError(503,"Commercial totals do not reconcile");
 return {id:row.id,version:Number(row.version),kind:row.source_kind,
  number:row.source_number,documentDate:day(row.source_date),
  sha256:row.source_sha256,
  acceptanceProvenance:row.acceptance_provenance,
  acceptanceRecordedOn:row.acceptance_recorded_on?day(row.acceptance_recorded_on):null,
  amounts};
}
export async function dispatchJobCommercial({method,path,ctx,db}={}){
 const match=ROUTE.exec(path||"");if(!match)return null;
 if(method!=="GET")throw new HttpError(404,"Commercial route unavailable");
 if(!["owner","manager"].includes(ctx?.role))throw new HttpError(403,"Commercial records restricted to management");
 const tenant=ensureUuid(ctx.tenant_id),jobId=ensureUuid(match[1]);
 const owned=await db.query("select id from jobs where tenant_id=$1 and id=$2",[tenant,jobId]);
 if(owned.rowCount!==1)throw new HttpError(404,"Job not found");
 const sources=await db.query(`select id,version,source_kind,source_number,source_date,source_sha256,
 acceptance_provenance,acceptance_recorded_on,amount_ex_gst_cents,gst_cents,total_inc_gst_cents
 from commercial_source_documents where tenant_id=$1 and job_id=$2
 order by version desc limit 31`,[tenant,jobId]);
 if(sources.rows.length>30)throw new HttpError(409,"Too many commercial documents; review required");
 const documents=[];
 for(const row of sources.rows){
  const source=mapSource(row);
  const result=await db.query(`select id,ordinal,label,trigger_kind,trigger_on,gross_amount_cents
   from commercial_payment_milestones where tenant_id=$1 and job_id=$2
   and source_document_id=$3 order by ordinal limit 31`,[tenant,jobId,row.id]);
  if(result.rows.length>30)throw new HttpError(409,"Too many commercial milestones");
  const schedule=result.rows.map(x=>({
   id:x.id,order:Number(x.ordinal),label:x.label,
   trigger:x.trigger_kind,triggerDate:x.trigger_on?day(x.trigger_on):null,
   grossAmountCents:audCents(x.gross_amount_cents),
   // Derived statuses require reconciliation with existing receipts/claims in Gate 3.
   paymentStatus:"unreconciled"
  }));
  const sum=schedule.reduce((total,x)=>total+x.grossAmountCents,0);
  documents.push({...source,milestones:schedule,
   scheduleReconciled:schedule.length>0&&sum===source.amounts.incGstCents});
 }
 return {jobId,documents,paymentLedgerLinked:false,
  note:"Source documents and agreed schedule only. Check existing claims and receipts before marking any amount as requested or received."};
}
