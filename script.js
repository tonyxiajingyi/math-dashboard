// Data model
const LS_KEY = "grade3_math_dashboard_v1";

const state = {
  scores: [],        // {id, date, title, total, score, topics[]}
  errors: [],        // {id, source, topic, reason, fix, done:boolean}
  practice: []       // {id, text, done:boolean}
};

// Load
function load() {
  const raw = localStorage.getItem(LS_KEY);
  if (raw) {
    const data = JSON.parse(raw);
    ["scores","errors","practice"].forEach(k => {
      if (Array.isArray(data[k])) state[k] = data[k];
    });
  }
}
function save() {
  localStorage.setItem(LS_KEY, JSON.stringify(state));
}

// Utils
const uid = () => Math.random().toString(36).slice(2,9);
const fmtPct = n => Number.isFinite(n) ? (n*100).toFixed(1)+"%" : "—";
const clamp = (n,min,max)=>Math.max(min,Math.min(max,n));

// Render KPI
function renderKPI() {
  const avg = state.scores.length
    ? state.scores.reduce((s,x)=>s + (x.score/x.total),0) / state.scores.length
    : NaN;
  document.getElementById("avgScore").textContent = Number.isFinite(avg) ? (avg*100).toFixed(1) : "—";

  const last = state.scores[state.scores.length-1];
  document.getElementById("lastScore").textContent = last ? `${last.score}/${last.total}` : "—";

  // error rate = wrong questions / (wrong + corrected as right?) -> here use wrong / total errors
  const totalErrors = state.errors.length;
  const unresolved = state.errors.filter(e=>!e.done).length;
  const errorRate = totalErrors ? (unresolved/totalErrors) : NaN;
  document.getElementById("errorRate").textContent = fmtPct(errorRate);

  const practiceProgress = state.practice.length
    ? (state.practice.filter(p=>p.done).length / state.practice.length)
    : NaN;
  document.getElementById("practiceProgress").textContent = fmtPct(practiceProgress);
}

// Render Trend Chart (no external libs)
function renderTrend() {
  const canvas = document.getElementById("trendChart");
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0,0,canvas.width,canvas.height);

  const items = state.scores.slice(-10);
  if (items.length === 0) {
    ctx.fillStyle = "#6b7280";
    ctx.fillText("暂无数据", 20, 30);
    return;
  }

  const pad = 40;
  const W = canvas.width, H = canvas.height;

  // axes
  ctx.strokeStyle = "#e5e7eb";
  ctx.beginPath();
  ctx.moveTo(pad, pad);
  ctx.lineTo(pad, H-pad);
  ctx.lineTo(W-pad, H-pad);
  ctx.stroke();

  // y scale 0-100
  ctx.fillStyle = "#6b7280";
  for (let y=0; y<=100; y+=20) {
    const py = H-pad - (y/100)*(H-2*pad);
    ctx.fillText(y, 8, py+4);
    ctx.strokeStyle = "#f1f5f9";
    ctx.beginPath();
    ctx.moveTo(pad, py);
    ctx.lineTo(W-pad, py);
    ctx.stroke();
  }

  // points
  const stepX = (W-2*pad)/Math.max(1,items.length-1);
  ctx.strokeStyle = "#2563eb";
  ctx.fillStyle = "#2563eb";
  ctx.beginPath();
  items.forEach((x,i)=>{
    const pct = clamp((x.score/x.total)*100, 0, 100);
    const px = pad + i*stepX;
    const py = H-pad - (pct/100)*(H-2*pad);
    if (i===0) ctx.moveTo(px,py); else ctx.lineTo(px,py);
  });
  ctx.stroke();
  items.forEach((x,i)=>{
    const pct = clamp((x.score/x.total)*100, 0, 100);
    const px = pad + i*stepX;
    const py = H-pad - (pct/100)*(H-2*pad);
    ctx.beginPath(); ctx.arc(px,py,3,0,Math.PI*2); ctx.fill();
  });

  // x labels
  ctx.fillStyle = "#6b7280";
  items.forEach((x,i)=>{
    const px = pad + i*stepX;
    ctx.fillText((x.date||"").slice(5), px-14, H-pad+16);
  });
}

