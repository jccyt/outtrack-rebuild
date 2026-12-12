"use strict";
/* OutTrack v3.25 – pure local app, no deps, no network */
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const LS_KEY="outtrack_v3";
let storageOK=true; try{localStorage.setItem("__ot_t","1");localStorage.removeItem("__ot_t")}catch(e){storageOK=false}
let memStore={};
const store={
 get(k){try{return storageOK?localStorage.getItem(k):(memStore[k]??null)}catch(e){return memStore[k]??null}},
 set(k,v){try{if(storageOK)localStorage.setItem(k,v);else memStore[k]=v}catch(e){memStore[k]=v;storageOK=false}},
 del(k){try{if(storageOK)localStorage.removeItem(k)}catch(e){} delete memStore[k]}
};
const todayKey=(d=new Date())=>d.toISOString().slice(0,10);
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const parseKey=k=>{const[a,b,c]=k.split("-").map(Number);return new Date(a,b-1,c)};
function defaultState(){
 const t=todayKey();
 return {version:"3.25",lang:(navigator.language||"de").slice(0,2),onboarded:false,termsAccepted:null,
  habits:[
   {id:"h1",name:"Tief lesen",area:"geist",goalType:"daily",goalNum:1,created:t},
   {id:"h2",name:"Bewegen",area:"koerper",goalType:"daily",goalNum:1,created:t},
   {id:"h3",name:"Etwas erschaffen",area:"handwerk",goalType:"daily",goalNum:1,created:t}],
  checks:{}, // dateKey -> {habitId: countOrTrue, quest:"..."}
  quests:{}, // dateKey -> text
  points:{geist:0,koerper:0,handwerk:0},
  pointsLog:[], // {date, area, points, source}
  journal:[], // {id,title,text,date}
  focusLog:[], // {id,date,minutes,note,type}
  saveWeek:{weekKey:null,used:false},
  redirects:0, // save-streak uses
  opensToday:{date:todayKey(),count:0},
  checkShownDate:null,
  foodChecked:{} // recipe name -> [indices]
 };
}
let S;
function load(){ try{const r=store.get(LS_KEY); if(r){S=Object.assign(defaultState(),JSON.parse(r)); return}}catch(e){} S=defaultState(); }
function save(){ store.set(LS_KEY,JSON.stringify(S)); updateStorageUI(); }
function t(key){ const L=S.lang||"de"; return (window.OT_I18N[L]&&window.OT_I18N[L][key])||window.OT_I18N.de[key]||key; }
function areaName(a){return t(a)}
function levelFor(points){ const lvl=Math.floor(points/70); const names=window.OT_LEVELS[S.lang]||window.OT_LEVELS.de; return {level:lvl+1, name:names[lvl%names.length], into:points%70, total:points}; }
function dayChecks(dateKey){ return S.checks[dateKey]||{}; }
function habitDoneToday(habit, dateKey=todayKey()){
 const c=dayChecks(dateKey); const v=c[habit.id];
 if(habit.goalType==="count"){ return (v||0)>=1; } // count mode: any tap counts toward today's count; done when >=1? spec: tap increments counter
 if(habit.goalType==="weekly"){ return weekCount(habit,dateKey)>0; }
 return !!v;
}
function weekStartKey(d=new Date()){ const x=new Date(d); const day=(x.getDay()+6)%7; x.setDate(x.getDate()-day); return todayKey(x); }
function weekCount(habit, refKey=todayKey()){
 const ws=weekStartKey(parseKey(refKey)); let n=0;
 for(let i=0;i<7;i++){ const k=todayKey(addDays(parseKey(ws),i)); if(k>todayKey())break; const v=dayChecks(k)[habit.id]; if(v){ n++ } }
 return n;
}
function todayCount(habit,dateKey=todayKey()){ const v=dayChecks(dateKey)[habit.id]; return typeof v==="number"?v:(v?1:0); }
function toggleHabit(habit){
 const tk=todayKey(); if(!S.checks[tk])S.checks[tk]={};
 const cur=S.checks[tk][habit.id];
 if(habit.goalType==="count"){
   if(cur===undefined){ S.checks[tk][habit.id]=1; addPoints(habit.area,10,"habit:"+habit.id); }
   else { S.checks[tk][habit.id]=cur+1; }
 } else if(habit.goalType==="weekly"){
   if(cur){ delete S.checks[tk][habit.id]; addPoints(habit.area,-10,"habit-undo:"+habit.id); }
   else { S.checks[tk][habit.id]=true; addPoints(habit.area,10,"habit:"+habit.id); }
 } else {
   if(cur){ delete S.checks[tk][habit.id]; addPoints(habit.area,-10,"habit-undo:"+habit.id); }
   else { S.checks[tk][habit.id]=true; addPoints(habit.area,10,"habit:"+habit.id); }
 }
 save(); renderAll();
}
function addPoints(area,pts,source){
 S.points[area]=Math.max(0,(S.points[area]||0)+pts);
 S.pointsLog.push({date:todayKey(),area,points:pts,source,ts:Date.now()});
 if(S.pointsLog.length>2000)S.pointsLog=S.pointsLog.slice(-2000);
}
function dayProgress(dateKey=todayKey()){
 // eligible: habits created <= date; weekly counts if done that week up to date; count counts if >=1 that day
 let total=0,done=0;
 for(const h of S.habits){
   if(h.created>dateKey)continue;
   total++;
   const v=dayChecks(dateKey)[h.id];
   let isDone=false;
   if(h.goalType==="count") isDone=(typeof v==="number"?v:(v?1:0))>=1;
   else if(h.goalType==="weekly"){ const ref=parseKey(dateKey); const ws=weekStartKey(ref); let wc=0; for(let i=0;i<7;i++){const k=todayKey(addDays(parseKey(ws),i)); if(dayChecks(k)[h.id])wc++} isDone=wc>=1 && !!v; /* per-day completion */ }
   else isDone=!!v;
   if(isDone)done++;
 }
 // quest counts as a check-in item? Spec: Tagesquest is separate; progress = habits. But firstHint uses quest. Keep habits-only for %; if no habits, quest counts.
 if(total===0){ total= S.quests[dateKey]?1:0; done= S.quests[dateKey]?1:0; }
 return {done,total,pct:total?Math.round(done/total*100):0};
}
function currentStreak(){
 let streak=0; let d=new Date();
 // if today not yet 100% and no progress, start from yesterday
 const todayP=dayProgress(todayKey(d));
 if(todayP.total>0 && todayP.pct<100){ d=addDays(d,-1); }
 while(true){ const p=dayProgress(todayKey(d)); if(p.total>0&&p.pct===100){streak++; d=addDays(d,-1)} else break; }
 return streak;
}
function days100(){
 let n=0; const keys=Object.keys(S.checks);
 const seen=new Set([...keys,...Object.keys(S.quests)]);
 // iterate all dates from earliest to today
 if(S.habits.length===0)return 0;
 const earliest=S.habits.reduce((a,h)=>a<h.created?a:h.created,todayKey());
 let d=parseKey(earliest);
 while(d<=new Date()){ const p=dayProgress(todayKey(d)); if(p.total>0&&p.pct===100)n++; d=addDays(d,1); }
 return n;
}
function pointsOn(dateKey){ return S.pointsLog.filter(p=>p.date===dateKey&&p.points>0).reduce((a,p)=>a+p.points,0); }
function pointsLast7(){ const end=new Date(); let s=0; for(let i=0;i<7;i++){s+=pointsOn(todayKey(addDays(end,-i)))} return s; }
function minutesToday(){ const tk=todayKey(); return S.focusLog.filter(f=>f.date===tk&&f.type==="timer").reduce((a,f)=>a+f.minutes,0); }

