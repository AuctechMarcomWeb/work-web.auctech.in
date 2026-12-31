// // ══════════════════════════════════════════════
// // WALLET (employee side) + piece-rate task widgets
// // ══════════════════════════════════════════════

// var _wlFilter = 'all';

// function _rup(paise){ return Utils.fmtRupee(paise||0).replace('.00',''); }

// /* ── WALLET PAGE ─────────────────────────────────────────────────────── */
// function rWallet(){
//   var el=document.getElementById('wallet-body'); if(!el||!CU) return;
//   if(typeof Wallet==='undefined'){ el.innerHTML='<div class="empty">Wallet module didn’t load</div>'; return; }
//   if(!Wallet.moneyVisibleToEmployees()){
//     el.innerHTML='<div class="empty"><div style="font-size:26px;margin-bottom:6px">\uD83D\uDD12</div><div style="font-weight:600;margin-bottom:4px">Not available</div><div style="font-size:12.5px;color:var(--t3)">Pay details are managed by your admin.</div></div>';
//     return;
//   }
//   el.innerHTML='<div class="empty">Loading\u2026</div>';

//   Promise.all([Wallet.getWallet(CU.id), Wallet.getDisputes({employeeId:CU.id})]).then(function(res){
//     var w=res[0], disputes=res[1];
//     var html='<div class="shd"><div><div class="stitle">Wallet</div><div class="ssub">Every task’s pay, and the reason behind every adjustment</div></div></div>';

//     // Hero
//     html+='<div class="wl-hero">';
//     html+='<div><div class="wl-hero-l">Balance (owed to you)</div><div class="wl-hero-v">'+_rup(w.balancePaise)+'</div>';
//     html+='<div class="wl-hero-s">'+(w.paidOutPaise?_rup(w.paidOutPaise)+' paid out so far':'No payouts yet')+'</div></div>';
//     html+='<div class="wl-hero-grid">';
//     html+='<div><div class="wl-hero-l">This month</div><div class="wl-hero-m">'+_rup(w.thisMonthPaise)+'</div></div>';
//     html+='<div><div class="wl-hero-l">Lost to slabs</div><div class="wl-hero-m" style="color:#FCA5A5">'+_rup(Math.abs(w.slabPaise))+'</div></div>';
//     html+='<div><div class="wl-hero-l">Open work</div><div class="wl-hero-m" style="color:#6EE7B7">'+_rup(w.committedPaise)+'</div><div class="wl-hero-s">if delivered on time</div></div>';
//     html+='</div></div>';

//     // How it works (short, always visible)
//     html+='<div class="wl-how"><b>How it works:</b> Each task has a fixed price. Deliver within the agreed time and you get all of it. Every extra <b>full</b> hour = one slab down (6% of the price). Review wait, blocked time and leave don’t count \u2014 only your timer does. If something looks wrong, tap <b>Dispute</b> on the entry.</div>';

//     // Open disputes
//     var open=disputes.filter(function(x){return x.status==='OPEN';});
//     var closed=disputes.filter(function(x){return x.status!=='OPEN';});
//     if(open.length){
//       html+='<div class="card" style="margin-bottom:13px;border-color:rgba(217,119,6,.35)">';
//       html+='<div class="wl-sec">\u2696\uFE0F Your disputes \u2014 awaiting admin reply ('+open.length+')</div>';
//       open.forEach(function(x){
//         html+='<div class="wl-disp"><div><div style="font-size:13px;font-weight:600">'+esc(x.taskTitle||'Manual entry')+' \u00b7 '+_rup(Math.abs(x.amountPaise))+'</div>';
//         html+='<div style="font-size:12px;color:var(--t2);margin-top:2px">'+esc(x.reason)+'</div></div>';
//         html+='<span class="badge b-ir">Pending</span></div>';
//       });
//       html+='</div>';
//     }

//     // Filter + ledger
//     html+='<div class="tbar" style="margin-bottom:10px">';
//     [['all','All'],['TASK_CREDIT','Credit'],['SLAB_ADJUSTMENT','Slab'],['DEDUCTION','Penalty'],['DISPUTE_CREDIT','Dispute credit'],['PAYOUT','Payout']].forEach(function(f){
//       html+='<button class="tbtn '+(_wlFilter===f[0]?'on':'')+'" onclick="_wlFilter=\''+f[0]+'\';rWallet()">'+f[1]+'</button>';
//     });
//     html+='</div>';

//     var rows=_wlFilter==='all'?w.entries:w.entries.filter(function(e){return e.type===_wlFilter;});
//     if(!rows.length){
//       html+='<div class="empty"><div style="font-size:26px;margin-bottom:6px">\uD83D\uDCB0</div><div style="font-weight:600;margin-bottom:4px">Nothing here yet</div><div style="font-size:12.5px;color:var(--t3)">When a priced task is approved, its pay appears here \u2014 with the reason.</div></div>';
//     } else {
//       rows.forEach(function(e){ html+=_wlRow(e); });
//     }

//     if(closed.length){
//       html+='<div class="wl-sec" style="margin-top:18px">Resolved disputes</div>';
//       closed.forEach(function(x){
//         var ok=x.status==='ACCEPTED';
//         html+='<div class="wl-disp"><div><div style="font-size:13px;font-weight:600">'+esc(x.taskTitle||'Manual entry')+' \u00b7 '+_rup(Math.abs(x.amountPaise))+'</div>';
//         html+='<div style="font-size:12px;color:var(--t2);margin-top:2px">Your reason: '+esc(x.reason)+'</div>';
//         html+='<div style="font-size:12px;color:'+(ok?'var(--glc)':'var(--t3)')+';margin-top:2px">Admin: '+esc(x.resolutionNote)+(ok?' \u2192 '+_rup(x.creditedPaise)+' credit':'')+'</div></div>';
//         html+='<span class="badge '+(ok?'b-done':'b-rej')+'">'+(ok?'Accepted':'Not accepted')+'</span></div>';
//       });
//     }
//     el.innerHTML=html;
//   }).catch(function(err){ el.innerHTML='<div class="empty">'+esc(err.message||'Wallet didn’t load')+'</div>'; });
// }

// function _wlRow(e){
//   var pos=e.amountPaise>0;
//   var meta={TASK_CREDIT:['\u2713','var(--gl)','var(--glc)','Task credit'],SLAB_ADJUSTMENT:['\u2193','var(--rl)','var(--rlc)','Late slab'],
//     DISPUTE_CREDIT:['\u2696','var(--bl)','var(--blc)','Dispute credit'],BONUS:['\u2605','var(--al)','var(--alc)','Bonus'],
//     ADJUSTMENT:['\u00b1','var(--s2)','var(--t2)','Adjustment'],DEDUCTION:['−','var(--rl)','var(--red)','Penalty deduction'],PAYOUT:['\u20B9','var(--s2)','var(--t2)','Payout']}[e.type]||['\u2022','var(--s2)','var(--t2)',e.type];
//   var canDispute=(e.type==='SLAB_ADJUSTMENT'||e.type==='TASK_CREDIT'||e.type==='ADJUSTMENT')&&!e.disputeStatus;
//   var h='<div class="wl-row">';
//   h+='<div class="wl-ic" style="background:'+meta[1]+';color:'+meta[2]+'">'+meta[0]+'</div>';
//   h+='<div style="flex:1;min-width:0">';
//   h+='<div class="wl-t"><span>'+esc(e.taskTitle||meta[3])+'</span><span class="wl-amt" style="color:'+(pos?'var(--green)':'var(--red)')+'">'+(pos?'+':'\u2212')+_rup(Math.abs(e.amountPaise))+'</span></div>';
//   h+='<div class="wl-why">'+esc(e.why)+'</div>';
//   h+='<div class="wl-m"><span>'+meta[3]+'</span>'+(e.project?'<span>\u00b7 '+esc(e.project)+'</span>':'')+'<span>\u00b7 '+_relLabel(e.createdAt)+'</span>';
//   if(e.disputeStatus)h+='<span class="wl-dsp-tag">'+(e.disputeStatus==='OPEN'?'Dispute pending':e.disputeStatus==='ACCEPTED'?'Dispute accepted':'Dispute closed')+'</span>';
//   else if(canDispute)h+='<button class="wl-link" onclick="oDispute(\''+e.id+'\')">Dispute</button>';
//   h+='</div></div></div>';
//   return h;
// }