// Mastery by topic
function computeMastery() {
  // Merge topics from scores (presence) and from errors (wrong)
  const map = new Map(); // topic => {appear, right, wrong}
  // From scores: treat listed topics as appear; estimate right by score ratio evenly
  state.scores.forEach(s=>{
    const topics = (s.topics||[]);
    if (topics.length === 0) return;
    const rightRatio = clamp(s.score/s.total, 0, 1);
    topics.forEach(t=>{
      const k = t.trim();
      if (!k) return;
      const o = map.get(k) || {appear:0,right:0,wrong:0};
      o.appear += 1;
      o.right += rightRatio;       // heuristic
      o.wrong += (1-rightRatio);   // heuristic
      map.set(k,o);
    });
  });
  // From errors: count wrong explicitly
  state.errors.forEach(e=>{
    const k = e.topic.trim();
    const o = map.get(k) || {appear:0,right:0,wrong:0};
    o.wrong += 1;
    // mark appear
    o.appear += 1;
    map.set(k,o);
  });

  // To array
  const arr = Array.from(map.entries()).map(([topic, v])=>{
    const total = v.right + v.wrong;
    const mastery = total>0 ? v.right/total : 0;
    return { topic, mastery, appear: v.appear, wrong: v.wrong };
  });

  // Sort by mastery asc
  arr.sort((a,b)=>a.mastery-b.mastery);
  return arr;
}

function renderMastery() {
  const container = document.getElementById("masteryList");
  container.innerHTML = "";
  const arr = computeMastery();
  if (arr.length===0) {
    container.innerHTML = `<p class="note">尚未录入知识点或错题数据。</p>`;
    document.getElementById("topWeakAreas").innerHTML = "";
    return;
  }
  arr.forEach(item=>{
    const pct = Math.round(item.mastery*100);
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>${item.topic}</strong>
        <span style="color:${pct<60?'#ef4444':pct<80?'#f59e0b':'#16a34a'}">${pct}%</span>
      </div>
      <div class="progress"><span style="width:${pct}%"></span></div>
      <div class="note">出现次数：${item.appear}，错题数：${item.wrong}</div>
    `;
    container.appendChild(card);
  });

  const top3 = arr.slice(0,3);
  const list = document.getElementById("topWeakAreas");
  list.innerHTML = top3.map(x=>`<li><strong>${x.topic}</strong>（掌握度 ${Math.round(x.mastery*100)}%）</li>`).join("");
}

// Score table
function renderScores() {
  const tbody = document.querySelector("#scoreTable tbody");
  tbody.innerHTML = "";
  state.scores.forEach(s=>{
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${s.date||""}</td>
      <td>${s.title}</td>
      <td>${s.score}/${s.total}</td>
      <td>${(s.topics||[]).join("，")}</td>
      <td><button data-id="${s.id}" class="del-score">删除</button></td>
    `;
    tbody.appendChild(tr);
  });
}

