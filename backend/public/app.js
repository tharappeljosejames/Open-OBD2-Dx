import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, setDoc, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);

const SAMPLE_READINGS = [
  { key: "BMS:340E", name: "Battery System Mode", eq: "A", val: 10, hex: "0A" },
  { key: "BMS:3414", name: "BMS Insulation Enable/Disable Command", eq: "GetBit(A,2)", val: 0, hex: "01" },
  { key: "BMS:347C", name: "Max Safe Driving Current", eq: "(A*256+B)/10", val: 97, hex: "03CA" },
  { key: "BMS:3492", name: "BMS 12V Supply Voltage", eq: "(A*256+B)/1000", val: 13.2, hex: "3390" },
  { key: "BMS:3527", name: "Crash Cut-Off Signal", eq: "A", val: 1, hex: "01" },
  { key: "BMS:353E", name: "Lifetime Energy Charged", eq: "A*16777216+B*65536+C*256+D", val: 20386, hex: "00004FA2" },
  { key: "BMS:353F", name: "Lifetime Energy Used", eq: "A*16777216+B*65536+C*256+D", val: 30463, hex: "000076FF" },
  { key: "BMS:3567", name: "Mapped Ah Accumulation Value", eq: "A*16777216+B*65536+C*256+D", val: 80691, hex: "00013B33" },
  { key: "VECU:3422", name: "HV Battery State of Health", eq: "A-6.5", val: 93.5, hex: "64" },
  { key: "VECU:342B", name: "A/C Compressor HV DC Bus Voltage", eq: "A*2", val: 352, hex: "B0" },
  { key: "VECU:3470", name: "DC Fast-Charge +ve Pin Heat", eq: "A-40", val: 50, hex: "5A" },
  { key: "VECU:3471", name: "DC Fast-Charge -ve Pin Heat", eq: "A-40", val: 50, hex: "5A" },
  { key: "VECU:3489", name: "Crash Detect Status", eq: "A", val: 0, hex: "00" },
  { key: "VECU:34AD", name: "HV Battery Busbar voltage", eq: "A", val: 78, hex: "4E" },
  { key: "VECU:34FD", name: "Brake Pedal sensor 2 value from ESP", eq: "(A*256+B)*0.01", val: 482.02, hex: "BC4A" },
  { key: "VECU:34FF", name: "Brake Pedal sensor 1 value from ESP", eq: "(A*256+B)*0.01", val: 499.11, hex: "C2F7" },
  { key: "VECU:3563", name: "BMS Crash Signal", eq: "A", val: 0, hex: "00" },
  { key: "VECU:7002", name: "Control Module Input Power B", eq: "A", val: 1, hex: "01" },
  { key: "MCU:0506", name: "Max Allowed Motor Torque", eq: "(A*256+B)-510", val: 214, hex: "02D4" },
  { key: "MCU:0507", name: "E-Drive Max Regenerative Brake Torque Limit", eq: "(A*256+B)-510", val: -215, hex: "0127" },
  { key: "MCU:0508", name: "E drive maximum speed limit feedback", eq: "(A*256+B)-17000", val: 14000, hex: "7918" },
  { key: "MCU:0509", name: "E-Drive Min Speed Limit (Reverse)", eq: "(A*256+B)-17000", val: -14000, hex: "0BB8" },
  { key: "MCU:0510", name: "Electric Motor Spin Speed", eq: "(A*256+B)-17000", val: -1, hex: "4267" },
  { key: "MCU:0511", name: "Live Motor Torque", eq: "(A*256+B)-510", val: -2, hex: "01FC" },
  { key: "MCU:0512", name: "Inverter HV Current", eq: "(A*256+B)*0.5-510", val: 0, hex: "03FC" },
  { key: "MCU:0515", name: "Current temperature of electric machine", eq: "A-40", val: 35, hex: "4B" }
];

let auth = null;
let db = null;
let currentUser = null;
let onlineEnabled = false;
let lastPatchJson = "";
let unsubReports = null;
let unsubPatches = null;
let isDev = false;