/* ---------- i18n apply ---------- */
function applyLang(){
 document.documentElement.lang=S.lang;
 $$("[data-i18n]").forEach(el=>{ el.textContent=t(el.dataset.i18n); });
 $$("[data-i18n-ph]").forEach(el=>{ el.placeholder=t(el.dataset.i18nPh); });
 $$("#langSeg button").forEach(b=>b.classList.toggle("on",b.dataset.lang===S.lang));
 const L=S.lang;
 $("#termsText").textContent=window.OT_LEGAL.terms[L]||window.OT_LEGAL.terms.de;
 updateStorageUI(); renderAll(false);
}
function updateStorageUI(){
 const txt=storageOK?t("storageLocal"):t("storageSession");
 const pill=$("#storagePill"), st=$("#storageState");
 if(pill)pill.textContent=storageOK?"● "+t("storage"):"○ "+t("storage");
 if(st)st.textContent=txt;
}

/* ---------- toast ---------- */
let toastTimer;
function toast(msg){ const el=$("#toast"); el.textContent=msg; el.classList.remove("hidden"); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.add("hidden"),2600); }

/* ---------- count-up ---------- */
function countUp(el,to){
 if(!el)return; const dur=700,start=performance.now();
 function step(now){ const p=Math.min(1,(now-start)/dur); el.textContent=Math.round(to*(1-Math.pow(1-p,3))); if(p<1)requestAnimationFrame(step); else el.textContent=to; }
 requestAnimationFrame(step);
}