// function oDispute(entryId){
//   oMod('Dispute this entry',
//     '<div style="font-size:12.5px;color:var(--t2);margin-bottom:10px;line-height:1.55">What’s wrong? Say it plainly \u2014 like "the brief arrived 40 min late" or "I forgot the timer, real time was 1h". The admin sees exactly this.</div>'+
//     '<textarea class="fta" id="dsp-reason" placeholder="Write the reason\u2026" style="min-height:90px"></textarea>',
//     [{l:'Cancel',cls:'btn-ghost',a:cMod},{l:'Send',cls:'btn-solid',a:function(){
//       var r=(document.getElementById('dsp-reason')||{}).value||'';
//       Wallet.raiseDispute(entryId,CU.id,r).then(function(){cMod();syncUserState();rWallet();updBadges();toast('Dispute sent \u2014 the admin will review it','ok');})
//         .catch(function(err){toast(err.message||'Not sent','err');});
//     }}]);
// }


// /* Price card — task detail ke andar */
// function wlPriceCard(task, liveSecs){
//   if(!task.isPiece) return '';
//   if(!(typeof Wallet!=='undefined'&&Wallet.moneyVisibleToEmployees())) return '';    
//   var raw=DataAPI.raw().deliverables.find(function(d){return d.id===task.id;}); if(!raw) return '';
//   var h='<div class="card wl-price" style="margin-bottom:13px">';
//   h+='<div class="wl-sec">\uD83D\uDCB0 Pay for this task</div>';

//   if(task.settlement){
//     var s=task.settlement;
//     h+='<div class="wl-price-row"><span>Task price</span><b>'+_rup(s.basePaise)+'</b></div>';
//     if(s.cutPaise)h+='<div class="wl-price-row" style="color:var(--red)"><span>Late slab</span><b>\u2212'+_rup(s.cutPaise)+'</b></div>';
//     h+='<div class="wl-price-row wl-price-final"><span>Mila</span><b>'+_rup(s.finalPaise)+'</b></div>';
//     h+='<div class="wl-why" style="margin-top:6px">'+esc(s.why)+'</div>';
//     h+='<button class="btn btn-ghost btn-sm" style="margin-top:8px" onclick="nav(\'wallet\',document.querySelector(\'[data-v=wallet]\'))">View in Wallet \u2192</button>';
//     return h+'</div>';
//   }

//   var pv=Wallet.slabPreview(raw, liveSecs!=null?liveSecs:raw.loggedSecs);
//   var share=task.myPricePaise, n=(raw.assigneeIds||[]).length;
//   var agreed=task.agreement.state==='AGREED';
//   h+='<div class="wl-price-big">'+_rup(pv.currentPaise)+(n>1?'<span class="wl-price-share">\u00b7 your share '+_rup(Math.round(pv.currentPaise/n))+'</span>':'')+'</div>';
//   if(!agreed){
//     h+='<div class="wl-why">This is confirmed once the estimate is agreed. For now: '+_rup(task.pricePaise)+' if done in '+fmtSh(task.agreement.adminSecs||task.exp)+'.</div>';
//   } else if(pv.atFloor){
//     h+='<div class="wl-why" style="color:var(--red)">Floor reached \u2014 it won’t go lower. '+esc(pv.why)+'</div>';
//   } else if(pv.steps>0){
//     h+='<div class="wl-why" style="color:var(--red)">'+esc(pv.why)+'</div>';
//     h+='<div class="wl-why">Agla slab '+fmtSh(pv.secsToNext)+' \u2192 '+_rup(pv.nextPaise)+'. If the work is done, submit now.</div>';
//   } else {
//     h+='<div class="wl-why">Agreed '+fmtSh(raw.estimateSecs)+'. Take '+fmtSh(pv.secsToNext)+' longer and it drops to '+_rup(pv.nextPaise)+' (every extra full hour \u2212'+(raw.slab?raw.slab.cutPct:6)+'%). Minimum '+_rup(pv.floorPaise)+'.</div>';
//   }
//   if(task.reworkCount)h+='<div class="wl-why" style="margin-top:4px">\u21BB '+task.reworkCount+' time(s) sent back \u2014 rework time counts too, with no extra pay.</div>';
//   h+='</div>';
//   return h;
// }

// function wlAgreementCard(task){
//   if(!task.isPiece||task.status==='approved'||task.status==='submitted') return '';
//   var a=task.agreement||{state:'NONE'};
//   var h='';
//   if(a.state==='PENDING'){
//     h+='<div class="card wl-agree" style="margin-bottom:13px;border-color:rgba(217,119,6,.4)">';
//     h+='<div class="wl-sec" style="color:var(--alc)">\u23F1 Agree the time first</div>';
//     h+='<div style="font-size:13px;line-height:1.6;margin-bottom:10px">Admin’s estimate: <b>'+fmtSh(a.adminSecs)+'</b>'+((typeof Wallet!=='undefined'&&Wallet.moneyVisibleToEmployees())?' for <b>'+_rup(task.pricePaise)+'</b>':'')+(a.note?'<div style="font-size:12px;color:var(--t2);margin-top:3px">Admin: '+esc(a.note)+'</div>':'')+'</div>';
//     h+='<div style="font-size:12px;color:var(--t3);margin-bottom:10px;line-height:1.5">Accept it if it looks right. If it will take longer, propose your own number with a one-line reason \u2014 the admin will accept or counter. The timer won’t run without an agreement, and slabs are counted from the agreed number.</div>';
//     h+='<div style="display:flex;gap:7px;flex-wrap:wrap"><button class="btn btn-solid btn-sm" onclick="wlAccept('+task.id+')">\u2713 '+fmtSh(a.adminSecs)+' is fine</button><button class="btn btn-ghost btn-sm" onclick="oPropose('+task.id+')">I need a different time</button></div>';
//     h+='</div>';
//   } else if(a.state==='COUNTERED'){
//     h+='<div class="card" style="margin-bottom:13px;border-color:rgba(37,99,235,.35)"><div class="wl-sec" style="color:var(--blc)">\u23F3 Waiting for the admin</div>';
//     h+='<div style="font-size:13px;line-height:1.6">You proposed <b>'+fmtSh(a.employeeSecs)+'</b> (the admin set '+fmtSh(a.adminSecs)+').<div style="font-size:12px;color:var(--t2);margin-top:3px">Your reason: '+esc(a.note)+'</div></div></div>';
//   } else if(a.state==='FLAGGED'){
//     h+='<div class="card" style="margin-bottom:13px;border-color:rgba(220,38,38,.35)"><div class="wl-sec" style="color:var(--rlc)">\uD83D\uDEA9 You flagged this \u2014 waiting for the admin</div>';
//     h+='<div style="font-size:12px;color:var(--t2)">'+esc(a.flagReason)+'</div></div>';
//   } else if(a.state==='AGREED'&&a.auto){
//     var age=(Date.now()-new Date(a.agreedAt||task.createdAt).getTime())/1000;
//     var win=(DataAPI.raw().payPolicy||{}).flagWindowSecs||900;
//     if(age<win&&task.status==='todo'){
//       h+='<div class="wl-note">Chhota task \u2014 estimate <b>'+fmtSh(task.exp)+'</b> is auto-agreed. If it looks unrealistic, <button class="wl-link" onclick="oFlag('+task.id+')">'+Math.ceil((win-age)/60)+'flag it within the next  min</button>.</div>';
//     }
//   }
//   return h;
// }