function showAlert(msg) {
  const el = $("alertBox");
  if (!el) return;
  if (!msg) { el.style.display = "none"; el.textContent = ""; return; }
  el.textContent = msg;
  el.style.display = "block";
}

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function handleFirestoreError(error, operationType, path) {
  const u = auth?.currentUser;
  const info = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid || null,
      email: u?.email || null,
      emailVerified: u?.emailVerified || false,
      isAnonymous: u?.isAnonymous || false,
      providerInfo: (u?.providerData || []).map((p) => ({ providerId: p.providerId, email: p.email }))
    }
  };
  console.error("Firestore Error:", JSON.stringify(info));
  showAlert(`Access error (${operationType} ${path}): ${info.error}`);
}

function setOnlineToggleUi(on) {
  onlineEnabled = !!on;
  const btn = $("btnOnlineToggle");
  btn.textContent = onlineEnabled ? "Online: ON" : "Online: OFF";
  btn.className = "pill " + (onlineEnabled ? "ok" : "");
}

async function getIdTokenOrThrow() {
  if (!auth?.currentUser) {
    throw new Error("Please sign in with Google first.");
  }
  return auth.currentUser.getIdToken();
}

async function ensureSignedIn() {
  if (auth?.currentUser) return auth.currentUser;
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === "127.0.0.1") {
    standaloneUrl.hostname = "localhost";
    window.location.replace(standaloneUrl.toString());
    return null;
  }
  try {
    const res = await signInWithPopup(auth, new GoogleAuthProvider());
    $("popupFallback").style.display = "none";
    showAlert("");
    return res.user;
  } catch (err) {
    const code = err?.code || "";
    if (["auth/popup-blocked", "auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/unauthorized-domain"].includes(code) || window.self !== window.top) {
      $("standaloneLink").href = standaloneUrl.toString();
      $("popupFallback").style.display = "block";
    }
    showAlert(`Sign-in did not complete: ${err.message}`);
    throw err;
  }
}

async function loadModels() {
  const resp = await fetch("/api/models");
  const data = await resp.json();
  const sel = $("modelSel");
  sel.innerHTML = (data.models || []).map((m) => (
    `<option value="${esc(m.id)}">${esc(m.name)} (${m.capKwh} kWh · ${m.packVNom} V)</option>`
  )).join("");
}

async function checkUpdates() {
  $("updateVerPill").textContent = "Checking...";
  try {
    const resp = await fetch("/api/updates/latest");
    const rel = await resp.json();
    $("updateVerPill").textContent = `Latest v${rel.version}`;
    $("updateVerPill").className = "pill ok";
    $("apkDownloadLink").href = rel.apkUrl;
    $("updateBody").innerHTML = `
      <div><strong>Tag:</strong> ${esc(rel.tag)} · <strong>SHA-256:</strong> <code>${esc((rel.sha256 || "").slice(0, 16))}…</code></div>
      <div style="margin-top:4px;">${esc(rel.releaseNotes || "")}</div>
      <div style="margin-top:4px;font-size:11px;">Android installs require manual user confirmation after downloading the signed APK.</div>
    `;
  } catch (err) {
    $("updateVerPill").textContent = "Offline";
    $("updateVerPill").className = "pill warn";
    $("updateBody").textContent = "Could not reach release feed right now.";
  }
}

let latestReports = [];
let latestPatchesByReport = new Map();

function renderCombinedReports() {
  const box = $("myReportsBody");
  if (!latestReports.length) {
    box.innerHTML = `<div class="muted">No saved diagnostic reports yet. Run a live audit above to store and review results.</div>`;
    return;
  }
  box.innerHTML = latestReports.map((r) => {
    const p = latestPatchesByReport.get(r.id);
    return `
      <div class="issue ${r.triageStatus === "escalated" ? "warn" : ""}">
        <div class="row" style="justify-content:space-between;">
          <strong>${esc(r.modelId)} · ${esc(r.capKwh)} kWh</strong>
          <span class="pill info">${esc(r.triageStatus)}</span>
        </div>
        <div style="margin-top:4px;">${esc(r.summary)}</div>
        ${p ? `<div class="muted" style="margin-top:4px;">Patch: ${esc(p.source)} · ${esc(p.overrideCount)} safe override(s)</div>` : ""}
        ${r.developerNote ? `<div class="muted" style="margin-top:4px;">Developer note: ${esc(r.developerNote)}</div>` : ""}
        <div class="muted" style="margin-top:4px;">${esc(r.createdAt || "")}</div>
      </div>
    `;
  }).join("");
}