/* ---------- render: Hub ---------- */
function renderHub(){
 const now=new Date(), h=now.getHours();
 const gkey=h<5?"greetingNight":h<11?"greetingMorning":h<18?"greetingDay":h<22?"greetingEvening":"greetingNight";
 $("#hubGreeting").textContent=t(gkey);
 $("#hubDate").textContent=now.toLocaleDateString(S.lang,{weekday:"long",day:"numeric",month:"long",year:"numeric"});
 const p=dayProgress();
 $("#ring").style.setProperty("--p",p.pct);
 $("#ringPct").textContent=p.pct+"%";
 $("#hubCount").textContent=p.done+" / "+p.total;
 const hasQuest=!!S.quests[todayKey()];
 $("#firstHint").classList.toggle("hidden",hasQuest||p.done>0);
 // KPIs with count-up on open (renderHub called on view switch/open)
 countUp($("#kpiStreak"),currentStreak());
 countUp($("#kpi100"),days100());
 countUp($("#kpiPoints"),pointsOn(todayKey()));
 // week Mon-Sun
 const ws=parseKey(weekStartKey(now));
 let html="";
 for(let i=0;i<7;i++){ const d=addDays(ws,i), k=todayKey(d), pr=dayProgress(k);
   const lab=d.toLocaleDateString(S.lang,{weekday:"short"}).replace(/\.$/,'');
   html+=`<div class="weekday ${k===todayKey()?"today":""}"><small>${lab}</small><div><strong>${pr.pct}%</strong></div><div class="bar"><i style="width:${pr.pct}%"></i></div><small>${pr.done}/${pr.total}</small></div>`;
 }
 $("#weekRow").innerHTML=html;
 // save streak state
 const wk=weekStartKey(now);
 const used=S.saveWeek.weekKey===wk&&S.saveWeek.used;
 const yKey=todayKey(addDays(now,-1)); const yProg=dayProgress(yKey);
 const yHas=S.habits.some(h=>h.created<=yKey);
 $("#saveStreakBtn").disabled=used||!yHas||(yProg.total>0&&yProg.pct===100);
 $("#saveWeekState").textContent= used?t("saveWeekUsed"):(yHas&&yProg.total>0&&yProg.pct===100)?t("saveWeekDone"):t("saveWeekHint");
 // quest
 const qi=$("#questInput"); if(document.activeElement!==qi) qi.value=S.quests[todayKey()]||"";
 $("#questCount").textContent=(qi.value.length)+"/120";
 // history chart (days set on element dataset)
 renderHistory();
 // habits
 renderHubHabits();
 // quote: stable per day
 const dayNum=Math.floor(now.getTime()/86400000);
 const q=window.OT_QUOTES[dayNum%window.OT_QUOTES.length];
 $("#dailyQuote").textContent="„"+q.q+"“"; $("#dailyQuoteBy").textContent="— "+q.a;
}
let histDays=7;
function renderHistory(){
 const chart=$("#histChart"); let html="";
 for(let i=histDays-1;i>=0;i--){ const d=addDays(new Date(),-i), k=todayKey(d), pr=dayProgress(k);
   const hgt=Math.max(6,pr.pct);
   const label=d.toLocaleDateString(S.lang,{day:"numeric"});
   html+=`<div class="col" title="${k}: ${pr.pct}%"><i style="height:${hgt}%"></i><span>${label}</span></div>`;
 }
 chart.innerHTML=html;
 chart.style.height=histDays===30?"90px":"110px";
}
function habitMeta(h){
 if(h.goalType==="weekly")return weekCount(h)+" / "+h.goalNum;
 if(h.goalType==="count")return todayCount(h)+" / "+h.goalNum;
 return "";
}
function isHabitDoneToday(h){ const v=dayChecks(todayKey())[h.id]; if(h.goalType==="count")return (todayCount(h))>=1; if(h.goalType==="weekly")return !!v; return !!v; }
function renderHubHabits(){
 const wrap=$("#hubHabits");
 if(S.habits.length===0){ wrap.innerHTML=`<div class="empty">${t("noHabits")}</div>`; $("#habitsTodayMeta").textContent=""; return; }
 let html="";
 for(const h of S.habits){
   const done=isHabitDoneToday(h);
   const meta=habitMeta(h);
   html+=`<div class="row" style="gap:6px"><button type="button" class="habit-row ${done?"done":""}" data-habit="${h.id}" aria-pressed="${done}">
     <span class="box">${done?"✓":""}</span>
     <span><span class="area-tag area-${h.area}">${areaName(h.area)} · +10</span><br><strong>${escapeHtml(h.name)}</strong></span>
     ${meta?`<span class="meta">${meta}</span>`:`<span class="meta">${done?"✓":""}</span>`}
   </button><button type="button" class="delbtn" data-del-habit="${h.id}" aria-label="${t("delete")}">🗑</button></div>`;
 }
 wrap.innerHTML=html;
 wrap.querySelectorAll("[data-habit]").forEach(b=>b.addEventListener("click",()=>{ const h=S.habits.find(x=>x.id===b.dataset.habit); if(h)toggleHabit(h); }));
 wrap.querySelectorAll("[data-del-habit]").forEach(b=>b.addEventListener("click",()=>{ S.habits=S.habits.filter(x=>x.id!==b.dataset.delHabit); save(); renderAll(); toast(t("removed")); }));
 const p=dayProgress(); $("#habitsTodayMeta").textContent=p.done+"/"+p.total;
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}

/* ---------- Journal ---------- */
function renderJournal(){
 const q=($("#jSearch").value||"").toLowerCase().trim();
 const list=[...S.journal].sort((a,b)=>b.ts-a.ts).filter(e=>!q||(e.title+" "+e.text).toLowerCase().includes(q)).slice(0,60);
 const wrap=$("#journalList");
 if(list.length===0){ wrap.innerHTML=`<div class="empty">${q?t("noSearch"):t("noEntries")}</div>`; return; }
 wrap.innerHTML=list.map(e=>`<article class="entry"><time>${new Date(e.ts).toLocaleString(S.lang)}</time><h4>${escapeHtml(e.title)}</h4><p>${escapeHtml(e.text)}</p><button class="btn small danger-ghost" data-del-entry="${e.id}">${t("delete")}</button></article>`).join("");
 wrap.querySelectorAll("[data-del-entry]").forEach(b=>b.addEventListener("click",()=>{ S.journal=S.journal.filter(x=>x.id!==b.dataset.delEntry); save(); renderJournal(); }));
}
function weeklyReviewText(){
 const r=weeklyReviewData();
 return `${t("weeklyReview")}\n\n${t("reviewCheckins")}: ${r.checkins}\n${t("review100")}: ${r.hundred}\n${t("reviewBestStreak")}: ${r.bestStreak}\n${t("reviewBestDay")}: ${r.bestDay}\n${t("reviewRedirects")}: ${r.redirects}\n${t("levelJourney")}: ${r.levelText}`;
}
function weeklyReviewData(){
 const wkStart=weekStartKey(new Date());
 let checkins=0,hundred=0,best={pct:-1,key:"—"};
 for(let i=0;i<7;i++){ const d=addDays(parseKey(wkStart),i), k=todayKey(d), pr=dayProgress(k); if(pr.done>0)checkins++; if(pr.total>0&&pr.pct===100)hundred++; if(pr.pct>best.pct)best={pct:pr.pct,key:k}; }
 // best streak overall (scan)
 let bestStreak=0,cur=0; let d=parseKey(S.habits.length?S.habits.reduce((a,h)=>a<h.created?a:h.created,todayKey()):todayKey());
 while(d<=new Date()){ const pr=dayProgress(todayKey(d)); if(pr.total>0&&pr.pct===100){cur++;bestStreak=Math.max(bestStreak,cur)}else cur=0; d=addDays(d,1); }
 const tot=S.points.geist+S.points.koerper+S.points.handwerk;
 const lv=levelFor(tot);
 return {checkins,hundred,bestStreak,bestDay:best.key+" ("+best.pct+"%)",redirects:S.redirects||0,levelText:lv.name+" · Level "+lv.level};
}

