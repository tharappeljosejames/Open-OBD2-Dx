// ==========================================================================
// v6.1 USER-AUTHENTICATED ONLINE MODE, PKCE BROWSER HANDOFF, UPDATE CHECKER,
// DPDP CLOUD ERASURE, HEALTH BANNER, AND INDUSTRY + CAPACITY SENSOR AUDITOR
// Delegates model specs, scrubbing, equation validation, and audit rules to
// shared/audit-core.js (PunchEvAuditCore SSOT).
// Defaults OFF; HTTPS-only; ID tokens strictly RAM-only (never localStorage);
// never auto-applies patches or silently updates APK.
// ==========================================================================

const LS_ONLINE_AUTH = "punchev_online_auth_v1";
const SS_ONLINE_PKCE = "punchev_online_pkce_v1";
const DEVELOPER_EMAIL_CONTACT = "tharappeljosejames@gmail.com";
const DEFAULT_ONLINE_BACKEND_URL = "https://punchev-care-online-766034899684.asia-east1.run.app";
const CURRENT_APP_VER = "6.1.0";
const CURRENT_APP_CODE = 610;
const PKCE_PARAM_RE = /^[A-Za-z0-9_-]{16,128}$/;

const onlineAuthState = {
  enabled: false,
  autoCheckUpdates: true,
  backendUrl: DEFAULT_ONLINE_BACKEND_URL,
  sessionToken: "", // Strictly RAM-only (mirrored optionally in volatile native field)
  sessionEmail: "",
  geminiKeyRamOnly: "",
  pendingAuthState: "",
  pendingCodeVerifier: "",
  reauthMessage: "",
  lastUpdate: null,
  lastAudit: null,
  lastServerReply: null,
  busy: false
};

function getAuditCore() {
  return (typeof globalThis !== "undefined" && globalThis.PunchEvAuditCore)
    ? globalThis.PunchEvAuditCore
    : null;
}

function loadOnlineAuthPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_ONLINE_AUTH) || "null");
    if (raw && typeof raw === "object") {
      onlineAuthState.enabled = !!raw.enabled;
      if (typeof raw.autoCheckUpdates === "boolean") onlineAuthState.autoCheckUpdates = raw.autoCheckUpdates;
      if (typeof raw.backendUrl === "string" && /^https:\/\//.test(raw.backendUrl.trim())) {
        onlineAuthState.backendUrl = raw.backendUrl.trim().replace(/\/+$/, "");
      }
      // Deliberately ignore any legacy persisted sessionToken and scrub it out of localStorage
      if (raw.sessionToken) {
        saveOnlineAuthPrefs();
      }
    }
  } catch (_) {}

  // Hydrate active token only from volatile native RAM (never disk)
  if (!onlineAuthState.sessionToken && typeof window !== "undefined" && typeof window.AndroidBridge?.getAuthToken === "function") {
    try {
      const memTok = String(window.AndroidBridge.getAuthToken() || "").trim();
      if (memTok) onlineAuthState.sessionToken = memTok;
    } catch (_) {}
  }

  // Restore in-flight PKCE state/verifier from tab-lifetime sessionStorage if WebView reloaded mid-login
  try {
    if (typeof sessionStorage !== "undefined") {
      const pkce = JSON.parse(sessionStorage.getItem(SS_ONLINE_PKCE) || "null");
      if (pkce && PKCE_PARAM_RE.test(pkce.state || "") && PKCE_PARAM_RE.test(pkce.verifier || "")) {
        onlineAuthState.pendingAuthState = pkce.state;
        onlineAuthState.pendingCodeVerifier = pkce.verifier;
      }
    }
  } catch (_) {}
}

function saveOnlineAuthPrefs() {
  try {
    localStorage.setItem(LS_ONLINE_AUTH, JSON.stringify({
      enabled: !!onlineAuthState.enabled,
      autoCheckUpdates: !!onlineAuthState.autoCheckUpdates,
      backendUrl: onlineAuthState.backendUrl
    }));
  } catch (_) {}
}

function savePendingPkce(authState, verifier) {
  onlineAuthState.pendingAuthState = authState || "";
  onlineAuthState.pendingCodeVerifier = verifier || "";
  try {
    if (typeof sessionStorage !== "undefined") {
      if (authState && verifier) {
        sessionStorage.setItem(SS_ONLINE_PKCE, JSON.stringify({ state: authState, verifier }));
      } else {
        sessionStorage.removeItem(SS_ONLINE_PKCE);
      }
    }
  } catch (_) {}
}

function readPendingPkce() {
  if (onlineAuthState.pendingAuthState && onlineAuthState.pendingCodeVerifier) {
    return { state: onlineAuthState.pendingAuthState, verifier: onlineAuthState.pendingCodeVerifier };
  }
  try {
    if (typeof sessionStorage !== "undefined") {
      const pkce = JSON.parse(sessionStorage.getItem(SS_ONLINE_PKCE) || "null");
      if (pkce && PKCE_PARAM_RE.test(pkce.state || "") && PKCE_PARAM_RE.test(pkce.verifier || "")) {
        return { state: pkce.state, verifier: pkce.verifier };
      }
    }
  } catch (_) {}
  return { state: "", verifier: "" };
}

