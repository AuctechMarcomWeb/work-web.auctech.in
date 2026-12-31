// ══════════════════════════════════════════════
// UTILS / HELPERS
// ══════════════════════════════════════════════

function fmtMono(s){return[Math.floor(s/3600),Math.floor((s%3600)/60),s%60].map(function(v){return String(v).padStart(2,'0');}).join(':');}
function fmtSh(s){var h=Math.floor(s/3600),m=Math.floor((s%3600)/60);return h>0?h+'h '+m+'m':m+'m';}
function todayStr(){return Utils.isoDate(new Date());}
function fmtDate(d){if(!d)return'—';return new Date(d).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});}

function urg(ms){
  if(!ms)return{cls:'u-ok',s:'No deadline'};
  var diff=ms-Date.now(),hrs=diff/3600000;
  if(diff<0)return{cls:'u-urg',s:'Overdue'};
  if(hrs<3)return{cls:'u-urg',s:Math.floor(hrs)+' hours '+Math.floor((hrs%1)*60)+' min left'};
  if(hrs<12)return{cls:'u-wrn',s:Math.floor(hrs)+' hours left'};
  var d=Math.floor(hrs/24);if(d<1)return{cls:'u-wrn',s:'Due today'};
  return{cls:'u-ok',s:d+' days left'};
}

/* the deadline badge for a task: finished work (approved, waiting for
   approval, or sent as already completed) is judged by the day it was
   finished — never "Overdue" just because today is after the deadline */
function urgTask(t){
  if(!t)return urg(null);
  var fin=t.status==='approved'||t.status==='submitted'||t.selfDone;
  if(!fin||!t.dms)return urg(t&&t.dms);
  var r={};try{var raw=DataAPI.raw()||{};r=(t.isSubtask?(raw.subtasks||[]):(raw.deliverables||[])).find(function(x){return String(x.id)===String(t.id);})||{};}catch(e){}
  var day=(Utils.workDayOf&&Utils.workDayOf(r))||(r.completedAt?Utils.isoDate(r.completedAt):'');
  if(!day)return{cls:'u-ok',s:'\u2713 Finished'};
  return day<=Utils.isoDate(new Date(t.dms))?{cls:'u-ok',s:'\u2713 Done on time'}:{cls:'u-wrn',s:'Finished late'};
}

function sb(status){
  var m={todo:'b-todo Not started',inprogress:'b-ip In progress',submitted:'b-ir In review',approved:'b-done Approved',rejected:'b-rej Sent back'};
  var p=(m[status]||'b-todo —').split(' ');
  return'<span class="badge '+p[0]+'"><span class="bdot"></span>'+p.slice(1).join(' ')+'</span>';
}

function pb(p){
  var m={high:'b-hi Urgent',medium:'b-md Normal',low:'b-lo Later'};
  var pair=(m[p]||'b-lo —').split(' ');
  return'<span class="badge '+pair[0]+'">'+pair[1]+'</span>';
}

function ft(type){
  var m={pdf:'ft-pdf PDF',img:'ft-img IMG',doc:'ft-doc DOC',xls:'ft-xls XLS',zip:'ft-zip ZIP'};
  var cls=(m[type]||'ft-doc FILE').split(' ');
  return'<span class="'+cls[0]+'">'+cls[1]+'</span>';
}

function av(bg,fg,ini,size){
  size=size||24;
  return'<div style="width:'+size+'px;height:'+size+'px;border-radius:50%;background:'+bg+';color:'+fg+';display:flex;align-items:center;justify-content:center;font-size:'+Math.round(size*0.38)+'px;font-weight:700;flex-shrink:0">'+ini+'</div>';
}

function tlIcon(type){
  var m={
    assign:'<svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    start:'<svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
    pause:'<svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
    resume:'<svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
    submit:'<svg viewBox="0 0 24 24"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>',
    approve:'<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>',
    reject:'<svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    create:'<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>'
  };
  return m[type]||m.create;
}

function todayAtt(){
  var a=ATT_LOG.find(function(x){return x.date===todayStr();});
  if(!a){
    a={date:todayStr(),login:'',logout:null,total:0,active:0,idle:0,
       breaks:[],tasks:[],taskTime:{},status:'Present'};
    ATT_LOG.unshift(a);
  }
  return a;
}

function setPT(el,gid){document.querySelectorAll('#'+gid+' .popt').forEach(function(b){b.classList.remove('on');});el.classList.add('on');}
/* ── Time picker: hours + minutes dropdowns (estimates) ──────────────────
   hmPicker('ct-hm', secs, 'form-select') → two selects; hmRead('ct-hm') → secs */
