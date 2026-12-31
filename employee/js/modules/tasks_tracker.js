// // ══ TASK TRACKER ══
// function rTracker(){
//   const tbody=document.getElementById('tr-list');
//   const tfil=document.getElementById('tr-filter');
//   if(!tbody||!tfil)return;

//   const all=TASKS.concat(SUBTASKS || []);
//   const rej=all.filter(t=>t.status==='rejected').length;
//   const openPaise=!(typeof Wallet!=='undefined'&&Wallet.moneyVisibleToEmployees())?0:all.filter(t=>t.isPiece&&!t.settlement&&t.status!=='approved').reduce((s,t)=>s+(t.myPricePaise||0),0);
//   document.getElementById('tr-sub').textContent=`${all.length} total · ${all.filter(t=>!t.self).length} admin · ${all.filter(t=>t.self).length} self`+(openPaise?` · ${_rup(openPaise)} in open work`:'');

//   tfil.innerHTML=`<div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px">
//     <input class="fin" style="height:34px" placeholder="Search by task or project name…" value="${trQ}" oninput="trQ=this.value;rTracker()">
//     <div class="tbar">
//       <button class="tbtn ${trF==='all'?'on':''}" onclick="trF='all';rTracker()">All</button>
//       <button class="tbtn ${trF==='admin'?'on':''}" onclick="trF='admin';rTracker()">From manager</button>
//       <button class="tbtn ${trF==='self'?'on':''}" onclick="trF='self';rTracker()">Self-assigned</button>
//       <button class="tbtn ${trF==='active'?'on':''}" onclick="trF='active';rTracker()">Running</button>
//       <button class="tbtn ${trF==='pending'?'on':''}" onclick="trF='pending';rTracker()">Outstanding</button>
//       <button class="tbtn ${trF==='review'?'on':''}" onclick="trF='review';rTracker()">In review</button>
//       <button class="tbtn ${trF==='done'?'on':''}" onclick="trF='done';rTracker()">Done</button>
//       <button class="tbtn ${trF==='rejected'?'on':''}${rej?' has-rej':''}" onclick="trF='rejected';rTracker()">
//         Sent back${rej?` <span style="background:var(--red);color:#fff;font-size:9.5px;padding:0 5px;border-radius:99px;margin-left:2px">${rej}</span>`:''}
//       </button>
//     </div>
//   </div>`;

//   let tasks=all;
//   if(trF==='admin') tasks=tasks.filter(t=>!t.self);
//   else if(trF==='self') tasks=tasks.filter(t=>t.self);
//   else if(trF==='active') tasks=tasks.filter(t=>t.active);
//   else if(trF==='pending') tasks=tasks.filter(t=>t.status==='todo'||t.status==='inprogress');
//   else if(trF==='review') tasks=tasks.filter(t=>t.status==='submitted');
//   else if(trF==='done') tasks=tasks.filter(t=>t.status==='approved');
//   else if(trF==='rejected') tasks=tasks.filter(t=>t.status==='rejected');

//   if(trQ.trim()){const q=trQ.toLowerCase();tasks=tasks.filter(t=>t.title.toLowerCase().includes(q)||(t.proj||'').toLowerCase().includes(q));}

//   if(!tasks.length){tbody.innerHTML=`<div class="empty">🔍 No tasks match this filter</div>`;return;}

//   // Group by project
//   const projs=[...new Set(tasks.map(t=>t.proj||'No Project'))];
//   let html='';
//   projs.forEach(pn=>{
//     const grp=tasks.filter(t=>(t.proj||'No Project')===pn);
//     const adminG=grp.filter(t=>!t.self);
//     const selfG=grp.filter(t=>t.self);
//     const projObj=PROJECTS.find(p=>p.name===pn);
//     html+=`<div style="margin-bottom:20px">
//       <div style="display:flex;align-items:center;gap:8px;padding:7px 11px;background:var(--s2);border-radius:var(--r2);margin-bottom:9px;${projObj?'cursor:pointer':''}" onclick="${projObj?`openProj(${projObj.id})`:''}">
//         <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--t3)" stroke-width="2" stroke-linecap="round"><rect x="2" y="3" width="6" height="5" rx="1"/><rect x="9" y="3" width="6" height="5" rx="1"/><rect x="16" y="3" width="6" height="5" rx="1"/></svg>
//         <span style="font-size:12.5px;font-weight:700;color:var(--t2);flex:1">${pn}</span>
//         <span style="font-size:11px;color:var(--t3)">${grp.length} task${grp.length>1?'s':''}</span>
//         ${adminG.length?`<span style="font-size:10.5px;background:var(--bl);color:var(--blc);padding:1px 7px;border-radius:99px;font-weight:500">${adminG.length} admin</span>`:''}
//         ${selfG.length?`<span style="font-size:10.5px;background:var(--pl);color:var(--plc);padding:1px 7px;border-radius:99px;font-weight:500">${selfG.length} self</span>`:''}
//       </div>`;