function setOnlineSessionToken(token, email) {
  const clean = String(token || "").trim();
  onlineAuthState.sessionToken = clean;
  if (email !== undefined) onlineAuthState.sessionEmail = String(email || "").trim();
  if (!clean) onlineAuthState.sessionEmail = "";
  try {
    if (typeof window !== "undefined") {
      if (clean && typeof window.AndroidBridge?.setAuthToken === "function") {
        window.AndroidBridge.setAuthToken(clean);
      } else if (!clean && typeof window.AndroidBridge?.clearAuthToken === "function") {
        window.AndroidBridge.clearAuthToken();
      }
    }
  } catch (_) {}
  if ($("onlineSessionTokenIn")) $("onlineSessionTokenIn").value = clean;
  if (clean) setReauthBanner("");
}

function setReauthBanner(msg) {
  onlineAuthState.reauthMessage = String(msg || "");
  const el = $("onlineReauthBanner");
  if (!el) return;
  if (onlineAuthState.reauthMessage) {
    el.textContent = onlineAuthState.reauthMessage;
    el.style.display = "block";
  } else {
    el.textContent = "";
    el.style.display = "none";
  }
}

function handleOnlineUnauthorized(detail) {
  setOnlineSessionToken("", "");
  updateOnlineHeaderUi();
  const msg = detail || "Session expired — tap Sign In via Browser to reconnect.";
  setReauthBanner(msg);
  showToast(msg, 3400);
}

function getValidatedOnlineBaseUrl() {
  const u = String(onlineAuthState.backendUrl || "").trim().replace(/\/+$/, "");
  if (!/^https:\/\//.test(u) || u.includes(".invalid")) return "";
  return u;
}

function bytesToBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function generatePkcePair() {
  if (typeof crypto === "undefined" || typeof crypto.getRandomValues !== "function" || !crypto.subtle?.digest) {
    throw new Error("Secure browser PKCE crypto unavailable — use Manual Session Token Fallback.");
  }
  const verifierBytes = new Uint8Array(32);
  const stateBytes = new Uint8Array(24);
  crypto.getRandomValues(verifierBytes);
  crypto.getRandomValues(stateBytes);
  const verifier = bytesToBase64Url(verifierBytes);
  const stateVal = bytesToBase64Url(stateBytes);
  const encoded = new TextEncoder().encode(verifier);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoded));
  const challenge = bytesToBase64Url(digest);
  return { verifier, state: stateVal, challenge };
}

function buildReadingsArrayForAudit(snap) {
  const core = getAuditCore();
  const src = snap || state.currentSnap;
  const rows = Array.isArray(src?.values) ? src.values : [];
  const out = [];
  for (const r of rows) {
    if (!r || !Number.isFinite(r.val)) continue;
    const s = typeof sensorMapEntry === "function" ? sensorMapEntry(r.id) : SENSORS[r.id];
    if (!s) continue;
    const ecu = s[4], did = s[5];
    if ((core && core.SECRET_DIDS.has(did)) || (typeof CAL_PRIVACY_EXCLUDE_DIDS !== "undefined" && CAL_PRIVACY_EXCLUDE_DIDS.has(did))) {
      continue;
    }
    out.push({
      key: `${ecu}:${did}`,
      ecu,
      did,
      sensorId: s[0],
      name: s[2] || s[1],
      eq: typeof getEffectiveEquation === "function" ? getEffectiveEquation(s) : s[6],
      val: r.val,
      hex: String(r.hex || "").replace(/[^0-9A-Fa-f]/g, "").toUpperCase(),
      unit: s[9] || ""
    });
  }
  return out;
}

/**
 * Local SSOT wrapper calling PunchEvAuditCore.auditReadings() so browser/WebView
 * and Node Cloud Run backend produce identical findings, counts, and overrides.
 */
function auditVehicleCapacityAndStandards(snap, modelOverride) {
  const core = getAuditCore();
  const active = modelOverride || (typeof getActiveModel === "function" ? getActiveModel() : "punch_ev_lr");
  const modelId = typeof active === "string" ? active : active?.id || "punch_ev_lr";
  const readings = buildReadingsArrayForAudit(snap);

  if (!core) {
    const empty = {
      model: typeof active === "object" ? active : { id: modelId, shortName: modelId, capKwh: 35, packVMin: 285, packVMax: 374 },
      capAh: 106.1,
      maxChargeA: 219,
      maxDischargeA: 477,
      issues: [],
      counts: { total: 0, catalog_oor: 0, industry_std: 0, vehicle_cap: 0, crit: 0, warn: 0, info: 0 },
      patch: { format: "punchev_ai_patch_v1", findings: [], formulaOverrides: [], newDids: [] }
    };
    onlineAuthState.lastAudit = empty;
    return empty;
  }

  // Pass live catalog bounds for any sensor present in the snapshot (extends KNOWN_CATALOG_BOUNDS cleanly)
  const boundsByKey = { ...core.KNOWN_CATALOG_BOUNDS };
  for (const r of readings) {
    const s = SENSORS[r.sensorId];
    if (s && Number.isFinite(s[7]) && Number.isFinite(s[8])) {
      boundsByKey[r.key] = { vmin: s[7], vmax: s[8], unit: s[9] || "", sensorId: s[0] };
    }
  }

  const res = core.auditReadings(readings, modelId, { boundsByKey });
  const mappedIssues = res.issues.map((i) => ({ ...i, sev: i.severity }));
  const result = { ...res, issues: mappedIssues };
  onlineAuthState.lastAudit = result;
  return result;
}
window.auditVehicleCapacityAndStandards = auditVehicleCapacityAndStandards;