function subscribeMyReports(user) {
  if (unsubReports) { unsubReports(); unsubReports = null; }
  if (unsubPatches) { unsubPatches(); unsubPatches = null; }
  if (!user || !db) return;
  const rq = query(collection(db, "diagnosticReports"), where("ownerId", "==", user.uid));
  unsubReports = onSnapshot(rq, (snap) => {
    latestReports = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    renderCombinedReports();
  }, (err) => handleFirestoreError(err, "list", "diagnosticReports"));

  const pq = query(collection(db, "aiPatchHistory"), where("ownerId", "==", user.uid));
  unsubPatches = onSnapshot(pq, (snap) => {
    latestPatchesByReport = new Map();
    snap.docs.forEach((d) => {
      const data = d.data();
      if (data?.reportId) latestPatchesByReport.set(data.reportId, { id: d.id, ...data });
    });
    renderCombinedReports();
  }, (err) => handleFirestoreError(err, "list", "aiPatchHistory"));
}

async function loadUserSettings(user) {
  if (!user || !db) return;
  const ref = doc(db, "userSettings", user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const s = snap.data();
      if (s?.modelId) $("modelSel").value = s.modelId;
      if (typeof s?.onlineSyncEnabled === "boolean") setOnlineToggleUi(s.onlineSyncEnabled);
    }
  } catch (err) {
    handleFirestoreError(err, "get", `userSettings/${user.uid}`);
  }
}