/* ---------- Food ---------- */
let foodCat="all";
function renderFood(){
 const q=($("#foodSearch").value||"").toLowerCase().trim();
 const all=window.OT_RECIPES||[];
 let list=all.filter(r=>{
   if(foodCat!=="all"&&r.cat!==foodCat)return false;
   if(!q)return true;
   const hay=(r.name+" "+r.desc+" "+r.ingredients.join(" ")+" "+r.steps.join(" ")).toLowerCase();
   return hay.includes(q);
 });
 $("#foodCount").textContent=list.length+" / "+all.length+" · "+({protein:"Protein",energie:t("energie"),light:"Light",all:t("all")}[foodCat]||"");
 const wrap=$("#foodList");
 if(list.length===0){ wrap.innerHTML=`<div class="empty">${t("noSearch")}</div>`; renderFoodTotals([]); return; }
 wrap.innerHTML=list.map((r,idx)=>{
   const gi=all.indexOf(r);
   const checked=S.foodChecked[r.name]||[];
   return `<details class="recipe"><summary><span class="catbadge cat-${r.cat}">${r.cat==="protein"?"Protein":r.cat==="energie"?t("energie"):"Light"}</span><h4>${escapeHtml(r.name)}</h4>
     <div class="macros"><span class="macro">${r.kcal} ${t("cal")}</span><span class="macro">⏱ ${r.time} ${t("timeMin")}</span><span class="macro">${t("protein")} ${r.protein}g</span><span class="macro">${t("carbs")} ${r.carbs}g</span><span class="macro">${t("fat")} ${r.fat}g</span></div></summary>
     <div class="body"><p class="muted">${escapeHtml(r.desc)}</p>
     <h5>${t("ingredients")}</h5><ul>${r.ingredients.map((ing,ii)=>`<li><label><input type="checkbox" data-food-ing="${gi}:${ii}" ${checked.includes(ii)?"checked":""}> ${escapeHtml(ing)}</label></li>`).join("")}</ul>
     <h5>${t("steps")}</h5><ol>${r.steps.map(s=>`<li>${escapeHtml(s)}</li>`).join("")}</ol></div></details>`;
 }).join("");
 wrap.querySelectorAll("[data-food-ing]").forEach(cb=>cb.addEventListener("change",()=>{
   const [giStr,iiStr]=cb.dataset.foodIng.split(":"); const r=all[+giStr]; const ii=+iiStr;
   let arr=S.foodChecked[r.name]||[];
   if(cb.checked)arr=[...new Set([...arr,ii])]; else arr=arr.filter(x=>x!==ii);
   S.foodChecked[r.name]=arr; save(); renderFoodTotals(list);
 }));
 renderFoodTotals(list);
}
function renderFoodTotals(list){
 const el=$("#foodTotals"); if(!el)return;
 const show=list&&list.length?list:(window.OT_RECIPES||[]);
 const kcal=show.reduce((a,r)=>a+r.kcal,0), prot=show.reduce((a,r)=>a+r.protein,0);
 el.innerHTML=`<p><strong>${esc(show.length)} ${t("foodTotals")}</strong></p><p>${t("kcalTotal")}: ${kcal} ${t("cal")} · ${t("protein")}: ${prot}g</p>
 <p class="muted smalltxt">${t("foodHint")}</p>`;
 function esc(x){return x}
}

/* ---------- Stats ---------- */
function renderStats(){
 // 35 days grid
 const grid=$("#grid35"); let html="";
 for(let i=34;i>=0;i--){ const d=addDays(new Date(),-i), k=todayKey(d), pr=dayProgress(k);
   let lvl=0; if(pr.total>0){ if(pr.pct>=100)lvl=4; else if(pr.pct>=60)lvl=3; else if(pr.pct>=30)lvl=2; else if(pr.done>0)lvl=1; }
   html+=`<div class="d l${lvl} ${k===todayKey()?"today":""}" title="${k} · ${pr.pct}%">${d.getDate()}</div>`;
 }
 grid.innerHTML=html;
 // tiles
 countUp($("#sStreak"),currentStreak());
 // checkins last7
 let ci=0; for(let i=0;i<7;i++){ if(dayProgress(todayKey(addDays(new Date(),-i))).done>0)ci++; }
 countUp($("#sCheckins7"),ci);
 countUp($("#sPoints7"),pointsLast7());
 // level journey: total points; dot position = 30-day avg points mapped... spec: "Ein Punkt auf der Reise entspricht dem 30-Tage-Durchschnitt."
 const tot=S.points.geist+S.points.koerper+S.points.handwerk;
 const lv=levelFor(tot);
 $("#levelTotal").textContent=tot+" "+t("points")+" · "+t("level")+" "+lv.level+" – "+lv.name;
 let avg30=0; for(let i=0;i<30;i++)avg30+=pointsOn(todayKey(addDays(new Date(),-i)));
 avg30=Math.round(avg30/30);
 const pct=tot>0?Math.min(100,((tot%70)/70)*100):0;
 const avgPct=Math.min(100,(avg30/70)*100);
 $("#journeyFill").style.width=avgPct+"%";
 $("#journeyDot").style.left=avgPct+"%";
 $("#journeyText").textContent=`${t("level")} ${lv.level} · ${lv.name} · ${lv.into}/70 ${t("points")} · 30d ⌀ ${avg30}`;
 // area levels
 const areas=["geist","koerper","handwerk"];
 $("#areaLevels").innerHTML=areas.map(a=>{ const p=S.points[a]||0, L=levelFor(p);
   return `<div class="area-level"><span class="area-tag area-${a}">${areaName(a)}</span><span><strong>${L.name}</strong> · ${t("level")} ${L.level}</span><span class="level-bar"><i style="width:${L.into/70*100}%"></i></span><span>${p} ${t("points")}</span></div>`;
 }).join("");
 // weekly review
 const r=weeklyReviewData();
 $("#weeklyReview").innerHTML=`<div class="review-grid">
   <div><strong>${r.checkins}</strong>${t("reviewCheckins")}</div>
   <div><strong>${r.hundred}</strong>${t("review100")}</div>
   <div><strong>${r.bestStreak}</strong>${t("reviewBestStreak")}</div>
   <div><strong style="font-size:16px">${escapeHtml(r.bestDay)}</strong>${t("reviewBestDay")}</div>
   <div><strong>${r.redirects}</strong>${t("reviewRedirects")}</div></div><p class="muted">${escapeHtml(r.levelText)}</p>`;
 // focus log last 10
 renderFocusLogs();
}

