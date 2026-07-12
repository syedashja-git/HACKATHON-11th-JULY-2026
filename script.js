/* ============================================
   AssetTag — QR Asset Maintenance System
   Application logic (auth + assets + tickets)
============================================ */

/* =========================================================
   DATA (in-memory). Everything resets on page refresh —
   connect this to a backend/database for production use.
========================================================= */
const state = {
  assets: [],
  tickets: [],
  technicians: ["Imran Khalid","Sara Ahmed","Bilal Hussain"],
  assetSeq: 0,
  ticketSeq: 0
};

const pad = n => String(n).padStart(4,"0");
const newAssetId  = () => "AST-" + pad(++state.assetSeq);
const newTicketId = () => "TKT-" + new Date().getFullYear() + "-" + pad(++state.ticketSeq);
const now = () => new Date().toLocaleString("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});
const esc = s => String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $ = id => document.getElementById(id);

function assetURL(id){
  return location.origin + location.pathname + "?asset=" + id;
}

/* ---------- assets ---------- */
function createAsset(name, cat, loc, silent){
  name = name ?? $("a-name").value.trim();
  cat  = cat  ?? $("a-cat").value;
  loc  = loc  ?? $("a-loc").value.trim();
  if(!name || !loc){ toast("Asset name and location are required"); return; }
  const asset = {
    id: newAssetId(), name, cat, loc,
    created: now(),
    history: [{date: now(), text: "Asset registered & QR code generated"}]
  };
  state.assets.push(asset);
  saveData();
  if(!silent){
    $("a-name").value=""; $("a-loc").value="";
    toast("Asset created — " + asset.id);
  }
  renderAll();
  return asset;
}

function renderAssets(){
  const list = $("assetList");
  list.innerHTML = "";
  $("assetCount").textContent = state.assets.length;
  if(!state.assets.length){
    list.innerHTML = '<div class="empty">No assets yet. Create your first asset on the left.</div>';
  }
  state.assets.forEach(a=>{
    const el = document.createElement("div");
    el.className = "asset-tag";
    el.innerHTML = `
      <div class="strip">${a.id}</div>
      <div class="body">
        <div class="qr" id="qr-${a.id}"></div>
        <div class="meta">
          <div class="name">${esc(a.name)}</div>
          <div class="loc">${esc(a.cat)} · ${esc(a.loc)}</div>
        </div>
      </div>
      <div class="actions">
        <button class="btn ghost" onclick="printLabel('${a.id}')">Print label</button>
        <button class="btn ghost" onclick="viewAsset('${a.id}')">View page</button>
      </div>`;
    list.appendChild(el);
    new QRCode(document.getElementById("qr-"+a.id), {
      text: assetURL(a.id), width: 84, height: 84,
      colorDark:"#1b2430", correctLevel: QRCode.CorrectLevel.M
    });
  });
  // scan dropdown
  const sel = $("scanSelect");
  sel.innerHTML = state.assets.map(a=>`<option value="${a.id}">${a.id} — ${esc(a.name)}</option>`).join("") || "<option value=''>No assets available</option>";
}

function printLabel(id){
  const a = state.assets.find(x=>x.id===id);
  const src = document.querySelector(`#qr-${id} img`)?.src || document.querySelector(`#qr-${id} canvas`)?.toDataURL();
  $("printArea").innerHTML = `
    <div style="border:2px solid #1b2430;border-radius:12px;width:320px;padding:0;overflow:hidden">
      <div style="background:#1b2430;color:#fff;padding:10px 16px;font-family:var(--mono);letter-spacing:1px">${a.id}</div>
      <div style="padding:18px;text-align:center">
        <img src="${src}" style="width:180px;height:180px">
        <div style="font-weight:800;font-size:17px;margin-top:12px">${esc(a.name)}</div>
        <div style="color:#4a5563;font-size:13px;margin-top:4px">${esc(a.loc)}</div>
        <div style="font-size:11px;color:#4a5563;margin-top:10px;border-top:1px dashed #d5dbe2;padding-top:8px">Scan to report an issue</div>
      </div>
    </div>`;
  window.print();
}

/* ---------- public asset page ---------- */
function viewAsset(id){
  switchView("scan");
  $("scanSelect").value = id;
  openPublic();
}

function openPublic(){
  const id = $("scanSelect").value;
  const a = state.assets.find(x=>x.id===id);
  const box = $("publicPage");
  if(!a){ box.innerHTML=""; return; }
  const openTickets = state.tickets.filter(t=>t.assetId===a.id && t.status!=="Resolved").length;
  box.innerHTML = `
    <div class="public-hero">
      <div class="aid">${a.id}</div>
      <h1>${esc(a.name)}</h1>
      <div class="row">
        <span>📍 ${esc(a.loc)}</span>
        <span>🏷 ${esc(a.cat)}</span>
        <span>${openTickets ? "⚠ "+openTickets+" open issue(s)" : "✔ No open issues"}</span>
      </div>
    </div>

    <div class="card" style="margin-top:20px">
      <h2>Report an issue</h2>
      <label for="r-name">Your name</label>
      <input id="r-name" placeholder="e.g. Ahmed Raza">
      <label for="r-contact">Contact (phone / email)</label>
      <input id="r-contact" placeholder="Optional">
      <label for="r-desc">Describe the problem</label>
      <textarea id="r-desc" placeholder="e.g. AC is not cooling, only the fan is running"></textarea>
      <button class="btn" onclick="reportIssue('${a.id}')">Submit issue report</button>
      <div class="notice" id="ticketNotice"></div>
    </div>

    <div class="card" style="margin-top:20px">
      <h2>Maintenance history</h2>
      <ul class="timeline">
        ${a.history.slice().reverse().map(h=>`
          <li><div class="t-date">${h.date}</div><div class="t-text">${esc(h.text)}</div></li>`).join("")}
      </ul>
    </div>`;
}

/* ---------- tickets ---------- */
function reportIssue(assetId){
  const name = $("r-name").value.trim();
  const desc = $("r-desc").value.trim();
  const contact = $("r-contact").value.trim();
  if(!name || !desc){ toast("Your name and a problem description are required"); return; }
  const t = {
    id: newTicketId(), assetId,
    reporter: name, contact, desc,
    status: "Open", tech: null,
    created: now(), resolvedNote: null
  };
  state.tickets.push(t);
  const a = state.assets.find(x=>x.id===assetId);
  a.history.push({date: now(), text: `Issue reported by ${name} — ticket ${t.id}: "${desc}"`});
  saveData();
  const n = $("ticketNotice");
  n.classList.add("show");
  n.innerHTML = `Issue submitted. Track it with your ticket ID:<span class="tid">${t.id}</span>`;
  $("r-name").value=$("r-desc").value=$("r-contact").value="";
  renderAll(); openPublic();
  // re-show notice after re-render
  const n2=$("ticketNotice"); n2.classList.add("show");
  n2.innerHTML=`Issue submitted. Track it with your ticket ID:<span class="tid">${t.id}</span>`;
  toast("Ticket created — " + t.id);
}

function renderAdminTickets(){
  const tb = $("adminTickets");
  tb.innerHTML = "";
  $("adminEmpty").style.display = state.tickets.length ? "none" : "block";
  state.tickets.slice().reverse().forEach(t=>{
    const a = state.assets.find(x=>x.id===t.assetId);
    const tr = document.createElement("tr");
    let techCell;
    if(t.status==="Open"){
      techCell = `<select class="inline" onchange="assignTech('${t.id}',this.value)">
        <option value="">Assign…</option>
        ${state.technicians.map(x=>`<option>${esc(x)}</option>`).join("")}
      </select>`;
    } else {
      techCell = esc(t.tech || "—");
    }
    tr.innerHTML = `
      <td class="mono">${t.id}</td>
      <td><strong>${esc(a.name)}</strong><br><span style="color:var(--ink-soft);font-size:12.5px">${a.id} · ${esc(a.loc)}</span></td>
      <td>${esc(t.desc)}${t.resolvedNote?`<br><span style="color:var(--resolved);font-size:12.5px">✔ ${esc(t.resolvedNote)}</span>`:""}</td>
      <td>${esc(t.reporter)}<br><span style="color:var(--ink-soft);font-size:12.5px">${t.created}</span></td>
      <td><span class="badge ${t.status.replace(" ","-")}">${t.status}</span></td>
      <td>${techCell}</td>`;
    tb.appendChild(tr);
  });
}

function assignTech(ticketId, tech){
  if(!tech) return;
  const t = state.tickets.find(x=>x.id===ticketId);
  t.tech = tech; t.status = "Assigned";
  const a = state.assets.find(x=>x.id===t.assetId);
  a.history.push({date: now(), text:`Ticket ${t.id} assigned to technician ${tech}`});
  saveData();
  toast(t.id + " assigned to " + tech);
  renderAll();
}

/* ---------- technician ---------- */
function renderTechSelect(){
  $("techSelect").innerHTML = state.technicians.map(t=>`<option>${esc(t)}</option>`).join("");
}

function renderTech(){
  const me = $("techSelect").value;
  const mine = state.tickets.filter(t=>t.tech===me && t.status!=="Resolved");
  const wrap = $("techList");
  wrap.innerHTML = "";
  $("techEmpty").style.display = mine.length ? "none" : "block";
  mine.forEach(t=>{
    const a = state.assets.find(x=>x.id===t.assetId);
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <span class="mono">${t.id}</span>
        <span class="badge ${t.status.replace(" ","-")}">${t.status}</span>
      </div>
      <div style="font-weight:700;font-size:16px;margin-top:10px">${esc(a.name)}</div>
      <div style="color:var(--ink-soft);font-size:13px">${a.id} · ${esc(a.loc)}</div>
      <p style="margin-top:10px;font-size:14px"><strong>Issue:</strong> ${esc(t.desc)}</p>
      <p style="font-size:12.5px;color:var(--ink-soft);margin-top:4px">Reported by ${esc(t.reporter)} · ${t.created}</p>
      ${t.status==="Assigned"
        ? `<button class="btn small" style="margin-top:14px" onclick="startWork('${t.id}')">Start work</button>`
        : `<div class="res-note">
             <label for="note-${t.id}">Resolution note</label>
             <textarea id="note-${t.id}" placeholder="e.g. Refilled gas and cleaned the filter — cooling is back to normal"></textarea>
             <button class="btn small" style="margin-top:10px;background:var(--resolved)" onclick="resolve('${t.id}')">Mark resolved</button>
           </div>`}
    `;
    wrap.appendChild(card);
  });
}

function startWork(id){
  const t = state.tickets.find(x=>x.id===id);
  t.status = "In Progress";
  const a = state.assets.find(x=>x.id===t.assetId);
  a.history.push({date: now(), text:`Work started on ticket ${t.id} by ${t.tech}`});
  saveData();
  toast(t.id + " — work started");
  renderAll();
}

function resolve(id){
  const t = state.tickets.find(x=>x.id===id);
  const note = document.getElementById("note-"+id).value.trim();
  if(!note){ toast("A resolution note is required"); return; }
  t.status = "Resolved"; t.resolvedNote = note;
  const a = state.assets.find(x=>x.id===t.assetId);
  a.history.push({date: now(), text:`Ticket ${t.id} resolved by ${t.tech} — ${note}`});
  saveData();
  toast(t.id + " resolved ✔");
  renderAll();
}

/* ---------- shell ---------- */
function switchView(v){
  document.querySelectorAll(".view").forEach(x=>x.classList.remove("active"));
  document.querySelectorAll("nav button").forEach(b=>b.classList.toggle("active", b.dataset.view===v));
  $("view-"+v).classList.add("active");
}
document.querySelectorAll("nav button").forEach(b=>b.onclick=()=>switchView(b.dataset.view));

let toastTimer;
function toast(msg){
  const t = $("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>t.classList.remove("show"), 2600);
}

function renderAll(){
  renderAssets();
  renderAdminTickets();
  renderTech();
}

/* =========================================================
   AUTHENTICATION — Firebase Email/Password
   Project: maintainiq-74aa4 (config applied ✔)

   IMPORTANT: In Firebase Console → Build → Authentication →
   Sign-in method, "Email/Password" must be ENABLED,
   otherwise registration throws an "operation-not-allowed" error.
========================================================= */
const firebaseConfig = {
  apiKey:            "AIzaSyCIdlzB-9cHdUS4uMmP7cHmjxj2zd2SbZE",
  authDomain:        "maintainiq-74aa4.firebaseapp.com",
  projectId:         "maintainiq-74aa4",
  storageBucket:     "maintainiq-74aa4.firebasestorage.app",
  messagingSenderId: "128187135859",
  appId:             "1:128187135859:web:d36737a33a8ed54033f706",
  measurementId:     "G-YGLPB8FDQP"
};

let auth = null, db = null, demoMode = false, currentUID = null;
const demoUsers = {};   // demo mode: { email: {pass, name} }
const demoData  = {};   // demo mode: per-user data for this session

try{
  if(window.firebase && firebaseConfig.apiKey){
    firebase.initializeApp(firebaseConfig);
    auth = firebase.auth();
    db   = firebase.firestore();   // per-user assets/tickets storage
  } else demoMode = true;
}catch(e){ demoMode = true; }

$("modeNote").innerHTML = demoMode
  ? "⚠ Firebase config not set — <strong>demo mode</strong> is active.<br>Registered users last only for this session. Paste your <span class=\"mono\">firebaseConfig</span> in the code to enable real storage."
  : "🔒 Protected By Encrypted Authentication";
if(!demoMode) $("modeNote").classList.add("fb");

/* ---------- tabs ---------- */
function switchAuth(mode){
  const reg = mode === "reg";
  $("authTabs").classList.toggle("reg", reg);
  $("tabLogin").classList.toggle("active", !reg);
  $("tabReg").classList.toggle("active", reg);
  $("panelLogin").hidden = reg;
  $("panelReg").hidden = !reg;
  hideErr("loginError"); hideErr("regError");
  // replay panel entrance animation
  const p = $(reg ? "panelReg" : "panelLogin");
  p.style.animation = "none"; void p.offsetWidth; p.style.animation = "";
}

/* ---------- helpers ---------- */
function showErr(id, msg){
  const e = $(id); e.textContent = msg; e.classList.add("show");
  $("loginCard").classList.remove("shake"); void $("loginCard").offsetWidth;
  $("loginCard").classList.add("shake");
}
function hideErr(id){ $(id).classList.remove("show"); }
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

function fbError(err){
  const map = {
    "auth/email-already-in-use": "This email is already registered — use the Login tab to sign in.",
    "auth/invalid-email":        "The email format is not valid.",
    "auth/weak-password":        "Password must be at least 6 characters long.",
    "auth/user-not-found":       "No account found for this email — please register first.",
    "auth/wrong-password":       "Incorrect password — please try again.",
    "auth/invalid-credential":   "Incorrect email or password — please try again.",
    "auth/too-many-requests":    "Too many attempts — please try again later.",
    "auth/operation-not-allowed":"Enable the Email/Password sign-in method in Firebase Console (Build → Authentication → Sign-in method).",
    "auth/network-request-failed":"Please check your internet connection."
  };
  return map[err.code] || ("Error: " + (err.message || err.code || "unknown"));
}

/* ---------- per-user data (Firestore) ----------
   Each user's assets, tickets and history are stored in
   Firestore at: userData/{uid}. Loaded on login, saved on
   every change. Requires Firestore to be enabled in the
   Firebase Console (Build -> Firestore Database). */
function saveData(){
  const payload = {
    assets: state.assets, tickets: state.tickets,
    assetSeq: state.assetSeq, ticketSeq: state.ticketSeq
  };
  if(!currentUID) return;
  if(db){
    db.collection("userData").doc(currentUID).set(payload)
      .catch(e=>{ console.error("Save failed:", e); toast("Could not save data — check Firestore setup"); });
  }else{
    demoData[currentUID] = JSON.parse(JSON.stringify(payload));
  }
}

async function loadUserData(uid){
  currentUID = uid;
  let d = null;
  if(db){
    try{
      const doc = await db.collection("userData").doc(uid).get();
      if(doc.exists) d = doc.data();
    }catch(e){
      console.error("Load failed:", e);
      toast("Could not load data — check Firestore setup");
    }
  }else{
    d = demoData[uid] || null;
  }
  state.assets    = d?.assets    || [];
  state.tickets   = d?.tickets   || [];
  state.assetSeq  = d?.assetSeq  || 0;
  state.ticketSeq = d?.ticketSeq || 0;
  renderAll();
}

function enterApp(displayName, email, uid){
  const name = displayName || email.split("@")[0];
  $("uName").textContent = name;
  $("uName").title = email;
  $("uAvatar").textContent = name[0].toUpperCase();
  loadUserData(uid);                        // fetch this user's own assets/tickets
  const screen = $("loginScreen");
  screen.classList.add("success");          // card exits, animated ✓ draws
  setTimeout(()=>{
    document.body.classList.remove("locked");
    document.body.classList.add("entering");
    screen.classList.add("hidden");
    setTimeout(()=>document.body.classList.remove("entering"), 700);
  }, 1100);
}

/* ---------- REGISTER ---------- */
async function doRegister(){
  hideErr("regError");
  const name  = $("r2-name").value.trim();
  const email = $("r2-email").value.trim().toLowerCase();
  const pass  = $("r2-pass").value;
  const pass2 = $("r2-pass2").value;

  if(!name)                 return showErr("regError","Please enter your name.");
  if(!validEmail(email))    return showErr("regError","Please enter a valid email address.");
  if(pass.length < 6)       return showErr("regError","Password must be at least 6 characters long.");
  if(pass !== pass2)        return showErr("regError","The two passwords do not match.");

  const btn = $("regBtn"); btn.classList.add("loading");
  try{
    if(demoMode){
      await new Promise(r=>setTimeout(r,800));
      if(demoUsers[email]) throw {code:"auth/email-already-in-use"};
      demoUsers[email] = {pass, name};
      enterApp(name, email, "demo:" + email);
    }else{
      const cred = await auth.createUserWithEmailAndPassword(email, pass);
      await cred.user.updateProfile({displayName: name});
      enterApp(name, email, cred.user.uid);
    }
  }catch(err){
    btn.classList.remove("loading");
    showErr("regError", fbError(err));
  }
}

/* ---------- SIGN IN ---------- */
async function doLogin(){
  hideErr("loginError");
  const email = $("l-email").value.trim().toLowerCase();
  const pass  = $("l-pass").value;

  if(!validEmail(email)) return showErr("loginError","Please enter a valid email address.");
  if(!pass)              return showErr("loginError","Please enter your password.");

  const btn = $("loginBtn"); btn.classList.add("loading");
  try{
    if(demoMode){
      await new Promise(r=>setTimeout(r,800));
      const u = demoUsers[email];
      if(!u)              throw {code:"auth/user-not-found"};
      if(u.pass !== pass) throw {code:"auth/wrong-password"};
      enterApp(u.name, email, "demo:" + email);
    }else{
      const cred = await auth.signInWithEmailAndPassword(email, pass);
      enterApp(cred.user.displayName, email, cred.user.uid);
    }
  }catch(err){
    btn.classList.remove("loading");
    $("l-pass").value = ""; $("l-pass").focus();
    showErr("loginError", fbError(err));
  }
}

/* Submit with the Enter key */
["l-email","l-pass"].forEach(id=> $(id).addEventListener("keydown", e=>{ if(e.key==="Enter") doLogin(); }));
["r2-name","r2-email","r2-pass","r2-pass2"].forEach(id=> $(id).addEventListener("keydown", e=>{ if(e.key==="Enter") doRegister(); }));

/* ---------- session persist (Firebase) ----------
   If the user is already logged in, they won't be
   asked to sign in again after a page refresh. */
if(auth){
  let firstCheck = true;
  auth.onAuthStateChanged(user=>{
    if(user && firstCheck && document.body.classList.contains("locked")){
      // skip animations on auto-restore
      $("uName").textContent = user.displayName || user.email.split("@")[0];
      $("uName").title = user.email;
      $("uAvatar").textContent = (user.displayName || user.email)[0].toUpperCase();
      $("loginScreen").classList.add("hidden");
      document.body.classList.remove("locked");
      loadUserData(user.uid);
    }
    firstCheck = false;
  });
}

function logout(){
  if(auth) auth.signOut();
  currentUID = null;
  state.assets = []; state.tickets = [];
  state.assetSeq = 0; state.ticketSeq = 0;
  renderAll();
  const screen = $("loginScreen");
  screen.classList.remove("success","hidden");
  $("loginBtn").classList.remove("loading");
  $("regBtn").classList.remove("loading");
  ["l-email","l-pass","r2-name","r2-email","r2-pass","r2-pass2"].forEach(id=>$(id).value="");
  hideErr("loginError"); hideErr("regError");
  switchAuth("login");
  document.body.classList.add("locked");
  switchView("admin");
}

/* ---------- init ---------- */
renderTechSelect();
renderAll();   // starts empty — every user creates and sees only their own assets

// deep link: QR encodes ?asset=AST-XXXX — open public page directly
const param = new URLSearchParams(location.search).get("asset");
if(param && state.assets.some(a=>a.id===param)){
  switchView("scan");
  $("scanSelect").value = param;
  openPublic();
}