async function saveUserSettings() {
  if (!auth?.currentUser || !db) return;
  const uid = auth.currentUser.uid;
  const ref = doc(db, "userSettings", uid);
  try {
    await setDoc(ref, {
      uid,
      modelId: $("modelSel").value || "punch_ev_lr",
      onlineSyncEnabled: !!onlineEnabled,
      autoCheckUpdates: true,
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    handleFirestoreError(err, "write", `userSettings/${uid}`);
  }
}

async function refreshDevInbox() {
  if (!isDev) return;
  try {
    const token = await getIdTokenOrThrow();
    const resp = await fetch("/api/developer/reports", {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await resp.json();
    const box = $("devReportsBody");
    const rows = data.reports || [];
    if (!rows.length) {
      box.textContent = "No escalated reports right now.";
      return;
    }
    box.innerHTML = rows.map((r) => `
      <div class="issue warn">
        <div class="row" style="justify-content:space-between;">
          <strong>${esc(r.modelId)} (${esc(r.capKwh)} kWh) · ${esc(r.id.slice(0, 8))}</strong>
          <span class="pill warn">${esc(r.triageStatus)}</span>
        </div>
        <div style="margin-top:4px;">${esc(r.summary)}</div>
        <div class="row" style="margin-top:8px;">
          <input data-dev-note="${esc(r.id)}" value="${esc(r.developerNote || "")}" placeholder="Triage note" style="flex:1;min-width:160px;" />
          <button type="button" data-dev-save="${esc(r.id)}" data-dev-status="triaged">Mark Triaged</button>
          <button type="button" class="ok" data-dev-save="${esc(r.id)}" data-dev-status="fixed">Mark Fixed</button>
        </div>
      </div>
    `).join("");
    box.querySelectorAll("[data-dev-save]").forEach((btn) => btn.addEventListener("click", async () => {
      const id = btn.dataset.devSave;
      const status = btn.dataset.devStatus;
      const note = box.querySelector(`[data-dev-note="${id}"]`)?.value || "";
      const tok = await getIdTokenOrThrow();
      const up = await fetch(`/api/developer/reports/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
        body: JSON.stringify({ triageStatus: status, developerNote: note })
      });
      if (up.ok) refreshDevInbox();
      else showAlert("Failed to update triage status.");
    }));
  } catch (err) {
    showAlert(err.message);
  }
}

async function runLiveAudit() {
  showAlert("");
  try {
    await ensureSignedIn();
    setOnlineToggleUi(true);
    let parsed;
    try {
      parsed = JSON.parse($("readingsIn").value || "[]");
    } catch (_) {
      throw new Error("Readings JSON is invalid.");
    }
    const readings = Array.isArray(parsed)
      ? parsed
      : (parsed?.context?.watchlistReadings || parsed?.readings || []);
    if (!Array.isArray(readings) || !readings.length) {
      throw new Error("Provide a JSON array of sensor readings (or click Load Punch.ev LR Sample).");
    }
    $("auditSourcePill").textContent = "Auditing...";
    const token = await getIdTokenOrThrow();
    const resp = await fetch("/api/diagnostics/audit", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        modelId: $("modelSel").value,
        readings,
        userNote: $("userNoteIn").value,
        escalateToDeveloper: $("chkEscalate").checked,
        userGeminiApiKey: $("geminiKeyIn").value.trim()
      })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
    $("auditSourcePill").textContent = data.source === "gemini-validated" ? "Live AI Validated" : "Safe Rule Audit";
    $("auditSourcePill").className = "pill ok";
    if (data.aiNotice) showAlert(data.aiNotice);
    $("stTotal").textContent = data.audit.counts.total;
    $("stOor").textContent = data.audit.counts.catalog_oor;
    $("stStd").textContent = data.audit.counts.industry_std;
    $("stCap").textContent = data.audit.counts.vehicle_cap;
    $("issuesList").innerHTML = (data.audit.issues || []).map((i) => `
      <div class="issue ${esc(i.severity)}">
        <strong>[${esc(i.category)}] ${esc(i.key)}</strong> — ${esc(i.reason)}
        <div class="muted">Observed: ${esc(i.val)} · Expected: ${esc(i.expected)}</div>
      </div>
    `).join("") || `<div class="muted">No anomalies detected for this model capacity.</div>`;
    lastPatchJson = JSON.stringify(data.patch, null, 2);
    $("patchOut").textContent = lastPatchJson;
    $("btnCopyPatch").disabled = false;
    $("auditSummaryWrap").style.display = "block";
    if (isDev) refreshDevInbox();
  } catch (err) {
    $("auditSourcePill").textContent = "Error";
    $("auditSourcePill").className = "pill err";
    showAlert(err.message);
  }
}

const urlParams = new URLSearchParams(window.location.search);
const androidAuthMode = urlParams.get("android_auth") === "1";
const androidState = urlParams.get("state") || "";
const androidChallenge = urlParams.get("code_challenge") || "";

async function sendHandoffToAndroidApp() {
  if (!androidAuthMode || !auth?.currentUser) return;
  try {
    const token = await getIdTokenOrThrow();
    const resp = await fetch("/api/auth/handoff", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ state: androidState, codeChallenge: androidChallenge })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "Handoff failed");
    window.location.href = data.redirectUrl;
  } catch (err) {
    showAlert(`Android handoff failed: ${err.message}`);
  }
}

async function deleteMyCloudData() {
  if (!auth?.currentUser) return;
  if (!window.confirm("Permanently delete ALL your saved diagnostic reports, patch history, quotas, and preferences from the cloud?")) return;
  try {
    const token = await getIdTokenOrThrow();
    const resp = await fetch("/api/reports/mine", {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "Cloud erasure failed");
    latestReports = [];
    latestPatchesByReport = new Map();
    renderCombinedReports();
    showAlert(`Cloud data erased (${data.deletedReports} report(s), ${data.deletedPatches} patch(es)).`);
  } catch (err) {
    showAlert(`Cloud erasure failed: ${err.message}`);
  }
}

async function init() {
  $("standaloneLink").href = window.location.href;
  if (window.location.hostname === "127.0.0.1") {
    const u = new URL(window.location.href);
    u.hostname = "localhost";
    window.location.replace(u.toString());
    return;
  }
  await Promise.all([loadModels(), checkUpdates()]);
  $("readingsIn").value = JSON.stringify(SAMPLE_READINGS, null, 2);

  const cfgResp = await fetch("/api/firebase-config");
  const firebaseConfig = await cfgResp.json();
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

  onAuthStateChanged(auth, async (user) => {
    currentUser = user;
    if (unsubReports) { unsubReports(); unsubReports = null; }
    if (unsubPatches) { unsubPatches(); unsubPatches = null; }
    if (!user) {
      isDev = false;
      latestReports = [];
      latestPatchesByReport = new Map();
      $("authStatePill").textContent = "Signed out";
      $("authStatePill").className = "pill";
      $("btnAuth").style.display = "inline-flex";
      $("btnSignOut").style.display = "none";
      $("btnCopyToken").disabled = true;
      $("btnDeleteCloud").disabled = true;
      $("btnSendToApp").style.display = "none";
      $("devInboxCard").style.display = "none";
      $("myReportsBody").textContent = "Sign in with Google to view your saved audit reports.";
      setOnlineToggleUi(false);
      return;
    }
    $("authStatePill").textContent = `Signed in · ${user.email || "user"}`;
    $("authStatePill").className = "pill ok";
    $("btnAuth").style.display = "none";
    $("btnSignOut").style.display = "inline-flex";
    $("btnCopyToken").disabled = false;
    $("btnDeleteCloud").disabled = false;
    $("btnSendToApp").style.display = androidAuthMode && androidState && androidChallenge ? "inline-flex" : "none";
    setOnlineToggleUi(true);
    await loadUserSettings(user);
    subscribeMyReports(user);
    if (androidAuthMode && androidState && androidChallenge) {
      sendHandoffToAndroidApp();
    }
    try {
      const token = await user.getIdToken();
      const meResp = await fetch("/api/me", { headers: { Authorization: `Bearer ${token}` } });
      const me = await meResp.json();
      isDev = !!me.isDeveloper;
      $("devInboxCard").style.display = isDev ? "block" : "none";
      if (isDev) refreshDevInbox();
    } catch (_) {}
  });

  $("btnAuth").addEventListener("click", () => ensureSignedIn().catch(() => {}));
  $("btnSignOut").addEventListener("click", () => signOut(auth));
  $("btnSendToApp").addEventListener("click", sendHandoffToAndroidApp);
  $("btnDeleteCloud").addEventListener("click", deleteMyCloudData);
  $("modelSel").addEventListener("change", () => { if (currentUser) saveUserSettings(); });
  $("btnOnlineToggle").addEventListener("click", async () => {
    if (!onlineEnabled) {
      try { await ensureSignedIn(); setOnlineToggleUi(true); saveUserSettings(); } catch (_) {}
    } else {
      setOnlineToggleUi(false);
      saveUserSettings();
    }
  });
  $("btnCopyToken").addEventListener("click", async () => {
    try {
      const tok = await getIdTokenOrThrow();
      await navigator.clipboard.writeText(tok);
      $("btnCopyToken").textContent = "Copied! Paste in Android App";
      setTimeout(() => { $("btnCopyToken").textContent = "Copy Android App Session Token"; }, 2600);
    } catch (err) {
      showAlert(err.message);
    }
  });
  $("btnLoadSample").addEventListener("click", () => {
    $("readingsIn").value = JSON.stringify(SAMPLE_READINGS, null, 2);
  });
  $("btnRunAudit").addEventListener("click", runLiveAudit);
  $("btnCopyPatch").addEventListener("click", async () => {
    if (!lastPatchJson) return;
    await navigator.clipboard.writeText(lastPatchJson);
    $("btnCopyPatch").textContent = "Copied Patch JSON";
    setTimeout(() => { $("btnCopyPatch").textContent = "Copy punchev_ai_patch_v1 JSON"; }, 2200);
  });
  $("btnCheckUpdates").addEventListener("click", checkUpdates);
  $("btnRefreshReports").addEventListener("click", () => currentUser && subscribeMyReports(currentUser));
  $("btnRefreshDev").addEventListener("click", refreshDevInbox);
  $("btnPublishRel").addEventListener("click", async () => {
    try {
      const tok = await getIdTokenOrThrow();
      const resp = await fetch("/api/developer/releases", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
        body: JSON.stringify({
          version: $("relVer").value,
          tag: $("relTag").value,
          apkUrl: $("relUrl").value,
          sha256: $("relSha").value,
          releaseNotes: $("relNotes").value
        })
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Publish failed");
      checkUpdates();
      showAlert("");
    } catch (err) {
      showAlert(err.message);
    }
  });
}

init().catch((err) => showAlert(err.message));
