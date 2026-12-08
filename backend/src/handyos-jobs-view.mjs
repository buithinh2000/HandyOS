// HandyOS cloud Jobs: one overview, tap a job for details.
// Authenticated API only; never read or write the legacy browser demo store.
import {mountJobFinancials} from "./handyos-financials-view.mjs";
import {mountJobCommercial} from "./handyos-commercial-view.mjs";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGES=new Set(["survey","scope","estimate","quoted","approved","scheduled","active","handover","closed"]);
function txt(tag,value,parent,attrs={}){
 const e=document.createElement(tag);e.textContent=value;
 for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
 parent.append(e);return e;
}
function validatedJobs(result){
 if(!Array.isArray(result?.jobs)||result.jobs.length>100)throw Error("Jobs unavailable");
 const seen=new Set();
 return result.jobs.map(j=>{
  if(!j||!UUID.test(j.id)||typeof j.name!=="string"||!j.name.trim()||
   j.name.length>200||typeof j.stage!=="string"||!STAGES.has(j.stage)||seen.has(j.id))
   throw Error("Invalid Job");
  seen.add(j.id);return j;
 });
}
export async function mountHandyOsJobs({root,api,onJobsChanged}={}){
 if(typeof root?.replaceChildren!=="function"||typeof api?.request!=="function")
  throw Error("HandyOS Jobs unavailable");
 const panel=document.createElement("section");panel.className="handyos-jobs";
 panel.innerHTML=`<style>
 .handyos-jobs{background:#fff;border:1px solid #d9e4ee;border-radius:16px;padding:16px;margin:14px 0;display:grid;gap:12px}
 .handyos-jobs h2{font-size:22px;margin:0}.handyos-jobs h3{margin:0;font-size:18px}
 .handyos-jobs button{font:inherit;padding:10px 12px;min-height:44px;border-radius:8px;border:1px solid #17699b;background:#17699b;color:#fff}
 .handyos-jobs button:disabled{opacity:.5}.handyos-jobs [hidden]{display:none!important}
 .handyos-jobs label{display:grid;gap:4px}
 .handyos-jobs input,.handyos-jobs select,.handyos-jobs textarea{box-sizing:border-box;width:100%;border:1px solid #b8cddb;padding:10px;min-height:44px;border-radius:8px;font:inherit}
 .handyos-jobs form{display:grid;gap:10px;padding:12px;border-radius:10px;background:#f5f9fb}
 .handyos-jobs [data-job-list]{display:grid;gap:7px}
 .handyos-jobs [data-job-list] button{background:#f5f9fb;color:#16476b;text-align:left;border-color:#c9d9e5}
 .handyos-jobs .job-task{padding:9px;border-bottom:1px solid #e2e9ee}
 .handyos-jobs .job-filters{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:8px}
 .handyos-jobs .job-detail-nav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
 .handyos-jobs .job-detail-nav button[aria-selected=true]{background:#17699b;color:white}
 .handyos-jobs .job-detail-nav button[aria-selected=false]{background:#f5f9fb;color:#16476b}
 .handyos-jobs .job-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
 .handyos-jobs .job-summary div{background:#f5f9fb;padding:12px;border-radius:10px;overflow-wrap:anywhere}
 .handyos-jobs .job-summary small{display:block;color:#587185;margin-bottom:4px}
 @media(max-width:580px){.handyos-jobs .job-filters,.handyos-jobs .job-summary{grid-template-columns:1fr}}
 .handyos-jobs .job-task small{color:#587185;display:block}
 </style>
 <h2>Jobs · Công trình</h2>
 <div data-overview>
  <button type="button" data-new-job>+ New job</button>
  <form data-create-job hidden>
   <label>Job name<input name="name" maxlength="200" required placeholder="Bathroom renovation"></label>
   <label>Job reference (optional)<input name="code" maxlength="60"></label>
   <button type="submit">Save job</button>
  </form>
  <div class="job-filters">
   <label>Find job<input type="search" data-job-search placeholder="Name or job code"></label>
   <label>Status<select data-job-filter><option value="all">All statuses</option><option value="active">Active</option><option value="scheduled">Scheduled</option><option value="closed">Closed</option></select></label>
  </div>
  <p data-result-count></p>
  <div data-job-list></div>
 </div>
 <section data-detail hidden>
  <button type="button" data-back>All jobs</button>
  <h3 data-job-title></h3>
  <nav class="job-detail-nav" aria-label="Job details">
   <button type="button" data-detail-overview aria-selected="true">Overview</button>
   <button type="button" data-detail-tasks aria-selected="false">Work items</button>
   <button type="button" data-detail-financials aria-selected="false">Financials</button>
   <button type="button" data-detail-commercial aria-selected="false">Commercial</button>
  </nav>
  <section data-job-summary aria-label="Job overview">
   <div class="job-summary" data-summary-fields></div>
   <button type="button" data-edit-job>Edit job details</button>
   <form data-job-edit-form hidden>
    <label>Job name<input name="name" maxlength="200" required></label>
    <label>Reference<input name="code" maxlength="60"></label>
    <label>Status<select name="stage" required><option value="survey">Planning · Survey</option><option value="scope">Planning · Scope</option><option value="estimate">Quoting · Estimate</option><option value="quoted">Quoting · Sent</option><option value="approved">Booked · Approved</option><option value="scheduled">Booked · Scheduled</option><option value="active">In progress</option><option value="handover">Handover</option><option value="closed">Finished</option></select></label>
    <label>Notes<textarea name="notes" maxlength="4000" rows="3"></textarea></label>
    <button type="submit">Save changes</button><button type="button" data-cancel-job-edit>Cancel</button>
   </form>
   <p>Financials, customer contact and documents will appear here when their verified data is available.</p>
  </section>
  <section data-job-financials hidden aria-label="Job financials"><div data-financials-root></div></section>
  <section data-job-commercial hidden aria-label="Job commercial documents"><div data-commercial-root></div></section>
  <section data-job-tasks hidden aria-label="Job work items">
   <h3>Work items</h3>
   <div data-tasks></div>
   <button type="button" data-new-task>+ Add work item</button>
   <form data-create-task hidden>
    <label>New task<input name="title" maxlength="200" required placeholder="Install plasterboard"></label>
    <button type="submit">Save work item</button>
   </form>
  </section>
 </section>
 <p data-status role="status" aria-live="polite">Loading jobs…</p>`;
 root.replaceChildren(panel);
 const overview=panel.querySelector("[data-overview]"),detail=panel.querySelector("[data-detail]"),
 list=panel.querySelector("[data-job-list]"),tasks=panel.querySelector("[data-tasks]"),
 status=panel.querySelector("[data-status]"),jobForm=panel.querySelector("[data-create-job]"),
 taskForm=panel.querySelector("[data-create-task]"),jobTitle=panel.querySelector("[data-job-title]"),
 search=panel.querySelector("[data-job-search]"),filter=panel.querySelector("[data-job-filter]"),
 summary=panel.querySelector("[data-job-summary]"),taskSection=panel.querySelector("[data-job-tasks]"),
 summaryFields=panel.querySelector("[data-summary-fields]"),
 overviewTab=panel.querySelector("[data-detail-overview]"),tasksTab=panel.querySelector("[data-detail-tasks]"),
 newTask=panel.querySelector("[data-new-task]"),editToggle=panel.querySelector("[data-edit-job]"),editForm=panel.querySelector("[data-job-edit-form]"),cancelEdit=panel.querySelector("[data-cancel-job-edit]"),financialTab=panel.querySelector("[data-detail-financials]"),
 financialSection=panel.querySelector("[data-job-financials]"),financialRoot=panel.querySelector("[data-financials-root]"),
 commercialTab=panel.querySelector("[data-detail-commercial]"),commercialSection=panel.querySelector("[data-job-commercial]"),commercialRoot=panel.querySelector("[data-commercial-root]");
 let jobs=[],selected=null,busy=false,disposed=false,financialView=null,commercialView=null;
 const message=s=>{if(!disposed)status.textContent=s};
 function drawList(){
  if(disposed)return;
  list.replaceChildren();
  const term=search.value.trim().toLocaleLowerCase();
  const found=jobs.filter(j=>(filter.value==="all"||j.stage===filter.value)&&
   (!term||j.name.toLocaleLowerCase().includes(term)||(j.code||"").toLocaleLowerCase().includes(term)));
  panel.querySelector("[data-result-count]").textContent=found.length+" of "+jobs.length+" jobs";
  if(!found.length)txt("p",jobs.length?"No matching jobs. Clear the search or status filter.":"No jobs yet. Add your first project.",list);
  for(const job of found){
   const b=txt("button",job.name+(job.code?" · "+job.code:"")+" — "+job.stage,list);
   b.type="button";b.addEventListener("click",()=>open(job));
  }
 }
 async function refresh(){
  const result=await api.request({path:"/v1/jobs"});
  const found=validatedJobs(result);
  if(disposed)return;
  jobs=found;drawList();
  if(typeof onJobsChanged==="function")onJobsChanged(jobs.map(j=>({id:j.id,name:j.name,stage:j.stage})));
 }
 async function loadTasks(job){
  const data=await api.request({path:"/v1/jobs/"+job.id+"/tasks"});
  if(!Array.isArray(data?.tasks)||data.tasks.length>500)throw Error("Tasks unavailable");
  if(disposed||selected?.id!==job.id)return;
  tasks.replaceChildren();
  if(!data.tasks.length)txt("p","No work items yet.",tasks);
  for(const task of data.tasks){
   if(!task||!UUID.test(task.id)||typeof task.title!=="string"||
    !["todo","in_progress","blocked","done"].includes(task.status))throw Error("Invalid task");
   const row=txt("div",task.title,tasks,{class:"job-task"});
   txt("small",task.status.replaceAll("_"," "),row);
  }
 }
 function showDetailTab(which){
  summary.hidden=which!=="overview";taskSection.hidden=which!=="tasks";
  financialSection.hidden=which!=="financials";commercialSection.hidden=which!=="commercial";
  overviewTab.setAttribute("aria-selected",String(which==="overview"));
  tasksTab.setAttribute("aria-selected",String(which==="tasks"));
  financialTab.setAttribute("aria-selected",String(which==="financials"));
  commercialTab.setAttribute("aria-selected",String(which==="commercial"));
 }
 function displaySummary(job){
  summaryFields.replaceChildren();
  for(const [label,value] of [["Job name",job.name],["Reference",job.code||"Not set"],
   ["Status",job.stage],["Notes",job.notes||"No notes recorded"]]){
   const card=document.createElement("div");txt("small",label,card);
   txt("strong",value,card);summaryFields.append(card);
  }
 }
 async function open(job){
  if(busy||disposed)return;
  financialView?.destroy();financialView=null;
  commercialView?.destroy();commercialView=null;
  selected=job;jobTitle.textContent=job.name;
  editToggle.disabled=job.stage==="closed";editForm.hidden=true;
  editForm.elements.name.value=job.name;editForm.elements.code.value=job.code||"";
  editForm.elements.stage.value=job.stage;editForm.elements.notes.value=job.notes||"";
  displaySummary(job);showDetailTab("overview");
  overview.hidden=true;detail.hidden=false;message("Job details loaded.");
 }
 const onBack=()=>{if(!editForm.hidden&&selected&&(["name","code","stage","notes"].some(k=>editForm.elements[k].value!==String(selected[k]??"")))&&!window.confirm("Discard unsaved job changes?"))return;financialView?.destroy();financialView=null;commercialView?.destroy();commercialView=null;selected=null;overview.hidden=false;detail.hidden=true;taskForm.hidden=true;message("Select a job for details.")};
 const onEditToggle=()=>{if(!selected||selected.stage==="closed"||busy)return;editForm.hidden=!editForm.hidden};
 const onCancelEdit=()=>{if(!selected)return;editForm.hidden=true;
  editForm.elements.name.value=selected.name;editForm.elements.code.value=selected.code||"";
  editForm.elements.stage.value=selected.stage;editForm.elements.notes.value=selected.notes||""};
 const onSaveJob=async event=>{
  event.preventDefault();if(!selected||busy||!editForm.reportValidity())return;
  const d=editForm.elements,stage=d.stage.value;
  if(stage==="closed"&&!window.confirm("Mark this job Finished? It will be locked against further edits."))return;
  busy=true;const button=editForm.querySelector('[type="submit"]');button.disabled=true;
  message("Saving job changes…");
  try{
   const response=await api.request({method:"POST",path:"/v1/jobs/"+selected.id+"/update",
    json:{name:d.name.value.trim(),code:d.code.value.trim(),stage,notes:d.notes.value,
      expectedUpdatedAt:selected.updated_at,confirmClose:stage==="closed"}});
   if(!response?.job||response.job.id!==selected.id)throw Error("Job save not confirmed");
   const updated=response.job;selected={...selected,...updated};
   jobs=jobs.map(j=>j.id===selected.id?selected:j);
   jobTitle.textContent=selected.name;editToggle.disabled=selected.stage==="closed";
   displaySummary(selected);editForm.hidden=true;drawList();
   if(typeof onJobsChanged==="function")onJobsChanged(jobs.map(j=>({id:j.id,name:j.name,stage:j.stage})));
   message("Job changes saved on server.");
  }catch{message("Job not saved. It may have changed on another device. Reload Jobs before editing again.")}
  finally{busy=false;button.disabled=false}
 };
 const onOverviewTab=()=>showDetailTab("overview");
 const onFinancialTab=async()=>{
  if(!selected)return;
  const opened=selected.id;showDetailTab("financials");
  if(financialView)return;
  message("Loading financials…");
  try{
   const view=await mountJobFinancials({root:financialRoot,api,jobId:opened});
   if(disposed||selected?.id!==opened){view.destroy();return}
   financialView=view;message("Financials loaded.");
  }catch{message("Financials unavailable. Please retry.");}
 };
 const onCommercialTab=async()=>{
  if(!selected)return;
  const opened=selected.id;showDetailTab("commercial");
  if(commercialView)return;
  message("Loading Commercial documents…");
  try{
   const view=await mountJobCommercial({root:commercialRoot,api,jobId:opened});
   if(disposed||selected?.id!==opened){view.destroy();return}
   commercialView=view;message("Commercial screen opened (read-only).");
  }catch{message("Commercial unavailable. Jobs and Financials are unaffected.");}
 };
 const onTasksTab=async()=>{
  if(!selected)return;showDetailTab("tasks");message("Loading work items…");
  try{await loadTasks(selected);message("Work items loaded.")}
  catch{tasks.replaceChildren();message("Could not load work items. Return to Overview and retry.")}
 };
 const onNewTask=()=>{taskForm.hidden=!taskForm.hidden};
 const onNew=()=>{jobForm.hidden=!jobForm.hidden};
 const onJob=async event=>{
  event.preventDefault();if(busy)return;
  const name=jobForm.elements.name.value.trim(),code=jobForm.elements.code.value.trim();
  if(!name||name.length>200||code.length>60){message("Invalid job details.");return}
  busy=true;const b=jobForm.querySelector('button[type="submit"]');b.disabled=true;message("Saving job…");
  try{
   const result=await api.request({method:"POST",path:"/v1/jobs",json:{name,code}});
   if(!result?.job||!UUID.test(result.job.id))throw Error("Job not confirmed");
   await refresh();jobForm.reset();jobForm.hidden=true;message("Job saved on server.");
  }catch{message("Could not save job. Please retry.")}
  finally{busy=false;b.disabled=false}
 };
 const onTask=async event=>{
  event.preventDefault();if(busy||!selected)return;
  const title=taskForm.elements.title.value.trim();
  if(!title||title.length>200){message("Enter a valid task name.");return}
  busy=true;const b=taskForm.querySelector('button[type="submit"]');b.disabled=true;message("Saving task…");
  try{
   const result=await api.request({method:"POST",path:"/v1/jobs/"+selected.id+"/tasks",json:{title}});
   if(!result?.task||!UUID.test(result.task.id))throw Error("Task not confirmed");
   await loadTasks(selected);taskForm.reset();taskForm.hidden=true;message("Task saved on server.");
  }catch{message("Could not save task. Please retry.")}
  finally{busy=false;b.disabled=false}
 };
 panel.querySelector("[data-back]").addEventListener("click",onBack);
 panel.querySelector("[data-new-job]").addEventListener("click",onNew);
 overviewTab.addEventListener("click",onOverviewTab);
 tasksTab.addEventListener("click",onTasksTab);
 financialTab.addEventListener("click",onFinancialTab);
 commercialTab.addEventListener("click",onCommercialTab);
 newTask.addEventListener("click",onNewTask);
 editToggle.addEventListener("click",onEditToggle);cancelEdit.addEventListener("click",onCancelEdit);editForm.addEventListener("submit",onSaveJob);
 search.addEventListener("input",drawList);filter.addEventListener("change",drawList);
 jobForm.addEventListener("submit",onJob);taskForm.addEventListener("submit",onTask);
 try{await refresh();message("Select a job for details.")}
 catch{message("Could not load jobs. Please retry after sign-in.")}
 return Object.freeze({refresh,destroy(){disposed=true;
  financialView?.destroy();commercialView?.destroy();overviewTab.removeEventListener("click",onOverviewTab);tasksTab.removeEventListener("click",onTasksTab);
  financialTab.removeEventListener("click",onFinancialTab);commercialTab.removeEventListener("click",onCommercialTab);
  newTask.removeEventListener("click",onNewTask);editToggle.removeEventListener("click",onEditToggle);cancelEdit.removeEventListener("click",onCancelEdit);editForm.removeEventListener("submit",onSaveJob);search.removeEventListener("input",drawList);
  filter.removeEventListener("change",drawList);root.replaceChildren()}});
}