function hmPicker(id, secs, cls) {
  secs = Math.max(0, Math.round(Number(secs) || 0));
  var h = Math.floor(secs / 3600), m = Math.round((secs % 3600) / 60);
  if (m === 60) { h += 1; m = 0; }
  var hs = [];
  for (var i = 0; i <= 24; i++) hs.push(i);
  [30, 36, 40, 48, 60, 72, 80, 100, 120, 160, 200].forEach(function (x) { hs.push(x); });
  if (hs.indexOf(h) < 0) { hs.push(h); hs.sort(function (a, b) { return a - b; }); }
  var ms = [];
  for (var j = 0; j < 60; j += 5) ms.push(j);
  if (ms.indexOf(m) < 0) { ms.push(m); ms.sort(function (a, b) { return a - b; }); }
  var st = 'flex:1;min-width:0';
  return '<div style="display:flex;gap:8px;align-items:center" class="hm-pick">' +
    '<select class="' + (cls || '') + '" id="' + id + '-h" style="' + st + '" aria-label="Hours">' +
      hs.map(function (x) { return '<option value="' + x + '"' + (x === h ? ' selected' : '') + '>' + x + ' h</option>'; }).join('') +
    '</select>' +
    '<select class="' + (cls || '') + '" id="' + id + '-m" style="' + st + '" aria-label="Minutes">' +
      ms.map(function (x) { return '<option value="' + x + '"' + (x === m ? ' selected' : '') + '>' + x + ' min</option>'; }).join('') +
    '</select></div>';
}
function hmRead(id) {
  var h = document.getElementById(id + '-h'), m = document.getElementById(id + '-m');
  if (!h && !m) return null;
  return (parseInt(h && h.value, 10) || 0) * 3600 + (parseInt(m && m.value, 10) || 0) * 60;
}

/* "Self" chip on a task, showing if the admin still has to approve it */
function selfChip(t){
  if(!t||!t.self)return'';
  if(t.selfApproval==='PENDING')return'<span class="badge" style="font-size:10px;background:#FFFBEB;color:#92400E">\u23F3 Waiting for approval</span>';
  if(t.selfApproval==='REJECTED')return'<span class="badge" style="font-size:10px;background:#FEF2F2;color:#991B1B">\u2715 Not approved</span>';
  if(t.selfApproval==='CHANGED')return'<span class="badge" style="font-size:10px;background:#EFF6FF;color:#1D4ED8">\u270F\uFE0F Admin changed it \u2014 accept or appeal</span>';
  if(t.selfApproval==='APPEAL')return'<span class="badge" style="font-size:10px;background:#F5F3FF;color:#6D28D9">\uD83D\uDE4B Appeal sent</span>';
  return'<span class="badge b-self" style="font-size:10px">Self</span>';
}

/* status pill that tells the truth about work:
   running now · in progress (with time done) · not started (nothing worked yet) */
function workPill(t){
  if(!t)return sb('todo');
  /* sent as already completed and waiting for the admin: it is finished, not "not started" */
  if(t.selfDone&&t.status!=='approved'){
    if(t.saStatus==='rejected')return'<span class="badge b-rej"><span class="bdot"></span>Completed \u00b7 not approved</span>';
    return'<span class="badge b-ir"><span class="bdot"></span>\u2713 Completed \u00b7 awaiting approval</span>';
  }
  var _run=false;try{_run=!!trun;}catch(e){}
  if(t.active&&_run)return'<span class="badge b-ip" style="background:#DBEAFE;color:#1D4ED8;font-weight:700"><span class="bdot" style="background:#2563EB"></span>\u25B6 Running now</span>';
  if(t.active)return'<span class="badge b-ip" style="background:#FFFBEB;color:#92400E;font-weight:700"><span class="bdot" style="background:#D97706"></span>\u23F8 Paused</span>';
  if(t.status==='inprogress'){
    var lg=t.logged||0;
    if(lg>0)return'<span class="badge b-ip"><span class="bdot"></span>In progress \u00b7 '+fmtSh(lg)+' done</span>';
    return sb('todo');
  }
  return sb(t.status);
}

/* can this task be started? A task inside a deliverable that someone else is
   priced on only needs that deliverable not to be blocked. */
function canStartItem(t){
  if(typeof Wallet==='undefined'||!CU||!t)return{ok:true};
  if(t.isSubtask){
    var par=(DataAPI.raw().deliverables||[]).find(function(d){return Number(d.id)===Number(t.deliverableId);});
    if(par&&(par.assigneeIds||[]).map(Number).indexOf(Number(CU.id))<0){
      return par.blocked?{ok:false,reason:'This deliverable is blocked: '+(par.blocked.reason||''),code:'BLOCKED'}:{ok:true};
    }
    return Wallet.canStart(CU.id,t.deliverableId);
  }
  return Wallet.canStart(CU.id,t.id);
}
/* keep an open task page in step with the timer (Start / Pause / Stop) */
var _detId=null;
function refreshOpenDetail(){
  try{
    if(typeof cv==='undefined'||cv!=='detail'||_detId==null)return;
    var t=findWorkItem(_detId);if(!t)return;
    if(t.isSubtask)rSubtaskDetail(t);else rDetail(t);
  }catch(e){}
}