/* ---------- Fokus: widgets + log ---------- */
function renderFocusWidgets(){
 $("#wStreak").textContent=currentStreak();
 $("#wMinutes").textContent=minutesToday();
 $("#w100").textContent=days100();
}
function renderFocusLogs(){
 const sorted=[...S.focusLog].sort((a,b)=>b.ts-a.ts);
 const fmt=f=>`<div class="log-row"><span>${f.type==="check"?"◎ "+t("focusCheck"):"◷ "+f.minutes+" "+t("minutesWord")} ${f.note?"· "+escapeHtml(f.note):""}</span><time>${new Date(f.ts).toLocaleString(S.lang)}</time></div>`;
 const last10=sorted.slice(0,10);
 $("#statsFocusLog").innerHTML=last10.length?last10.map(fmt).join(""):`<div class="empty">${t("noLog")}</div>`;
 const fl=$("#focusLogList"); if(fl)fl.innerHTML=sorted.length?sorted.map(fmt).join(""):`<div class="empty">${t("noLog")}</div>`;
}

/* ---------- Timer ---------- */
let timer={state:"idle",endAt:null,remaining:25*60*1000,durationMs:25*60*1000,tick:null,ambientNodes:null,audioCtx:null};
function fmtDur(ms){ ms=Math.max(0,ms); const s=Math.ceil(ms/1000); const h=Math.floor(s/3600),m=Math.floor(s%3600/60),ss=s%60; return h>0?`${h}:${String(m).padStart(2,"0")}:${String(ss).padStart(2,"0")}`:`${m}:${String(ss).padStart(2,"0")}`; }
function readDuration(){
 let h=+$("#durH").value||0,m=+$("#durM").value||0,s=+$("#durS").value||0;
 h=Math.min(3,Math.max(0,h)); m=Math.min(59,Math.max(0,m)); s=Math.min(59,Math.max(0,s));
 let total=(h*3600+m*60+s)*1000;
 if(total>3*3600*1000)total=3*3600*1000;
 return total||25*60000;
}
function setTimerDisplay(ms){
 $("#timerDisplay").textContent=fmtDur(ms);
 const pct=timer.durationMs?Math.max(0,Math.min(100,(1-ms/timer.durationMs)*100)):0;
 $("#timerBarFill").style.width=pct+"%";
}
function timerSetFromInputs(){ if(timer.state!=="running"&&timer.state!=="paused"){ timer.durationMs=readDuration(); timer.remaining=timer.durationMs; setTimerDisplay(timer.remaining);} }
function timerStartPauseToggle(){
 if(timer.state==="running"){ // pause
   timer.remaining=Math.max(0,timer.endAt-Date.now()); clearInterval(timer.tick); timer.state="paused"; stopAmbient(); setTimerDisplay(timer.remaining); return;
 }
 if(timer.state==="paused"){
   timer.endAt=Date.now()+timer.remaining; timer.state="running"; startAmbient(); startTick(); return;
 }
 // idle start
 timer.durationMs=readDuration(); timer.remaining=timer.durationMs; timer.endAt=Date.now()+timer.remaining; timer.state="running"; startAmbient(); startTick();
}
function startTick(){
 clearInterval(timer.tick);
 timer.tick=setInterval(()=>{
   const rem=timer.endAt-Date.now();
   if(rem<=0){ timerFinish(); return; }
   timer.remaining=rem; setTimerDisplay(rem);
 },250);
}
function timerFinish(){
 clearInterval(timer.tick); timer.state="idle"; timer.remaining=0; setTimerDisplay(0); stopAmbient(); beep();
 const mins=Math.round(timer.durationMs/60000);
 const note=($("#focusQ").value||"").trim().slice(0,120);
 S.focusLog.push({id:"f"+Date.now(),date:todayKey(),minutes:mins,note,ts:Date.now(),type:"timer"});
 save(); renderFocusWidgets(); renderFocusLogs();
 toast(t("timerDone")+" ("+mins+" "+t("minutesWord")+")");
 setTimeout(()=>{timer.durationMs=readDuration();timer.remaining=timer.durationMs;setTimerDisplay(timer.remaining);},800);
}
function timerReset(){ clearInterval(timer.tick); timer.state="idle"; stopAmbient(); timer.durationMs=readDuration(); timer.remaining=timer.durationMs; setTimerDisplay(timer.remaining); }
function beep(){
 try{ const ctx=getAudio(); const o=ctx.createOscillator(),g=ctx.createGain(); o.frequency.value=880;o.type="sine"; g.gain.setValueAtTime(.18,ctx.currentTime); g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+1.2); o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime+1.2);}catch(e){}
}
function getAudio(){ if(!timer.audioCtx)timer.audioCtx=new (window.AudioContext||window.webkitAudioContext)(); if(timer.audioCtx.state==="suspended")timer.audioCtx.resume(); return timer.audioCtx; }
function startAmbient(){
 stopAmbient();
 const kind=$("#ambientSel").value; if(kind==="silence")return;
 try{
  const ctx=getAudio(); const gain=ctx.createGain(); gain.gain.value=kind==="synth"?0.03:0.05; gain.connect(ctx.destination);
  let nodes=[];
  if(kind==="white"||kind==="rain"){
    const len=ctx.sampleRate*2, buf=ctx.createBuffer(1,len,ctx.sampleRate), d=buf.getChannelData(0);
    let last=0; for(let i=0;i<len;i++){ const w=Math.random()*2-1; if(kind==="rain"){ last=(last+0.02*w)/1.02; d[i]=last*3.5; } else d[i]=w; }
    const src=ctx.createBufferSource(); src.buffer=buf; src.loop=true;
    const f=ctx.createBiquadFilter(); f.type=kind==="rain"?"lowpass":"bandpass"; f.frequency.value=kind==="rain"?900:5000;
    src.connect(f).connect(gain); src.start(); nodes.push(src);
  } else if(kind==="synth"){
    [220,277.18,329.63].forEach(fr=>{ const o=ctx.createOscillator(); o.type="triangle"; o.frequency.value=fr; const g=ctx.createGain(); g.gain.value=.33; o.connect(g).connect(gain); o.start(); nodes.push(o); });
  }
  timer.ambientNodes={gain,nodes};
 }catch(e){}
}
function stopAmbient(){ if(timer.ambientNodes){ try{timer.ambientNodes.nodes.forEach(n=>{try{n.stop()}catch(e){}}); timer.ambientNodes.gain.disconnect();}catch(e){} timer.ambientNodes=null; } }

