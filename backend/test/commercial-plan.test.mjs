import test from "node:test";
import assert from "node:assert/strict";
import {validateCommercialPlan} from "../src/commercial-plan.mjs";
const sample=()=>({
 source:{kind:"tax_invoice",number:"INVOICE-EXAMPLE-123",documentDate:"2026-12-04",sha256:"a".repeat(64)},
 amounts:{exGstCents:3000000,gstCents:300000,incGstCents:3300000},
 acceptance:{evidence:"owner_reported",recordedAt:null},
 milestones:[
  {name:"Booking",trigger:"booking",amountCents:100000},
  {name:"Materials and start confirmation",trigger:"calendar_date",triggerDate:"2026-12-30",amountCents:890000},
  {name:"Walls and paint",trigger:"progress",amountCents:990000},
  {name:"Completion and clean up",trigger:"completion",amountCents:1320000}
 ]
});
test("source TAX INVOICE identity is preserved, not promoted to a signed quote",()=>{
 const plan=validateCommercialPlan(sample());
 assert.equal(plan.source.kind,"tax_invoice");
 assert.equal(plan.acceptance.evidence,"owner_reported");
 assert.equal(plan.acceptance.recordedAt,null);
 assert.equal(plan.amounts.grossCents,3300000);
 assert.equal(plan.milestones.reduce((s,m)=>s+m.amountCents,0),3300000);
 assert.equal(plan.milestones[1].triggerDate,"2026-12-30");
 assert.ok(Object.isFrozen(plan)&&Object.isFrozen(plan.milestones));
 assert.ok(plan.milestones.every(x=>x.state==="not_sent"));
});
test("financial totals and milestones must reconcile without rounding float money",()=>{
 for(const change of [
  p=>p.amounts.incGstCents++,
  p=>p.amounts.gstCents++,
  p=>p.milestones[2].amountCents--,
  p=>p.milestones[0].amountCents=10.5,
  p=>p.milestones=[],
  p=>p.milestones[0].amountCents=-100,
  p=>p.milestones[0].amountCents=Number.MAX_SAFE_INTEGER
 ]){
  const p=sample();change(p);
  assert.throws(()=>validateCommercialPlan(p),/Invalid commercial plan/);
 }
});
test("unknown acceptance and owner-reported acceptance never invent signed evidence",()=>{
 const p=sample();p.acceptance.evidence="unknown";
 assert.equal(validateCommercialPlan(p).acceptance.evidence,"unknown");
 p.acceptance.evidence="verified_signed";
 assert.throws(()=>validateCommercialPlan(p),/requires date/);
 p.acceptance.recordedAt="2026-12-05";
 assert.equal(validateCommercialPlan(p).acceptance.evidence,"verified_signed");
 p.acceptance.recordedAt="2026-02-30";
 assert.throws(()=>validateCommercialPlan(p),/acceptance date/);
});
test("intake cannot mark payment requested, sent or received without a ledger event",()=>{
 for(const state of ["requested","part_received","received","paid"]){
  const p=sample();p.milestones[0].state=state;
  assert.throws(()=>validateCommercialPlan(p),/Invalid commercial plan/);
 }
});
test("strict shape rejects unexpected source fields including bank details",()=>{
 for(const field of ["bankAccount","customerName","tenantId","paidAmount"]){
  const p=sample();p.source[field]="secret";
  assert.throws(()=>validateCommercialPlan(p),/Invalid commercial plan/);
 }
 const p=sample();p.milestones[0].triggerDate="2026-12-04";
 assert.throws(()=>validateCommercialPlan(p),/no speculative date/);
});
