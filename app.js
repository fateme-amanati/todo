/* MiniPlan — Full Offline
   - No Service Worker
   - No IndexedDB
   - No CDN
   - Storage: localStorage
   - Works by opening index.html (or via python server)
*/
  const MINIPLAN_VERSION = "v6.7.0 (Pomodoro + English Fortune + Habits + Notifications + Breathe)";
  window.MINIPLAN_VERSION = MINIPLAN_VERSION;
  console.log("MiniPlan loaded:", MINIPLAN_VERSION);

  // ====== Fatal error box ======
  const fatalBox = document.getElementById("fatalBox");
  function showFatal(msg){
    fatalBox.hidden = false;
    fatalBox.textContent = "MiniPlan error:\n" + msg + "\n\nTip: screenshot this and send it.";
  }
  window.addEventListener("error",(e)=>showFatal(`${e.message}\n${e.filename||""}:${e.lineno||""}:${e.colno||""}`));
  window.addEventListener("unhandledrejection",(e)=>showFatal(String(e.reason || "Promise rejection")));

  // ====== Helpers ======
  const $ = (id)=>document.getElementById(id);
  const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
  const pad2 = (n)=>String(n).padStart(2,"0");
  const isoDate = (d)=>{ const y=d.getFullYear(); const m=pad2(d.getMonth()+1); const dd=pad2(d.getDate()); return `${y}-${m}-${dd}`; };
  const parseISO = (s)=>{
    const [y,m,dd]=s.split("-").map(Number);
    return new Date(y, m-1, dd);
  };
  const dayName = (d)=>["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][d.getDay()];
  const monthName = (d)=>d.toLocaleString(undefined,{month:"long", year:"numeric"});
  const timeToMin = (t)=>{
    if(!t) return null;
    const [h,m]=t.split(":").map(Number);
    if(Number.isNaN(h)||Number.isNaN(m)) return null;
    return h*60+m;
  };
  const minToTime = (m)=>`${pad2(Math.floor(m/60))}:${pad2(m%60)}`;
  const snap = (m, step)=>Math.round(m/step)*step;
  const pct = (now, goal)=>{
    now=Number(now||0); goal=Number(goal||0);
    if(goal<=0) return 0;
    return clamp(Math.round((now/goal)*100), 0, 100);
  };

  // ====== Storage ======
  const KEY = "miniplan_full_offline_v1";
  function load(){
    try{
      return JSON.parse(localStorage.getItem(KEY) || "{}");
    }catch{ return {}; }
  }
  function save(){
    localStorage.setItem(KEY, JSON.stringify(state));
  }

  // ====== Default state ======
  const state = load();
  state.theme ||= null;
  state.categories ||= [
    {id:"study", name:"Study", emoji:"📚", color:"#3b82f6"},
    {id:"work", name:"Work", emoji:"💻", color:"#60a5fa"},
    {id:"sport", name:"Workout", emoji:"🏃", color:"#fb7185"},
    {id:"routine", name:"Routine", emoji:"🧴", color:"#f472b6"},
    {id:"rest", name:"Rest", emoji:"🧘", color:"#a855f7"},
  ];
  state.days ||= {}; // map date -> dayData
  state.blocks ||= {}; // map date -> {plan:[], log:[]}
  state.goals ||= []; // list
  state.ach ||= {}; // achievements map key->timestamp
  // ---- migrations / missing defaults ----
  // v6.5.1: ensure xp/focus/badges exist even if older storage had none
  state.xp ||= { total:0, level:1, cur:0, next:100 };
  state.focus ||= { preset:25, secsLeft:25*60, running:false, sessions:[] };
  state.moods ||= {};
  // badges used to be stored under state.ach in some versions
  state.badges ||= state.ach || {};
  state.ach = state.badges;

  function dayData(date){
    state.days[date] ||= {
      focus:"",
      note:"",
      todos:[],
      reminders:[],
      routines:[],
      expenses:[],
      trackers:{
        water:0, waterGoal:8,
        burn:0, burnGoal:300,
        food:0, foodGoal:1800,
        sleepStart:"", sleepEnd:""
      },
      weight:null
    };
    // migrate reminders to include id/time
    const d = state.days[date];
    if(Array.isArray(d.reminders)){
      for(const r of d.reminders){
        if(!r.id) r.id = uid();
        if(typeof r.time !== "string") r.time = r.time ? String(r.time) : "";
      }
    } else {
      d.reminders = [];
    }
    return state.days[date];
  }
  function blocksData(date){
    state.blocks[date] ||= { plan:[], log:[] };
    return state.blocks[date];
  }

  // ====== Theme ======
  function applyTheme(theme){
    if(!theme) return;
    const r=document.documentElement;
    r.style.setProperty("--bg", theme.bg);
    r.style.setProperty("--surface", theme.surface);
    r.style.setProperty("--text", theme.text);
    r.style.setProperty("--muted", theme.muted);
    r.style.setProperty("--primary", theme.primary);
    r.style.setProperty("--accent", theme.accent);
    r.style.setProperty("--pink", theme.pink);
    r.style.setProperty("--yellow", theme.yellow);
  }
  if(state.theme) applyTheme(state.theme);

  // ====== Widgets SVG templates ======
  const SVG = {
    water: `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 64 64">
      <style>
        .cup{fill:rgba(255,255,255,.06);stroke:rgba(255,255,255,.22);stroke-width:2}
        .water{fill:rgba(59,130,246,.85);transition:transform .25s ease}
        .shine{fill:rgba(255,255,255,.22)}
        .drop{fill:rgba(96,165,250,.95);animation:drop 1.4s ease-in-out infinite}
        @keyframes drop{0%{transform:translate(0,-2px);opacity:0}40%{opacity:1}100%{transform:translate(0,10px);opacity:0}}
      </style>
      <rect x="16" y="12" rx="10" ry="10" width="32" height="44" class="cup"/>
      <clipPath id="c"><rect x="18" y="14" rx="9" ry="9" width="28" height="40"/></clipPath>
      <g clip-path="url(#c)"><rect id="waterFill" x="18" y="14" width="28" height="40" class="water"/></g>
      <rect x="22" y="18" width="6" height="30" rx="3" class="shine"/>
      <path d="M32 6c4 6-4 10 0 14 4-4 0-8 0-14z" class="drop"/>
    </svg>`,
    bowl: `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 64 64">
      <style>
        .bowl{fill:rgba(255,255,255,.06);stroke:rgba(255,255,255,.22);stroke-width:2}
        .food{fill:rgba(244,114,182,.85);transition:transform .25s ease}
        .shine{fill:rgba(255,255,255,.22)}
      </style>
      <path d="M14 28c0 12 8 22 18 22s18-10 18-22H14z" class="bowl"/>
      <clipPath id="b"><path d="M16 30c0 10 7 18 16 18s16-8 16-18H16z"/></clipPath>
      <g clip-path="url(#b)"><rect id="foodFill" x="16" y="30" width="32" height="18" class="food"/></g>
      <rect x="20" y="34" width="6" height="10" rx="3" class="shine"/>
    </svg>`,
    battery: `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 64 64">
      <style>
        .shell{fill:rgba(255,255,255,.06);stroke:rgba(255,255,255,.22);stroke-width:2}
        .cap{fill:rgba(255,255,255,.06);stroke:rgba(255,255,255,.22);stroke-width:2}
        .fill{fill:rgba(52,211,153,.9);transition:transform .25s ease}
        .spark{fill:rgba(250,204,21,.95);animation:blink 1.2s ease-in-out infinite}
        @keyframes blink{0%,100%{opacity:.6;transform:scale(1)}50%{opacity:1;transform:scale(1.2)}}
      </style>
      <rect x="14" y="18" width="36" height="28" rx="8" class="shell"/>
      <rect x="50" y="26" width="6" height="12" rx="3" class="cap"/>
      <clipPath id="bat"><rect x="16" y="20" width="32" height="24" rx="7"/></clipPath>
      <g clip-path="url(#bat)"><rect id="batFill" x="16" y="20" width="32" height="24" class="fill"/></g>
      <path d="M26 14l2 4 4 .6-3 2.8.8 4.2-3.8-2-3.8 2 .8-4.2-3-2.8 4-.6z" class="spark"/>
    </svg>`,
    energy: `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 64 64">
      <style>
        .ring{fill:none;stroke:rgba(255,255,255,.22);stroke-width:6}
        .prog{fill:none;stroke:rgba(251,113,133,.95);stroke-width:6;stroke-linecap:round}
        .bolt{fill:rgba(250,204,21,.95);animation:pulse 1.1s ease-in-out infinite}
        @keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.18)}}
      </style>
      <circle cx="32" cy="32" r="18" class="ring"/>
      <circle id="energyArc" cx="32" cy="32" r="18" class="prog" stroke-dasharray="120" stroke-dashoffset="120"/>
      <path d="M34 18l-8 16h9l-5 12 12-18h-9z" class="bolt"/>
    </svg>`
  };

  function mountWidgets(){
    $("waterWidget").innerHTML = SVG.water;
    $("energyWidget").innerHTML = SVG.energy;
    $("foodWidget").innerHTML = SVG.bowl;
    $("batteryWidget").innerHTML = SVG.battery;
  }

  // ====== Toast + Confetti ======
  const toastWrap = $("toastWrap");
  function toast(title, meta=""){
    // title+meta

    const el=document.createElement("div");
    el.className="toast";
    el.innerHTML = `<b>${escapeHtml(title)}</b>${meta?`<div class="meta">${escapeHtml(meta)}</div>`:""}`;
    toastWrap.appendChild(el);
    setTimeout(()=>{ el.style.opacity="0"; el.style.transform="translateY(-6px)"; }, 2400);
    setTimeout(()=>el.remove(), 2850);
  }
  function escapeHtml(s){ return String(s).replace(/[&<>"']/g, m=>({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m])); }

  const confetti = $("confetti");
  let ctx=null, bits=[];
  function confettiPop(){
    const dpr=window.devicePixelRatio||1;
    confetti.width = Math.floor(window.innerWidth*dpr);
    confetti.height = Math.floor(window.innerHeight*dpr);
    confetti.style.width="100%"; confetti.style.height="100%";
    ctx = confetti.getContext("2d");
    const colors=[getCSS("--primary"), getCSS("--accent"), getCSS("--pink"), getCSS("--yellow"), "rgba(232,236,246,.95)"];
    bits=[];
    for(let i=0;i<140;i++){
      bits.push({
        x:confetti.width/2 + (Math.random()*280-140)*dpr,
        y:60*dpr + (Math.random()*20)*dpr,
        vx:(Math.random()*2-1)*3*dpr,
        vy:(Math.random()*3+2)*dpr,
        r:(Math.random()*5+2)*dpr,
        c:colors[Math.floor(Math.random()*colors.length)],
        a:1
      });
    }
    const start=performance.now();
    function frame(t){
      ctx.clearRect(0,0,confetti.width,confetti.height);
      bits.forEach(p=>{
        p.x+=p.vx; p.y+=p.vy; p.vy+=0.05*(window.devicePixelRatio||1);
        p.a-=0.012;
        ctx.globalAlpha=Math.max(0,p.a);
        ctx.fillStyle=p.c;
        ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2); ctx.fill();
      });
      ctx.globalAlpha=1;
      bits = bits.filter(p=>p.a>0);
      if(bits.length) requestAnimationFrame(frame);
      else ctx.clearRect(0,0,confetti.width,confetti.height);
    }
    requestAnimationFrame(frame);
  }
  function getCSS(varName){
    return getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  }

  
// ====== Tabs ======
const tabMap = {
  dashboard: $("tab-dashboard"),
  planner: $("tab-planner"),
  trackers: $("tab-trackers"),
  stats: $("tab-stats"),
  fortune: $("tab-fortune"),
  settings: $("tab-settings"),
};

function activateTab(t){
  if(!t) return;
  document.querySelectorAll(".sideBtn").forEach(b=>{
    b.classList.toggle("active", b.dataset.tab === t);
  });
  Object.entries(tabMap).forEach(([key, el])=>{
    if(el) el.classList.toggle("active", key === t);
  });
  if(t==="stats"){ renderStats(); }
}

document.querySelectorAll(".sideBtn").forEach(btn=>{
  btn.addEventListener("click", ()=>activateTab(btn.dataset.tab));
});

// Apply initial active tab from HTML
const initialBtn = document.querySelector(".sideBtn.active") || document.querySelector(".sideBtn");
if(initialBtn) activateTab(initialBtn.dataset.tab);

// ====== Date selection ======
  let selected = isoDate(new Date());
  let calCursor = new Date();
  function setSelected(dateStr){
    selected = dateStr;
    renderTopbar();
    renderDashboard();
    renderPlanner();
    renderTrackers();
    renderGoals();
    save();
  }
  function renderTopbar(){
    const d=parseISO(selected);
    $("dateTitle").textContent = `${dayName(d)} • ${d.toLocaleDateString(undefined,{year:"numeric",month:"long",day:"numeric"})}`;
    $("dateSubtitle").textContent = `ISO: ${selected}`;
  }
  $("todayBtn").addEventListener("click", ()=>setSelected(isoDate(new Date())));
  $("prevDay").addEventListener("click", ()=>{ const d=parseISO(selected); d.setDate(d.getDate()-1); setSelected(isoDate(d)); });
  $("nextDay").addEventListener("click", ()=>{ const d=parseISO(selected); d.setDate(d.getDate()+1); setSelected(isoDate(d)); });

  // ====== Calendar ======
  const calHead = $("calHead"), calGrid = $("calGrid");
  function buildCalHead(){
    calHead.innerHTML="";
    ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].forEach(n=>{
      const div=document.createElement("div"); div.textContent=n; calHead.appendChild(div);
    });
  }
  function renderCalendar(){
    $("calTitle").textContent = monthName(calCursor);
    calGrid.innerHTML="";
    const year=calCursor.getFullYear(), month=calCursor.getMonth();
    const first=new Date(year, month, 1);
    const startDow=first.getDay();
    const start=new Date(year, month, 1 - startDow);
    for(let i=0;i<42;i++){
      const d=new Date(start); d.setDate(start.getDate()+i);
      const ds=isoDate(d);
      const cell=document.createElement("div");
      cell.className="dayCell";
      if(d.getMonth()!==month) cell.classList.add("muted");
      if(ds===selected) cell.classList.add("selected");
      cell.innerHTML = `<div class="n">${d.getDate()}</div><div class="dots"></div>`;
      // dots: any todos/blocks/expenses
      const dots=cell.querySelector(".dots");
      const day=state.days[ds];
      const blk=state.blocks[ds];
      const hasTodo=day?.todos?.length;
      const hasBlk=(blk?.plan?.length||0) + (blk?.log?.length||0);
      const hasExp=day?.expenses?.length;
      if(hasTodo){ const i=document.createElement("i"); i.className="hot"; dots.appendChild(i); }
      if(hasBlk){ const i=document.createElement("i"); i.className="pink"; dots.appendChild(i); }
      if(hasExp){ const i=document.createElement("i"); dots.appendChild(i); }
      cell.addEventListener("click", ()=>setSelected(ds));
      calGrid.appendChild(cell);
    }
  }
  $("calPrev").addEventListener("click", ()=>{ calCursor.setMonth(calCursor.getMonth()-1); renderCalendar(); });
  $("calNext").addEventListener("click", ()=>{ calCursor.setMonth(calCursor.getMonth()+1); renderCalendar(); });

  // ====== Categories ======
  function uuid(){
    return "c_" + Math.random().toString(16).slice(2) + Date.now().toString(16);
  }
  // uid alias used by planner blocks
  function uid(){ return "b_" + Math.random().toString(16).slice(2) + Date.now().toString(16); }
  function renderCats(){
    // Edit modal category select
    const eb=$("ebCat"); if(eb){ eb.innerHTML=""; state.categories.forEach(c=>{ const o=document.createElement("option"); o.value=c.id; o.textContent=`${c.emoji} ${c.name}`; eb.appendChild(o); }); }

    const sel=$("catSel");
    const qa=$("qaCat");
    sel.innerHTML=""; qa.innerHTML="";
    state.categories.forEach(c=>{
      const opt=document.createElement("option");
      opt.value=c.id;
      opt.textContent=`${c.emoji} ${c.name}`;
      sel.appendChild(opt);
      const opt2=opt.cloneNode(true);
      qa.appendChild(opt2);
    });
    // list chips
    const list=$("catList");
    list.innerHTML="";
    state.categories.forEach(c=>{
      const chip=document.createElement("div");
      chip.className="chip";
      chip.innerHTML = `<span class="dot" style="background:${c.color}"></span><span>${escapeHtml(c.emoji)} ${escapeHtml(c.name)}</span>
                        <span class="x" title="Delete">✕</span>`;
      chip.querySelector(".x").addEventListener("click", ()=>{
        if(state.categories.length<=1){ toast("Keep at least 1 category"); return; }
        // also remove from blocks by mapping to "study"
        const fallback=state.categories.find(x=>x.id!=="")?.id || "study";
        Object.keys(state.blocks).forEach(ds=>{
          ["plan","log"].forEach(k=>{
            (state.blocks[ds]?.[k]||[]).forEach(b=>{ if(b.catId===c.id) b.catId=fallback; });
          });
        });
        state.categories = state.categories.filter(x=>x.id!==c.id);
        toast("Category removed");
        save();
        renderCats(); renderPlanner();
      });
      list.appendChild(chip);
    });
    if(sel.options.length) sel.value = sel.value || sel.options[0].value;
    if(qa.options.length) qa.value = qa.value || qa.options[0].value;
  }
  $("addCat").addEventListener("click", ()=>{
    const name=$("newCatName").value.trim();
    const emoji=$("newCatEmoji").value.trim() || "✨";
    const color=$("newCatColor").value || "#3b82f6";
    if(!name){ toast("Category needs a name"); return; }
    state.categories.push({id:uuid(), name, emoji, color});
    $("newCatName").value=""; $("newCatEmoji").value="";
    toast("Category added", name);
    save(); renderCats(); renderPlanner();
  });

  // ====== Blocks (plan/log) ======
  function catById(id){ return state.categories.find(c=>c.id===id) || state.categories[0]; }
  function step(){ return Number($("snapSel").value||15); }
  $("snapSel").addEventListener("change", ()=>{
    $("snapBadge").textContent = `Snap: ${$("snapSel").value}m`;
    renderBlockList();
  });

  function renderHours(container){
    container.innerHTML="";
    for(let h=0; h<=24; h++){
      const y = h*60;
      const line=document.createElement("div");
      line.className="hourLine";
      line.style.top = `${y}px`;
      container.appendChild(line);
      if(h<24){
        const lab=document.createElement("div");
        lab.className="hourLabel";
        lab.style.top = `${y}px`;
        lab.textContent = `${pad2(h)}:00`;
        container.appendChild(lab);
      }
    }
  }
  renderHours($("hoursPlan"));
  renderHours($("hoursLog"));

  function addBlock(kind, title, catId, startMin, endMin){
    const ds=selected;
    const b={ id: uuid(), title, catId, startMin, endMin, note:"" };
    const bd=blocksData(ds);
    bd[kind].push(b);
    // sort by time
    bd[kind].sort((a,b)=>a.startMin-b.startMin);
    toast("Block added ✨", `${minToTime(startMin)}–${minToTime(endMin)}`);
    save();
    renderPlanner();
    updateBuddyAndAchievements();
  }

  $("addBlock").addEventListener("click", ()=>{
    const kind = "plan";
    const title=$("titleInput").value.trim() || "New block";
    const catId=$("catSel").value || "study";
    const s=timeToMin("09:00");
    addBlock(kind, title, catId, s, s+60);
    $("titleInput").value="";
  });

  function makeBlockEl(block, kind, lane){
    const c=catById(block.catId);
    const el=document.createElement("div");
    el.className="block"+(block.done?" done":"");
    el.style.top = `${block.startMin}px`;
    el.style.height = `${Math.max(10, block.endMin-block.startMin)}px`;
    el.style.background = `linear-gradient(180deg, ${hexToRgba(c.color, .22)}, rgba(11,16,32,.22))`;
    el.style.borderColor = hexToRgba(c.color, .35);
    el.innerHTML = `
      <div class="top">
        <div>
          <div class="title">${escapeHtml(block.title)}</div>
          <div class="cat">${escapeHtml(c.emoji)} ${escapeHtml(c.name)}</div>
        </div>
        <div class="row" style="gap:8px;align-items:center;justify-content:flex-end;"><span class="badge mono" style="padding:4px 8px;border-radius:999px;cursor:pointer;" data-donepill="1">${block.done?"Done":"Active"}</span><div class="time mono">${minToTime(block.startMin)}–${minToTime(block.endMin)}</div></div>
      </div>
      <div class="handle" title="Resize"></div>
    `;

    // click to edit / delete
    
el.addEventListener("contextmenu",(e)=>{
      e.preventDefault();
      if(confirm("Delete this block?")){
        const bd=blocksData(selected);
        bd[kind]=bd[kind].filter(x=>x.id!==block.id);
        save(); renderPlanner(); toast("Deleted");
        updateBuddyAndAchievements();
      }
    });

// toggle done via pill
const pill = el.querySelector('[data-donepill="1"]');
if(pill){
  pill.addEventListener("click",(ev)=>{
    ev.stopPropagation();
    block.done = !block.done;
    pill.textContent = block.done ? "Done" : "Active";
    el.classList.toggle("done", !!block.done);
    save();
    updateBuddyAndAchievements();
  });
}

    // drag move (pointer)
    let mode=null; // "move" or "resize"
    let startY=0, origStart=0, origEnd=0;
    const handle=el.querySelector(".handle");

    const onMove=(e)=>{
      const rect=lane.getBoundingClientRect();
      const y=clamp(e.clientY-rect.top + lane.scrollTop, 0, 1440);
      const dy = y - startY;
      if(mode==="move"){
        const dur = origEnd-origStart;
        let ns = snap(origStart + dy, step());
        ns = clamp(ns, 0, 1440-dur);
        block.startMin = ns;
        block.endMin = ns + dur;
      }else if(mode==="resize"){
        let ne = snap(origEnd + dy, step());
        ne = clamp(ne, block.startMin + step(), 1440);
        block.endMin = ne;
      }
      el.style.top = `${block.startMin}px`;
      el.style.height = `${Math.max(10, block.endMin-block.startMin)}px`;
      el.querySelector(".time").textContent = `${minToTime(block.startMin)}–${minToTime(block.endMin)}`;
    };

    const onUp=()=>{
      if(!mode) return;
      mode=null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      // keep sorted
      const bd=blocksData(selected);
      bd[kind].sort((a,b)=>a.startMin-b.startMin);
      save(); renderPlanner();
      updateBuddyAndAchievements();
    };

    
el.addEventListener("pointerdown",(e)=>{
  const isResize = (e.target===handle);
  mode = isResize ? "resize" : "move";
  const rect = lane.getBoundingClientRect();
  const downY = (e.clientY - rect.top) + lane.scrollTop;
  startY = downY;
  origStart = block.startMin;
  origEnd = block.endMin;

  let moved = false;
  const startClientY = e.clientY;
  const startTime = performance.now();

  const onMove2 = (ev)=>{
    if(Math.abs(ev.clientY - startClientY) > 3) moved = true;
    onMove(ev);
  };
  const onUp2 = (ev)=>{
    window.removeEventListener("pointermove", onMove2);
    window.removeEventListener("pointerup", onUp2);
    window.removeEventListener("pointercancel", onUp2);
    onUp(ev);
    // If it was a tap/click (no drag) and not resize, open edit modal
    const quick = (!moved) && !isResize && (performance.now()-startTime < 350);
    if(quick){
      openEditFor(kind, block);
    }
  };

  el.setPointerCapture?.(e.pointerId);
  window.addEventListener("pointermove", onMove2);
  window.addEventListener("pointerup", onUp2);
  window.addEventListener("pointercancel", onUp2);
});

    return el;
  }

  function enableLaneCreate(lane, kind){
    let creating=false, startY=0, ghost=null;
    const cleanup=()=>{
      creating=false;
      if(ghost){ ghost.remove(); ghost=null; }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    const onMove=(e)=>{
      if(!creating) return;
      const rect=lane.getBoundingClientRect();
      const y=clamp(e.clientY-rect.top + lane.scrollTop, 0, 1440);
      let a=snap(startY, step());
      let b=snap(y, step());
      if(b<a){ const t=a; a=b; b=t; }
      if(Math.abs(b-a) < step()) b=a+step();
      ghost.style.top = `${a}px`;
      ghost.style.height = `${Math.max(10,b-a)}px`;
    };
    const onUp=(e)=>{
      if(!creating) return;
      const rect=lane.getBoundingClientRect();
      const y=clamp(e.clientY-rect.top + lane.scrollTop, 0, 1440);
      let a=snap(startY, step());
      let b=snap(y, step());
      if(b<a){ const t=a; a=b; b=t; }
      if(Math.abs(b-a) < step()) b=a+step();
      const title=$("titleInput").value.trim() || "New block";
      const catId=$("catSel").value || "study";
      addBlock(kind, title, catId, clamp(a,0,1440-step()), clamp(b,a+step(),1440));
      cleanup();
    };

    lane.addEventListener("pointerdown",(e)=>{
      if(e.target.closest(".block")) return;
      creating=true;
      const rect=lane.getBoundingClientRect();
      startY=clamp(e.clientY-rect.top + lane.scrollTop, 0, 1440);
      ghost=document.createElement("div");
      ghost.style.position="absolute";
      ghost.style.left="64px"; ghost.style.right="10px";
      ghost.style.borderRadius="18px";
      ghost.style.border="1px dashed rgba(255,255,255,.28)";
      ghost.style.background="rgba(59,130,246,.12)";
      ghost.style.pointerEvents="none";
      lane.appendChild(ghost);
      ghost.style.top=`${startY}px`;
      ghost.style.height=`${step()}px`;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });
  }

  function createNewBlock(kind){
  const title = $("titleInput")?.value?.trim() || (kind==="log"?"What I did":"Plan");
  const catId = $("catSel")?.value || state.categories[0]?.id || "study";
  const now = new Date();
  const start = snap(now.getHours()*60 + now.getMinutes(), step());
  const end = clamp(start + 60, start+step(), 1440);
  const blk = { id: uid(), title, catId, startMin: clamp(start,0,1440-step()), endMin: end, done:false, note:"" };
  const bd = blocksData(selected);
  bd[kind].push(blk);
  bd[kind].sort((a,b)=>a.startMin-b.startMin);
  save();
  renderPlanner();
  addXP(3, "New block");
  openEditFor(kind, blk);
}

function renderBlockList(){
  const list = $("blockList");
  if(!list) return;
  list.innerHTML="";
  const bd = blocksData(selected);
  const all = [...bd.plan.map(b=>({...b, kind:"plan"})), ...bd.log.map(b=>({...b, kind:"log"}))]
    .sort((a,b)=>a.startMin-b.startMin);
  $("blockCount").textContent = String(all.length);
  if(all.length===0){ list.innerHTML = `<div class="hint">No blocks yet. Drag on a lane or press + Add Plan / + Add Log.</div>`; return; }
  for(const b of all){
    const c = state.categories.find(x=>x.id===b.catId) || state.categories[0];
    const el = document.createElement("div");
    el.className="item";
    el.innerHTML = `<div class="badge">${c?.emoji||"•"}</div><div class="grow"><div><b>${escapeHtml(b.title||"Block")}</b></div><div class="mini mono">${b.kind.toUpperCase()} • ${minToTime(b.startMin)}–${minToTime(b.endMin)} • ${b.done?"Done":"Active"}</div></div>`;
    const btn = document.createElement("button");
    btn.className="iconBtn"; btn.textContent="Edit";
    btn.addEventListener("click",(ev)=>{ ev.stopPropagation(); openEditFor(b.kind, blocksData(selected)[b.kind].find(x=>x.id===b.id)); });
    el.appendChild(btn);
    list.appendChild(el);
  }
}


function ensurePlannerButtons(){
  // Create "+ Add Plan" and "+ Add Log" buttons if missing (older HTML)
  let btnPlan = document.getElementById("btnAddPlan");
  let btnLog  = document.getElementById("btnAddLog");
  if(!btnPlan || !btnLog){
    // Put buttons near the Snap selector row
    const snapSel = document.getElementById("snapSel");
    const row = snapSel?.closest(".row");
    if(row){
      const wrap = document.createElement("div");
      wrap.className = "row";
      wrap.style.gap = "8px";
      wrap.style.flexWrap = "wrap";
      btnPlan = document.createElement("button");
      btnPlan.className = "btn";
      btnPlan.id = "btnAddPlan";
      btnPlan.textContent = "+ Add Plan";
      btnLog = document.createElement("button");
      btnLog.className = "btn";
      btnLog.id = "btnAddLog";
      btnLog.textContent = "+ Add Log";
      wrap.appendChild(btnPlan);
      wrap.appendChild(btnLog);
      row.appendChild(wrap);
    }
  }
  // Bind once
  if(btnPlan && !btnPlan.dataset.bound){
    btnPlan.dataset.bound="1";
    btnPlan.addEventListener("click", ()=>createNewBlock("plan"));
  }
  if(btnLog && !btnLog.dataset.bound){
    btnLog.dataset.bound="1";
    btnLog.addEventListener("click", ()=>createNewBlock("log"));
  }
}


function renderPlanner(){
    // calendar
    renderCalendar();

    // lanes
    const bd=blocksData(selected);
    const lanePlan=$("lanePlan");
    const laneLog=$("laneLog");
    // remove existing block els
    lanePlan.querySelectorAll(".block").forEach(x=>x.remove());
    laneLog.querySelectorAll(".block").forEach(x=>x.remove());

    bd.plan.forEach(b=>lanePlan.appendChild(makeBlockEl(b,"plan", lanePlan)));
    bd.log.forEach(b=>laneLog.appendChild(makeBlockEl(b,"log", laneLog)));

    // update snap badge
    $("snapBadge").textContent = `Snap: ${$("snapSel").value}m`;
    renderBlockList();
  }

  ensurePlannerButtons();
  const lp = $("lanePlan"); const ll = $("laneLog");
  if(lp) enableLaneCreate(lp, "plan");
  if(ll) enableLaneCreate(ll, "log");


  function hexToRgba(hex, a){
    hex=hex.replace("#","");
    if(hex.length===3) hex = hex.split("").map(x=>x+x).join("");
    const r=parseInt(hex.slice(0,2),16), g=parseInt(hex.slice(2,4),16), b=parseInt(hex.slice(4,6),16);
    return `rgba(${r},${g},${b},${a})`;
  }

  // ====== Dashboard (focus, todo, reminders, note) ======
  function renderDashboard(){
    const d=dayData(selected);
    $("focusInput").value = d.focus || "";
    const noteEl = $("noteBox") || $("note");
    if(noteEl) noteEl.value = d.note || "";
    renderTodo();
    renderRem();
  }
  $("saveFocus").addEventListener("click", ()=>{
    const d=dayData(selected);
    d.focus = $("focusInput").value.trim();
    save(); toast("Saved focus ✅"); updateBuddyAndAchievements();
  });
  $("saveNote").addEventListener("click", ()=>{
    const d=dayData(selected);
    const noteEl2 = $("noteBox") || $("note");
    d.note = noteEl2 ? (noteEl2.value || "") : "";
    save(); toast("Note saved 📝"); updateBuddyAndAchievements();
  });

  // Todo
  function renderTodo(){
    const d=dayData(selected);
    const list=$("todoList");
    list.innerHTML="";
    d.todos.forEach(t=>{
      const it=document.createElement("div");
      it.className="item"+(t.done?" done":"");
      it.innerHTML = `
        <div class="left">
          <b>${escapeHtml(t.text)}</b>
          <div class="meta">${t.done?"Done ✅":"Pending ⏳"}</div>
        </div>
        <div class="row">
          <button class="btn small ghost">${t.done?"Undo":"Tick ✓"}</button>
          <button class="btn small danger">Delete</button>
        </div>
      `;
      it.querySelectorAll("button")[0].addEventListener("click", ()=>{
        t.done=!t.done; save(); renderTodo(); toast("Updated"); updateBuddyAndAchievements();
      });
      it.querySelectorAll("button")[1].addEventListener("click", ()=>{
        d.todos = d.todos.filter(x=>x!==t); save(); renderTodo(); toast("Deleted"); updateBuddyAndAchievements();
      });
      list.appendChild(it);
    });
  }
  $("addTodo").addEventListener("click", ()=>{
    const txt=$("todoText").value.trim();
    if(!txt) return;
    const d=dayData(selected);
    d.todos.push({text:txt, done:false});
    $("todoText").value="";
    save(); renderTodo(); toast("To‑Do added ✅"); updateBuddyAndAchievements();
  });

  // Reminders
  function renderRem(){
    const d=dayData(selected);
    const list=$("remList");
    list.innerHTML="";
    d.reminders.forEach(r=>{
      const it=document.createElement("div");
      it.className="item";
      it.innerHTML = `
        <div class="left">
          <b>${escapeHtml(r.text)}</b>
          <div class="meta">${r.time?("⏰ "+r.time+" • "):""}${r.done?"Done":"Reminder"}</div>
        </div>
        <div class="row">
          <button class="btn small ghost">${r.done?"Undo":"Done"}</button>
          <button class="btn small danger">Delete</button>
        </div>
      `;
      it.querySelectorAll("button")[0].addEventListener("click", ()=>{
        r.done=!r.done; save(); renderRem(); toast("Updated"); updateBuddyAndAchievements(); scheduleTodayReminders();
      });
      it.querySelectorAll("button")[1].addEventListener("click", ()=>{
        d.reminders = d.reminders.filter(x=>x!==r); save(); renderRem(); toast("Deleted"); updateBuddyAndAchievements(); scheduleTodayReminders();
      });
      list.appendChild(it);
    });
  }
  $("addRem").addEventListener("click", ()=>{
    const txt=$("remText").value.trim();
    if(!txt) return;
    const tm = $("remTime") ? ($("remTime").value || "") : "";
    const d=dayData(selected);
    d.reminders.push({id: uid(), text:txt, time: tm, done:false});
    $("remText").value="";
    if($("remTime")) $("remTime").value="";
    save(); renderRem(); toast("Reminder added 🔔"); updateBuddyAndAchievements();
    scheduleTodayReminders();
  });



  // ====== Notifications (Reminders) ======
  function canNotify(){
    return !!(state.settings?.notifEnabled && ("Notification" in window) && Notification.permission === "granted");
  }

  function requestNotify(){
    if(!("Notification" in window)){ toast("Notifications not supported"); return; }
    Notification.requestPermission().then(p=>{
      toast("Notification permission", p);
      save();
      scheduleTodayReminders();
    });
  }

  const _remTimers = new Map(); // id -> timeoutId

  function clearReminderTimers(){
    for(const t of _remTimers.values()) clearTimeout(t);
    _remTimers.clear();
  }

  function scheduleOneReminder(date, r){
    if(!canNotify()) return;
    if(!r || r.done) return;
    if(!r.time) return;
    const now = new Date();
    const parts = String(r.time).split(":");
    const hh = Number(parts[0]), mm = Number(parts[1]);
    if(!Number.isFinite(hh) || !Number.isFinite(mm)) return;
    const d = parseISO(date);
    d.setHours(hh, mm, 0, 0);
    const ms = d.getTime() - now.getTime();
    if(ms <= 0 || ms > 1000*60*60*24) return;
    if(_remTimers.has(r.id)) return;
    const tid = setTimeout(()=>{
      try{ new Notification("MiniPlan Reminder", { body: r.text }); }catch(e){}
      _remTimers.delete(r.id);
    }, ms);
    _remTimers.set(r.id, tid);
  }

  function scheduleTodayReminders(){
    clearReminderTimers();
    if(!canNotify()) return;
    const today = isoDate(new Date());
    const d = dayData(today);
    for(const r of (d.reminders||[])) scheduleOneReminder(today, r);
  }

  // ====== Trackers ======
  function sleepMinutes(start, end){
    const s=timeToMin(start), e=timeToMin(end);
    if(s===null || e===null) return 0;
    let diff=e-s;
    if(diff<0) diff += 1440;
    return diff;
  }

  function renderTrackers(){
    mountWidgets();
    const d=dayData(selected);

    // Water
    $("waterNow").textContent = d.trackers.water;
    $("waterGoal").textContent = d.trackers.waterGoal;
    $("waterGoalInput").value = d.trackers.waterGoal;
    $("barWater").style.width = `${pct(d.trackers.water, d.trackers.waterGoal)}%`;
    const wf=document.querySelector("#waterWidget #waterFill");
    if(wf){
      const p=pct(d.trackers.water, d.trackers.waterGoal);
      wf.style.transform = `translateY(${(40 - (40*p/100))}px)`;
    }

    // Burn
    $("burnNow").textContent = d.trackers.burn;
    $("burnGoal").textContent = d.trackers.burnGoal;
    $("burnNowInput").value = d.trackers.burn;
    $("burnGoalInput").value = d.trackers.burnGoal;
    $("barBurn").style.width = `${pct(d.trackers.burn, d.trackers.burnGoal)}%`;
    const arc=document.querySelector("#energyWidget #energyArc");
    if(arc){
      const p=pct(d.trackers.burn, d.trackers.burnGoal);
      arc.style.strokeDashoffset = String(120 - (120*p/100));
    }

    // Food
    $("foodNow").textContent = d.trackers.food;
    $("foodGoal").textContent = d.trackers.foodGoal;
    $("foodNowInput").value = d.trackers.food;
    $("foodGoalInput").value = d.trackers.foodGoal;
    $("barFood").style.width = `${pct(d.trackers.food, d.trackers.foodGoal)}%`;
    const ff=document.querySelector("#foodWidget #foodFill");
    if(ff){
      const p=pct(d.trackers.food, d.trackers.foodGoal);
      ff.style.transform = `translateY(${(18*p/100)}px)`;
    }

    // Sleep
    $("sleepStart").value = d.trackers.sleepStart || "";
    $("sleepEnd").value = d.trackers.sleepEnd || "";
    const sm = sleepMinutes(d.trackers.sleepStart, d.trackers.sleepEnd);
    const sh = Math.round((sm/60)*10)/10;
    $("sleepNow").textContent = sh;
    $("barSleep").style.width = `${pct(sm, 8*60)}%`;
    const bf=document.querySelector("#batteryWidget #batFill");
    if(bf){
      const p=pct(sm, 8*60);
      bf.style.transform = `translateY(${(24 - (24*p/100))}px)`;
    }

    // Expenses
    renderExpenses();
    // Routines
    renderRoutines();

    // Habits
    if(typeof renderHabits==="function") renderHabits();

    updateBuddyAndAchievements();
  }

  $("waterMinus").addEventListener("click", ()=>{
    const d=dayData(selected);
    d.trackers.water = Math.max(0, (d.trackers.water||0)-1);
    save(); renderTrackers(); toast("Water updated 💧");
  });
  $("waterPlus").addEventListener("click", ()=>{
    const d=dayData(selected);
    d.trackers.water = (d.trackers.water||0)+1;
    save(); renderTrackers(); toast("Glug glug 💧");
  });
  $("saveWaterGoal").addEventListener("click", ()=>{
    const d=dayData(selected);
    d.trackers.waterGoal = Number($("waterGoalInput").value||0);
    save(); renderTrackers(); toast("Water goal set ✅");
  });

  $("saveBurn").addEventListener("click", ()=>{
    const d=dayData(selected);
    d.trackers.burn = Number($("burnNowInput").value||0);
    d.trackers.burnGoal = Number($("burnGoalInput").value||0);
    save(); renderTrackers(); toast("Energy saved ⚡");
  });
  $("saveFood").addEventListener("click", ()=>{
    const d=dayData(selected);
    d.trackers.food = Number($("foodNowInput").value||0);
    d.trackers.foodGoal = Number($("foodGoalInput").value||0);
    save(); renderTrackers(); toast("Food saved 🍲");
  });
  $("saveSleep").addEventListener("click", ()=>{
    const d=dayData(selected);
    d.trackers.sleepStart = $("sleepStart").value || "";
    d.trackers.sleepEnd = $("sleepEnd").value || "";
    save(); renderTrackers(); toast("Sleep saved 🔋");
  });

  // ====== Expenses ======
  function renderExpenses(){
    const d=dayData(selected);
    const list=$("expList");
    list.innerHTML="";
    let total=0;
    d.expenses.forEach(e=>{
      total += Number(e.amount||0);
      const it=document.createElement("div");
      it.className="item";
      it.innerHTML = `
        <div class="left">
          <b>${escapeHtml(e.title)}</b>
          <div class="meta">${Number(e.amount||0).toFixed(2)}</div>
        </div>
        <div class="row">
          <button class="btn small danger">Delete</button>
        </div>
      `;
      it.querySelector("button").addEventListener("click", ()=>{
        d.expenses = d.expenses.filter(x=>x!==e);
        save(); renderExpenses(); toast("Deleted");
        renderStats();
      });
      list.appendChild(it);
    });
    $("expTotal").textContent = total.toFixed(2);
  }
  $("addExp").addEventListener("click", ()=>{
    const title=$("expTitle").value.trim();
    const amt=Number($("expAmt").value||0);
    if(!title || !amt) return;
    const d=dayData(selected);
    d.expenses.push({title, amount:amt});
    $("expTitle").value=""; $("expAmt").value="";
    save(); renderExpenses(); toast("Expense added €");
    renderStats();
  });

  // ====== Routines ======
  function renderRoutines(){
    const d=dayData(selected);
    const list=$("routineList");
    list.innerHTML="";
    d.routines.forEach(r=>{
      const it=document.createElement("div");
      it.className="item"+(r.done?" done":"");
      it.innerHTML = `
        <div class="left">
          <b>${escapeHtml(r.text)}</b>
          <div class="meta">${r.done?"Done ✅":"Routine"}</div>
        </div>
        <div class="row">
          <button class="btn small ghost">${r.done?"Undo":"Done"}</button>
          <button class="btn small danger">Delete</button>
        </div>
      `;
      it.querySelectorAll("button")[0].addEventListener("click", ()=>{
        r.done=!r.done; save(); renderRoutines(); toast("Updated"); updateBuddyAndAchievements();
      });
      it.querySelectorAll("button")[1].addEventListener("click", ()=>{
        d.routines = d.routines.filter(x=>x!==r); save(); renderRoutines(); toast("Deleted"); updateBuddyAndAchievements();
      });
      list.appendChild(it);
    });
  }
  $("addRoutine").addEventListener("click", ()=>{
    const txt=$("routineText").value.trim();
    if(!txt) return;
    const d=dayData(selected);
    d.routines.push({text:txt, done:false});
    $("routineText").value="";
    save(); renderRoutines(); toast("Routine added 🧴"); updateBuddyAndAchievements();
  });

  // ====== Stats Charts (Canvas) ======
  function drawBars(canvas, values, maxVal){
    if(!canvas) return;
    const dpr=window.devicePixelRatio||1;
    const w=canvas.width=Math.floor(canvas.clientWidth*dpr);
    const h=canvas.height=Math.floor(canvas.clientHeight*dpr);
    const c=canvas.getContext("2d");
    c.clearRect(0,0,w,h);
    const pad=18*dpr;
    const n=values.length||1;
    const bw=(w-pad*2)/n;
    // baseline
    c.globalAlpha=.35;
    c.strokeStyle="white";
    c.lineWidth=1*dpr;
    c.beginPath(); c.moveTo(pad, h-pad); c.lineTo(w-pad, h-pad); c.stroke();
    c.globalAlpha=.9;

    for(let i=0;i<n;i++){
      const v=Number(values[i]||0);
      const barH = (h-pad*2) * (maxVal? v/maxVal : 0);
      const x = pad + i*bw + bw*0.18;
      const y = (h-pad) - barH;
      const barW = bw*0.64;
      c.fillStyle = "rgba(59,130,246,.32)";
      c.fillRect(x,y,barW,barH);
      c.fillStyle = "rgba(168,85,247,.28)";
      c.fillRect(x+barW*0.38,y,barW*0.62,barH);
    }
  }

  function studyMinutesOnDate(ds){
    const bd=state.blocks[ds];
    if(!bd) return 0;
    return (bd.log||[]).filter(b=>b.catId==="study").reduce((s,b)=>s+Math.max(0,b.endMin-b.startMin),0);
  }

  function renderStats(){
    // last 7 days ending at selected
    const end=parseISO(selected);
    const days=[];
    for(let i=6;i>=0;i--){
      const d=new Date(end); d.setDate(end.getDate()-i);
      days.push(isoDate(d));
    }
    const water=days.map(ds=>Number(state.days[ds]?.trackers?.water||0));
    const burn=days.map(ds=>Number(state.days[ds]?.trackers?.burn||0));
    const food=days.map(ds=>Number(state.days[ds]?.trackers?.food||0));
    const sleep=days.map(ds=>sleepMinutes(state.days[ds]?.trackers?.sleepStart||"", state.days[ds]?.trackers?.sleepEnd||"")/60);
    const exp=days.map(ds=>(state.days[ds]?.expenses||[]).reduce((s,e)=>s+Number(e.amount||0),0));
    const study=days.map(ds=>studyMinutesOnDate(ds)/60);

    drawBars($("chartWater"), water, Math.max(8, ...water));
    drawBars($("chartBurn"), burn, Math.max(300, ...burn));
    drawBars($("chartFood"), food, Math.max(1800, ...food));
    drawBars($("chartSleep"), sleep, Math.max(8, ...sleep));
    drawBars($("chartExp"), exp, Math.max(20, ...exp));
    drawBars($("chartStudy"), study, Math.max(2, ...study));
  }

  // ====== Goals ======
  function renderGoals(){
    // set default date for input if empty
    if(!$("goalDate").value){
      const d=parseISO(selected); d.setDate(d.getDate()+30);
      $("goalDate").value = isoDate(d);
    }
    const list=$("goalList");
    list.innerHTML="";
    state.goals.sort((a,b)=> (a.date||"").localeCompare(b.date||""));
    state.goals.forEach(g=>{
      const it=document.createElement("div");
      it.className="item";
      it.innerHTML = `
        <div class="left">
          <b>${escapeHtml(goalLabel(g.type))}: target ${escapeHtml(String(g.target))} by ${escapeHtml(g.date)}</b>
          <div class="meta">${escapeHtml(g.note||"")}</div>
        </div>
        <div class="row">
          <button class="btn small ghost">Check</button>
          <button class="btn small danger">Delete</button>
        </div>
      `;
      it.querySelectorAll("button")[0].addEventListener("click", ()=>{
        const p=goalProgress(g);
        toast("Goal progress", p.text);
        if(p.done){ unlock("goal_"+g.id, "Goal reached 🎯", p.text); }
      });
      it.querySelectorAll("button")[1].addEventListener("click", ()=>{
        state.goals = state.goals.filter(x=>x!==g);
        save(); renderGoals(); toast("Goal deleted");
      });
      list.appendChild(it);
    });
  }

  function goalLabel(t){
    return {
      weight:"Weight (kg)",
      studyHours:"Study hours",
      burn:"Burn kcal",
      water:"Water cups",
      sleep:"Sleep hours",
      expense:"Expense limit"
    }[t] || t;
  }
  function goalProgress(g){
    // for simplicity compare today value to target (not time-series)
    const d=dayData(selected);
    let val=0;
    if(g.type==="weight") val = Number(d.weight||0);
    if(g.type==="studyHours") val = studyMinutesOnDate(selected)/60;
    if(g.type==="burn") val = Number(d.trackers.burn||0);
    if(g.type==="water") val = Number(d.trackers.water||0);
    if(g.type==="sleep") val = sleepMinutes(d.trackers.sleepStart,d.trackers.sleepEnd)/60;
    if(g.type==="expense") val = (d.expenses||[]).reduce((s,e)=>s+Number(e.amount||0),0);
    const done = (g.type==="expense") ? (val<=Number(g.target||0)) : (val>=Number(g.target||0));
    return { val, done, text: `Today: ${val.toFixed(2)} • Target: ${g.target} • ${done?"Done ✅":"Keep going 💪"}` };
  }

  $("addGoal").addEventListener("click", ()=>{
    const g={
      id: uuid(),
      type: $("goalType").value,
      target: Number($("goalTarget").value||0),
      date: $("goalDate").value,
      note: $("goalNote").value.trim()
    };
    if(!g.target || !g.date){ toast("Goal needs target + date"); return; }
    state.goals.push(g);
    $("goalTarget").value=""; $("goalNote").value="";
    save(); renderGoals(); toast("Goal added 🎯");
  });

  // ====== Buddy + Achievements ======
  function setFace(mood){
    const svg=$("avatarSvg");
    const mouth=svg.querySelector("#mouth");
    const eyeL=svg.querySelector("#eyeL");
    const eyeR=svg.querySelector("#eyeR");
    if(mood==="happy"){
      mouth.setAttribute("d","M44 78c8 10 24 10 32 0");
      eyeL.setAttribute("r","6.6"); eyeR.setAttribute("r","6.6");
    }else if(mood==="tired"){
      mouth.setAttribute("d","M44 82c10 -4 22 -4 32 0");
      eyeL.setAttribute("r","5.2"); eyeR.setAttribute("r","5.2");
    }else if(mood==="focus"){
      mouth.setAttribute("d","M46 80c8 4 20 4 28 0");
      eyeL.setAttribute("r","6"); eyeR.setAttribute("r","6");
    }else{
      mouth.setAttribute("d","M46 78c6 6 22 6 28 0");
      eyeL.setAttribute("r","6"); eyeR.setAttribute("r","6");
    }
    $("buddyMood").textContent = mood;
  }

  function unlock(key, title, meta){
    if(state.ach[key]) return;
    state.ach[key]=Date.now();
    save();
    toast(title, meta);
    confettiPop();
  }

  function computeStreak(){
  // streak until today for "productive day": (todos all done OR study>=60min)
  let d=parseISO(selected);
  let streak=0;
  while(true){
    const ds=isoDate(d);
    const day=state.days[ds];
    const bd=state.blocks[ds];
    const todos=day?.todos||[];
    const allDone = todos.length>0 && todos.every(t=>t.done);
    const studyMin = (bd?.log||[]).filter(b=>b.catId==="study").reduce((s,b)=>s+Math.max(0,b.endMin-b.startMin),0);
    const ok = allDone || studyMin>=60;
    if(!ok) break;
    streak++;
    d.setDate(d.getDate()-1);
  }
  return streak;
}

function updateBuddyAndAchievements(){
    const d=dayData(selected);
    const bd=blocksData(selected);
    const water=d.trackers.water, wgoal=d.trackers.waterGoal;
    const burn=d.trackers.burn, bgoal=d.trackers.burnGoal;
    const food=d.trackers.food, fgoal=d.trackers.foodGoal;
    const sleepMin=sleepMinutes(d.trackers.sleepStart, d.trackers.sleepEnd);
    const studyMin = (bd.log||[]).filter(b=>b.catId==="study").reduce((s,b)=>s+Math.max(0,b.endMin-b.startMin),0);
    const pending = (d.todos||[]).filter(t=>!t.done).length;

    // achievements
    if(wgoal>0 && water>=wgoal) unlock("water_goal_"+selected, "Hydration hero 💧", "You hit your water goal!");
    if(bgoal>0 && burn>=bgoal) unlock("burn_goal_"+selected, "Energy up ⚡", "You hit your burn goal!");
    if(fgoal>0 && food>=fgoal) unlock("food_goal_"+selected, "Meal logged 🍲", "You reached your food goal!");
    if(sleepMin>=8*60) unlock("sleep_8h_"+selected, "Battery full 🔋", "8h sleep achieved!");
    if(studyMin>=120) unlock("study_2h_"+selected, "Study streak 📚", "2+ hours today!");
    if((d.todos||[]).length>0 && pending===0) unlock("todo_all_"+selected, "To‑Do master ✅", "All tasks done!");

    // buddy mood
    let mood="neutral";
    let msg="Ready ✨";
    if(sleepMin>0 && sleepMin<6*60){ mood="tired"; msg="You look sleepy… gentle day 🫶"; }
    else if(studyMin>=60){ mood="focus"; msg="Nice focus! Keep flipping pages 📚"; }
    else if(wgoal && water>=wgoal){ mood="happy"; msg="Hydrated and glowing 💧✨"; }
    else if(bgoal && burn>=bgoal){ mood="happy"; msg="Workout vibes ⚡🔥"; }
    else if(pending>0){ mood="neutral"; msg=`${pending} task(s) pending — you got this ✅`; }
    else msg="Plan something cute for today 💜";

    setFace(mood);
    $("buddyText").textContent = msg;
    const sb=$("streakBadge"); if(sb){ sb.textContent = `Streak: ${computeStreak()}`; }

  }

  // ====== Settings Theme ======
  function setThemeFromInputs(){
    const t={
      bg: $("cBg").value,
      surface: $("cSurface").value,
      text: $("cText").value,
      muted: $("cMuted").value,
      primary: $("cPrimary").value,
      accent: $("cAccent").value,
      pink: $("cPink").value,
      yellow: $("cYellow").value,
    };
    state.theme=t; save(); applyTheme(t);
    toast("Theme applied 🎨");
  }
  $("applyTheme").addEventListener("click", setThemeFromInputs);
  $("resetTheme").addEventListener("click", ()=>{
    state.theme=null; save();
    location.reload();
  });

  // Prefill theme inputs with current values
  function initThemeInputs(){
    const r=getComputedStyle(document.documentElement);
    $("cBg").value = rgbToHex(r.getPropertyValue("--bg").trim() || "#0b1020");
    $("cSurface").value = rgbToHex(r.getPropertyValue("--surface").trim() || "#101a38");
    $("cText").value = rgbToHex(r.getPropertyValue("--text").trim() || "#e8ecf6");
    $("cMuted").value = rgbToHex(r.getPropertyValue("--muted").trim() || "#a8b1d6");
    $("cPrimary").value = rgbToHex(r.getPropertyValue("--primary").trim() || "#3b82f6");
    $("cAccent").value = rgbToHex(r.getPropertyValue("--accent").trim() || "#a855f7");
    $("cPink").value = rgbToHex(r.getPropertyValue("--pink").trim() || "#f472b6");
    $("cYellow").value = rgbToHex(r.getPropertyValue("--yellow").trim() || "#facc15");
  }
  function rgbToHex(v){
    v=String(v).trim();
    if(v.startsWith("#")) return v;
    const m=v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    if(!m) return "#000000";
    const r=Number(m[1]), g=Number(m[2]), b=Number(m[3]);
    return "#" + [r,g,b].map(x=>x.toString(16).padStart(2,"0")).join("");
  }

  // ====== Export/Import/Reset ======
  $("exportBtn").addEventListener("click", ()=>{
    const blob=new Blob([JSON.stringify(state,null,2)], {type:"application/json"});
    const a=document.createElement("a");
    a.href=URL.createObjectURL(blob);
    a.download=`miniplan_export_${selected}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast("Exported ✅");
  });
  $("importBtn").addEventListener("click", ()=>{
    const inp=document.createElement("input");
    inp.type="file"; inp.accept="application/json";
    inp.onchange=()=>{
      const file=inp.files[0];
      if(!file) return;
      const fr=new FileReader();
      fr.onload=()=>{
        try{
          const obj=JSON.parse(String(fr.result||"{}"));
          // shallow merge
          Object.assign(state, obj);
          save();
          toast("Imported ✅", "Reloading…");
          setTimeout(()=>location.reload(), 400);
        }catch(e){
          toast("Import failed", String(e));
        }
      };
      fr.readAsText(file);
    };
    inp.click();
  });
  $("resetBtn").addEventListener("click", ()=>{
    if(!confirm("Reset all data?")) return;
    localStorage.removeItem(KEY);
    location.reload();
  });

  // ====== Quick Add Modal ======
  const modal=$("modal");
  const editModal=$("editModal");
  let editingRef=null; // {kind, id}

  
function openModal(){
  modal.classList.add("show");
  modal.style.display = "grid";
  $("qaType").focus();
}
function closeModal(){
  modal.classList.remove("show");
  modal.style.display = "none";
}

function openEdit(){ editModal.classList.add("show"); editModal.style.display="grid"; }
function openEditFor(kind, block){
  editingRef = { kind, id: block.id };
  $("ebTitle").value = block.title || "";
  $("ebStart").value = minToTime(block.startMin);
  $("ebEnd").value = minToTime(block.endMin);
  $("ebCat").value = block.catId;
  $("ebDone").value = block.done ? "1":"0";
  $("ebNote").value = block.note || "";
  openEdit();
}
function closeEdit(){ editModal.classList.remove("show"); editModal.style.display="none"; editingRef=null; }

  $("quickAddBtn").addEventListener("click", openModal);
  $("closeModal").addEventListener("click", closeModal);
  modal.addEventListener("click",(e)=>{ if(e.target===modal) closeModal(); });
  $("closeEdit").addEventListener("click", closeEdit);
  editModal.addEventListener("click",(e)=>{ if(e.target===editModal) closeEdit(); });
  document.addEventListener("keydown",(e)=>{ if(!editModal.hidden && editModal.style.display!=="none" && e.key==="Escape") closeEdit(); });

  document.addEventListener("keydown",(e)=>{ if(!modal.hidden && e.key==="Escape") closeModal(); });


  
function qaSync(){
  const t=$("qaType").value;
  const amt=$("qaAmt");
  const start=$("qaStart"), end=$("qaEnd");
  if(t==="plan"||t==="log"){
    start.style.display="block"; end.style.display="block";
    amt.style.display="none";
  }else if(t==="expense"){
    start.style.display="none"; end.style.display="none";
    amt.style.display="block";
  }else{
    start.style.display="none"; end.style.display="none";
    amt.style.display="none";
  }
}
$("qaType").addEventListener("change", qaSync);


  $("qaAdd").addEventListener("click", ()=>{
    const t=$("qaType").value;
    const title=$("qaTitle").value.trim() || "Item";
    const catId=$("qaCat").value || "study";
    if(t==="todo"){
      const d=dayData(selected);
      d.todos.push({text:title, done:false});
      save(); renderTodo(); toast("To‑Do added ✅");
    }else if(t==="reminder"){
      const d=dayData(selected);
      d.reminders.push({text:title, done:false});
      save(); renderRem(); toast("Reminder added 🔔");
    }else if(t==="expense"){
      const amt=Number($("qaAmt").value||0);
      if(!amt){ toast("Amount required"); return; }
      const d=dayData(selected);
      d.expenses.push({title, amount:amt});
      save(); renderExpenses(); toast("Expense added €");
    }else if(t==="plan"||t==="log"){
      const s=timeToMin($("qaStart").value||"09:00");
      const e=timeToMin($("qaEnd").value||"10:00");
      if(s===null||e===null){ toast("Need start/end time"); return; }
      let a=snap(s, step()), b=snap(e, step());
      if(b<=a) b=a+step();
      addBlock(t, title, catId, clamp(a,0,1440-step()), clamp(b,a+step(),1440));
    }
    $("qaTitle").value=""; $("qaAmt").value="";
    closeModal();
    renderDashboard(); renderPlanner(); renderTrackers();
  });

  // Edit Block modal actions
  $("saveBlock").addEventListener("click", ()=>{
    if(!editingRef) return;
    const bd = blocksData(selected);
    const arr = bd[editingRef.kind] || [];
    const blk = arr.find(b=>b.id===editingRef.id);
    if(!blk) return;
    const title = $("ebTitle").value.trim() || "Block";
    const s=timeToMin($("ebStart").value);
    const e=timeToMin($("ebEnd").value);
    if(s===null||e===null){ toast("Invalid time","Use Start/End"); return; }
    let a=snap(s, step()), b=snap(e, step());
    if(b<=a) b=a+step();
    a=clamp(a,0,1440-step()); b=clamp(b,a+step(),1440);
    blk.title=title;
    blk.startMin=a; blk.endMin=b;
    blk.catId=$("ebCat").value;
    blk.done=$("ebDone").value==="1";
    blk.note=$("ebNote").value;
    arr.sort((x,y)=>x.startMin-y.startMin);
    save(); renderPlanner(); updateBuddyAndAchievements();
    closeEdit(); toast("Block saved ✅");
    if(blk.done) addXP(5, "Block done");
  });
  $("deleteBlock").addEventListener("click", ()=>{
    if(!editingRef) return;
    if(!confirm("Delete this block?")) return;
    const bd = blocksData(selected);
    bd[editingRef.kind] = (bd[editingRef.kind]||[]).filter(b=>b.id!==editingRef.id);
    save(); renderPlanner(); updateBuddyAndAchievements();
    closeEdit(); toast("Deleted");
  });

// ====== Init ======
  buildCalHead();
  renderCats();
  initThemeInputs();
  renderTopbar();
  renderDashboard();
  renderPlanner();
  renderTrackers();
  renderGoals();
  renderStats();
  toast("Loaded ✅", MINIPLAN_VERSION);

  // ensure calendar cursor matches selected month
  calCursor = parseISO(selected);
  renderCalendar();



  // ===== moved-in fixes/features (v6.3) =====
;

// ===== WOW_FEATURES_V6 =====

function recalcXP(){
  const total = state.xp?.total || 0;
  let level = 1;
  let need = 100;
  let remaining = total;
  while(remaining >= need){
    remaining -= need;
    level += 1;
    need = Math.floor(need * 1.18);
  }
  state.xp.level = level;
  state.xp.cur = remaining;
  state.xp.next = need;
  const lb=$("levelBadge"), xb=$("xpBadge");
  if(lb) lb.textContent = `Lv ${level}`;
  if(xb) xb.textContent = `XP ${remaining}/${need}`;
}

function addXP(amount, reason=""){
  state.xp ||= { total:0, level:1, cur:0, next:100 };
  state.xp.total = (state.xp.total||0) + amount;
  recalcXP();
  if(amount>0) toast(`+${amount} XP ✨`, reason);
  checkBadges();
  save();
}

const BADGES = [
  { id:"first_block", icon:"🧱", title:"First Block", desc:"Create your first plan/log block.", cond: ()=>{
      const any = Object.values(state.blocks||{}).some(d=>(d.plan?.length||0)+(d.log?.length||0)>0);
      return any;
  }},
  { id:"focus_1", icon:"⏳", title:"First Focus", desc:"Finish your first focus session.", cond: ()=> (state.focus?.sessions?.length||0)>=1 },
  { id:"streak_3", icon:"🔥", title:"Streak 3", desc:"Reach a 3‑day productive streak.", cond: ()=> (typeof computeStreak==="function" ? computeStreak()>=3 : false) },
  { id:"todo_10", icon:"✅", title:"Checklist Hero", desc:"Complete 10 to‑dos total.", cond: ()=>{
      let c=0; for(const d of Object.values(state.days||{})){ for(const t of (d.todos||[])) if(t.done) c++; }
      return c>=10;
  }},
  { id:"level_5", icon:"⭐", title:"Level 5", desc:"Reach level 5.", cond: ()=> (state.xp?.level||1)>=5 },
];

function unlockBadge(id){
  if(state.badges[id]) return false;
  state.badges[id] = { unlockedAt: Date.now() };
  save();
  toast("Badge unlocked 🏆", id);
  // small confetti if available
  if(typeof confetti==="function") try{ confetti(); }catch(e){}
  return true;
}

function checkBadges(){
  for(const b of BADGES){
    if(!state.badges[b.id]){
      try{ if(b.cond()) unlockBadge(b.id); }catch(e){}
    }
  }
  renderBadges();
}

function renderBadges(){
  const grid=$("badgesGrid");
  const bc=$("badgeCount");
  if(!grid) return;
  grid.innerHTML="";
  let unlocked=0;
  for(const b of BADGES){
    const ok = !!state.badges[b.id];
    if(ok) unlocked++;
    const el=document.createElement("div");
    el.className = "badgeCard " + (ok ? "unlocked":"locked");
    el.innerHTML = `<div class="badgeIcon">${b.icon}</div><div><div class="badgeTitle">${b.title}</div><div class="badgeDesc">${b.desc}</div></div>`;
    grid.appendChild(el);
  }
  if(bc) bc.textContent = String(unlocked) + "/" + String(BADGES.length);
}

function formatMMSS(secs){
  const m=Math.floor(secs/60), s=secs%60;
  return `${pad2(m)}:${pad2(s)}`;
}

let focusTick=null;

function setFocusSecs(secs){
  state.focus.secsLeft = Math.max(0, Math.floor(secs));
  const ft=$("focusTimer");
  if(ft) ft.textContent = formatMMSS(state.focus.secsLeft);
}

function stopFocusTick(){
  if(focusTick){ clearInterval(focusTick); focusTick=null; }
  if(state.focus){
    state.focus.running=false;
    state.focus.endAt=null;
  }
}

function startFocusTick(){
  // Robust timer: uses endAt to avoid drift and survives refresh
  stopFocusTick();
  state.focus.running=true;

  // if no endAt, compute it from secsLeft
  if(!state.focus.endAt){
    state.focus.endAt = Date.now() + (state.focus.secsLeft||0)*1000;
  }

  let lastPersist=0;
  focusTick=setInterval(()=>{
    const left = Math.max(0, Math.round((state.focus.endAt - Date.now())/1000));
    setFocusSecs(left);

    // Persist every ~5s while running
    const now=Date.now();
    if(now - lastPersist > 5000){
      lastPersist = now;
      save();
    }

    if(left<=0){
      stopFocusTick();
      // session complete
      const minutes = Number(state.focus.preset || 25);
      state.focus.sessions.push({ date: selected, minutes, ts: Date.now() });
      save();
      toast("Focus complete 🎉", `${minutes} min`);
      addXP(Math.max(10, Math.floor(minutes/2)), "Focus session");
      checkBadges();
      // reset for next run
      setFocusSecs(minutes*60);
    }
  }, 250);
}

function initFocus(){
  state.focus ||= { preset:25, secsLeft:25*60, running:false, sessions:[], endAt:null };

  const preset=$("focusPreset");
  const start=$("focusStart"), pause=$("focusPause"), reset=$("focusReset");
  const ft=$("focusTimer");
  if(!preset || !start || !pause || !reset || !ft) return;

  // Load preset
  const mins = Number(state.focus?.preset || preset.value || 25);
  preset.value = String(mins);
  state.focus.preset = mins;

  // If running from previous session, recompute secsLeft from endAt
  if(state.focus.running && state.focus.endAt){
    const left = Math.max(0, Math.round((state.focus.endAt - Date.now())/1000));
    setFocusSecs(left);
    if(left>0) startFocusTick();
    else { stopFocusTick(); setFocusSecs(mins*60); }
  }else{
    // Normal init
    const left = (typeof state.focus.secsLeft === "number") ? state.focus.secsLeft : mins*60;
    setFocusSecs(left);
  }

  preset.addEventListener("change", ()=>{
    state.focus.preset = Number(preset.value||25);
    stopFocusTick();
    setFocusSecs(state.focus.preset*60);
    save();
  });

  start.addEventListener("click", ()=>{
    if(state.focus.secsLeft<=0) setFocusSecs(state.focus.preset*60);
    state.focus.endAt = Date.now() + state.focus.secsLeft*1000;
    startFocusTick();
    save();
  });

  pause.addEventListener("click", ()=>{
    // freeze left time
    if(state.focus.endAt){
      const left = Math.max(0, Math.round((state.focus.endAt - Date.now())/1000));
      setFocusSecs(left);
    }
    stopFocusTick();
    save();
  });

  reset.addEventListener("click", ()=>{
    stopFocusTick();
    setFocusSecs(state.focus.preset*60);
    save();
  });
}

function initMood(){
  const sel=$("moodSel");
  if(!sel) return;
  sel.value = state.moods?.[selected] || "";
  sel.addEventListener("change", ()=>{
    state.moods[selected] = sel.value;
    save();
    toast("Mood saved", sel.value || "—");
  });
}

function initInspire(){
  const btn = $("inspireBtn");
  if(!btn) return;

  const quotes = [
    "امروز فقط یک کار کوچک را «تمام» کن؛ تمام‌کردن از عالی‌بودن مهم‌تر است.",
    "اگر حال نداری، قانون ۲ دقیقه: فقط ۲ دقیقه شروع کن، ادامه خودش می‌آید.",
    "به جای انگیزه دنبال «سیستم» باش. سیستم‌ها تو را در روزهای بد نجات می‌دهند.",
    "کار سخت را کوچک کن: نسخهٔ اول، بد باشد هم اشکال ندارد—فقط بسازش.",
    "با خودت مهربان باش؛ پیشرفت یعنی تکرارِ قدم‌های ریز.",
    "تمرکز یعنی «نه گفتن» به چیزهای خوب، برای رسیدن به چیزهای مهم.",
    "امروز یک مرز سالم بگذار: یک کار کمتر، یک آرامش بیشتر.",
    "اگر سردرگمی، بنویس: هدف؟ قدم بعدی؟ زمان شروع؟ همین.",
  ];

  function pick(){
    return quotes[Math.floor(Math.random()*quotes.length)];
  }

  btn.addEventListener("click", (ev)=>{
    const q = pick();
    state.days[selected] = state.days[selected] || {};
    state.days[selected].inspire = { text:q, ts: Date.now() };
    save();
    toast("✨ الهام امروز", q);

    // Shift+Click => save into journal quickly
    if(ev.shiftKey){
      const cur = $("noteBox")?.value || "";
      const add = `\n\n✨ الهام امروز\n${q}\n`;
      if($("noteBox")) $("noteBox").value = (cur + add).trim();
      saveNote();
      toast("Saved to Journal","📝");
    }
  });

  // restore last quote (optional)
  const q = state.days?.[selected]?.inspire?.text;
  if(q){
    btn.title = q;
  }
}


const SUITS = [
  { key:"spades", sym:"♠", name:"Spades", theme:"mind, decisions, strategy" },
  { key:"hearts", sym:"♥", name:"Hearts", theme:"love, feelings, connections" },
  { key:"diamonds", sym:"♦", name:"Diamonds", theme:"money, work, value" },
  { key:"clubs", sym:"♣", name:"Clubs", theme:"energy, action, growth" },
];
const RANKS = [
  { r:"A", name:"Ace", msg:"new beginning" },
  { r:"2", name:"Two", msg:"balance & choices" },
  { r:"3", name:"Three", msg:"momentum & teamwork" },
  { r:"4", name:"Four", msg:"stability & structure" },
  { r:"5", name:"Five", msg:"change & challenge" },
  { r:"6", name:"Six", msg:"progress & support" },
  { r:"7", name:"Seven", msg:"reflection & strategy" },
  { r:"8", name:"Eight", msg:"skill & consistency" },
  { r:"9", name:"Nine", msg:"almost there" },
  { r:"10", name:"Ten", msg:"completion & results" },
  { r:"J", name:"Jack", msg:"curiosity & learning" },
  { r:"Q", name:"Queen", msg:"wisdom & care" },
  { r:"K", name:"King", msg:"leadership & mastery" },
];

function buildDeck(){
  const deck=[];
  for(const s of SUITS){
    for(const rk of RANKS){
      deck.push({ suit:s, rank:rk });
    }
  }
  return deck;
}

function meaningFor(card){
  // A longer, "real-feeling" playing-card reading (for fun).
  // Upright/Reversed adds nuance. Use it as inspiration, not prediction.
  const upright = (Math.random() >= 0.18);
  const orient = upright ? "Upright" : "Reversed";

  const suit = {
    spades: { name:"Spades", core:"mind, truth, decisions", love:"clarity & boundaries", work:"strategy & focus", money:"risk management", shadow:"overthinking / harsh words" },
    hearts: { name:"Hearts", core:"feelings, love, connection", love:"warmth & honesty", work:"team harmony", money:"spend with intention", shadow:"mood-led choices" },
    diamonds:{ name:"Diamonds", core:"money, value, results", love:"stability & commitment", work:"rewards & progress", money:"opportunity / savings", shadow:"attachment to outcomes" },
    clubs:   { name:"Clubs", core:"energy, action, growth", love:"momentum & courage", work:"start / ship", money:"income from skills", shadow:"rush / burnout" },
  }[card.suit.key];

  const rank = {
    "A": { name:"Ace", key:"a new beginning", good:"a clean start is available", rev:"fear of starting or scattered energy" },
    "2": { name:"Two", key:"a choice", good:"balance two priorities", rev:"indecision / mixed signals" },
    "3": { name:"Three", key:"momentum", good:"collaboration pays off", rev:"miscommunication / uneven effort" },
    "4": { name:"Four", key:"structure", good:"build a simple plan", rev:"stuck in rigidity" },
    "5": { name:"Five", key:"change", good:"growth through challenge", rev:"resistance to change" },
    "6": { name:"Six", key:"progress", good:"support is around you", rev:"slow results—stay consistent" },
    "7": { name:"Seven", key:"reflection", good:"think before you act", rev:"doubts / hidden info" },
    "8": { name:"Eight", key:"mastery", good:"skill + repetition = wins", rev:"shortcuts backfire" },
    "9": { name:"Nine", key:"almost there", good:"finish the last 10%", rev:"fatigue / impatience" },
    "10":{ name:"Ten", key:"completion", good:"close a chapter and collect results", rev:"unfinished business" },
    "J": { name:"Jack", key:"curiosity", good:"learn, explore, ask", rev:"restlessness / distraction" },
    "Q": { name:"Queen", key:"wisdom", good:"care with discernment", rev:"people-pleasing / suppressed needs" },
    "K": { name:"King", key:"leadership", good:"own the decision", rev:"control issues / stubbornness" },
  }[card.rank.r];

  const headline = `${rank.name} of ${suit.name} — ${orient}`;
  const bigTheme = `Theme: ${suit.core}. Keyword: ${rank.key}.`;

  const overall = upright
    ? `Overall: ${rank.good}. You can move forward if you keep things simple and direct.`
    : `Overall: ${rank.rev}. Slow down, soften the edges, and fix one root issue first.`;

  const love = upright
    ? `Love/Relationships: ${suit.love}. Say the honest thing (kindly). A small sincere message shifts the mood.`
    : `Love/Relationships: Watch for ${suit.shadow}. Don’t assume intentions—ask one clear question and listen.`;

  const career = upright
    ? `Work/Study: ${suit.work}. Pick one priority and protect 45–60 minutes of deep focus.`
    : `Work/Study: You’re close, but friction appears. Remove one distraction, then do the smallest next step.`;

  const money = upright
    ? `Money/Resources: ${suit.money}. A practical decision (budget, saving, pricing) brings relief.`
    : `Money/Resources: Avoid impulse moves. Review numbers, delay big spending, and choose the safer option.`;

  const warning = upright
    ? `Warning: Don’t overcommit. One “no” today protects your best “yes”.`
    : `Warning: ${suit.shadow}. If your mind spirals, switch to action: write a 3-line plan and start.`;

  const action = [
    "Action steps:",
    "1) Choose ONE task you can finish in 10 minutes—start now.",
    "2) Turn off one distraction for 60 minutes (notifications / chat / extra tabs).",
    "3) Tonight, write one sentence: “What did I do better today?”"
  ].join("\n");

  const closer = upright
    ? "Message: Momentum comes from tiny wins. Let today be a small win."
    : "Message: You’re not behind—you’re recalibrating. Fix the base, then move.";

  return [headline, "", bigTheme, overall, "", love, career, money, "", warning, "", action, "", closer].join("\n");
}


function initFortune(){
  const btn=$("drawCardBtn");
  const sh=$("shuffleBtn");
  const saveBtn=$("saveFortuneBtn");
  const back=$("cardBack"), front=$("cardFront");
  if(!btn || !back || !front) return;

  let deck = buildDeck();
  function shuffle(){
    for(let i=deck.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [deck[i],deck[j]]=[deck[j],deck[i]];
    }
    toast("Shuffled ✨","");
  }
  shuffle();

  function draw(){
    if(deck.length===0) deck = buildDeck();
    const card = deck.pop();
    $("cardRank").textContent = card.rank.r;
    $("cardSuit").textContent = card.suit.sym;
    $("cardName").textContent = `${card.rank.name} of ${card.suit.name}`;

    const msg = meaningFor(card);
    $("fortuneText").textContent = msg;

    // flip animation
    back.style.display="none";
    front.style.display="grid";
    front.animate([{transform:"rotateY(90deg) scale(.98)",opacity:.6},{transform:"rotateY(0deg) scale(1)",opacity:1}],{duration:220, easing:"ease-out"});

    // Save last fortune
    state.days[selected] = state.days[selected] || {};
    state.days[selected].lastFortune = { card: `${card.rank.name} of ${card.suit.name}`, msg, ts: Date.now() };
    save();
    addXP(2, "Fortune draw");
  }

  btn.addEventListener("click", draw);
  sh.addEventListener("click", ()=>{ shuffle(); back.style.display="grid"; front.style.display="none"; });
  saveBtn.addEventListener("click", ()=>{
    const f = state.days?.[selected]?.lastFortune;
    if(!f){ toast("Draw a card first",""); return; }
    const cur = $("noteBox").value || "";
    const add = `\n\n🃏 Fortune (${f.card})\n${f.msg}\n`;
    $("noteBox").value = (cur + add).trim();
    saveNote();
    toast("Saved to Journal","📝");
  });

  // restore last fortune display
  const f = state.days?.[selected]?.lastFortune;
  if(f){
    $("fortuneText").textContent = f.msg;
    back.style.display="none";
    front.style.display="grid";
    const parts = f.card.split(" of ");
    $("cardName").textContent = f.card;
    $("cardRank").textContent = parts[0]?.[0] || "A";
  }else{
    back.style.display="grid";
    front.style.display="none";
  }
}

function initAutoPlan(){
  // Adds a small button in Planner header if present
  const plannerHead = document.querySelector('#viewPlanner .cardHead b');
  if(!plannerHead) return;
  if(document.getElementById("autoPlanBtn")) return;
  const btn=document.createElement("button");
  btn.id="autoPlanBtn";
  btn.className="btn sm";
  btn.textContent="Auto-plan tomorrow ✨";
  btn.style.marginLeft="10px";
  plannerHead.parentElement.appendChild(btn);

  btn.addEventListener("click", ()=>{
    // compute averages per category minutes
    const cats = state.categories.map(c=>c.id);
    const totals={}; for(const c of cats) totals[c]=0;
    const days = Object.keys(state.blocks||{}).sort().slice(-7);
    let n=0;
    for(const d of days){
      const bd=state.blocks[d]; if(!bd) continue;
      n++;
      for(const b of (bd.log||[])){
        totals[b.catId]=(totals[b.catId]||0)+Math.max(0,b.endMin-b.startMin);
      }
    }
    if(n===0){ toast("Not enough data","Log some days first"); return; }
    // pick top 3 categories
    const top = Object.entries(totals).sort((a,b)=>b[1]-a[1]).slice(0,3).filter(x=>x[1]>0);
    if(top.length===0){ toast("No logged minutes","Use Log first"); return; }

    const d=parseISO(selected); d.setDate(d.getDate()+1);
    const tomorrow=isoDate(d);
    const bd = blocksData(tomorrow); // creates if missing
    // add 3 suggested plan blocks starting 09:00
    let cur=9*60;
    for(const [catId, mins] of top){
      const m = Math.max(30, Math.min(90, Math.round((mins/n)/15)*15));
      bd.plan.push({ id: uid(), title:"Suggested", catId, startMin:cur, endMin:cur+m, done:false, note:"Auto-plan suggestion" });
      cur += m + 15;
    }
    bd.plan.sort((a,b)=>a.startMin-b.startMin);
    save();
    toast("Tomorrow planned ✨", tomorrow);
  });
}

function saveNote(){
  state.days[selected] = state.days[selected] || {};
  state.days[selected].note = $("noteBox").value || "";
  save();
}




function renderHabits(){
  const list = $("habitsList");
  if(!list) return;
  state.habits ||= [];
  state.habitChecks ||= {}; // date -> { habitId: true }
  const todayMap = state.habitChecks[selected] ||= {};

  list.innerHTML = "";
  if(state.habits.length===0){
    const empty=document.createElement("div");
    empty.className="hint";
    empty.textContent="No habits yet. Add one above ✨";
    list.appendChild(empty);
    return;
  }

  for(const h of state.habits){
    const done = !!todayMap[h.id];
    const row=document.createElement("div");
    row.className="item";
    const streak = computeHabitStreak(h.id);
    const total = computeHabitTotal(h.id);
    row.innerHTML = `
      <div class="left">
        <div class="habitRow">
          <div class="habitLeft">
            <input class="habitChk" type="checkbox" ${done?"checked":""}/>
            <div>
              <div class="habitName">${escapeHtml(h.name)}</div>
              <div class="habitMeta">🔥 Streak: <b>${streak}</b> • ✅ Total: <b>${total}</b></div>
            </div>
          </div>
        </div>
      </div>
      <div class="row">
        <button class="btn small danger">Delete</button>
      </div>
    `;
    row.querySelector("input").addEventListener("change", (ev)=>{
      todayMap[h.id] = ev.target.checked;
      save();
      renderHabits();
      if(ev.target.checked){ addXP(2, "Habit"); toast("Habit done ✅", h.name); }
    });
    row.querySelector("button").addEventListener("click", ()=>{
      if(!confirm("Delete this habit?")) return;
      state.habits = state.habits.filter(x=>x.id!==h.id);
      for(const d of Object.keys(state.habitChecks||{})){
        if(state.habitChecks[d]) delete state.habitChecks[d][h.id];
      }
      save();
      renderHabits();
      toast("Deleted", h.name);
    });
    list.appendChild(row);
  }
}

function computeHabitStreak(habitId){
  state.habitChecks ||= {};
  let streak=0;
  let d=parseISO(selected);
  for(let i=0;i<365;i++){
    const key=isoDate(d);
    const map=state.habitChecks[key];
    if(map && map[habitId]) streak++;
    else break;
    d.setDate(d.getDate()-1);
  }
  return streak;
}

function computeHabitTotal(habitId){
  state.habitChecks ||= {};
  let total=0;
  for(const key of Object.keys(state.habitChecks)){
    if(state.habitChecks[key]?.[habitId]) total++;
  }
  return total;
}

function initHabits(){
  const inp=$("habitName");
  const btn=$("addHabit");
  if(!inp || !btn) return;
  state.habits ||= [];
  state.habitChecks ||= {};

  btn.addEventListener("click", ()=>{
    const name = inp.value.trim();
    if(!name) return;
    state.habits.push({ id: uid(), name, createdAt: Date.now() });
    inp.value="";
    save();
    renderHabits();
    toast("Habit added ✅", name);
  });

  inp.addEventListener("keydown", (e)=>{
    if(e.key==="Enter"){ btn.click(); }
  });

  renderHabits();
}

function initNotificationsUI(){
  state.settings ||= {};
  if(typeof state.settings.notifEnabled !== "boolean") state.settings.notifEnabled = false;

  const chk=$("notifEnabled");
  const req=$("notifRequest");
  const test=$("notifTest");
  if(chk) chk.checked = !!state.settings.notifEnabled;

  chk?.addEventListener("change", ()=>{
    state.settings.notifEnabled = !!chk.checked;
    save();
    if(state.settings.notifEnabled) scheduleTodayReminders();
    else clearReminderTimers?.();
    toast("Notifications", state.settings.notifEnabled ? "On":"Off");
  });

  req?.addEventListener("click", requestNotify);
  test?.addEventListener("click", ()=>{
    if(!("Notification" in window)){ toast("Not supported"); return; }
    if(Notification.permission!=="granted"){ toast("Permission needed","Click Request"); return; }
    try{ new Notification("MiniPlan", { body:"Test notification ✅" }); }catch(e){}
  });
}

function openBreathe(){ const m=$("breatheModal"); if(m) m.style.display="grid"; }
function closeBreathe(){ const m=$("breatheModal"); if(m) m.style.display="none"; stopBreathe(); }

let _breatheTimer=null;
let _breatheEndAt=null;

function stopBreathe(){
  if(_breatheTimer){ clearInterval(_breatheTimer); _breatheTimer=null; }
  _breatheEndAt=null;
  $("breathePhase") && ($("breathePhase").textContent="Ready");
  $("breatheTimer") && ($("breatheTimer").textContent="01:00");
  $("breatheCircle") && ($("breatheCircle").style.transform="scale(.75)");
}

function startBreathe(){
  stopBreathe();
  const totalSecs = 60;
  _breatheEndAt = Date.now() + totalSecs*1000;

  const circle=$("breatheCircle");
  const phase=$("breathePhase");
  const timer=$("breatheTimer");

  const plan = [
    {name:"Inhale", secs:4, scale:1.0},
    {name:"Hold", secs:2, scale:1.05},
    {name:"Exhale", secs:6, scale:.75},
  ];
  const cycleLen = plan.reduce((a,b)=>a+b.secs,0); // 12s

  function setScale(s){
    if(!circle) return;
    circle.animate([{transform:getComputedStyle(circle).transform},{transform:`scale(${s})`}],{duration:260, easing:"ease-out", fill:"forwards"});
    circle.style.transform=`scale(${s})`;
  }

  _breatheTimer=setInterval(()=>{
    const left = Math.max(0, Math.ceil((_breatheEndAt - Date.now())/1000));
    if(timer) timer.textContent = `00:${pad2(left)}`;
    const elapsed = totalSecs - left;
    const within = elapsed % cycleLen;

    let acc=0;
    for(const seg of plan){
      acc += seg.secs;
      if(within < acc){
        if(phase) phase.textContent = seg.name;
        setScale(seg.scale);
        break;
      }
    }

    if(left<=0){
      stopBreathe();
      toast("Breathing done 🌿", "Nice work");
      addXP(3, "Breathing");
    }
  }, 200);
}

function initBreathing(){
  const btn=$("breatheBtn");
  const close=$("breatheClose");
  const start=$("breatheStart");
  const stop=$("breatheStop");
  btn?.addEventListener("click", openBreathe);
  close?.addEventListener("click", closeBreathe);
  start?.addEventListener("click", startBreathe);
  stop?.addEventListener("click", stopBreathe);
  const m=$("breatheModal");
  m?.addEventListener("click", (e)=>{ if(e.target===m) closeBreathe(); });
}


function initHotkeys(){
  document.addEventListener("keydown", (e)=>{
    const t = e.target;
    const isTyping = t && (t.tagName==="INPUT" || t.tagName==="TEXTAREA" || t.isContentEditable);
    if(isTyping) return;

    // Numbers 1..6 -> tabs
    if(e.key>="1" && e.key<="6"){
      const map = ["dashboard","planner","trackers","stats","fortune","settings"];
      const tab = map[Number(e.key)-1];
      const btn = document.querySelector(`.sideBtn[data-tab="${tab}"]`);
      if(btn){ btn.click(); e.preventDefault(); }
      return;
    }

    // Space -> focus timer start/pause
    if(e.key===" "){
      const s = state.focus?.running;
      const start=$("focusStart"), pause=$("focusPause");
      if(s){ pause?.click(); } else { start?.click(); }
      e.preventDefault();
      return;
    }

    // f -> draw fortune
    if(e.key.toLowerCase()==="f"){
      const b=$("drawCardBtn");
      if(b){ b.click(); e.preventDefault(); }
      return;
    }

    // n -> quick add
    if(e.key.toLowerCase()==="n"){
      const b=$("quickAddBtn");
      if(b){ b.click(); e.preventDefault(); }
      return;
    }

    // i -> inspire
    if(e.key.toLowerCase()==="i"){
      const b=$("inspireBtn");
      if(b){ b.click(); e.preventDefault(); }
      return;
    }
  });
}

setTimeout(()=>{ try{ if(typeof initFortune==='function') initFortune(); if(typeof initFocus==='function') initFocus(); if(typeof initMood==='function') initMood(); if(typeof initInspire==='function') initInspire(); if(typeof initHotkeys==='function') initHotkeys(); if(typeof renderBadges==='function') renderBadges(); if(typeof recalcXP==='function') recalcXP(); if(typeof initHabits==='function') initHabits(); if(typeof initNotificationsUI==='function') initNotificationsUI(); if(typeof initBreathing==='function') initBreathing(); if(typeof scheduleTodayReminders==='function') scheduleTodayReminders(); }catch(e){ console.error(e);} }, 50);