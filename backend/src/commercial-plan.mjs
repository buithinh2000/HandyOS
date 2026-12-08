// HandyOS Commercial domain foundation — pure validation, NO database writes.
// This module intentionally contains no actual customer details or payment data.
// All monetary inputs are exact integer AUD cents. A source document is not
// synonymous with customer acceptance or evidence of cleared payment.
const DOC_KINDS=new Set(["quotation","tax_invoice","contract","other"]);
const ACCEPTANCE=new Set(["unknown","owner_reported","verified_signed","verified_email","verified_message"]);
const TRIGGERS=new Set(["booking","calendar_date","before_procurement","progress","completion","other"]);
const PAY_STATES=new Set(["not_sent","requested","part_received","received"]);
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const SHA=/^[a-f0-9]{64}$/i;
function reject(message){throw new TypeError("Invalid commercial plan: "+message)}
function object(value,label){
 if(!value||typeof value!=="object"||Array.isArray(value))reject(label);
 return value;
}
function exactKeys(value,keys,label){
 for(const key of Object.keys(object(value,label)))if(!keys.includes(key))reject(label+" field "+key);
}
function cents(n,label){
 if(!Number.isSafeInteger(n)||n<0||n>100000000000)reject(label+" must be AUD integer cents");
 return n;
}
function safeText(v,label,max=200){
 if(typeof v!=="string"||!v.trim()||v.length>max||/[\u0000-\u001f]/.test(v))reject(label);
 return v.trim();
}
function date(v,label){
 if(v===null)return null;
 if(typeof v!=="string"||!DAY.test(v))reject(label);
 const d=new Date(v+"T00:00:00Z");
 if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==v)reject(label);
 return v;
}
export function validateCommercialPlan(value){
 exactKeys(value,["source","amounts","acceptance","milestones"],"plan");
 const src=object(value.source,"source");
 exactKeys(src,["kind","number","documentDate","sha256"],"source");
 if(!DOC_KINDS.has(src.kind))reject("source kind");
 const documentNumber=safeText(src.number,"document number",80);
 const documentDate=date(src.documentDate,"document date");
 if(documentDate===null)reject("document date");
 if(typeof src.sha256!=="string"||!SHA.test(src.sha256))reject("document hash");
 const rawAmounts=object(value.amounts,"amounts");
 exactKeys(rawAmounts,["exGstCents","gstCents","incGstCents"],"amounts");
 const ex=cents(rawAmounts.exGstCents,"before GST");
 const gst=cents(rawAmounts.gstCents,"GST");
 const gross=cents(rawAmounts.incGstCents,"including GST");
 if(ex+gst!==gross||gross===0)reject("invoice totals do not reconcile");
 const acc=object(value.acceptance,"acceptance");
 exactKeys(acc,["evidence","recordedAt"],"acceptance");
 if(!ACCEPTANCE.has(acc.evidence))reject("acceptance provenance");
 const at=date(acc.recordedAt,"acceptance date");
 // Owner report is allowed as such, never promoted to a verified signature.
 if(["verified_signed","verified_email","verified_message"].includes(acc.evidence)&&at===null)
  reject("verified acceptance requires date");
 if(!Array.isArray(value.milestones)||value.milestones.length<1||value.milestones.length>30)
  reject("milestones");
 const normalized=value.milestones.map((row,i)=>{
  exactKeys(row,["name","trigger","triggerDate","amountCents","state"],"milestone");
  const name=safeText(row.name,"milestone name",180);
  if(!TRIGGERS.has(row.trigger))reject("milestone trigger");
  const when=date(row.triggerDate??null,"milestone date");
  if(row.trigger==="calendar_date"&&when===null)reject("dated milestone needs triggerDate");
  if(row.trigger!=="calendar_date"&&when!==null)reject("no speculative date for a conditional milestone");
  const amount=cents(row.amountCents,"milestone");
  if(amount<1)reject("milestone amount must be positive");
  const state=row.state??"not_sent";
  if(!PAY_STATES.has(state))reject("milestone state");
  // This is a quote schedule only. Actual receipts belong to a separate
  // authenticated payment receipt ledger and require evidence.
  if(state!=="not_sent")reject("source import must not assume invoices sent or payments received");
  return Object.freeze({order:i+1,name,trigger:row.trigger,triggerDate:when,amountCents:amount,state});
 });
 if(normalized.reduce((sum,row)=>sum+row.amountCents,0)!==gross)
  reject("payment milestones do not reconcile to gross contract");
 return Object.freeze({
  source:Object.freeze({kind:src.kind,number:documentNumber,documentDate,sha256:src.sha256.toLowerCase()}),
  amounts:Object.freeze({exGstCents:ex,gstCents:gst,grossCents:gross}),
  acceptance:Object.freeze({evidence:acc.evidence,recordedAt:at}),
  milestones:Object.freeze(normalized)
 });
}
export const commercialDocumentKinds=Object.freeze([...DOC_KINDS]);