//     if(adminG.length){
//       html+=`<div style="font-size:11px;font-weight:600;color:var(--t3);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px;padding-left:3px">From manager</div>`;
//       html+=adminG.map(t=>trRow(t,false)).join('');
//     }
//     if(selfG.length){
//       html+=`<div style="font-size:11px;font-weight:600;color:var(--plc);text-transform:uppercase;letter-spacing:.5px;margin:${adminG.length?'10px':0} 0 6px;padding-left:3px">\u270D Self Assigned \u00b7 ${pn}</div>`;
//       html+=selfG.map(t=>trRow(t,true)).join('');
//     }
//     html+=`</div>`;
//   });
//   tbody.innerHTML=html;
// }

// function trRow(t,isSelf){
//   const u=urg(t.dms);
//   const bc=isSelf?'var(--purple)':t.status==='rejected'?'var(--red)':t.active?'var(--blue)':'var(--b2)';
//   const saL=isSelf?(t.saStatus==='pending'?'⏳ Pending':t.saStatus==='approved'?'✓ Approved':t.saStatus==='rejected'?'✕ Rejected':'Draft'):'';
//   const saBg=t.saStatus==='pending'?'var(--al)':t.saStatus==='approved'?'var(--gl)':t.saStatus==='rejected'?'var(--rl)':'var(--s2)';
//   const saFg=t.saStatus==='pending'?'var(--alc)':t.saStatus==='approved'?'var(--glc)':t.saStatus==='rejected'?'var(--rlc)':'var(--t3)';
//   const addTaskBtn = !t.isSubtask && !isSelf && t.status !== 'approved' && t.projId != null && t.msId != null && t.deliverableId != null
//     ? `<button class="btn btn-purple btn-xs tr-add-subtask" title="Create another task inside this deliverable" onclick="event.stopPropagation();openAddDelTask(${t.deliverableId},${t.msId},${t.projId})">+ Add Task</button>`
//     : '';
//   return`<div class="tr ${t.active?'arow':''} ${t.status==='rejected'?'rrow':''}" style="margin-left:10px;border-left:3px solid ${bc};border-radius:0 var(--r3) var(--r3) 0;padding-left:11px" onclick="openDetail(${t.id})">
//     <div class="tr-info">
//       <div class="tr-t">${esc(t.title)}${t.isPiece&&(typeof Wallet!=='undefined'&&Wallet.moneyVisibleToEmployees())?`<span class="wl-chip" title="${t.settlement?'Paid':'If on time'}">${t.settlement?'✓ ':''}${_rup(t.settlement?t.settlement.finalPaise:t.myPricePaise)}</span>`:''}${t.isSubtask?'<span class="badge b-self" style="font-size:10px;margin-left:5px;background:#EEF2FF;color:#3730A3">Subtask</span>':''}${isSelf?'<span class="badge b-self" style="font-size:10px;margin-left:5px">Self</span>':''}${t.active?'<span style="font-size:10.5px;color:var(--blue);font-weight:600;margin-left:5px">●</span>':''}</div>
//       <div class="tr-m">${pb(t.priority)}<span class="${u.cls}">${u.s}</span>${t.ms?`<span style="font-size:11.5px;color:var(--t3)">${esc(t.ms)}</span>`:''}${t.isSubtask?`<span style="font-size:11px;background:#EEF2FF;padding:1px 7px;border-radius:99px;color:#3730A3">inside ${esc(t.parentTitle||'deliverable')}</span>`:(!isSelf?`<span style="font-size:11px;background:var(--s2);padding:1px 7px;border-radius:99px;color:var(--t3)">by ${esc(t.by)}</span>`:'')}</div>
//       ${isSelf&&saL?`<div style="margin-top:3px"><span style="font-size:11px;padding:2px 8px;border-radius:99px;font-weight:600;background:${saBg};color:${saFg}">${saL}</span></div>`:''}
//       ${t.status==='rejected'?`<div style="font-size:12px;color:var(--red);margin-top:2px;font-weight:500">⚠ ${t.rejReason?.slice(0,60)||'Needs resubmission'}</div>`:''}
//     </div>
//     <div class="tr-r">${addTaskBtn}${trActions(t)}${workPill(t)}<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--t4)" stroke-width="2" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg></div>
//   </div>`;
// }

