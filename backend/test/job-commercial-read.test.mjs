import test from "node:test";
import assert from "node:assert/strict";
import {dispatchJobCommercial} from "../src/job-commercial-read.mjs";
const tenant="11111111-1111-4111-8111-111111111111",job="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",id="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ctx={tenant_id:tenant,role:"owner"};
const path="/v1/jobs/"+job+"/commercial";
function setup({empty=false,otherTenant=false,badSum=false}={}){
 const calls=[];
 const db={query:async(sql,values)=>{
  calls.push({sql,values});
  if(sql.startsWith("select id from jobs"))return {rowCount:otherTenant?0:1,rows:otherTenant?[]:[{id:job}]};
  if(sql.includes("from commercial_source_documents"))return {rowCount:empty?0:1,rows:empty?[]:[{
   id,version:1,source_kind:"tax_invoice",source_number:"SYNTHETIC-001",
   source_date:"2026-12-04",source_sha256:"a".repeat(64),
   acceptance_provenance:"owner_reported",acceptance_recorded_on:null,
   amount_ex_gst_cents:"3000000",gst_cents:"300000",total_inc_gst_cents:"3300000"
  }]};
  if(sql.includes("from commercial_payment_milestones"))return {rowCount:1,rows:[{
   id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",ordinal:1,label:"Synthetic total",
   trigger_kind:"completion",trigger_on:null,gross_amount_cents:badSum?"100":"3300000"
  }]};
  throw Error("Unexpected SQL");
 }};
 return {db,calls};
}
test("Commercial reads exact tenant+Job, preserves TAX INVOICE and never claims payment",async()=>{
 const {db,calls}=setup();
 const value=await dispatchJobCommercial({method:"GET",path,ctx,db});
 assert.equal(value.documents[0].kind,"tax_invoice");
 assert.equal(value.documents[0].acceptanceProvenance,"owner_reported");
 assert.equal(value.documents[0].milestones[0].paymentStatus,"unreconciled");
 assert.equal(value.documents[0].scheduleReconciled,true);
 assert.equal(value.paymentLedgerLinked,false);
 assert.ok(calls.every(x=>x.sql.trim().startsWith("select")));
 assert.deepEqual(calls[1].values,[tenant,job]);
 assert.deepEqual(calls[2].values,[tenant,job,id]);
});
test("No commercial sources gives explicit empty state; mismatch cannot be approved",async()=>{
 const empty=await dispatchJobCommercial({method:"GET",path,ctx,db:setup({empty:true}).db});
 assert.deepEqual(empty.documents,[]);
 const incomplete=await dispatchJobCommercial({method:"GET",path,ctx,db:setup({badSum:true}).db});
 assert.equal(incomplete.documents[0].scheduleReconciled,false);
});
test("Worker, homeowner, POST and foreign-tenant jobs are denied",async()=>{
 for(const role of ["worker","homeowner"]){
  const {db,calls}=setup();
  await assert.rejects(dispatchJobCommercial({method:"GET",path,ctx:{...ctx,role},db}),e=>e.status===403);
  assert.equal(calls.length,0);
 }
 const noJob=setup({otherTenant:true});
 await assert.rejects(dispatchJobCommercial({method:"GET",path,ctx,db:noJob.db}),e=>e.status===404);
 assert.equal(noJob.calls.length,1);
 const post=setup();
 await assert.rejects(dispatchJobCommercial({method:"POST",path,ctx,db:post.db}),e=>e.status===404);
 assert.equal(post.calls.length,0);
});