// /* Blocked — banner + button */
// function wlBlockedCard(task){
//   var h='';
//   if(task.blocked){
//     h+='<div class="card" style="margin-bottom:13px;background:var(--rl);border-color:rgba(220,38,38,.3)">';
//     h+='<div class="wl-sec" style="color:var(--rlc)">\uD83D\uDED1 This task is blocked</div>';
//     h+='<div style="font-size:13px;line-height:1.55;margin-bottom:6px">'+esc(task.blocked.reason)+'</div>';
//     h+='<div style="font-size:12px;color:var(--t2);margin-bottom:10px">'+_relLabel(task.blocked.since)+'. The timer is stopped \u2014 this time isn’t counted against you. The admin has been signalled.</div>';
//     h+='<button class="btn btn-solid btn-sm" onclick="wlUnblock('+task.id+')">Got it \u2014 unblock</button></div>';
//   } else if((task.status==='inprogress'||task.status==='todo'||task.status==='rejected')&&(!task.isPiece||task.agreement.state==='AGREED')){
//     h+='<div class="wl-note" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span style="flex:1">Waiting on something \u2014 a file, access, a client reply? Don’t hide it, say so. The timer stops and the admin sees it immediately.</span><button class="btn btn-ghost btn-sm" onclick="oBlocked('+task.id+')">\uD83D\uDED1 I\u2019m blocked</button></div>';
//   }
//   return h;
// }

// function wlAccept(id){
//   Wallet.acceptEstimate(id,CU.id).then(function(){syncUserState();var t=TASKS.find(function(x){return x.id===id;});if(t)rDetail(t);rAll();toast('Agreed \u2713 You can start now','ok');})
//     .catch(function(err){toast(err.message||'Didn’t work','err');});
// }
// function oPropose(id){
//   var t=TASKS.find(function(x){return x.id===id;}); if(!t) return;
//   var hint=Math.round(((t.agreement.adminSecs||t.exp)/3600)*10)/10;
//   oMod('Propose your estimate',
//     '<div class="fg"><label class="fl">How long will it take? (hours)</label><input class="fin" id="pp-hrs" type="number" step="0.5" min="0.5" value="'+hint+'"></div>'+
//     '<div class="fg"><label class="fl">Why? (one line, the admin sees exactly this)</label><textarea class="fta" id="pp-note" placeholder="e.g. 3 separate flows to test, a full regression won’t fit in 2h"></textarea></div>'+
//     '<div style="font-size:12px;color:var(--t3);line-height:1.5">Estimate honestly \u2014 the admin reviews it against your past task data.</div>',
//     [{l:'Cancel',cls:'btn-ghost',a:cMod},{l:'Send',cls:'btn-solid',a:function(){
//       var hrs=parseFloat((document.getElementById('pp-hrs')||{}).value)||0, note=(document.getElementById('pp-note')||{}).value||'';
//       Wallet.proposeEstimate(id,CU.id,Math.round(hrs*3600),note).then(function(){cMod();syncUserState();var f=TASKS.find(function(x){return x.id===id;});if(f)rDetail(f);toast('Sent to the admin','ok');})
//         .catch(function(err){toast(err.message||'Not sent','err');});
//     }}]);
// }
// function oFlag(id){
//   oMod('Is the estimate unrealistic?',
//     '<div class="fg"><label class="fl">Why? (one line)</label><textarea class="fta" id="fl-reason" placeholder="e.g. the brief has 5 screens, they won’t fit in 1h"></textarea></div>',
//     [{l:'Cancel',cls:'btn-ghost',a:cMod},{l:'Flag it',cls:'btn-red',a:function(){
//       var r=(document.getElementById('fl-reason')||{}).value||'';
//       Wallet.flagEstimate(id,CU.id,r).then(function(){cMod();syncUserState();var f=TASKS.find(function(x){return x.id===id;});if(f)rDetail(f);toast('Flagged \u2014 the admin will review it','ok');})
//         .catch(function(err){toast(err.message||'Didn’t work','err');});
//     }}]);
// }
// function oBlocked(id){
//   oMod('What are you blocked on?',
//     '<div class="fg"><label class="fl">What do you need? (the admin sees exactly this)</label><textarea class="fta" id="bl-reason" placeholder="e.g. client hasn’t sent API keys / no Figma access / need Priya’s review"></textarea></div>'+
//     '<div style="font-size:12px;color:var(--t3);line-height:1.5">The timer will stop. Blocked time is never counted against you.</div>',
//     [{l:'Cancel',cls:'btn-ghost',a:cMod},{l:'Block',cls:'btn-red',a:function(){
//       var r=(document.getElementById('bl-reason')||{}).value||'';
//       var a=TASKS.find(function(t){return t.active&&t.id===id;}); if(a){stopT();a.active=false;}
//       Wallet.markBlocked(id,CU.id,r).then(function(){cMod();syncUserState();var f=TASKS.find(function(x){return x.id===id;});if(f)rDetail(f);rAll();toast('The admin has been signalled','ok');})
//         .catch(function(err){toast(err.message||'Didn’t work','err');});
//     }}]);
// }
// function wlUnblock(id){
//   Wallet.unblock(id,CU.id,'Resolved by the employee').then(function(){syncUserState();var f=TASKS.find(function(x){return x.id===id;});if(f)rDetail(f);rAll();toast('Unblocked \u2014 start again','ok');})
//     .catch(function(err){toast(err.message||'Didn’t work','err');});
// }

