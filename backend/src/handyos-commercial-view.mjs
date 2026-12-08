// Job Commercial: only show verified server-sourced documents and agreed
// milestones. Never represent unlinked cash ledger as Paid/Received.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const money=cents=>"$"+(cents/100).toLocaleString("en-AU",{minimumFractionDigits:2,maximumFractionDigits:2});
function line(parent,tag,value){const node=document.createElement(tag);node.textContent=value;parent.append(node);return node;}
function requireAmount(value){if(!Number.isSafeInteger(value)||value<0)throw Error("Invalid commercial value");return value;}
export async function mountJobCommercial({root,api,jobId}={}){
 if(!root||typeof root.replaceChildren!=="function"||typeof api?.request!=="function"||!UUID.test(jobId))
  throw Error("Commercial unavailable");
 const panel=document.createElement("section");panel.className="handyos-commercial";
 panel.innerHTML=`<style>
 .handyos-commercial{display:grid;gap:12px;margin-top:12px}
 .handyos-commercial h3,.handyos-commercial h4{margin:0}
 .handyos-commercial .commercial-card{border:1px solid #dbe5ed;border-radius:12px;padding:14px;display:grid;gap:9px}
 .handyos-commercial .commercial-row{display:flex;gap:12px;justify-content:space-between;align-items:flex-start;border-bottom:1px solid #e8eef2;padding:9px 0}
 .handyos-commercial .commercial-row strong{white-space:nowrap}
 .handyos-commercial .commercial-muted{color:#50677b;font-size:14px}
 .handyos-commercial .commercial-warning{border-left:3px solid #af7629;padding:10px;background:#fff8ef}
 </style>
 <h3>Commercial · Documents & payments</h3>
 <p class="commercial-muted">Documents and agreed payment schedule for this Job. Recorded payments remain in Financials until fully reconciled.</p>
 <div data-commercial-content></div>
 <p class="commercial-muted" data-commercial-status role="status" aria-live="polite">Loading commercial records…</p>`;
 const content=panel.querySelector("[data-commercial-content]"),status=panel.querySelector("[data-commercial-status]");
 root.replaceChildren(panel);
 let disposed=false;
 try{
  const result=await api.request({path:"/v1/jobs/"+jobId+"/commercial"});
  if(result?.jobId!==jobId||!Array.isArray(result.documents)||result.documents.length>30||
     result.paymentLedgerLinked!==false)throw Error("Commercial response unavailable");
  if(disposed)return Object.freeze({destroy(){}});
  if(!result.documents.length){
   const empty=line(content,"div","");
   empty.className="commercial-card";
   line(empty,"strong","No commercial document linked to this Job yet");
   line(empty,"p","Import requires source-document verification and explicit approval. No quote, contract or payment was invented.");
  }
  for(const doc of result.documents){
   if(!doc||!UUID.test(doc.id)||!Number.isInteger(doc.version)||doc.version<1||
    typeof doc.kind!=="string"||typeof doc.number!=="string"||
    !doc.amounts||!Array.isArray(doc.milestones)||doc.milestones.length>30)
    throw Error("Invalid commercial document");
   const card=line(content,"article","");card.className="commercial-card";
   line(card,"h4",doc.kind.replaceAll("_"," ").toUpperCase()+" · "+doc.number+" · v"+doc.version);
   line(card,"p","Document date: "+doc.documentDate);
   line(card,"p","Acceptance evidence: "+doc.acceptanceProvenance.replaceAll("_"," "));
   line(card,"strong",money(requireAmount(doc.amounts.incGstCents))+" incl. GST");
   line(card,"p","Ex GST "+money(requireAmount(doc.amounts.exGstCents))+
     " + GST "+money(requireAmount(doc.amounts.gstCents)));
   line(card,"h4","Agreed payment milestones");
   if(!doc.milestones.length)line(card,"p","No approved milestones imported.");
   for(const item of doc.milestones){
    if(!item||!UUID.test(item.id)||typeof item.label!=="string"||
      item.paymentStatus!=="unreconciled")throw Error("Invalid milestone");
    const row=line(card,"div","");row.className="commercial-row";
    const details=line(row,"div","");
    line(details,"strong",item.order+". "+item.label);
    line(details,"p",item.triggerDate?"Trigger date: "+item.triggerDate:
      "Trigger: "+item.trigger.replaceAll("_"," "));
    const value=line(row,"div","");
    line(value,"strong",money(requireAmount(item.grossAmountCents)));
    const tag=line(value,"small","Payment not reconciled");tag.className="commercial-muted";
   }
   if(doc.scheduleReconciled!==true){
    const warning=line(card,"p","Milestone totals not verified. Do not issue payment requests.");
    warning.className="commercial-warning";
   }
  }
  const warning=line(content,"p",result.note||"Payment status not yet reconciled.");
  warning.className="commercial-warning";
  status.textContent="Commercial records loaded (read-only).";
 }catch{
  if(!disposed){
   content.replaceChildren();
   const warning=line(content,"p","Commercial records are unavailable. The database migration or verified import may not yet be active; Jobs and Financials remain accessible.");
   warning.className="commercial-warning";
   status.textContent="Commercial not ready. No data has been changed.";
  }
 }
 return Object.freeze({destroy(){disposed=true;if(root.contains(panel))root.removeChild(panel)}});
}