/* ---------- Fokus-Check ---------- */
let checkTimerInt=null,checkEnd=null;
function openCheck(){
 const m=$("#checkModal"); m.classList.remove("hidden");
 const acts=[t("check1"),t("check2"),t("check3")];
 $("#checkActions").innerHTML=acts.map((a,i)=>`<button type="button" data-check-act="${i}">${a} <span class="muted">· +5</span></button>`).join("");
 $$("#checkActions [data-check-act]").forEach(b=>b.addEventListener("click",()=>completeCheck(+b.dataset.checkAct)));
 checkEnd=Date.now()+60000;
 clearInterval(checkTimerInt);
 const update=()=>{ const rem=Math.max(0,Math.ceil((checkEnd-Date.now())/1000)); $("#checkTimer").textContent=rem; $("#checkBarFill").style.width=(rem/60*100)+"%"; if(rem<=0)closeCheck(); };
 update(); checkTimerInt=setInterval(update,250);
}
function closeCheck(){ clearInterval(checkTimerInt); $("#checkModal").classList.add("hidden"); }
function completeCheck(idx){
 const acts=[t("check1"),t("check2"),t("check3")];
 addPoints("geist",5,"focus-check");
 S.focusLog.push({id:"f"+Date.now(),date:todayKey(),minutes:1,note:acts[idx]||"",ts:Date.now(),type:"check"});
 save(); closeCheck(); S.checkShownDate=todayKey(); save();
 toast(t("checkDone")); renderAll();
}

/* ---------- Verse (long press) ---------- */
function bindLongPress(el,fn){
 let timerId=null;
 const start=e=>{ clearTimeout(timerId); timerId=setTimeout(()=>{fn();},750); };
 const cancel=()=>clearTimeout(timerId);
 el.addEventListener("pointerdown",start); el.addEventListener("pointerup",cancel); el.addEventListener("pointerleave",cancel); el.addEventListener("pointercancel",cancel);
 el.addEventListener("contextmenu",e=>e.preventDefault());
}

/* ---------- Legal modal ---------- */
function openLegal(key){
 const item=window.OT_LEGAL_KEYS.find(x=>x.k===key); if(!item)return;
 $("#legalTitle").textContent=item[S.lang]||item.de;
 $("#legalBody").textContent=(window.OT_LEGAL[key]&& (window.OT_LEGAL[key][S.lang]||window.OT_LEGAL[key].de))||"";
 $("#legalModal").classList.remove("hidden");
}
function renderLegalLinks(){
 $("#legalLinks").innerHTML=window.OT_LEGAL_KEYS.map(it=>`<button type="button" data-legal="${it.k}">${escapeHtml(it[S.lang]||it.de)}</button>`).join("");
 $$("#legalLinks [data-legal]").forEach(b=>b.addEventListener("click",()=>openLegal(b.dataset.legal)));
}

/* ---------- Onboarding / Terms gate ---------- */
let gateStep=0;
function gatePages(){ return [{t:t("ob1t"),b:t("ob1")},{t:t("ob2t"),b:t("ob2")},{t:t("ob3t"),b:t("ob3")}]; }
function showGate(){
 $("#gate").classList.remove("hidden");
 $("#gate-ob").classList.remove("hidden"); $("#gate-terms").classList.add("hidden");
 gateStep=0; renderGatePage();
 $("#termsRead").checked=false; $("#termsAccept").disabled=true;
}
function renderGatePage(){
 const pages=gatePages(); const p=pages[gateStep];
 $("#gateDots").innerHTML=pages.map((_,i)=>`<i class="${i===gateStep?"on":""}"></i>`).join("");
 $("#gateBody").innerHTML=`<h2>${escapeHtml(p.t)}</h2><p>${escapeHtml(p.b)}</p>`;
 $("#gateNext").textContent= gateStep===pages.length-1 ? t("accept") : t("next");
}
function gateNext(){
 const pages=gatePages();
 if(gateStep<pages.length-1){gateStep++;renderGatePage();}
 else{ $("#gate-ob").classList.add("hidden"); $("#gate-terms").classList.remove("hidden"); $("#termsText").textContent=window.OT_LEGAL.terms[S.lang]||window.OT_LEGAL.terms.de; }
}
function hideGate(){ $("#gate").classList.add("hidden"); }