// function focusOrder(){
//   var pr={high:3,medium:2,low:1};
//   function rank(t){
//     if(t.status==='rejected')return 0;
//     if(t.blocked)return 5;
//     if(t.isPiece&&t.agreement&&t.agreement.state!=='AGREED')return 4;
//     if(t.status==='inprogress')return 1;
//     return 2;
//   }
//   return TASKS.filter(function(t){return t.status!=='approved'&&t.status!=='submitted';})
//     .map(function(t){t._rank=rank(t);return t;})
//     .sort(function(a,b){
//       if(a._rank!==b._rank)return a._rank-b._rank;
//       var pa=pr[a.priority]||2,pb=pr[b.priority]||2;if(pa!==pb)return pb-pa;
//       return (a.dms||Infinity)-(b.dms||Infinity);
//     });
// }
// function focusHint(t){
//   if(t.status==='rejected')return['Sent back \u2014 fix this first','var(--red)'];
//   if(t.blocked)return['Blocked: '+t.blocked.reason,'var(--red)'];
//   if(t.isPiece&&t.agreement&&t.agreement.state==='PENDING')return['Estimate needs your acceptance','var(--amber)'];
//   if(t.isPiece&&t.agreement&&t.agreement.state==='COUNTERED')return['Waiting for the admin','var(--blue)'];
//   if(t.isPiece&&t.agreement&&t.agreement.state==='FLAGGED')return['Flagged \u2014 waiting for the admin','var(--blue)'];
//   if(t.status==='inprogress')return['In progress \u2014 finish it','var(--blue)'];
//   return null;
// }



// ══════════════════════════════════════════════
// WALLET (employee side) + piece-rate task widgets
// ══════════════════════════════════════════════

var _wlFilter = 'all';

function _rup(paise){ return Utils.fmtRupee(paise||0).replace('.00',''); }

/* ── MY EARNINGS (wallet page) ─────────────────────────────────────────
   What I earned per day, this month, last month or any dates — from the
   same pay records the admin pays from (task pay, holiday / leave pay,
   bonuses, penalties, payments), counted with the SAME rules as the admin's
   "Pay the team" statement, so both always show the same numbers. It updates
   the moment the admin approves work or records a payment. */
var _wlFilter = 'all', _ernPer = 'month', _ernFrom = '', _ernTo = '', _ernData = null;
function _ernIso(d){ return Utils.isoDate(d); }
function _ernRange(){
  var t=new Date(), y=t.getFullYear(), m=t.getMonth();
  var d0=function(x){ x=new Date(x); x.setHours(12,0,0,0); return x; };
  if(_ernPer==='today') return [_ernIso(t),_ernIso(t)];
  if(_ernPer==='yesterday'){ var yd=d0(t); yd.setDate(yd.getDate()-1); return [_ernIso(yd),_ernIso(yd)]; }
  if(_ernPer==='week'){ var w=d0(t); w.setDate(w.getDate()-((w.getDay()+6)%7)); var we=new Date(w); we.setDate(we.getDate()+6); return [_ernIso(w),_ernIso(we)]; }
  if(_ernPer==='lastmonth') return [_ernIso(new Date(y,m-1,1,12)),_ernIso(new Date(y,m,0,12))];
  if(_ernPer==='all') return ['0000-01-01','9999-12-31'];
  if(_ernPer==='custom') return [_ernFrom||_ernIso(new Date(y,m,1,12)), _ernTo||_ernIso(t)];
  return [_ernIso(new Date(y,m,1,12)),_ernIso(new Date(y,m+1,0,12))];   // this month (whole month, like the admin statement)
}
/* the day an entry belongs to (penalty date / leave or holiday date / created) */
function _ernDay(w){ if(window.Utils&&Utils.payDay){ var R={}; try{ R=DataAPI.raw()||{}; }catch(e){} return Utils.payDay(w,R.deliverables||[]); } var m=w.meta||{}; return String((m.penalty&&m.penalty.date)||m.date||w.createdAt||'').slice(0,10); }
/* same groups as the admin statement */
function _ernKind(w, payoutIds){
  var m=w.meta||{};
  if(m.system||m.cancels||(w.type==='BONUS'&&m.direct)) return null;      // old lines that cancel out
  if(m.dayPay) return 'day';
  if(w.type==='PAYOUT') return 'paid';
  if(m.reversalOf&&payoutIds[m.reversalOf]) return 'paid';
  if(w.type==='TASK_CREDIT'||w.type==='SLAB_ADJUSTMENT'||w.type==='DISPUTE_CREDIT') return 'task';
  if(w.type==='DEDUCTION'||m.appealAdjustment||m.penaltyAppealId) return 'pen';
  return 'bonus';
}
/* the admin approved work / recorded a payment: refresh while the page is open */
window.addEventListener('storage',function(e){
  if(e.key!=='oment_psa_db_v2'||typeof CU==='undefined'||!CU) return;
  if(typeof cv!=='undefined'&&cv==='wallet') setTimeout(function(){ if(cv==='wallet') rWallet(); },400);
});
function _ernSet(k,v){ if(k==='per'){ _ernPer=v; } else if(k==='from'){ _ernFrom=v; _ernPer='custom'; } else if(k==='to'){ _ernTo=v; _ernPer='custom'; } else if(k==='type'){ _wlFilter=v; } _ernDraw(); }

function rWallet(){
  var el=document.getElementById('wallet-body'); if(!el||!CU) return;
  if(typeof Wallet==='undefined'){ el.innerHTML='<div class="empty">Wallet module didn’t load</div>'; return; }
  /* your own earnings are always visible to you */
  if(!_ernData) el.innerHTML='<div class="empty">Loading…</div>';
  Promise.all([Wallet.getWallet(CU.id), Wallet.getDisputes({employeeId:CU.id})]).then(function(res){
    _ernData={w:res[0], disputes:res[1]};
    _ernDraw();
  }).catch(function(err){ el.innerHTML='<div class="empty">'+esc(err.message||'Earnings didn’t load')+'</div>'; });
}