// /* Start / Pause / Resume / Complete right on the task row */
// function trActions(t){
//   var editable=t.status==='todo'||t.status==='inprogress'||t.status==='rejected';
//   if(!editable)return'';
//   var st='style="height:26px;padding:0 10px;font-size:11.5px;margin-right:6px"';
//   var h='';
//   if(t.active){
//     h+='<button class="btn btn-ghost btn-sm" '+st+' onclick="event.stopPropagation();toggleT();rTracker()">'+(trun?'\u23F8 Pause':'\u25B6 Resume')+'</button>';
//   }else{
//     var ok=true;
//     if(typeof Wallet!=='undefined'&&CU){var c=canStartItem(t);ok=c.ok;}
//     h+='<button class="btn btn-solid btn-sm" '+st+(ok?'':' disabled title="Not available yet \u2014 open the task to see why"')+' onclick="event.stopPropagation();confirmSwitch('+t.id+');setTimeout(rTracker,300)">\u25B6 Start</button>';
//   }
//   if(t.active||t.status==='inprogress')h+='<button class="btn btn-green btn-sm" '+st+' onclick="event.stopPropagation();openDetail('+t.id+');setTimeout(function(){goSubmit('+t.id+')},350)">\u2713 Complete</button>';
//   return h;
// }


// ══ TASK TRACKER ══
function rTracker(){
  const tbody=document.getElementById('tr-list');
  const tfil=document.getElementById('tr-filter');
  if(!tbody||!tfil)return;

  const all=TASKS.concat(SUBTASKS || []);
  const rej=all.filter(t=>t.status==='rejected').length;
  const openPaise=!(typeof Wallet!=='undefined'&&Wallet.moneyVisibleToEmployees())?0:all.filter(t=>t.isPiece&&!t.settlement&&t.status!=='approved').reduce((s,t)=>s+(t.myPricePaise||0),0);
  document.getElementById('tr-sub').textContent=`${all.length} total · ${all.filter(t=>!t.self).length} admin · ${all.filter(t=>t.self).length} self`+(openPaise?` · ${_rup(openPaise)} in open work`:'');

  /* date filter: done tasks count on the day they were finished, the rest on
     the day they were given to you */
  const dChip=(v,l)=>`<button class="tbtn ${trD===v?'on':''}" onclick="trSetDate('${v}')">${l}</button>`;
  tfil.innerHTML=`<div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px">
    <input class="fin" style="height:34px" placeholder="Search by task or project name…" value="${esc(trQ)}" oninput="trQ=this.value;rTracker()">
    <div class="tbar" style="flex-wrap:wrap">
      <span style="font-size:11.5px;font-weight:700;color:var(--t3);align-self:center;padding:0 4px 0 6px">\uD83D\uDCC5 When</span>
      ${dChip('all','All time')}${dChip('today','Today')}${dChip('yesterday','Yesterday')}${dChip('7','Last 7 days')}${dChip('30','Last 30 days')}${dChip('custom','Custom')}
    </div>
    ${trD==='custom'?`<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <input type="date" class="fin" style="height:34px;width:auto" value="${trFrom}" onchange="trFrom=this.value;rTracker()">
      <span style="font-size:12px;color:var(--t3)">to</span>
      <input type="date" class="fin" style="height:34px;width:auto" value="${trTo}" onchange="trTo=this.value;rTracker()"></div>`:''}
    <div class="tbar">
      <button class="tbtn ${trF==='all'?'on':''}" onclick="trF='all';rTracker()">All</button>
      <button class="tbtn ${trF==='admin'?'on':''}" onclick="trF='admin';rTracker()">From manager</button>
      <button class="tbtn ${trF==='self'?'on':''}" onclick="trF='self';rTracker()">Self-assigned</button>
      <button class="tbtn ${trF==='active'?'on':''}" onclick="trF='active';rTracker()">Running</button>
      <button class="tbtn ${trF==='pending'?'on':''}" onclick="trF='pending';rTracker()">Outstanding</button>
      <button class="tbtn ${trF==='review'?'on':''}" onclick="trF='review';rTracker()">In review</button>
      <button class="tbtn ${trF==='done'?'on':''}" onclick="trF='done';rTracker()">Done</button>
      <button class="tbtn ${trF==='rejected'?'on':''}${rej?' has-rej':''}" onclick="trF='rejected';rTracker()">
        Sent back${rej?` <span style="background:var(--red);color:#fff;font-size:9.5px;padding:0 5px;border-radius:99px;margin-left:2px">${rej}</span>`:''}
      </button>
    </div>
  </div>`;

  let tasks=all;
  const rg=trRange();
  if(rg) tasks=tasks.filter(t=>{const d=trDay(t);return d&&d>=rg.from&&d<=rg.to;});
  /* summary for the chosen period */
  (function(){
    const box=document.createElement('div');
    const done=tasks.filter(t=>t.status==='approved'), rev=tasks.filter(t=>t.status==='submitted'||trDoneWait(t)),
      pend=tasks.filter(t=>(t.status==='todo'||t.status==='inprogress'||t.status==='rejected')&&!trDoneWait(t));
    const secs=done.reduce((a,t)=>a+(t.logged||0),0);
    const tFill=tasks.reduce((a,t)=>a+trTimes(t).filled,0), tAppr=tasks.reduce((a,t)=>a+trTimes(t).approved,0);
    const card=(l,v,bg,fg)=>`<div style="flex:1;min-width:110px;padding:9px 12px;border-radius:12px;background:${bg}"><div style="font-size:11px;font-weight:600;color:${fg};opacity:.85">${l}</div><div style="font-size:19px;font-weight:800;color:${fg}">${v}</div></div>`;
    box.innerHTML=`<div style="display:flex;gap:8px;flex-wrap:wrap;margin:-4px 0 14px">${card('Completed',done.length,'#ECFDF5','#047857')}${card('In review',rev.length,'#EFF6FF','#1D4ED8')}${card('Pending / in progress',pend.length,'#FFF7ED','#C2410C')}${card('Time on completed',fmtSh(secs),'#F5F3FF','#6D28D9')}${card('Time filled',fmtSh(tFill),'#F8FAFC','#0F172A')}${card('Time approved',fmtSh(tAppr),'#ECFDF5','#047857')}</div>`;
    tfil.appendChild(box);
  })();
  if(trF==='admin') tasks=tasks.filter(t=>!t.self);
  else if(trF==='self') tasks=tasks.filter(t=>t.self);
  else if(trF==='active') tasks=tasks.filter(t=>t.active);
  else if(trF==='pending') tasks=tasks.filter(t=>(t.status==='todo'||t.status==='inprogress')&&!trDoneWait(t));
  else if(trF==='review') tasks=tasks.filter(t=>t.status==='submitted'||trDoneWait(t));
  else if(trF==='done') tasks=tasks.filter(t=>t.status==='approved');
  else if(trF==='rejected') tasks=tasks.filter(t=>t.status==='rejected');

  if(trQ.trim()){const q=trQ.toLowerCase();tasks=tasks.filter(t=>t.title.toLowerCase().includes(q)||(t.proj||'').toLowerCase().includes(q));}

  // The All filter is newest-first, independent of project grouping.
  if(trF==='all'){
    tasks=tasks.map(function(t,i){
      var r=trRaw(t)||{};
      var stamp=r.createdAt||r.assignedAt||r.submittedAt||r.completedAt||t.assignedDate||'';
      var time=Date.parse(stamp)||0;
      return {task:t,time:time,index:i};
    }).sort(function(a,b){return b.time-a.time||((Number(b.task.id)||0)-(Number(a.task.id)||0))||a.index-b.index;}).map(function(x){return x.task;});
  }

  if(!tasks.length){tbody.innerHTML=`<div class="empty">🔍 No tasks match this filter</div>`;return;}

  // All view is a single global newest-first list (not regrouped by project).
  let html='';
  if(trF==='all'){
    html=tasks.map(function(t){
      return '<div style="margin-bottom:8px"><div style="font-size:10.5px;color:var(--t3);padding:0 0 3px 14px">'+esc(t.proj||'No Project')+'</div>'+trRow(t,!!t.self)+'</div>';
    }).join('');
  } else {
  // Other filters retain the existing project grouping.
  const projs=[...new Set(tasks.map(t=>t.proj||'No Project'))];
  projs.forEach(pn=>{
    const grp=tasks.filter(t=>(t.proj||'No Project')===pn);
    const adminG=grp.filter(t=>!t.self);
    const selfG=grp.filter(t=>t.self);
    const projObj=PROJECTS.find(p=>p.name===pn);
    html+=`<div style="margin-bottom:20px">
      <div style="display:flex;align-items:center;gap:8px;padding:7px 11px;background:var(--s2);border-radius:var(--r2);margin-bottom:9px;${projObj?'cursor:pointer':''}" onclick="${projObj?`openProj(${projObj.id})`:''}">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--t3)" stroke-width="2" stroke-linecap="round"><rect x="2" y="3" width="6" height="5" rx="1"/><rect x="9" y="3" width="6" height="5" rx="1"/><rect x="16" y="3" width="6" height="5" rx="1"/></svg>
        <span style="font-size:12.5px;font-weight:700;color:var(--t2);flex:1">${pn}</span>
        <span style="font-size:11px;color:var(--t3)">${grp.length} task${grp.length>1?'s':''}</span>
        ${adminG.length?`<span style="font-size:10.5px;background:var(--bl);color:var(--blc);padding:1px 7px;border-radius:99px;font-weight:500">${adminG.length} admin</span>`:''}
        ${selfG.length?`<span style="font-size:10.5px;background:var(--pl);color:var(--plc);padding:1px 7px;border-radius:99px;font-weight:500">${selfG.length} self</span>`:''}
      </div>`;

    if(adminG.length){
      html+=`<div style="font-size:11px;font-weight:600;color:var(--t3);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px;padding-left:3px">From manager</div>`;
      html+=adminG.map(t=>trRow(t,false)).join('');
    }
    if(selfG.length){
      html+=`<div style="font-size:11px;font-weight:600;color:var(--plc);text-transform:uppercase;letter-spacing:.5px;margin:${adminG.length?'10px':0} 0 6px;padding-left:3px">\u270D Self-assigned \u00b7 ${pn}</div>`;
      html+=selfG.map(t=>trRow(t,true)).join('');
    }
    html+=`</div>`;
  });
  }
  tbody.innerHTML=html;
}