/* ---------- Navigation ---------- */
function switchView(name){
 $$(".view").forEach(v=>v.classList.toggle("hidden",v.id!=="view-"+name));
 $$(".tab").forEach(tb=>tb.classList.toggle("on",tb.dataset.view===name));
 window.scrollTo({top:0});
 if(name==="hub")renderHub();
 if(name==="journal")renderJournal();
 if(name==="fokus"){renderFocusWidgets();renderFocusLogs();timerSetFromInputs();setTimerDisplay(timer.state==="running"||timer.state==="paused"?timer.remaining:readDuration());}
 if(name==="food")renderFood();
 if(name==="stats")renderStats();
 if(name==="settings"){updateStorageUI();renderLegalLinks();}
}
function renderAll(reRender=true){
 applyTextsOnly();
 if(!reRender)return;
 const active=document.querySelector(".view:not(.hidden)")?.id.replace("view-","");
 renderHub(); renderJournal(); renderFood(); renderStats(); renderFocusWidgets(); renderFocusLogs(); renderLegalLinks(); updateStorageUI();
 if(active==="fokus")setTimerDisplay(timer.remaining||readDuration());
}
function applyTextsOnly(){
 $$("[data-i18n]").forEach(el=>{ el.textContent=t(el.dataset.i18n); });
 $$("[data-i18n-ph]").forEach(el=>{ el.placeholder=t(el.dataset.i18nPh); });
 $$("#langSeg button").forEach(b=>b.classList.toggle("on",b.dataset.lang===S.lang));
}