function scrubTextUnified(raw) {
  const core = getAuditCore();
  if (core && typeof core.scrubDiagnosticText === "function") return core.scrubDiagnosticText(raw);
  if (typeof scrubForAi === "function") return scrubForAi(raw);
  return { text: String(raw || ""), counts: {} };
}

function updateOnlineHeaderUi() {
  const authed = !!onlineAuthState.sessionToken;
  const hdr = $("btnOnlineToggleHdr");
  if (hdr) {
    hdr.textContent = onlineAuthState.enabled
      ? (authed ? "☁️ Online: LIVE" : "☁️ Online: Sign In")
      : "☁️ Online: OFF";
    hdr.className = "pill clickable " + (onlineAuthState.enabled ? (authed ? "ok" : "warn") : "");
  }
  const cardBtn = $("btnOnlineToggleCard");
  if (cardBtn) {
    cardBtn.textContent = onlineAuthState.enabled ? "Turn Online Mode OFF" : "Turn Online Mode ON";
    cardBtn.className = "btn sm " + (onlineAuthState.enabled ? "warn" : "primary");
  }
  const pill = $("onlineAuthPill");
  if (pill) {
    const acct = onlineAuthState.sessionEmail ? ` · ${onlineAuthState.sessionEmail}` : "";
    pill.textContent = onlineAuthState.enabled
      ? (authed ? `Authenticated Session${acct}` : "Sign-In Needed")
      : "Local Only (OFF)";
    pill.className = "pill " + (onlineAuthState.enabled ? (authed ? "ok" : "warn") : "");
  }
  if ($("btnOnlineDeleteCloud")) {
    $("btnOnlineDeleteCloud").disabled = !authed || !getValidatedOnlineBaseUrl();
  }
}

function renderCapHealthBanner(res) {
  const banner = $("capHealthBanner");
  if (!banner) return;
  const hasReadings = Array.isArray(state.currentSnap?.values) && state.currentSnap.values.length > 0;
  const c = res?.counts || { total: 0, catalog_oor: 0, industry_std: 0, vehicle_cap: 0, crit: 0, warn: 0 };
  const tone = !hasReadings ? "" : (c.crit > 0 ? "crit" : (c.warn > 0 ? "warn" : "ok"));
  banner.className = `cap-health-banner ${tone}`.trim();
  const labelEl = $("capHealthBannerTxt");
  if (labelEl) {
    if (!hasReadings) {
      labelEl.innerHTML = `<strong>Capacity &amp; Industry Audit</strong> · Waiting for scan (${esc(res?.model?.shortName || "model ready")})`;
    } else if (!c.total) {
      labelEl.innerHTML = `<strong>✓ Capacity &amp; Industry Audit</strong> · ${esc(res.model.shortName)} (${esc(res.model.capKwh)} kWh) — 0 anomalies`;
    } else {
      const sevLabel = c.crit > 0 ? `${c.crit} Critical` : (c.warn > 0 ? `${c.warn} Warning` : `${c.total} Info`);
      labelEl.innerHTML = `<strong>${c.crit > 0 ? "⚠" : "ℹ"} Capacity &amp; Industry Audit (${esc(sevLabel)})</strong> · ${c.total} total (${c.catalog_oor} OOR · ${c.industry_std} Std · ${c.vehicle_cap} Cap)`;
    }
  }
}

function renderCapAuditCard() {
  const res = auditVehicleCapacityAndStandards(state.currentSnap);
  renderCapHealthBanner(res);
  const wrap = $("capAuditList");
  if (!wrap) return;
  if ($("capStTotal")) $("capStTotal").textContent = String(res.counts.total);
  if ($("capStOor")) $("capStOor").textContent = String(res.counts.catalog_oor);
  if ($("capStStd")) $("capStStd").textContent = String(res.counts.industry_std);
  if ($("capStCap")) $("capStCap").textContent = String(res.counts.vehicle_cap);
  if ($("capModelMeta")) {
    $("capModelMeta").textContent = `${res.model.shortName} · ${res.model.capKwh} kWh · ${res.capAh} Ah nom · ${res.model.packVMin}-${res.model.packVMax} V`;
  }
  if (!res.issues.length) {
    wrap.innerHTML = `<div style="font-size:11.8px;color:var(--dim);">All scanned sensors match catalog bounds, EV industry standards, and ${esc(res.model.shortName)} (${res.model.capKwh} kWh) capacity.</div>`;
    return;
  }
  wrap.innerHTML = res.issues.slice(0, 24).map((i) => `
    <div class="cap-issue-row ${esc(i.sev)}">
      <strong>[${esc(i.category === "catalog_oor" ? "OUT OF RANGE" : i.category === "industry_std" ? "INDUSTRY STD" : "CAPACITY")}] ${esc(i.key)}</strong>
      · ${esc(i.reason)}
      <div style="font-size:10.5px;color:var(--dim);">Observed: ${esc(i.val)} · Expected: ${esc(i.expected)}</div>
    </div>
  `).join("");
}