/* ── date filter helpers ── */
var trD='all', trFrom='', trTo='';
function trSetDate(v){
  trD=v;
  if(v==='custom'&&!trFrom){var x=new Date();x.setDate(x.getDate()-6);trFrom=Utils.isoDate(x);trTo=Utils.isoDate(new Date());}
  rTracker();
}
function trRange(){
  var day=function(n){var x=new Date();x.setDate(x.getDate()-n);return Utils.isoDate(x);};
  switch(trD){
    case 'today':return{from:day(0),to:day(0)};
    case 'yesterday':return{from:day(1),to:day(1)};
    case '7':return{from:day(6),to:day(0)};
    case '30':return{from:day(29),to:day(0)};
    case 'custom':return{from:trFrom||'0000-01-01',to:trTo||'9999-12-31'};
    default:return null;
  }
}
/* the day a task counts on: finished day for done work, else the day it was given */
function trDay(t){
  var raw=DataAPI.raw()||{};
  var r=t.isSubtask?(raw.subtasks||[]).find(function(x){return String(x.id)===String(t.id);}):(raw.deliverables||[]).find(function(x){return String(x.id)===String(t.id);});
  r=r||{};
  /* finished / sent work: the day it was finished (even if the admin approves it days later) */
  if(t.status==='approved'||t.status==='submitted'||t.selfDone){
    var w=Utils.workDayOf?Utils.workDayOf(r):'';
    if(w)return w;
  }
  var iso=t.status==='approved'?(r.completedAt||r.createdAt):r.createdAt;
  return iso?Utils.isoDate(iso):(t.assignedDate||'');
}
function trRaw(t){
  var raw=DataAPI.raw()||{};
  return (t.isSubtask?(raw.subtasks||[]).find(function(x){return String(x.id)===String(t.id);}):(raw.deliverables||[]).find(function(x){return String(x.id)===String(t.id);}))||{};
}
/* the time on a task: what you filled / were given, what was logged, what was approved */
function trTimes(t){
  var exp=t.exp||0,lg=t.logged||0;
  return{exp:exp,logged:lg,approved:t.status==='approved'?(exp>0?exp:lg):0,
    filled:(t.status==='approved'||t.status==='submitted'||(t.selfWait&&t.saStatus!=='rejected'))?(exp>0?exp:lg):0};
}
function trWhen(t){
  var r=trRaw(t),f=function(iso,withTime){var d=new Date(iso);if(isNaN(d))return'';return d.toLocaleDateString('en-IN',{day:'numeric',month:'short'})+(withTime?', '+d.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}):'');};
  if(t.selfDone&&r.selfDoneOn)return'\uD83D\uDCC5 Done on '+f(r.selfDoneOn+'T12:00:00',false)+(r.createdAt?' \u00b7 sent '+f(r.createdAt,true):'');
  if(t.status==='approved'){var w=Utils.workDayOf?Utils.workDayOf(r):'';return'\uD83D\uDCC5 Finished '+(r.submittedAt?f(r.submittedAt,true):w?f(w+'T12:00:00',false):f(r.completedAt,false))+(r.completedAt&&w&&Utils.isoDate(r.completedAt)!==w?' \u00b7 approved '+f(r.completedAt,false):'');}
  if(t.status==='submitted'&&r.submittedAt)return'\uD83D\uDCC5 Sent for approval '+f(r.submittedAt,true);
  return r.createdAt?'\uD83D\uDCC5 Given '+f(r.createdAt,true):'';
}
/* sent as already completed, waiting for the admin (finished work, not "to do") */
function trDoneWait(t){ return !!(t.selfDone&&t.status!=='approved'&&t.saStatus!=='rejected'); }
function trCanDelete(t){
  return !t.isSubtask&&t.self&&t.selfWait&&!(t.logged>0);
}
function trDelete(id){
  var t=TASKS.find(function(x){return x.id===id;});if(!t)return;
  sDlg('Delete this task?','"'+esc(t.title)+'" is still waiting for approval. It will be removed and the admin is told. This can\u2019t be undone.',function(){
    DataAPI.withdrawSelfTask(id).then(function(){syncUserState();rAll();toast('Task deleted','ok');})
      .catch(function(err){toast(err.message||'Could not delete','err');});
  });
}