function _ernDraw(){
  var el=document.getElementById('wallet-body'); if(!el||!_ernData) return;
  var w=_ernData.w, disputes=_ernData.disputes||[];
  var entries=(w.entries||[]).slice().sort(function(a,b){ return String(b.createdAt||'').localeCompare(String(a.createdAt||'')); });
  var payoutIds={}; entries.forEach(function(e){ if(e.type==='PAYOUT') payoutIds[e.id]=1; });

  /* all time — same as the admin's "Still to pay" */
  var allEarn=0, allPaid=0, lastPay=null;
  entries.forEach(function(e){
    var k=_ernKind(e,payoutIds); if(!k) return;
    if(k==='paid'){ allPaid+=-e.amountPaise; if(e.type==='PAYOUT'&&(!lastPay||e.createdAt>lastPay.createdAt)) lastPay=e; }
    else allEarn+=e.amountPaise;
  });

  /* the chosen period */
  var rg=_ernRange(), from=rg[0], to=rg[1];
  var inRange=entries.filter(function(e){ var d=_ernDay(e); return d && d>=from && d<=to; });
  var P={task:0,day:0,bonus:0,pen:0,paid:0,hours:0}, byDay={};
  inRange.forEach(function(e){
    var k=_ernKind(e,payoutIds); if(!k) return;
    var d=_ernDay(e); if(!byDay[d]) byDay[d]={task:0,day:0,bonus:0,pen:0,paid:0};
    if(k==='paid'){ P.paid+=-e.amountPaise; byDay[d].paid+=-e.amountPaise; return; }
    P[k]+=e.amountPaise; byDay[d][k]+=e.amountPaise;
    if(e.type==='TASK_CREDIT'&&e.meta&&e.meta.hourly) P.hours+=Number(e.meta.paidSecs!=null?e.meta.paidSecs:e.meta.secs)||0;
  });
  var net=P.task+P.day+P.bonus+P.pen;

  var R=function(p){ return (p<0?'−':'')+_rup(Math.abs(p)); };
  var html='<div class="shd"><div><div class="stitle">My Earnings</div><div class="ssub">Updates the moment your admin approves work or records a payment</div></div></div>';

  /* hero: all time */
  html+='<div class="wl-hero">';
  html+='<div><div class="wl-hero-l">Balance \u00b7 still to be paid to you</div><div class="wl-hero-v">'+R(allEarn-allPaid)+'</div>';
  html+='<div class="wl-hero-s">'+(lastPay?'Last payment '+_rup(-lastPay.amountPaise)+' · '+new Date(lastPay.createdAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'No payments yet')+'</div></div>';
  html+='<div class="wl-hero-grid">';
  html+='<div><div class="wl-hero-l">Earned (all time)</div><div class="wl-hero-m">'+R(allEarn)+'</div></div>';
  html+='<div><div class="wl-hero-l">Paid to you</div><div class="wl-hero-m" style="color:#93C5FD">'+_rup(allPaid)+'</div></div>';
  html+='<div><div class="wl-hero-l">Open fixed-price work</div><div class="wl-hero-m" style="color:#6EE7B7">'+_rup(w.committedPaise)+'</div><div class="wl-hero-s">if delivered on time</div></div>';
  html+='</div></div>';

  /* period chips */
  var chip=function(k,l){ var on=_ernPer===k; return '<button class="tbtn '+(on?'on':'')+'" onclick="_ernSet(\'per\',\''+k+'\')">'+l+'</button>'; };
  html+='<div class="tbar" style="margin-bottom:8px;flex-wrap:wrap">'+chip('today','Today')+chip('yesterday','Yesterday')+chip('week','This week')+chip('month','This month')+chip('lastmonth','Last month')+chip('all','All time')+chip('custom','Custom')+'</div>';
  if(_ernPer==='custom') html+='<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px;font-size:12.5px;color:var(--t3)">From <input type="date" class="fin" style="width:auto;padding:6px 9px" value="'+from+'" onchange="_ernSet(\'from\',this.value)"> to <input type="date" class="fin" style="width:auto;padding:6px 9px" value="'+to+'" onchange="_ernSet(\'to\',this.value)"></div>';

  var fmtD=function(iso){ return new Date(iso+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}); };
  html+='<div style="font-size:12px;color:var(--t3);margin-bottom:8px">'+(_ernPer==='all'?'All time':(from===to?fmtD(from):fmtD(from)+' – '+fmtD(to)))+'</div>';
  var box=function(l,v,c,sub){ return '<div class="scard"><div class="sl">'+l+'</div><div class="sv" style="font-size:18px;color:'+c+'">'+v+'</div>'+(sub?'<div class="ss">'+sub+'</div>':'')+'</div>'; };
  html+='<div class="sbar" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin-bottom:14px">'+
    box('Earned', R(net), 'var(--t1)', 'task + holiday/leave − penalties')+
    box('Task pay', R(P.task), 'var(--green)', P.hours?fmtSh(P.hours)+' of approved hours':'approved tasks')+
    box('Holiday + leave', R(P.day), 'var(--green)', 'paid holidays, approved leave')+
    (P.bonus?box('Bonus / adjustments', R(P.bonus), 'var(--t1)', ''):'')+
    box('Penalties', P.pen?R(P.pen):'₹0', P.pen?'var(--red)':'var(--t3)', 'after appeals')+
    box('Paid to you', _rup(P.paid), 'var(--blue)', 'payments in this period')+'</div>';

  /* day by day */
  var days=Object.keys(byDay).sort().reverse();
  if(days.length && from!==to){
    html+='<div class="card" style="margin-bottom:14px;padding:0;overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12.5px;min-width:480px"><thead><tr style="background:var(--s2)">'+
      ['Day','Task pay','Holiday / leave','Penalties','Earned','Paid to you'].map(function(h,i){ return '<th style="text-align:'+(i?'right':'left')+';padding:8px 10px;font-size:10.5px;text-transform:uppercase;letter-spacing:.4px;color:var(--t3)">'+h+'</th>'; }).join('')+'</tr></thead><tbody>'+
      days.map(function(d){ var x=byDay[d], n=x.task+x.day+x.bonus+x.pen, mono='text-align:right;padding:8px 10px;font-family:var(--mono)';
        return '<tr style="border-top:1px solid var(--b)"><td style="padding:8px 10px;white-space:nowrap">'+new Date(d+'T12:00:00').toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'})+'</td>'+
          '<td style="'+mono+';color:var(--green)">'+(x.task?R(x.task):'—')+'</td><td style="'+mono+';color:var(--green)">'+(x.day?R(x.day):'—')+'</td>'+
          '<td style="'+mono+';color:var(--red)">'+(x.pen?R(x.pen):'—')+'</td><td style="'+mono+';font-weight:700">'+R(n)+'</td><td style="'+mono+';color:var(--blue)">'+(x.paid?_rup(x.paid):'—')+'</td></tr>'; }).join('')+
      '</tbody></table></div>';
  }

  /* which task earned how much (approved in this period) */
  var byTask={}, taskOrder=[];
  inRange.forEach(function(e){
    if(_ernKind(e,payoutIds)!=='task') return;
    var m=/^"(.+?)"/.exec(e.why||''), title=(m&&m[1])||e.taskTitle||'Task';
    var key=(e.deliverableId!=null?e.deliverableId:'x')+'|'+title;
    if(!byTask[key]){ byTask[key]={title:title, parent:(e.taskTitle&&e.taskTitle!==title)?e.taskTitle:'', project:e.project||'', did:e.deliverableId, amt:0, secs:0, fixed:false, day:_ernDay(e)}; taskOrder.push(key); }
    var t=byTask[key]; t.amt+=e.amountPaise;
    if(e.type==='TASK_CREDIT'&&e.meta&&e.meta.hourly) t.secs+=Number(e.meta.paidSecs!=null?e.meta.paidSecs:e.meta.secs)||0;
    if(e.type==='TASK_CREDIT'&&!(e.meta&&e.meta.hourly)) t.fixed=true;
    if(_ernDay(e)>t.day) t.day=_ernDay(e);
  });
  if(taskOrder.length){
    taskOrder.sort(function(a,b){ return byTask[b].day.localeCompare(byTask[a].day); });
    var canOpen=function(id){ return id!=null && typeof TASKS!=='undefined' && TASKS.some(function(x){ return x.id===id; }); };
    html+='<div class="wl-sec" style="margin-top:4px">Earnings by task</div>'+
      '<div class="card" style="margin-bottom:14px;padding:0;overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12.5px;min-width:520px"><thead><tr style="background:var(--s2)">'+
      ['Work day','Task','Project','Paid for','Amount'].map(function(h,i){ return '<th style="text-align:'+(i>2?'right':'left')+';padding:8px 10px;font-size:10.5px;text-transform:uppercase;letter-spacing:.4px;color:var(--t3)">'+h+'</th>'; }).join('')+'</tr></thead><tbody>'+
      taskOrder.map(function(k){ var t=byTask[k], open=canOpen(t.did);
        return '<tr style="border-top:1px solid var(--b)"><td style="padding:8px 10px;white-space:nowrap">'+new Date(t.day+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short'})+'</td>'+
          '<td style="padding:8px 10px"><span'+(open?' onclick="openDetail('+t.did+')" style="cursor:pointer;color:var(--blue);font-weight:600"':' style="font-weight:600"')+'>'+esc(t.title)+'</span>'+(t.parent?'<div style="font-size:11px;color:var(--t3)">in '+esc(t.parent)+'</div>':'')+'</td>'+
          '<td style="padding:8px 10px;color:var(--t2)">'+esc(t.project||'\u2014')+'</td>'+
          '<td style="padding:8px 10px;text-align:right;color:var(--t2);white-space:nowrap">'+(t.secs?fmtSh(t.secs):t.fixed?'fixed price':'\u2014')+'</td>'+
          '<td style="padding:8px 10px;text-align:right;font-family:var(--mono);font-weight:700;color:'+(t.amt<0?'var(--red)':'var(--green)')+'">'+R(t.amt)+'</td></tr>'; }).join('')+
      '</tbody></table></div>';
  }

  html+='<div class="wl-how"><b>How your pay works:</b> when the admin approves a task, an <b>Hourly</b> task pays its assigned hours × your hourly rate (in full, even if you finish sooner); a <b>Fixed price</b> task pays its price (less the late slab if it ran over). A paid holiday and each approved paid leave day add one productive working day (shift duration minus the fixed 30-minute lunch break). Penalties are taken off. If an entry looks wrong, tap <b>Dispute</b>.</div>';

  /* open disputes */
  var open=disputes.filter(function(x){return x.status==='OPEN';});
  var closed=disputes.filter(function(x){return x.status!=='OPEN';});
  if(open.length){
    html+='<div class="card" style="margin-bottom:13px;border-color:rgba(217,119,6,.35)">';
    html+='<div class="wl-sec">⚖️ Your disputes — awaiting admin reply ('+open.length+')</div>';
    open.forEach(function(x){
      html+='<div class="wl-disp"><div><div style="font-size:13px;font-weight:600">'+esc(x.taskTitle||'Manual entry')+' · '+_rup(Math.abs(x.amountPaise))+'</div>';
      html+='<div style="font-size:12px;color:var(--t2);margin-top:2px">'+esc(x.reason)+'</div></div>';
      html+='<span class="badge b-ir">Pending</span></div>';
    });
    html+='</div>';
  }

  /* entries of the period, by type */
  var types=[['all','All'],['task','Task pay'],['day','Holiday / leave'],['pen','Penalties'],['paid','Payments']];
  html+='<div class="wl-sec" style="margin-top:4px">Every entry in this period</div><div class="tbar" style="margin-bottom:10px;flex-wrap:wrap">';
  types.forEach(function(f){ html+='<button class="tbtn '+(_wlFilter===f[0]?'on':'')+'" onclick="_ernSet(\'type\',\''+f[0]+'\')">'+f[1]+'</button>'; });
  html+='</div>';
  var rows=_wlFilter==='all'?inRange:inRange.filter(function(e){ return _ernKind(e,payoutIds)===_wlFilter; });
  if(!rows.length){
    html+='<div class="empty"><div style="font-size:26px;margin-bottom:6px">💰</div><div style="font-weight:600;margin-bottom:4px">Nothing in this period</div><div style="font-size:12.5px;color:var(--t3)">When the admin approves your work, its pay appears here — with the reason.</div></div>';
  } else rows.forEach(function(e){ html+=_wlRow(e); });

  if(closed.length){
    html+='<div class="wl-sec" style="margin-top:18px">Resolved disputes</div>';
    closed.forEach(function(x){
      var ok=x.status==='ACCEPTED';
      html+='<div class="wl-disp"><div><div style="font-size:13px;font-weight:600">'+esc(x.taskTitle||'Manual entry')+' · '+_rup(Math.abs(x.amountPaise))+'</div>';
      html+='<div style="font-size:12px;color:var(--t2);margin-top:2px">Your reason: '+esc(x.reason)+'</div>';
      html+='<div style="font-size:12px;color:'+(ok?'var(--glc)':'var(--t3)')+';margin-top:2px">Admin: '+esc(x.resolutionNote)+(ok?' → '+_rup(x.creditedPaise)+' credit':'')+'</div></div>';
      html+='<span class="badge '+(ok?'b-done':'b-rej')+'">'+(ok?'Accepted':'Not accepted')+'</span></div>';
    });
  }
  /* keep the penalty / appeal panel (added by penalties.js) on top */
  var pen=document.getElementById('employee-penalties-panel');
  el.innerHTML=html;
  if(pen) el.insertBefore(pen, el.firstChild);
}

function _wlRow(e){
  var pos=e.amountPaise>0;
  var meta={TASK_CREDIT:['\u2713','var(--gl)','var(--glc)','Task credit'],SLAB_ADJUSTMENT:['\u2193','var(--rl)','var(--rlc)','Late slab'],
    DISPUTE_CREDIT:['\u2696','var(--bl)','var(--blc)','Dispute credit'],BONUS:['\u2605','var(--al)','var(--alc)','Bonus'],
    ADJUSTMENT:['\u00b1','var(--s2)','var(--t2)','Adjustment'],DEDUCTION:['−','var(--rl)','var(--red)','Penalty deduction'],PAYOUT:['\u20B9','var(--s2)','var(--t2)','Payout']}[e.type]||['\u2022','var(--s2)','var(--t2)',e.type];
  var canDispute=(e.type==='SLAB_ADJUSTMENT'||e.type==='TASK_CREDIT'||e.type==='ADJUSTMENT')&&!e.disputeStatus;
  var h='<div class="wl-row">';
  h+='<div class="wl-ic" style="background:'+meta[1]+';color:'+meta[2]+'">'+meta[0]+'</div>';
  h+='<div style="flex:1;min-width:0">';
  h+='<div class="wl-t"><span>'+esc(e.taskTitle||meta[3])+'</span><span class="wl-amt" style="color:'+(pos?'var(--green)':'var(--red)')+'">'+(pos?'+':'\u2212')+_rup(Math.abs(e.amountPaise))+'</span></div>';
  h+='<div class="wl-why">'+esc(e.why)+'</div>';
  h+='<div class="wl-m"><span>'+meta[3]+'</span>'+(e.project?'<span>\u00b7 '+esc(e.project)+'</span>':'')+'<span>\u00b7 '+_relLabel(e.createdAt)+'</span>'+(function(){ var d=_ernDay(e), c=Utils.isoDate?Utils.isoDate(e.createdAt):''; return d&&c&&d!==c?'<span>\u00b7 for work of '+new Date(d+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short'})+'</span>':''; })();
  if(e.disputeStatus)h+='<span class="wl-dsp-tag">'+(e.disputeStatus==='OPEN'?'Dispute pending':e.disputeStatus==='ACCEPTED'?'Dispute accepted':'Dispute closed')+'</span>';
  else if(canDispute)h+='<button class="wl-link" onclick="oDispute(\''+e.id+'\')">Dispute</button>';
  h+='</div></div></div>';
  return h;
}

function oDispute(entryId){
  oMod('Dispute this entry',
    '<div style="font-size:12.5px;color:var(--t2);margin-bottom:10px;line-height:1.55">What’s wrong? Say it plainly \u2014 like "the brief arrived 40 min late" or "I forgot the timer, real time was 1h". The admin sees exactly this.</div>'+
    '<textarea class="fta" id="dsp-reason" placeholder="Write the reason\u2026" style="min-height:90px"></textarea>',
    [{l:'Cancel',cls:'btn-ghost',a:cMod},{l:'Send',cls:'btn-solid',a:function(){
      var r=(document.getElementById('dsp-reason')||{}).value||'';
      Wallet.raiseDispute(entryId,CU.id,r).then(function(){cMod();syncUserState();rWallet();updBadges();toast('Dispute sent \u2014 the admin will review it','ok');})
        .catch(function(err){toast(err.message||'Not sent','err');});
    }}]);
}


/* Price card — inside the task detail */
function wlPriceCard(task, liveSecs){
  if(!task.isPiece) return '';
  if(!(typeof Wallet!=='undefined'&&Wallet.moneyVisibleToEmployees())) return '';    
  var raw=DataAPI.raw().deliverables.find(function(d){return d.id===task.id;}); if(!raw) return '';
  var h='<div class="card wl-price" style="margin-bottom:13px">';
  h+='<div class="wl-sec">\uD83D\uDCB0 Pay for this task</div>';

  if(task.settlement){
    var s=task.settlement;
    h+='<div class="wl-price-row"><span>Task price</span><b>'+_rup(s.basePaise)+'</b></div>';
    if(s.cutPaise)h+='<div class="wl-price-row" style="color:var(--red)"><span>Late slab</span><b>\u2212'+_rup(s.cutPaise)+'</b></div>';
    h+='<div class="wl-price-row wl-price-final"><span>Received</span><b>'+_rup(s.finalPaise)+'</b></div>';
    h+='<div class="wl-why" style="margin-top:6px">'+esc(s.why)+'</div>';
    h+='<button class="btn btn-ghost btn-sm" style="margin-top:8px" onclick="nav(\'wallet\',document.querySelector(\'[data-v=wallet]\'))">View in Wallet \u2192</button>';
    return h+'</div>';
  }

  var pv=Wallet.slabPreview(raw, liveSecs!=null?liveSecs:raw.loggedSecs);
  var share=task.myPricePaise, n=(raw.assigneeIds||[]).length;
  var agreed=task.agreement.state==='AGREED';
  h+='<div class="wl-price-big">'+_rup(pv.currentPaise)+(n>1?'<span class="wl-price-share">\u00b7 your share '+_rup(Math.round(pv.currentPaise/n))+'</span>':'')+'</div>';
  if(!agreed){
    h+='<div class="wl-why">This is confirmed once the estimate is agreed. For now: '+_rup(task.pricePaise)+' if done in '+fmtSh(task.agreement.adminSecs||task.exp)+'.</div>';
  } else if(pv.atFloor){
    h+='<div class="wl-why" style="color:var(--red)">Floor reached \u2014 it won’t go lower. '+esc(pv.why)+'</div>';
  } else if(pv.steps>0){
    h+='<div class="wl-why" style="color:var(--red)">'+esc(pv.why)+'</div>';
    h+='<div class="wl-why">Next slab '+fmtSh(pv.secsToNext)+' \u2192 '+_rup(pv.nextPaise)+'. If the work is done, submit now.</div>';
  } else {
    h+='<div class="wl-why">Agreed '+fmtSh(raw.estimateSecs)+'. Take '+fmtSh(pv.secsToNext)+' longer and it drops to '+_rup(pv.nextPaise)+' (every extra full hour \u2212'+(raw.slab?raw.slab.cutPct:6)+'%). Minimum '+_rup(pv.floorPaise)+'.</div>';
  }
  if(task.reworkCount)h+='<div class="wl-why" style="margin-top:4px">\u21BB '+task.reworkCount+' time(s) sent back \u2014 rework time counts too, with no extra pay.</div>';
  h+='</div>';
  return h;
}

function wlAgreementCard(task){
  if(!task.isPiece||task.status==='approved'||task.status==='submitted') return '';
  var a=task.agreement||{state:'NONE'};
  var h='';
  if(a.state==='PENDING'){
    h+='<div class="card wl-agree" style="margin-bottom:13px;border-color:rgba(217,119,6,.4)">';
    h+='<div class="wl-sec" style="color:var(--alc)">\u23F1 Agree the time first</div>';
    h+='<div style="font-size:13px;line-height:1.6;margin-bottom:10px">Admin’s estimate: <b>'+fmtSh(a.adminSecs)+'</b>'+((typeof Wallet!=='undefined'&&Wallet.moneyVisibleToEmployees())?' for <b>'+_rup(task.pricePaise)+'</b>':'')+(a.note?'<div style="font-size:12px;color:var(--t2);margin-top:3px">Admin: '+esc(a.note)+'</div>':'')+'</div>';
    h+='<div style="font-size:12px;color:var(--t3);margin-bottom:10px;line-height:1.5">Accept it if it looks right. If it will take longer, propose your own number with a one-line reason \u2014 the admin will accept or counter. The timer won’t run without an agreement, and slabs are counted from the agreed number.</div>';
    h+='<div style="display:flex;gap:7px;flex-wrap:wrap"><button class="btn btn-solid btn-sm" onclick="wlAccept('+task.id+')">\u2713 '+fmtSh(a.adminSecs)+' is fine</button><button class="btn btn-ghost btn-sm" onclick="oPropose('+task.id+')">I need a different time</button></div>';
    h+='</div>';
  } else if(a.state==='COUNTERED'){
    h+='<div class="card" style="margin-bottom:13px;border-color:rgba(37,99,235,.35)"><div class="wl-sec" style="color:var(--blc)">\u23F3 Waiting for the admin</div>';
    h+='<div style="font-size:13px;line-height:1.6">You proposed <b>'+fmtSh(a.employeeSecs)+'</b> (the admin set '+fmtSh(a.adminSecs)+').<div style="font-size:12px;color:var(--t2);margin-top:3px">Your reason: '+esc(a.note)+'</div></div></div>';
  } else if(a.state==='FLAGGED'){
    h+='<div class="card" style="margin-bottom:13px;border-color:rgba(220,38,38,.35)"><div class="wl-sec" style="color:var(--rlc)">\uD83D\uDEA9 You flagged this \u2014 waiting for the admin</div>';
    h+='<div style="font-size:12px;color:var(--t2)">'+esc(a.flagReason)+'</div></div>';
  } else if(a.state==='AGREED'&&a.auto){
    var age=(Date.now()-new Date(a.agreedAt||task.createdAt).getTime())/1000;
    var win=(DataAPI.raw().payPolicy||{}).flagWindowSecs||900;
    if(age<win&&task.status==='todo'){
      h+='<div class="wl-note">Small task \u2014 estimate <b>'+fmtSh(task.exp)+'</b> is auto-agreed. If it looks unrealistic, <button class="wl-link" onclick="oFlag('+task.id+')">'+Math.ceil((win-age)/60)+'flag it within the next  min</button>.</div>';
    }
  }
  return h;
}

/* Blocked — banner + button */
function wlBlockedCard(task){
  var h='';
  if(task.blocked){
    h+='<div class="card" style="margin-bottom:13px;background:var(--rl);border-color:rgba(220,38,38,.3)">';
    h+='<div class="wl-sec" style="color:var(--rlc)">\uD83D\uDED1 This task is blocked</div>';
    h+='<div style="font-size:13px;line-height:1.55;margin-bottom:6px">'+esc(task.blocked.reason)+'</div>';
    h+='<div style="font-size:12px;color:var(--t2);margin-bottom:10px">'+_relLabel(task.blocked.since)+'. The timer is stopped \u2014 this time isn’t counted against you. The admin has been signalled.</div>';
    h+='<button class="btn btn-solid btn-sm" onclick="wlUnblock('+task.id+')">Got it \u2014 unblock</button></div>';
  } else if((task.status==='inprogress'||task.status==='todo'||task.status==='rejected')&&(!task.isPiece||task.agreement.state==='AGREED')){
    h+='<div class="wl-note" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span style="flex:1">Waiting on something \u2014 a file, access, a client reply? Don’t hide it, say so. The timer stops and the admin sees it immediately.</span><button class="btn btn-ghost btn-sm" onclick="oBlocked('+task.id+')">\uD83D\uDED1 I\u2019m blocked</button></div>';
  }
  return h;
}

function wlAccept(id){
  Wallet.acceptEstimate(id,CU.id).then(function(){syncUserState();var t=TASKS.find(function(x){return x.id===id;});if(t)rDetail(t);rAll();toast('Agreed \u2713 You can start now','ok');})
    .catch(function(err){toast(err.message||'Didn’t work','err');});
}
function oPropose(id){
  var t=TASKS.find(function(x){return x.id===id;}); if(!t) return;
  var hint=Math.round(((t.agreement.adminSecs||t.exp)/3600)*10)/10;
  oMod('Propose your estimate',
    '<div class="fg"><label class="fl">How long will it take? (hours)</label><input class="fin" id="pp-hrs" type="number" step="0.5" min="0.5" value="'+hint+'"></div>'+
    '<div class="fg"><label class="fl">Why? (one line, the admin sees exactly this)</label><textarea class="fta" id="pp-note" placeholder="e.g. 3 separate flows to test, a full regression won’t fit in 2h"></textarea></div>'+
    '<div style="font-size:12px;color:var(--t3);line-height:1.5">Estimate honestly \u2014 the admin reviews it against your past task data.</div>',
    [{l:'Cancel',cls:'btn-ghost',a:cMod},{l:'Send',cls:'btn-solid',a:function(){
      var hrs=parseFloat((document.getElementById('pp-hrs')||{}).value)||0, note=(document.getElementById('pp-note')||{}).value||'';
      Wallet.proposeEstimate(id,CU.id,Math.round(hrs*3600),note).then(function(){cMod();syncUserState();var f=TASKS.find(function(x){return x.id===id;});if(f)rDetail(f);toast('Sent to the admin','ok');})
        .catch(function(err){toast(err.message||'Not sent','err');});
    }}]);
}
function oFlag(id){
  oMod('Is the estimate unrealistic?',
    '<div class="fg"><label class="fl">Why? (one line)</label><textarea class="fta" id="fl-reason" placeholder="e.g. the brief has 5 screens, they won’t fit in 1h"></textarea></div>',
    [{l:'Cancel',cls:'btn-ghost',a:cMod},{l:'Flag it',cls:'btn-red',a:function(){
      var r=(document.getElementById('fl-reason')||{}).value||'';
      Wallet.flagEstimate(id,CU.id,r).then(function(){cMod();syncUserState();var f=TASKS.find(function(x){return x.id===id;});if(f)rDetail(f);toast('Flagged \u2014 the admin will review it','ok');})
        .catch(function(err){toast(err.message||'Didn’t work','err');});
    }}]);
}
function oBlocked(id){
  oMod('What are you blocked on?',
    '<div class="fg"><label class="fl">What do you need? (the admin sees exactly this)</label><textarea class="fta" id="bl-reason" placeholder="e.g. client hasn’t sent API keys / no Figma access / need Priya’s review"></textarea></div>'+
    '<div style="font-size:12px;color:var(--t3);line-height:1.5">The timer will stop. Blocked time is never counted against you.</div>',
    [{l:'Cancel',cls:'btn-ghost',a:cMod},{l:'Block',cls:'btn-red',a:function(){
      var r=(document.getElementById('bl-reason')||{}).value||'';
      var a=TASKS.find(function(t){return t.active&&t.id===id;}); if(a){stopT();a.active=false;}
      Wallet.markBlocked(id,CU.id,r).then(function(){cMod();syncUserState();var f=TASKS.find(function(x){return x.id===id;});if(f)rDetail(f);rAll();toast('The admin has been signalled','ok');})
        .catch(function(err){toast(err.message||'Didn’t work','err');});
    }}]);
}
function wlUnblock(id){
  Wallet.unblock(id,CU.id,'Resolved by the employee').then(function(){syncUserState();var f=TASKS.find(function(x){return x.id===id;});if(f)rDetail(f);rAll();toast('Unblocked \u2014 start again','ok');})
    .catch(function(err){toast(err.message||'Didn’t work','err');});
}

function focusOrder(){
  var pr={high:3,medium:2,low:1};
  function rank(t){
    if(t.status==='rejected')return 0;
    if(t.blocked)return 5;
    if(t.selfApproval==='CHANGED')return 4;
    if(t.isPiece&&t.agreement&&t.agreement.state!=='AGREED')return 4;
    if(t.active)return 0;
    if(t.status==='inprogress'&&(t.logged||0)>0)return 1;
    return 2;
  }
  return TASKS.filter(function(t){return t.status!=='approved'&&t.status!=='submitted'&&t.selfApproval!=='PENDING'&&t.selfApproval!=='REJECTED'&&t.selfApproval!=='APPEAL';})
    .map(function(t){t._rank=rank(t);return t;})
    .sort(function(a,b){
      if(a._rank!==b._rank)return a._rank-b._rank;
      var pa=pr[a.priority]||2,pb=pr[b.priority]||2;if(pa!==pb)return pb-pa;
      return (a.dms||Infinity)-(b.dms||Infinity);
    });
}
function focusHint(t){
  if(t.selfApproval==='PENDING')return['Waiting for the admin to approve it','var(--amber)'];
  if(t.selfApproval==='REJECTED')return['Not approved \u2014 open it to see why','var(--red)'];
  if(t.selfApproval==='CHANGED')return['The admin changed it \u2014 accept or appeal','var(--blue)'];
  if(t.status==='rejected')return['Sent back \u2014 fix this first','var(--red)'];
  if(t.blocked)return['Blocked: '+t.blocked.reason,'var(--red)'];
  if(t.isPiece&&t.agreement&&t.agreement.state==='PENDING')return['Estimate needs your acceptance','var(--amber)'];
  if(t.isPiece&&t.agreement&&t.agreement.state==='COUNTERED')return['Waiting for the admin','var(--blue)'];
  if(t.isPiece&&t.agreement&&t.agreement.state==='FLAGGED')return['Flagged \u2014 waiting for the admin','var(--blue)'];
  var _run=false;try{_run=!!trun;}catch(e){}
  if(t.active)return[_run?'\u25B6 Running now':'\u23F8 Paused \u2014 resume it','var(--blue)'];
  if(t.status==='inprogress'&&(t.logged||0)>0)return['In progress \u2014 '+fmtSh(t.logged)+' done, finish it','var(--blue)'];
  return null;
}