function buildCapAuditFixSteps(issue) {
  if (issue.category === "vehicle_cap") {
    return [
      "Verify the selected Tata.ev model & kWh capacity matches your vehicle variant in Garage/Settings.",
      "Compare BMS pack voltage and cell min/max readings while parked in READY mode; do not drive if voltage deviates sharply from rated bounds.",
      "Open Tech → Capacity Audit → Preview Safe Patch to inspect any scaling mismatch before applying."
    ];
  }
  if (issue.category === "industry_std") {
    return [
      "Check whether the reading reflects a formula/scaling mismatch rather than a physical fault (verify raw hex in Sensor Inspector).",
      "For 12 V aux or HV insulation safety flags, follow parked-safe checks and never touch orange HV cables.",
      "Open Tech → Capacity Audit to preview any safe read-only equation override."
    ];
  }
  return [
    "Re-scan while parked in READY mode to rule out a sleeping ECU or transient value.",
    "Open Tech → Capacity Audit or Sensor Inspector to verify raw hex vs equation scaling."
  ];
}

async function checkAppUpdatesOnline(quiet = false) {
  const base = getValidatedOnlineBaseUrl();
  if (!base) {
    if (!quiet) showToast("Online endpoint URL is not configured yet.", 2600);
    return null;
  }
  if ($("onlineUpdateTxt")) $("onlineUpdateTxt").textContent = "Checking latest signed release...";
  try {
    const resp = await fetch(`${base}/api/updates/latest`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const rel = await resp.json();
    onlineAuthState.lastUpdate = rel;
    const newer = Number(rel.versionCode || 0) > CURRENT_APP_CODE;
    const staleTag = rel.stale ? " (cached)" : "";
    if ($("onlineUpdateTxt")) {
      $("onlineUpdateTxt").innerHTML = newer
        ? `🚀 <strong>Update v${esc(rel.version)} available</strong> (current v${CURRENT_APP_VER})${staleTag} · SHA-256 <code>${esc((rel.sha256 || "").slice(0, 12))}…</code>`
        : `✓ Up to date (v${CURRENT_APP_VER}; latest v${esc(rel.version || CURRENT_APP_VER)})${staleTag}.`;
    }
    if ($("btnOnlineDlUpdate")) {
      $("btnOnlineDlUpdate").style.display = newer && rel.apkUrl ? "inline-flex" : "none";
      $("btnOnlineDlUpdate").dataset.url = rel.apkUrl || "";
    }
    if (!quiet) showToast(newer ? `Update v${rel.version} ready for manual install.` : "App is up to date.", 2600);
    return rel;
  } catch (err) {
    if ($("onlineUpdateTxt")) $("onlineUpdateTxt").textContent = `Update check unavailable (${err.message}).`;
    if (!quiet) showToast(`Update check failed: ${err.message}`, 2600);
    return null;
  }
}

function openExternalLinkSafe(url) {
  if (typeof isAndroidNative === "function" && isAndroidNative() && typeof window.AndroidBridge?.openExternalUrl === "function") {
    const ok = window.AndroidBridge.openExternalUrl(url);
    if (!ok) showToast("URL blocked by app safety policy.", 2200);
    return;
  }
  if (typeof window.open === "function") window.open(url, "_blank", "noopener,noreferrer");
}

async function startBrowserSignIn() {
  const base = getValidatedOnlineBaseUrl();
  if (!base) {
    showToast("Online console URL not set yet.", 2400);
    return;
  }
  onlineAuthState.enabled = true;
  saveOnlineAuthPrefs();
  updateOnlineHeaderUi();
  setReauthBanner("");
  try {
    const { verifier, state: authState, challenge } = await generatePkcePair();
    savePendingPkce(authState, verifier);
    const authUrl = `${base}/?android_auth=1&state=${encodeURIComponent(authState)}&code_challenge=${encodeURIComponent(challenge)}`;
    if (typeof isAndroidNative === "function" && isAndroidNative() && typeof window.AndroidBridge?.openAuthBrowser === "function") {
      const ok = window.AndroidBridge.openAuthBrowser(authUrl);
      if (!ok) throw new Error("Sign-in URL blocked by app safety policy.");
    } else {
      openExternalLinkSafe(authUrl);
    }
    showToast("Complete Google Sign-In in your browser to return automatically.", 3200);
  } catch (err) {
    if ($("onlineManualTokenBox")) $("onlineManualTokenBox").open = true;
    showToast(err.message || "Could not start browser sign-in.", 3200);
  }
}

window.__onlineAuthCallback = async function (code, stateVal) {
  const cleanCode = String(code || "").trim();
  const cleanState = String(stateVal || "").trim();
  const pending = readPendingPkce();
  savePendingPkce("", "");

  if (!PKCE_PARAM_RE.test(cleanCode) || !PKCE_PARAM_RE.test(cleanState)) {
    setReauthBanner("Invalid sign-in callback parameters. Please try Sign In via Browser again.");
    return false;
  }
  if (!pending.state || !pending.verifier || pending.state !== cleanState) {
    setReauthBanner("Sign-in state mismatch or expired request. Please tap Sign In via Browser again.");
    return false;
  }
  const base = getValidatedOnlineBaseUrl();
  if (!base) {
    setReauthBanner("Online backend URL is not configured.");
    return false;
  }
  try {
    const resp = await fetch(`${base}/api/auth/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: cleanCode, codeVerifier: pending.verifier })
    });
    const data = await resp.json();
    if (!resp.ok || !data.idToken) {
      throw new Error(data.error || `HTTP ${resp.status}`);
    }
    onlineAuthState.enabled = true;
    saveOnlineAuthPrefs();
    setOnlineSessionToken(data.idToken, data.email || "");
    updateOnlineHeaderUi();
    if (onlineAuthState.autoCheckUpdates) checkAppUpdatesOnline(true);
    showToast(`Signed in${data.email ? ` as ${data.email}` : ""} (RAM-only session).`, 2800);
    return true;
  } catch (err) {
    setReauthBanner(`Sign-in handoff failed (${err.message}). Retry or use Manual Session Token Fallback.`);
    if ($("onlineManualTokenBox")) $("onlineManualTokenBox").open = true;
    return false;
  }
};

function openDeveloperMailtoReport() {
  const res = auditVehicleCapacityAndStandards(state.currentSnap);
  const raw = JSON.stringify({ model: res.model.id, capKwh: res.model.capKwh, counts: res.counts, issues: res.issues.slice(0, 12) }, null, 2);
  const scrubbed = scrubTextUnified(raw).text;
  const subj = encodeURIComponent(`Punch.ev Care Pro v${CURRENT_APP_VER} Anomaly Report (${res.model.shortName})`);
  const body = encodeURIComponent(`Privacy-scrubbed sensor audit:\n\n${scrubbed.slice(0, 1500)}`);
  openExternalLinkSafe(`mailto:${DEVELOPER_EMAIL_CONTACT}?subject=${subj}&body=${body}`);
}

async function deleteMyCloudDataOnline() {
  const base = getValidatedOnlineBaseUrl();
  if (!base) {
    showToast("Online backend URL is not configured.", 2400);
    return null;
  }
  if (!onlineAuthState.sessionToken) {
    setReauthBanner("Sign in first to permanently delete your cloud data.");
    showToast("Sign in first to delete cloud data.", 2600);
    return null;
  }
  if (typeof confirm === "function" && !confirm("Permanently delete ALL your saved cloud diagnostic reports, patch history, daily quotas, and preferences? Your local phone history will remain unchanged.")) {
    return null;
  }
  const btn = $("btnOnlineDeleteCloud");
  if (btn) btn.disabled = true;
  try {
    const resp = await fetch(`${base}/api/reports/mine`, {
      method: "DELETE",
      headers: { "Authorization": `Bearer ${onlineAuthState.sessionToken}` }
    });
    if (resp.status === 401) {
      handleOnlineUnauthorized("Session expired — sign in again to delete your cloud data.");
      return null;
    }
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
    const msg = `Cloud data erased (${data.deletedReports || 0} report(s), ${data.deletedPatches || 0} patch(es), ${data.deletedQuotas || 0} quota doc(s)). Local phone data unchanged.`;
    if ($("onlineUpdateTxt")) $("onlineUpdateTxt").textContent = msg;
    showToast(msg, 3800);
    return data;
  } catch (err) {
    showToast(`Cloud erasure failed: ${err.message}`, 3200);
    return null;
  } finally {
    if (btn) btn.disabled = !onlineAuthState.sessionToken || !getValidatedOnlineBaseUrl();
  }
}

async function runOnlineLiveAiAudit() {
  const audit = auditVehicleCapacityAndStandards(state.currentSnap);
  const base = getValidatedOnlineBaseUrl();
  if (!onlineAuthState.enabled) {
    showToast("Turn Online Direct Connection ON first.", 2400);
    return;
  }
  if (!base) {
    showToast("Online backend URL is not configured.", 2400);
    return;
  }
  if (!onlineAuthState.sessionToken) {
    setReauthBanner("Tap Sign In via Browser to start a live authenticated session.");
    showToast("Sign in via browser first.", 3000);
    return;
  }
  const readings = buildReadingsArrayForAudit(state.currentSnap);
  if (!readings.length) {
    showToast("Run a vehicle scan or Try Demo Car first.", 2400);
    return;
  }
  const scrubbed = JSON.parse(scrubTextUnified(JSON.stringify(readings)).text);
  const btn = $("btnOnlineLiveFix");
  if (btn) btn.disabled = true;
  try {
    showToast("Sending scrubbed readings for authenticated live audit...", 2200);
    const resp = await fetch(`${base}/api/diagnostics/audit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${onlineAuthState.sessionToken}`
      },
      body: JSON.stringify({
        modelId: audit.model.id,
        appVersion: CURRENT_APP_VER,
        readings: scrubbed,
        escalateToDeveloper: !!$("chkOnlineEscalate")?.checked,
        userGeminiApiKey: onlineAuthState.geminiKeyRamOnly || ""
      })
    });
    if (resp.status === 401) {
      handleOnlineUnauthorized("Session expired — tap Sign In via Browser to reconnect.");
      return;
    }
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
    onlineAuthState.lastServerReply = data;
    setReauthBanner("");
    const patchStr = JSON.stringify(data.patch, null, 2);
    if ($("aiPatchInput")) $("aiPatchInput").value = patchStr;
    if (typeof validateAiPatch === "function" && typeof renderAiPatchPreview === "function") {
      const val = validateAiPatch(patchStr);
      state.aiPendingPatch = val;
      renderAiPatchPreview(val);
    }
    if (typeof setAiMode === "function") setAiMode(true);
    if (typeof switchTab === "function") switchTab("tabTech");
    showToast(
      data.aiNotice
        ? `${data.aiNotice} (${data.patch.formulaOverrides.length} preview(s)).`
        : `Live audit complete (${data.patch.formulaOverrides.length} safe override preview(s)). Review before applying.`,
      3800
    );
  } catch (err) {
    showToast(`Live audit failed: ${err.message}`, 3200);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function injectCapHealthBanner() {
  const home = $("tabHome");
  if (!home || $("capHealthBanner")) return;
  const banner = document.createElement("div");
  banner.id = "capHealthBanner";
  banner.className = "cap-health-banner";
  banner.innerHTML = `
    <div id="capHealthBannerTxt"><strong>Capacity &amp; Industry Audit</strong> · Waiting for scan</div>
    <button id="btnCapBannerReview" type="button" class="btn xs primary">Review in Tech</button>
  `;
  const anchor = $("autoIssuesCard");
  if (anchor && anchor.parentNode === home) {
    home.insertBefore(banner, anchor);
  } else if (anchor && anchor.parentNode) {
    anchor.parentNode.insertBefore(banner, anchor);
  } else {
    home.appendChild(banner);
  }
  $("btnCapBannerReview")?.addEventListener("click", () => {
    if (typeof switchTab === "function") switchTab("tabTech");
    $("capAuditCard")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  });
}

function injectOnlineAuthCards() {
  injectCapHealthBanner();

  const eraseBtn = $("btnEraseAllData");
  if (eraseBtn && eraseBtn.parentNode && !$("dpdpEraseCloudNote")) {
    const note = document.createElement("div");
    note.id = "dpdpEraseCloudNote";
    note.style.cssText = "font-size:10.8px;color:var(--dim);margin-top:4px;";
    note.textContent = "Local erase only — use Tech → Delete My Cloud Data to erase server records.";
    eraseBtn.parentNode.appendChild(note);
  }

  const techPanel = $("tabTech");
  if (!techPanel || $("onlineAuthCard")) return;
  const card = document.createElement("div");
  card.className = "card";
  card.id = "onlineAuthCard";
  card.innerHTML = `
    <div class="chead">
      <h2 class="ctitle">☁️ User-Authenticated Online Mode &amp; Updates</h2>
      <span id="onlineAuthPill" class="pill">Local Only (OFF)</span>
    </div>
    <div style="font-size:11.8px;color:var(--dim);margin-bottom:8px;">
      OFF by default. Uses <strong>HTTPS-only</strong> authenticated sessions kept strictly in <strong>RAM</strong> (never persisted to storage). Secret DIDs, VINs, emails, and phones are scrubbed before any outbound request. Patches are <strong>never auto-applied</strong> and APK updates always require your confirmation.
    </div>
    <div id="onlineReauthBanner" class="online-reauth-banner" style="display:none;" role="alert"></div>
    <div class="btn-row" style="margin-bottom:8px;">
      <button id="btnOnlineToggleCard" type="button" class="btn sm primary">Turn Online Mode ON</button>
      <button id="btnOnlineOpenConsole" type="button" class="btn sm">🔑 Sign In via Browser</button>
      <button id="btnOnlineDevMail" type="button" class="btn xs">✉ Email Developer</button>
    </div>
    <div class="btn-row" style="margin-bottom:6px;">
      <input id="onlineBackendUrlIn" type="text" placeholder="https://punchev-care-online-766034899684.asia-east1.run.app" style="flex:1;min-width:200px;" />
    </div>
    <details id="onlineManualTokenBox" class="online-manual-fallback">
      <summary>Manual Session Token Fallback</summary>
      <div class="btn-row" style="margin-top:6px;">
        <input id="onlineSessionTokenIn" type="password" autocomplete="off" placeholder="Paste Google session token (RAM-only)" style="flex:1;min-width:190px;" />
      </div>
    </details>
    <div class="btn-row" style="margin-bottom:8px;">
      <input id="onlineGeminiKeyIn" type="password" autocomplete="off" placeholder="Optional personal AI key (RAM-only)" style="flex:1;min-width:200px;" />
      <label style="font-size:11.5px;color:var(--dim);display:flex;align-items:center;gap:6px;"><input id="chkOnlineEscalate" type="checkbox" checked /> Escalate anonymized report to developer</label>
      <label style="font-size:11.5px;color:var(--dim);display:flex;align-items:center;gap:6px;"><input id="chkOnlineAutoUpd" type="checkbox" checked /> Auto-check updates</label>
    </div>
    <div class="btn-row" style="margin-bottom:8px;">
      <button id="btnOnlineLiveFix" type="button" class="btn sm ok">🤖 Live Fix Errors (Review Patch)</button>
      <button id="btnOnlineCheckUpd" type="button" class="btn sm">↻ Check App Updates</button>
      <button id="btnOnlineDlUpdate" type="button" class="btn sm primary" style="display:none;">⬇ Download Signed APK</button>
      <button id="btnOnlineDeleteCloud" type="button" class="btn xs err" disabled>Delete My Cloud Data</button>
      <button id="btnOnlineSignOut" type="button" class="btn xs">Clear Session</button>
    </div>
    <div id="onlineUpdateTxt" style="font-size:11.5px;color:var(--dim);">Update check runs only when Online Mode is ON.</div>
  `;

  const auditCard = document.createElement("div");
  auditCard.className = "card";
  auditCard.id = "capAuditCard";
  auditCard.innerHTML = `
    <div class="chead">
      <h2 class="ctitle">📏 Out-of-Range, Industry Standard &amp; Vehicle Capacity Audit</h2>
      <span id="capModelMeta" class="pill info">Model Ready</span>
    </div>
    <div class="online-stat-grid">
      <div class="online-stat"><div class="k">Total Findings</div><div id="capStTotal" class="v">0</div></div>
      <div class="online-stat"><div class="k">Out of Range</div><div id="capStOor" class="v">0</div></div>
      <div class="online-stat"><div class="k">Industry Std</div><div id="capStStd" class="v">0</div></div>
      <div class="online-stat"><div class="k">Vehicle Capacity</div><div id="capStCap" class="v">0</div></div>
    </div>
    <div class="btn-row" style="margin-bottom:6px;">
      <button id="btnCapAuditRefresh" type="button" class="btn sm">↻ Re-Audit Current Scan</button>
      <button id="btnCapAuditToAi" type="button" class="btn sm primary">Preview Safe Patch</button>
    </div>
    <div id="capAuditList"></div>
  `;

  const anchor = $("aiAssistCard");
  if (anchor && anchor.parentNode === techPanel) {
    techPanel.insertBefore(card, anchor);
    techPanel.insertBefore(auditCard, anchor);
  } else {
    techPanel.insertBefore(card, techPanel.firstChild);
    techPanel.insertBefore(auditCard, techPanel.firstChild);
  }

  if ($("onlineBackendUrlIn")) $("onlineBackendUrlIn").value = getValidatedOnlineBaseUrl();
  if ($("onlineSessionTokenIn")) $("onlineSessionTokenIn").value = onlineAuthState.sessionToken;
  if ($("chkOnlineAutoUpd")) $("chkOnlineAutoUpd").checked = !!onlineAuthState.autoCheckUpdates;

  $("onlineBackendUrlIn")?.addEventListener("change", () => {
    const v = $("onlineBackendUrlIn").value.trim().replace(/\/+$/, "");
    if (!v || /^https:\/\//.test(v)) {
      onlineAuthState.backendUrl = v || DEFAULT_ONLINE_BACKEND_URL;
      saveOnlineAuthPrefs();
      updateOnlineHeaderUi();
    } else {
      showToast("Only HTTPS backend URLs are permitted.", 2400);
    }
  });
  $("onlineSessionTokenIn")?.addEventListener("change", () => {
    setOnlineSessionToken($("onlineSessionTokenIn").value.trim());
    updateOnlineHeaderUi();
  });
  $("onlineGeminiKeyIn")?.addEventListener("input", () => {
    onlineAuthState.geminiKeyRamOnly = $("onlineGeminiKeyIn").value.trim();
  });
  $("chkOnlineAutoUpd")?.addEventListener("change", () => {
    onlineAuthState.autoCheckUpdates = !!$("chkOnlineAutoUpd").checked;
    saveOnlineAuthPrefs();
  });
  $("btnOnlineToggleCard")?.addEventListener("click", () => toggleOnlineMode());
  $("btnOnlineOpenConsole")?.addEventListener("click", () => startBrowserSignIn());
  $("btnOnlineDevMail")?.addEventListener("click", openDeveloperMailtoReport);
  $("btnOnlineLiveFix")?.addEventListener("click", runOnlineLiveAiAudit);
  $("btnOnlineCheckUpd")?.addEventListener("click", () => checkAppUpdatesOnline(false));
  $("btnOnlineDeleteCloud")?.addEventListener("click", () => deleteMyCloudDataOnline());
  $("btnOnlineDlUpdate")?.addEventListener("click", () => {
    const u = $("btnOnlineDlUpdate").dataset.url;
    if (u) openExternalLinkSafe(u);
  });
  $("btnOnlineSignOut")?.addEventListener("click", () => {
    setOnlineSessionToken("", "");
    savePendingPkce("", "");
    onlineAuthState.geminiKeyRamOnly = "";
    onlineAuthState.enabled = false;
    setReauthBanner("");
    if ($("onlineGeminiKeyIn")) $("onlineGeminiKeyIn").value = "";
    saveOnlineAuthPrefs();
    updateOnlineHeaderUi();
    showToast("Online session cleared.", 1800);
  });
  $("btnCapAuditRefresh")?.addEventListener("click", () => { renderCapAuditCard(); showToast("Capacity & industry audit updated.", 1600); });
  $("btnCapAuditToAi")?.addEventListener("click", () => {
    const res = auditVehicleCapacityAndStandards(state.currentSnap);
    const json = JSON.stringify(res.patch, null, 2);
    if ($("aiPatchInput")) $("aiPatchInput").value = json;
    if (typeof setAiMode === "function") setAiMode(true);
    if (typeof validateAiPatch === "function" && typeof renderAiPatchPreview === "function") {
      const val = validateAiPatch(json);
      state.aiPendingPatch = val;
      renderAiPatchPreview(val);
    }
    showToast(`Loaded ${res.patch.formulaOverrides.length} safe override(s) into patch preview.`, 2600);
  });
}

function toggleOnlineMode() {
  onlineAuthState.enabled = !onlineAuthState.enabled;
  if (!onlineAuthState.enabled) {
    onlineAuthState.geminiKeyRamOnly = "";
    if ($("onlineGeminiKeyIn")) $("onlineGeminiKeyIn").value = "";
  }
  saveOnlineAuthPrefs();
  updateOnlineHeaderUi();
  if (onlineAuthState.enabled) {
    if (typeof switchTab === "function") switchTab("tabTech");
    if (onlineAuthState.autoCheckUpdates && getValidatedOnlineBaseUrl()) checkAppUpdatesOnline(true);
    showToast(onlineAuthState.sessionToken ? "Online Direct Connection ON." : "Online ON — tap Sign In via Browser to connect live.", 2800);
  } else {
    showToast("Online Direct Connection OFF (local mode).", 1800);
  }
}

function initOnlineAuthAndAudit() {
  loadOnlineAuthPrefs();
  injectOnlineAuthCards();
  updateOnlineHeaderUi();
  renderCapAuditCard();
  $("btnOnlineToggleHdr")?.addEventListener("click", toggleOnlineMode);
  if (onlineAuthState.enabled && onlineAuthState.autoCheckUpdates && getValidatedOnlineBaseUrl()) {
    checkAppUpdatesOnline(true);
  }
}

if (typeof collectDetectedIssues === "function" && !collectDetectedIssues._capWrapped) {
  const _origCollectDetectedIssues = collectDetectedIssues;
  collectDetectedIssues = function (...args) {
    const out = _origCollectDetectedIssues.apply(this, args);
    try {
      const audit = auditVehicleCapacityAndStandards(state.currentSnap);
      const existing = new Set((out.all || []).map((x) => x.key));
      for (const i of audit.issues || []) {
        if (i.severity !== "crit" && i.severity !== "warn") continue;
        if (Number.isInteger(i.sensorId) && existing.has(`sensor:${i.sensorId}`)) continue;
        const capKey = `cap:${i.category}:${i.key}`;
        if (existing.has(capKey)) continue;
        existing.add(capKey);
        const badge = i.category === "catalog_oor"
          ? "AUDIT OOR"
          : i.category === "industry_std"
            ? "INDUSTRY STD"
            : "VEHICLE CAP";
        const item = {
          key: capKey,
          kind: "capacity_audit",
          sev: i.severity,
          badge,
          title: `${i.key} (${badge})`,
          valueTxt: String(i.val),
          rangeTxt: String(i.expected || "Model spec"),
          why: i.reason,
          steps: buildCapAuditFixSteps(i),
          sensorId: Number.isInteger(i.sensorId) ? i.sensorId : null,
          ecu: String(i.key || "").split(":")[0] || "BMS"
        };
        if (i.severity === "crit") out.crit.push(item);
        else out.warn.push(item);
      }
      out.all = [...out.crit, ...out.warn, ...out.verify];
      out.counts = {
        crit: out.crit.length,
        warn: out.warn.length,
        verify: out.verify.length,
        totalAlerts: out.crit.length + out.warn.length
      };
    } catch (_) {}
    return out;
  };
  collectDetectedIssues._capWrapped = true;
  if (typeof window !== "undefined") window.collectDetectedIssues = collectDetectedIssues;
}

if (typeof renderAllViews === "function" && !renderAllViews._onlineWrapped) {
  const _origRenderAllOnline = renderAllViews;
  renderAllViews = function (...args) {
    const out = _origRenderAllOnline.apply(this, args);
    try { renderCapAuditCard(); } catch (_) {}
    return out;
  };
  renderAllViews._onlineWrapped = true;
}

if (typeof eraseAllLocalData === "function" && !eraseAllLocalData._onlineWrapped) {
  const _origEraseOnline = eraseAllLocalData;
  eraseAllLocalData = function (...args) {
    const hadSession = !!onlineAuthState.sessionToken;
    try { localStorage.removeItem(LS_ONLINE_AUTH); } catch (_) {}
    savePendingPkce("", "");
    onlineAuthState.enabled = false;
    onlineAuthState.geminiKeyRamOnly = "";
    setOnlineSessionToken("", "");
    setReauthBanner("");
    if ($("onlineGeminiKeyIn")) $("onlineGeminiKeyIn").value = "";
    const out = _origEraseOnline.apply(this, args);
    updateOnlineHeaderUi();
    if (typeof showToast === "function") {
      showToast(
        hadSession
          ? "Local data erased. Cloud data was NOT deleted — use Tech → Delete My Cloud Data."
          : "Local data erased. No cloud deletion was triggered (local only).",
        3800
      );
    }
    return out;
  };
  eraseAllLocalData._onlineWrapped = true;
}

if (typeof init === "function" && !init._onlineWrapped) {
  const _origInitOnline = init;
  init = function (...args) {
    const out = _origInitOnline.apply(this, args);
    try { initOnlineAuthAndAudit(); } catch (_) {}
    return out;
  };
  init._onlineWrapped = true;
} else if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("DOMContentLoaded", () => {
    try { initOnlineAuthAndAudit(); } catch (_) {}
  });
}