function trRow(t,isSelf){
  const u=urgTask(t);
  const bc=isSelf?'var(--purple)':t.status==='rejected'?'var(--red)':t.active?'var(--blue)':'var(--b2)';
  const saL=isSelf?(t.saStatus==='pending'?'⏳ Pending':t.saStatus==='approved'?'✓ Approved':t.saStatus==='rejected'?'✕ Rejected':'Draft'):'';
  const saBg=t.saStatus==='pending'?'var(--al)':t.saStatus==='approved'?'var(--gl)':t.saStatus==='rejected'?'var(--rl)':'var(--s2)';
  const saFg=t.saStatus==='pending'?'var(--alc)':t.saStatus==='approved'?'var(--glc)':t.saStatus==='rejected'?'var(--rlc)':'var(--t3)';
  const addTaskBtn = !t.isSubtask && !isSelf && t.status !== 'approved' && t.projId != null && t.msId != null && t.deliverableId != null
    ? `<button class="btn btn-purple btn-xs tr-add-subtask" title="Create another task inside this deliverable" onclick="event.stopPropagation();openAddDelTask(${t.deliverableId},${t.msId},${t.projId})">+ Add Task</button>`
    : '';
  return`<div class="tr ${t.active?'arow':''} ${t.status==='rejected'?'rrow':''}" style="margin-left:10px;border-left:3px solid ${bc};border-radius:0 var(--r3) var(--r3) 0;padding-left:11px" onclick="openDetail(${t.id})">
    <div class="tr-info">
      <div class="tr-t">${esc(t.title)}${t.isPiece&&(typeof Wallet!=='undefined'&&Wallet.moneyVisibleToEmployees())?`<span class="wl-chip" title="${t.settlement?'Paid':'If on time'}">${t.settlement?'✓ ':''}${_rup(t.settlement?t.settlement.finalPaise:t.myPricePaise)}</span>`:''}${t.isSubtask?'<span class="badge b-self" style="font-size:10px;margin-left:5px;background:#EEF2FF;color:#3730A3">Subtask</span>':''}${isSelf?'<span class="badge b-self" style="font-size:10px;margin-left:5px">Self</span>':''}${t.active?'<span style="font-size:10.5px;color:var(--blue);font-weight:600;margin-left:5px">●</span>':''}</div>
      <div class="tr-m">${pb(t.priority)}<span class="${u.cls}">${u.s}</span>${t.ms?`<span style="font-size:11.5px;color:var(--t3)">${esc(t.ms)}</span>`:''}${t.isSubtask?`<span style="font-size:11px;background:#EEF2FF;padding:1px 7px;border-radius:99px;color:#3730A3">inside ${esc(t.parentTitle||'deliverable')}</span>`:(!isSelf?`<span style="font-size:11px;background:var(--s2);padding:1px 7px;border-radius:99px;color:var(--t3)">by ${esc(t.by)}</span>`:'')}</div>
      ${isSelf&&saL?`<div style="margin-top:3px"><span style="font-size:11px;padding:2px 8px;border-radius:99px;font-weight:600;background:${saBg};color:${saFg}">${saL}</span></div>`:''}
      ${t.status==='rejected'?`<div style="font-size:12px;color:var(--red);margin-top:2px;font-weight:500">⚠ ${t.rejReason?.slice(0,60)||'Needs resubmission'}</div>`:''}
      ${(function(){const x=trTimes(t),c=(txt,bg,fg)=>`<span style="font-size:11px;font-weight:650;padding:2px 8px;border-radius:99px;background:${bg};color:${fg};white-space:nowrap">${txt}</span>`;
        const parts=[];
        if(x.exp>0)parts.push(c('\u23F1 '+fmtSh(x.exp)+(t.self?(t.selfDone?' spent':' filled'):' assigned'),'#F1F5F9','#334155'));
        if(x.logged>0&&!t.selfDone)parts.push(c(fmtSh(x.logged)+' logged','#EFF6FF','#1D4ED8'));
        if(x.approved>0)parts.push(c('\u2713 '+fmtSh(x.approved)+' approved','#ECFDF5','#047857'));
        const w=trWhen(t);
        return (parts.length||w)?`<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:5px">${parts.join('')}${w?`<span style="font-size:11px;color:var(--t3)">${w}</span>`:''}</div>`:'';})()}
    </div>
    <div class="tr-r">${addTaskBtn}${trCanDelete(t)?`<button class="btn btn-ghost btn-sm" style="height:26px;padding:0 9px;font-size:11.5px;margin-right:6px;color:#DC2626 !important" title="Delete this task (not approved yet)" onclick="event.stopPropagation();trDelete(${t.id})">\uD83D\uDDD1 Delete</button>`:''}${trActions(t)}${workPill(t)}<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--t4)" stroke-width="2" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg></div>
  </div>`;
}

/* Start / Pause / Resume / Complete right on the task row */
function trActions(t){
  if(t.selfWait)return'';   /* waits for the admin (or for you to accept the admin's changes) */
  var editable=t.status==='todo'||t.status==='inprogress'||t.status==='rejected';
  if(!editable)return'';
  var st='style="height:26px;padding:0 10px;font-size:11.5px;margin-right:6px"';
  var h='';
  if(t.active){
    h+='<button class="btn btn-ghost btn-sm" '+st+' onclick="event.stopPropagation();toggleT();rTracker()">'+(trun?'\u23F8 Pause':'\u25B6 Resume')+'</button>';
  }else{
    var ok=true;
    if(typeof Wallet!=='undefined'&&CU){var c=canStartItem(t);ok=c.ok;}
    h+='<button class="btn btn-solid btn-sm" '+st+(ok?'':' disabled title="Not available yet \u2014 open the task to see why"')+' onclick="event.stopPropagation();confirmSwitch('+t.id+');setTimeout(rTracker,300)">\u25B6 Start</button>';
  }
  if(t.active||t.status==='inprogress')h+='<button class="btn btn-green btn-sm" '+st+' onclick="event.stopPropagation();openDetail('+t.id+');setTimeout(function(){goSubmit('+t.id+')},350)">\u2713 Complete</button>';
  return h;
}