/* ---------- Events ---------- */
function bind(){
 $$(".tab").forEach(tb=>tb.addEventListener("click",()=>switchView(tb.dataset.view)));
 // splash skip
 const splash=$("#splash");
 const dismissSplash=()=>splash.classList.add("gone");
 setTimeout(dismissSplash,750);
 splash.addEventListener("click",dismissSplash);
 splash.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" ")dismissSplash()});
 // gate
 $("#gateNext").addEventListener("click",gateNext);
 $("#gateSkip").addEventListener("click",()=>{ $("#gate-ob").classList.add("hidden"); $("#gate-terms").classList.remove("hidden"); $("#termsText").textContent=window.OT_LEGAL.terms[S.lang]||window.OT_LEGAL.terms.de; });
 $("#termsRead").addEventListener("change",e=>{ $("#termsAccept").disabled=!e.target.checked; });
 $("#termsAccept").addEventListener("click",()=>{ S.termsAccepted="3.24.0"; S.onboarded=true; save(); hideGate(); renderAll(); });
 $("#termsDecline").addEventListener("click",()=>{ toast(t("decline")); /* stay in gate until accepted – per spec accept/decline; decline keeps gate */ });
 // quest
 $("#questInput").addEventListener("input",e=>{
   const v=e.target.value.slice(0,120); e.target.value=v; S.quests[todayKey()]=v; $("#questCount").textContent=v.length+"/120"; save(); renderHubHabits(); const p=dayProgress(); $("#ring").style.setProperty("--p",p.pct); $("#ringPct").textContent=p.pct+"%"; $("#hubCount").textContent=p.done+" / "+p.total; $("#firstHint").classList.toggle("hidden",!!v||p.done>0);
 });
 $("#firstQuestBtn").addEventListener("click",()=>{ const qi=$("#questInput"); qi.focus(); qi.scrollIntoView({behavior:"smooth",block:"center"}); });
 // save streak
 $("#saveStreakBtn").addEventListener("click",()=>{
   const now=new Date(), wk=weekStartKey(now), yKey=todayKey(addDays(now,-1));
   if(S.saveWeek.weekKey===wk&&S.saveWeek.used){toast(t("saveWeekUsed"));return;}
   if(!S.checks[yKey])S.checks[yKey]={};
   // mark yesterday done: set all daily habits true, weekly true, count 1
   for(const h of S.habits){ if(h.created<=yKey){ S.checks[yKey][h.id]= h.goalType==="count"?1:true; } }
   S.saveWeek={weekKey:wk,used:true}; S.redirects=(S.redirects||0)+1;
   save(); renderAll(); toast(t("savedWeek"));
 });
 // history seg
 $$("[data-days]").forEach(b=>b.addEventListener("click",()=>{ $$("[data-days]").forEach(x=>x.classList.remove("on")); b.classList.add("on"); histDays=+b.dataset.days; renderHistory(); }));
 // habit form
 $("#habitGoalType").addEventListener("change",e=>{ const needsNum=e.target.value!=="daily"; $("#habitGoalNum").classList.toggle("hidden",!needsNum); });
 $("#habitForm").addEventListener("submit",e=>{
   e.preventDefault();
   const name=$("#habitName").value.trim().slice(0,28); if(!name)return;
   const area=$("#habitArea").value, gt=$("#habitGoalType").value;
   let gn=1; if(gt!=="daily"){ gn=Math.min(99,Math.max(1,parseInt($("#habitGoalNum").value||"1",10)||1)); }
   S.habits.push({id:"h"+Date.now(),name,area,goalType:gt,goalNum:gn,created:todayKey()});
   $("#habitName").value=""; save(); renderAll(); toast(t("habitAdded"));
 });
 // journal
 $("#jText").addEventListener("input",e=>{$("#jCount").textContent=e.target.value.length+"/2000"});
 $("#jSearch").addEventListener("input",renderJournal);
 $("#journalForm").addEventListener("submit",e=>{
   e.preventDefault();
   const title=$("#jTitle").value.trim().slice(0,60), text=$("#jText").value.trim().slice(0,2000);
   if(!title||!text)return;
   S.journal.push({id:"j"+Date.now(),title,text,ts:Date.now()});
   $("#jTitle").value=""; $("#jText").value=""; $("#jCount").textContent="0/2000";
   save(); renderJournal(); toast(t("savedEntry"));
 });
 const addWeeklyAsJournal=()=>{
   const text=weeklyReviewText();
   S.journal.push({id:"j"+Date.now(),title:t("weeklyReview")+" · "+todayKey(),text:text.slice(0,2000),ts:Date.now()});
   save(); renderJournal(); toast(t("savedEntry"));
 };
 $("#weeklyReviewBtn").addEventListener("click",addWeeklyAsJournal);
 $("#takeReviewBtn").addEventListener("click",addWeeklyAsJournal);
 // focus check openers
 $("#openCheckBtn").addEventListener("click",openCheck);
 $("#openCheckBtn2").addEventListener("click",openCheck);
 $("#goTimerBtn").addEventListener("click",()=>switchView("fokus"));
 $("#closeCheckBtn").addEventListener("click",closeCheck);
 // timer
 $("#timerStart").addEventListener("click",timerStartPauseToggle);
 $("#timerPause").addEventListener("click",()=>{ if(timer.state==="running")timerStartPauseToggle(); });
 $("#timerReset").addEventListener("click",timerReset);
 $("#timerFull").addEventListener("click",()=>{ const el=document.querySelector(".timer-card"); if(document.fullscreenElement)document.exitFullscreen(); else el.requestFullscreen&&el.requestFullscreen(); });
 ["durH","durM","durS"].forEach(id=>$("#"+id).addEventListener("input",timerSetFromInputs));
 $$("#presetSeg button").forEach(b=>b.addEventListener("click",()=>{
   const m=+b.dataset.min; $("#durH").value=0; $("#durM").value=m; $("#durS").value=0; timerSetFromInputs();
 }));
 $("#ambientSel").addEventListener("change",()=>{ if(timer.state==="running")startAmbient(); });
 // food
 $$("#foodSeg button").forEach(b=>b.addEventListener("click",()=>{ $$("#foodSeg button").forEach(x=>x.classList.remove("on")); b.classList.add("on"); foodCat=b.dataset.cat; renderFood(); }));
 $("#foodSearch").addEventListener("input",renderFood);
 $("#randomRecipeBtn").addEventListener("click",()=>{
   const all=window.OT_RECIPES||[]; const r=all[Math.floor(Math.random()*all.length)]; if(!r)return;
   foodCat="all"; $$("#foodSeg button").forEach(x=>x.classList.toggle("on",x.dataset.cat==="all")); $("#foodSearch").value="";
   renderFood();
   setTimeout(()=>{ const heads=$$("#foodList .recipe h4"); const target=[...heads].find(h=>h.textContent===r.name); if(target){ const det=target.closest(".recipe"); det.open=true; det.scrollIntoView({behavior:"smooth",block:"center"}); } },30);
 });
 // stats export/delete/reset
 $("#exportBtn").addEventListener("click",()=>{
   const blob=new Blob([JSON.stringify(S,null,2)],{type:"application/json"});
   const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download="outtrack-export.json"; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),4000); toast(t("exported"));
 });
 $("#deleteAllBtn").addEventListener("click",()=>{ if(confirm(t("deleteAll")+"?")){ const lang=S.lang; S=defaultState(); S.lang=lang; S.onboarded=true; S.termsAccepted="3.24.0"; save(); renderAll(); toast(t("deleted")); } });
 const doReset=()=>{ store.del(LS_KEY); memStore={}; const lang=S.lang; S=defaultState(); S.lang=lang; timerReset(); save(); showGate(); renderAll(); toast(t("resetDone")); };
 $("#resetAppBtn").addEventListener("click",()=>{ if(confirm(t("resetApp")+"?"))doReset(); });
 // language
 $$("#langSeg button").forEach(b=>b.addEventListener("click",()=>{ S.lang=b.dataset.lang; save(); applyLang(); }));
 $("#langQuick").addEventListener("click",()=>switchView("settings"));
 // legal modal
 $("#closeLegalBtn").addEventListener("click",()=>$("#legalModal").classList.add("hidden"));
 $("#closeVerseBtn").addEventListener("click",()=>$("#verseModal").classList.add("hidden"));
 // long press verse on journey AND level card
 bindLongPress($("#journey"),()=>{
   const verses={de:"Ich vermag alles durch den, der mich mächtig stärkt.",en:"I can do all things through him who strengthens me.",ru:"Всё могу в укрепляющем меня.",es:"Todo lo puedo en aquel que me fortalece.",fr:"Je puis tout par celui qui me fortifie."};
   $("#verseText").textContent="„"+(verses[S.lang]||verses.de)+"“";
   $("#verseModal").classList.remove("hidden");
 });
 bindLongPress($("#levelCard"),()=>{
   const verses={de:"Ich vermag alles durch den, der mich mächtig stärkt.",en:"I can do all things through him who strengthens me.",ru:"Всё могу в укрепляющем меня.",es:"Todo lo puedo en aquel que me fortalece.",fr:"Je puis tout par celui qui me fortifie."};
   $("#verseText").textContent="„"+(verses[S.lang]||verses.de)+"“";
   $("#verseModal").classList.remove("hidden");
 });
 // keyboard: habits are buttons (Enter/Space native). Ensure splash keyboard handled.
}

/* ---------- Auto focus-check trigger ---------- */
function checkAutoOpen(){
 const tk=todayKey();
 if(S.checkShownDate===tk)return;
 if(!S.opensToday||S.opensToday.date!==tk)S.opensToday={date:tk,count:0};
 S.opensToday.count++;
 if(S.opensToday.count>=3){ S.checkShownDate=tk; save(); setTimeout(openCheck,600); }
 save();
}

/* ---------- Init ---------- */
load();
if(!window.OT_I18N[S.lang])S.lang="de";
bind();
applyLang();
renderAll();
setTimerDisplay(readDuration());
if(!S.onboarded||!S.termsAccepted){ showGate(); }
checkAutoOpen();
document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible"&&timer.state==="running")setTimerDisplay(Math.max(0,timer.endAt-Date.now())); });