// Error table
function renderErrors() {
  const tbody = document.querySelector("#errorTable tbody");
  tbody.innerHTML = "";
  const topicFilter = document.getElementById("filterTopic").value.trim();
  const doneFilter = document.getElementById("filterDone").value;

  state.errors
    .filter(e=>!topicFilter || e.topic.includes(topicFilter))
    .filter(e=>!doneFilter || String(e.done)===doneFilter)
    .forEach(e=>{
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${e.source}</td>
        <td>${e.topic}</td>
        <td>${e.reason}</td>
        <td>${e.fix}</td>
        <td>
          <label style="display:flex;align-items:center;gap:6px;">
            <input type="checkbox" ${e.done?'checked':''} data-id="${e.id}" class="toggle-done"/>
            ${e.done?'已完成':'未完成'}
          </label>
        </td>
        <td>
          <button data-id="${e.id}" class="del-error">删除</button>
        </td>
      `;
      tbody.appendChild(tr);
    });
}

// Practice plan
function renderPractice() {
  const ul = document.getElementById("practiceList");
  ul.innerHTML = "";
  state.practice.forEach(p=>{
    const li = document.createElement("li");
    li.innerHTML = `
      <input type="checkbox" class="practice-check" data-id="${p.id}" ${p.done?'checked':''}/>
      <input type="text" class="practice-text" data-id="${p.id}" value="${p.text}" style="flex:1; padding:6px; border:1px solid #e5e7eb; border-radius:8px;"/>
      <button class="del-practice" data-id="${p.id}">删除</button>
    `;
    ul.appendChild(li);
  });
}

// Form handlers
function initForms() {
  // Score form
  document.getElementById("scoreForm").addEventListener("submit", e=>{
    e.preventDefault();
    const f = e.target;
    const date = f.date.value;
    const title = f.title.value.trim();
    const total = Number(f.total.value);
    const score = Number(f.score.value);
    const topics = (f.topics.value||"").split(",").map(x=>x.trim()).filter(Boolean);

    if (!title || !Number.isFinite(total) || !Number.isFinite(score)) return;
    state.scores.push({ id: uid(), date, title, total, score, topics });
    save();
    f.reset();
    renderAll();
  });

  // Delete score
  document.getElementById("scoreTable").addEventListener("click", e=>{
    if (e.target.classList.contains("del-score")) {
      const id = e.target.dataset.id;
      state.scores = state.scores.filter(x=>x.id!==id);
      save(); renderAll();
    }
  });

  // Error form
  document.getElementById("errorForm").addEventListener("submit", e=>{
    e.preventDefault();
    const f = e.target;
    const source = f.source.value.trim();
    const topic = f.topic.value.trim();
    const reason = f.reason.value.trim();
    const fix = f.fix.value.trim();
    const done = f.done.value === "true";
    if (!source || !topic || !reason || !fix) return;
    state.errors.push({ id: uid(), source, topic, reason, fix, done });
    save();
    f.reset();
    renderAll();
  });

  // Error table actions
  document.getElementById("errorTable").addEventListener("click", e=>{
    if (e.target.classList.contains("del-error")) {
      const id = e.target.dataset.id;
      state.errors = state.errors.filter(x=>x.id!==id);
      save(); renderAll();
    }
  });
  document.getElementById("errorTable").addEventListener("change", e=>{
    if (e.target.classList.contains("toggle-done")) {
      const id = e.target.dataset.id;
      const item = state.errors.find(x=>x.id===id);
      if (item) { item.done = e.target.checked; save(); renderAll(); }
    }
  });
  document.getElementById("filterTopic").addEventListener("input", renderErrors);
  document.getElementById("filterDone").addEventListener("change", renderErrors);

  // Practice plan
  document.getElementById("generatePlan").addEventListener("click", ()=>{
    const weak = computeMastery().slice(0,3).map(x=>x.topic);
    const topics = weak.length ? weak : ["口算","乘法口诀","单位换算"];
    // create 10 items
    state.practice = Array.from({length:10}).map((_,i)=>({
      id: uid(),
      text: `针对【${topics[i%topics.length]}】练习题：请录入题号/链接/题型`,
      done: false
    }));
    save(); renderAll();
  });
  document.getElementById("clearPlan").addEventListener("click", ()=>{
    state.practice = []; save(); renderPractice(); renderKPI();
  });
  document.getElementById("practiceList").addEventListener("click", e=>{
    if (e.target.classList.contains("del-practice")) {
      const id = e.target.dataset.id;
      state.practice = state.practice.filter(x=>x.id!==id);
      save(); renderAll();
    }
  });
  document.getElementById("practiceList").addEventListener("change", e=>{
    if (e.target.classList.contains("practice-check")) {
      const id = e.target.dataset.id;
      const item = state.practice.find(x=>x.id===id);
      if (item) { item.done = e.target.checked; save(); renderKPI(); }
    }
  });
  document.getElementById("practiceList").addEventListener("input", e=>{
    if (e.target.classList.contains("practice-text")) {
      const id = e.target.dataset.id;
      const item = state.practice.find(x=>x.id===id);
      if (item) { item.text = e.target.value; save(); }
    }
  });

  // Data management
  document.getElementById("exportData").addEventListener("click", ()=>{
    const blob = new Blob([JSON.stringify(state,null,2)], {type: "application/json"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "grade3_math_dashboard.json"; a.click();
    URL.revokeObjectURL(url);
  });
  document.getElementById("importData").addEventListener("click", ()=>{
    const fileInput = document.getElementById("importFile");
    const file = fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ()=>{
      try {
        const data = JSON.parse(reader.result);
        state.scores = Array.isArray(data.scores) ? data.scores : [];
        state.errors = Array.isArray(data.errors) ? data.errors : [];
        state.practice = Array.isArray(data.practice) ? data.practice : [];
        save(); renderAll();
      } catch (err) {
        alert("导入失败：JSON格式不正确");
      }
    };
    reader.readAsText(file);
  });
  document.getElementById("resetData").addEventListener("click", ()=>{
    if (confirm("确定要重置所有数据吗？该操作不可恢复。")) {
      state.scores = []; state.errors = []; state.practice = [];
      save(); renderAll();
    }
  });
}

function renderAll() {
  renderKPI();
  renderTrend();
  renderMastery();
  renderScores();
  renderErrors();
  renderPractice();
}

// Init
load();
initForms();
renderAll();
