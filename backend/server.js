"use strict";

const crypto = require("crypto");
const express = require("express");
const fs = require("fs");
const path = require("path");
const {
  TATA_EV_MODELS,
  getModel,
  scrubDiagnosticText,
  auditReadings,
  validateAiPatchStrict
} = require("./audit-engine");

const DEVELOPER_EMAIL = "tharappeljosejames@gmail.com";
const GITHUB_RELEASES_URL = "https://api.github.com/repos/tharappeljosejames/Open-OBD2-Dx/releases/latest";
const MEM_CACHE_TTL_MS = 15 * 60 * 1000;
const FS_CACHE_TTL_MS = 30 * 60 * 1000;
const BURST_MAX_TOKENS = 5;
const BURST_REFILL_MS = 15 * 1000;
const DAILY_AUDIT_LIMIT = 50;
const HANDOFF_TTL_MS = 120 * 1000;

const FALLBACK_RELEASE = {
  version: "6.0.0",
  versionCode: 600,
  tag: "v6.0.0",
  apkUrl: "https://github.com/tharappeljosejames/Open-OBD2-Dx/releases",
  sha256: "ce70f3be720c0b92d7eafb01a5427acf94cda2f8a7e880e625ed79ae9bbf09c7",
  releaseNotes: "Latest signed release. Install manually via Android after verifying SHA-256 checksum.",
  publishedAt: "2026-12-23T00:00:00.000Z"
};

function parseVersionCode(tagOrVer) {
  const m = String(tagOrVer || "").match(/(\d+)\.(\d+)\.(\d+)/);
  if (!m) return 600;
  return Number(m[1]) * 100 + Number(m[2]) * 10 + Number(m[3]);
}

function sha256Hex(s) {
  return crypto.createHash("sha256").update(String(s || "")).digest("hex");
}

function sha256Base64Url(s) {
  return crypto.createHash("sha256").update(String(s || "")).digest("base64url");
}

function timingSafeStrEq(a, b) {
  const ab = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function sanitizeSecretError(msg, secretKey) {
  let out = String(msg || "Upstream AI request failed");
  if (secretKey && secretKey.length >= 6) {
    out = out.split(secretKey).join("[REDACTED_KEY]");
  }
  out = out.replace(/key=[^&\s"']+/gi, "key=[REDACTED]");
  out = out.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED_KEY]");
  return out.slice(0, 160);
}

function secondsUntilUtcMidnight(nowMs) {
  const d = new Date(nowMs);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0);
  return Math.max(60, Math.ceil((next - nowMs) / 1000));
}

function createApp(deps = {}) {
  const firebaseConfig = deps.firebaseConfig || JSON.parse(
    fs.readFileSync(path.join(__dirname, "firebase-applet-config.json"), "utf8")
  );
  const adminAuth = deps.adminAuth;
  const db = deps.db;
  const fetchImpl = deps.fetchImpl || global.fetch;
  const nowFn = deps.nowFn || (() => Date.now());
  const githubToken = deps.githubToken !== undefined ? deps.githubToken : (process.env.GITHUB_TOKEN || "");
  const isProd = deps.isProd !== undefined ? deps.isProd : (process.env.NODE_ENV === "production");
  const dailyLimit = deps.dailyAuditLimit || DAILY_AUDIT_LIMIT;

  const allowedOrigins = new Set([
    "https://appassets.androidplatform.net",
    "https://punchev-care-online-766034899684.asia-east1.run.app",
    "https://punchev-care-online-gjlnez5tnq-de.a.run.app",
    ...String(deps.allowedExtraOrigins ?? process.env.ALLOWED_EXTRA_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, ""))
      .filter((s) => /^https:\/\/[a-z0-9.-]+(?::\d{1,5})?$/i.test(s) && !s.includes("*"))
  ]);

  function isAllowedCorsOrigin(origin) {
    if (!origin || origin === "null") return false;
    if (allowedOrigins.has(origin)) return true;
    if (!isProd && /^http:\/\/localhost(?::\d{1,5})?$/i.test(origin)) return true;
    return false;
  }

  let memReleaseCache = null; // { data, cachedAtMs }
  const burstBuckets = new Map(); // uid -> { tokens, lastRefillMs }
  const handoffStore = new Map(); // sha256(code) -> { idToken, uid, email, state, codeChallenge, expiresAtMs, fails }

  function pruneHandoffs(nowMs) {
    for (const [k, v] of handoffStore.entries()) {
      if (!v || v.expiresAtMs <= nowMs) handoffStore.delete(k);
    }
    if (handoffStore.size > 500) {
      const oldest = handoffStore.keys().next().value;
      if (oldest) handoffStore.delete(oldest);
    }
  }

  function consumeBurstToken(uid, nowMs) {
    let b = burstBuckets.get(uid);
    if (!b) {
      b = { tokens: BURST_MAX_TOKENS, lastRefillMs: nowMs };
      burstBuckets.set(uid, b);
    }
    const elapsed = Math.max(0, nowMs - b.lastRefillMs);
    if (elapsed > 0) {
      const add = Math.floor(elapsed / BURST_REFILL_MS);
      if (add > 0) {
        b.tokens = Math.min(BURST_MAX_TOKENS, b.tokens + add);
        b.lastRefillMs += add * BURST_REFILL_MS;
      }
    }
    if (b.tokens <= 0) {
      const waitMs = Math.max(1000, BURST_REFILL_MS - (nowMs - b.lastRefillMs));
      return { ok: false, retryAfterSec: Math.ceil(waitMs / 1000) };
    }
    b.tokens -= 1;
    return { ok: true, retryAfterSec: 0 };
  }

  async function checkAndIncrementDailyQuota(uid, nowMs) {
    const day = new Date(nowMs).toISOString().slice(0, 10);
    const docId = `${uid}_${day.replace(/-/g, "")}`;
    const ref = db.collection("userQuotas").doc(docId);
    const updatedAt = new Date(nowMs).toISOString();
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const curCount = snap.exists ? Number(snap.data()?.count || 0) : 0;
      if (curCount >= dailyLimit) {
        return { ok: false, retryAfterSec: secondsUntilUtcMidnight(nowMs), count: curCount };
      }
      const nextCount = curCount + 1;
      tx.set(ref, {
        ownerId: uid,
        day,
        count: nextCount,
        updatedAt
      });
      return { ok: true, retryAfterSec: 0, count: nextCount };
    });
  }

  async function deleteCollectionByOwner(colName, uid) {
    let totalDeleted = 0;
    for (let round = 0; round < 10; round++) {
      const snap = await db.collection(colName).where("ownerId", "==", uid).limit(400).get();
      if (!snap.docs.length) break;
      const batch = db.batch();
      for (const d of snap.docs) batch.delete(d.ref);
      await batch.commit();
      totalDeleted += snap.docs.length;
      if (snap.docs.length < 400) break;
    }
    return totalDeleted;
  }

  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "128kb" }));

  // Strict CORS: allow only virtual WebView HTTPS origin, deployed Cloud Run origins, and dev localhost
  app.use((req, res, next) => {
    res.setHeader("Vary", "Origin");
    const origin = req.headers.origin;
    if (origin !== undefined) {
      if (!isAllowedCorsOrigin(origin)) {
        if (req.method === "OPTIONS") {
          return res.status(403).json({ error: "Origin not allowed." });
        }
        return next();
      }
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
      if (req.method === "OPTIONS") return res.sendStatus(204);
    }
    return next();
  });

  app.use(express.static(path.join(__dirname, "public"), { extensions: ["html"] }));

  async function requireAuth(req, res, next) {
    try {
      const authHeader = String(req.headers.authorization || "");
      if (!authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Missing Bearer authentication token." });
      }
      const idToken = authHeader.slice(7).trim();
      if (!idToken) return res.status(401).json({ error: "Empty Bearer token." });
      const decoded = await adminAuth.verifyIdToken(idToken);
      req.user = decoded;
      req.rawIdToken = idToken;
      return next();
    } catch (_) {
      return res.status(401).json({ error: "Invalid or expired sign-in token. Please sign in again." });
    }
  }

  function isDeveloper(user) {
    return Boolean(user && user.email === DEVELOPER_EMAIL && user.email_verified === true);
  }

  function requireDeveloper(req, res, next) {
    if (!isDeveloper(req.user)) {
      return res.status(403).json({ error: "Developer access requires verified owner sign-in." });
    }
    return next();
  }

  async function fetchLatestRelease() {
    const nowMs = nowFn();
    const nowIso = new Date(nowMs).toISOString();

    // 1. 15-min in-memory cache
    if (memReleaseCache && (nowMs - memReleaseCache.cachedAtMs) < MEM_CACHE_TTL_MS) {
      return { ...memReleaseCache.data, cacheLayer: "memory", stale: false, checkedAt: nowIso };
    }

    // 2. Developer-published release override in Firestore
    try {
      const pubSnap = await db.collection("appReleases").doc("latest").get();
      if (pubSnap.exists) {
        const data = pubSnap.data();
        if (data && data.version && data.apkUrl) {
          const out = { ...data, source: "published" };
          memReleaseCache = { data: out, cachedAtMs: nowMs };
          return { ...out, cacheLayer: "firestore-published", stale: false, checkedAt: nowIso };
        }
      }
    } catch (_) {}

    // 3. Cold-start-safe Firestore cache doc (30-min TTL)
    let staleFsData = null;
    try {
      const cacheSnap = await db.collection("systemCache").doc("latestRelease").get();
      if (cacheSnap.exists) {
        const c = cacheSnap.data();
        if (c && c.payload && c.payload.version) {
          if (nowMs - Number(c.cachedAtMs || 0) < FS_CACHE_TTL_MS) {
            memReleaseCache = { data: c.payload, cachedAtMs: nowMs };
            return { ...c.payload, cacheLayer: "firestore-cache", stale: false, checkedAt: nowIso };
          }
          staleFsData = c.payload;
        }
      }
    } catch (_) {}

    // 4. GitHub Releases API (optional GITHUB_TOKEN for 5,000 req/hr)
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    try {
      const headers = { Accept: "application/vnd.github+json", "User-Agent": "Open-OBD2-Dx-Backend/6.1" };
      if (githubToken) headers.Authorization = `Bearer ${githubToken}`;
      const resp = await fetchImpl(GITHUB_RELEASES_URL, { signal: ctrl.signal, headers });
      if (resp.ok) {
        const rel = await resp.json();
        const apkAsset = (rel.assets || []).find((a) => String(a.name || "").endsWith(".apk"));
        const ver = String(rel.tag_name || "").replace(/^v/i, "") || FALLBACK_RELEASE.version;
        const fresh = {
          version: ver,
          versionCode: parseVersionCode(ver),
          tag: String(rel.tag_name || `v${ver}`),
          apkUrl: apkAsset?.browser_download_url || rel.html_url || FALLBACK_RELEASE.apkUrl,
          sha256: String((rel.body || "").match(/\b[a-f0-9]{64}\b/i)?.[0] || FALLBACK_RELEASE.sha256),
          releaseNotes: String(rel.body || rel.name || "Release available on GitHub.").slice(0, 3800),
          publishedAt: String(rel.published_at || nowIso),
          source: "github"
        };
        memReleaseCache = { data: fresh, cachedAtMs: nowMs };
        try {
          await db.collection("systemCache").doc("latestRelease").set({ payload: fresh, cachedAtMs: nowMs });
        } catch (_) {}
        return { ...fresh, cacheLayer: "github", stale: false, checkedAt: nowIso };
      }
    } catch (_) {
    } finally {
      clearTimeout(timer);
    }

    // 5. Graceful stale fallback (memory -> stale Firestore cache -> baseline)
    const fallback = (memReleaseCache && memReleaseCache.data) || staleFsData || { ...FALLBACK_RELEASE, source: "baseline" };
    return { ...fallback, cacheLayer: "fallback", stale: true, checkedAt: nowIso };
  }

  async function callGeminiOptional(userGeminiApiKey, modelInfo, auditResult, userNote) {
    const key = String(userGeminiApiKey || "").trim();
    if (!key) return null;
    const scrubNote = scrubDiagnosticText(userNote || "");
    const payloadSummary = {
      model: {
        id: modelInfo.id,
        name: modelInfo.name,
        capKwh: modelInfo.capKwh,
        cells: modelInfo.cells,
        packVNom: modelInfo.packVNom,
        packVMin: modelInfo.packVMin,
        packVMax: modelInfo.packVMax
      },
      issues: auditResult.issues.slice(0, 25),
      baselinePatch: auditResult.patch,
      note: scrubNote.text.slice(0, 600)
    };
    const prompt = [
      "You are an EV UDS/OBD2 calibration reviewer for Tata.ev vehicles.",
      "STRICT RULES: READ-ONLY ONLY. Never propose UDS 2E,11,28,27,04,34-37,2F 3436 or secret DIDs (F190,F18C,125B,4222,4428,5246,349A,354B,3590,7283,722D).",
      "Equations may ONLY use A,B,C,D,GetBit(x,n),And(x,m),ShortSigned(a,b),if(c;t;f),Math.abs/round/min/max, digits, and + - * / % ( ) < > = ! & | ? : , .",
      "Return ONLY valid JSON matching punchev_ai_patch_v1 inside a ```json block.",
      JSON.stringify(payloadSummary)
    ].join("\n\n");

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const resp = await fetchImpl(url, {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          generationConfig: { temperature: 0.1, maxOutputTokens: 1200 },
          contents: [{ parts: [{ text: prompt }] }]
        })
      });
      if (!resp.ok) {
        throw new Error(`AI provider returned HTTP ${resp.status}`);
      }
      const data = await resp.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
      if (!rawText) throw new Error("Empty AI response");
      return validateAiPatchStrict(rawText);
    } catch (err) {
      throw new Error(sanitizeSecretError(err?.message, key));
    } finally {
      clearTimeout(timer);
    }
  }

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "punchev-care-online", version: "6.1.0" });
  });

  app.get("/api/firebase-config", (_req, res) => {
    res.json({
      apiKey: firebaseConfig.apiKey,
      appId: firebaseConfig.appId,
      authDomain: firebaseConfig.authDomain,
      messagingSenderId: firebaseConfig.messagingSenderId,
      projectId: firebaseConfig.projectId,
      storageBucket: firebaseConfig.storageBucket,
      firestoreDatabaseId: firebaseConfig.firestoreDatabaseId
    });
  });

  app.get("/api/models", (_req, res) => {
    res.json({ models: TATA_EV_MODELS });
  });

  app.get("/api/updates/latest", async (_req, res) => {
    const release = await fetchLatestRelease();
    res.json(release);
  });

  app.get("/api/me", requireAuth, (req, res) => {
    res.json({
      uid: req.user.uid,
      email: req.user.email || null,
      emailVerified: !!req.user.email_verified,
      isDeveloper: isDeveloper(req.user),
      developerContact: DEVELOPER_EMAIL
    });
  });

  // One-time PKCE S256 handoff for Android external-browser / Custom Tab sign-in (RAM-only, 120s TTL)
  app.post("/api/auth/handoff", requireAuth, (req, res) => {
    const nowMs = nowFn();
    pruneHandoffs(nowMs);
    const state = String(req.body?.state || "").trim();
    const codeChallenge = String(req.body?.codeChallenge || "").trim();
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(state)) {
      return res.status(400).json({ error: "Invalid auth state parameter." });
    }
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)) {
      return res.status(400).json({ error: "Invalid PKCE code challenge." });
    }
    const code = crypto.randomBytes(24).toString("base64url");
    handoffStore.set(sha256Hex(code), {
      idToken: req.rawIdToken,
      uid: req.user.uid,
      email: req.user.email || null,
      state,
      codeChallenge,
      expiresAtMs: nowMs + HANDOFF_TTL_MS,
      fails: 0
    });
    const redirectUrl = `punchev://auth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`;
    return res.json({ ok: true, code, state, redirectUrl, expiresIn: Math.floor(HANDOFF_TTL_MS / 1000) });
  });

  app.post("/api/auth/exchange", (req, res) => {
    const nowMs = nowFn();
    pruneHandoffs(nowMs);
    const code = String(req.body?.code || "").trim();
    const codeVerifier = String(req.body?.codeVerifier || "").trim();
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(code) || !/^[A-Za-z0-9_-]{43,128}$/.test(codeVerifier)) {
      return res.status(400).json({ error: "Invalid handoff code or verifier." });
    }
    const key = sha256Hex(code);
    const entry = handoffStore.get(key);
    if (!entry || entry.expiresAtMs <= nowMs) {
      handoffStore.delete(key);
      return res.status(404).json({ error: "Auth code expired or already used." });
    }
    const computedChallenge = sha256Base64Url(codeVerifier);
    if (!timingSafeStrEq(computedChallenge, entry.codeChallenge)) {
      entry.fails += 1;
      if (entry.fails >= 3) handoffStore.delete(key);
      return res.status(403).json({ error: "PKCE verifier mismatch." });
    }
    handoffStore.delete(key);
    return res.json({
      ok: true,
      idToken: entry.idToken,
      uid: entry.uid,
      email: entry.email,
      expiresIn: 3600
    });
  });

  app.post("/api/diagnostics/audit", requireAuth, async (req, res) => {
    try {
      const body = req.body || {};
      const rawReadings = Array.isArray(body.readings) ? body.readings : [];
      if (!rawReadings.length) {
        return res.status(400).json({ error: "Provide at least one sensor reading to audit." });
      }

      const nowMs = nowFn();
      const burst = consumeBurstToken(req.user.uid, nowMs);
      if (!burst.ok) {
        res.setHeader("Retry-After", String(burst.retryAfterSec));
        return res.status(429).json({ error: "Too many audit requests. Please wait and retry.", retryAfter: burst.retryAfterSec });
      }
      const quota = await checkAndIncrementDailyQuota(req.user.uid, nowMs);
      if (!quota.ok) {
        res.setHeader("Retry-After", String(quota.retryAfterSec));
        return res.status(429).json({ error: `Daily audit limit reached (${dailyLimit}/day).`, retryAfter: quota.retryAfterSec });
      }

      const model = getModel(body.modelId);
      const appVersion = String(body.appVersion || "6.1.0").trim().slice(0, 32) || "6.1.0";
      const escalateToDeveloper = Boolean(body.escalateToDeveloper);
      const userNote = scrubDiagnosticText(String(body.userNote || "").slice(0, 800)).text.replace(/\s+/g, " ").trim();
      const rawScrub = scrubDiagnosticText(JSON.stringify(rawReadings));
      const safeReadings = JSON.parse(rawScrub.text);

      const audit = auditReadings(safeReadings, model.id);

      let finalPatch = audit.patch;
      let patchSource = "rule-auditor";
      let aiNotice = null;
      const userGeminiApiKey = typeof body.userGeminiApiKey === "string" ? body.userGeminiApiKey.trim() : "";
      if (userGeminiApiKey) {
        try {
          const aiPatch = await callGeminiOptional(userGeminiApiKey, model, audit, userNote);
          if (aiPatch) {
            finalPatch = aiPatch;
            patchSource = "gemini-validated";
          }
        } catch (aiErr) {
          aiNotice = `AI assist unavailable (${sanitizeSecretError(aiErr.message, userGeminiApiKey)}); used built-in safe rule audit.`;
        }
      }

      const nowIso = new Date(nowMs).toISOString();
      const summaryText = `${model.shortName} (${model.capKwh} kWh): ${audit.counts.total} finding(s) — ${audit.counts.catalog_oor} OOR, ${audit.counts.industry_std} industry, ${audit.counts.vehicle_cap} capacity. ${finalPatch.formulaOverrides.length} safe override(s).${userNote ? " Note: " + userNote.slice(0, 220) : ""}`.replace(/\s+/g, " ").trim().slice(0, 2000);

      const reportRef = await db.collection("diagnosticReports").add({
        ownerId: req.user.uid,
        modelId: model.id,
        capKwh: model.capKwh,
        appVersion,
        summary: summaryText,
        issueCount: Math.min(500, Math.max(0, Math.trunc(audit.counts.total))),
        oorCount: Math.min(500, Math.max(0, Math.trunc(audit.counts.catalog_oor))),
        industryCount: Math.min(500, Math.max(0, Math.trunc(audit.counts.industry_std))),
        capacityCount: Math.min(500, Math.max(0, Math.trunc(audit.counts.vehicle_cap))),
        escalateToDeveloper,
        triageStatus: escalateToDeveloper ? "escalated" : "open",
        developerNote: "",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      const patchJson = JSON.stringify(finalPatch).slice(0, 24000);
      const patchRef = await db.collection("aiPatchHistory").add({
        ownerId: req.user.uid,
        reportId: reportRef.id,
        modelId: model.id,
        source: patchSource,
        patchFormat: "punchev_ai_patch_v1",
        patchJson,
        overrideCount: Math.trunc(finalPatch.formulaOverrides.length),
        createdAt: nowIso
      });

      return res.json({
        ok: true,
        reportId: reportRef.id,
        patchId: patchRef.id,
        source: patchSource,
        aiNotice,
        redactions: rawScrub.counts,
        audit,
        patch: finalPatch,
        developerContact: DEVELOPER_EMAIL
      });
    } catch (err) {
      console.error("audit error:", err.message);
      return res.status(500).json({ error: "Audit request failed. Please try again." });
    }
  });

  app.get("/api/reports/mine", requireAuth, async (req, res) => {
    try {
      const snap = await db.collection("diagnosticReports")
        .where("ownerId", "==", req.user.uid)
        .limit(50)
        .get();
      const reports = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return res.json({ reports });
    } catch (err) {
      console.error("reports/mine error:", err.message);
      return res.status(500).json({ error: "Could not load your reports." });
    }
  });

  // Full DPDP cloud erasure for the authenticated user
  app.delete("/api/reports/mine", requireAuth, async (req, res) => {
    try {
      const uid = req.user.uid;
      const deletedReports = await deleteCollectionByOwner("diagnosticReports", uid);
      const deletedPatches = await deleteCollectionByOwner("aiPatchHistory", uid);
      const deletedQuotas = await deleteCollectionByOwner("userQuotas", uid);
      let deletedSettings = 0;
      const sRef = db.collection("userSettings").doc(uid);
      const sSnap = await sRef.get();
      if (sSnap.exists) {
        await sRef.delete();
        deletedSettings = 1;
      }
      burstBuckets.delete(uid);
      return res.json({ ok: true, deletedReports, deletedPatches, deletedQuotas, deletedSettings });
    } catch (err) {
      console.error("delete mine error:", err.message);
      return res.status(500).json({ error: "Cloud erasure failed. Please try again." });
    }
  });

  app.get("/api/developer/reports", requireAuth, requireDeveloper, async (_req, res) => {
    try {
      const snap = await db.collection("diagnosticReports")
        .where("escalateToDeveloper", "==", true)
        .limit(100)
        .get();
      const reports = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return res.json({ reports });
    } catch (err) {
      console.error("developer/reports error:", err.message);
      return res.status(500).json({ error: "Could not load escalated reports." });
    }
  });

  app.patch("/api/developer/reports/:id", requireAuth, requireDeveloper, async (req, res) => {
    try {
      const id = String(req.params.id || "").replace(/[^A-Za-z0-9_-]/g, "");
      if (!id) return res.status(400).json({ error: "Invalid report ID." });
      const allowedStatus = new Set(["escalated", "triaged", "fixed", "closed"]);
      const status = String(req.body?.triageStatus || "triaged");
      if (!allowedStatus.has(status)) return res.status(400).json({ error: "Invalid triage status." });
      // Scrub BEFORE slicing so redaction tokens can never push length past 1000 or split a secret
      const developerNote = scrubDiagnosticText(String(req.body?.developerNote || "")).text.slice(0, 1000);
      const ref = db.collection("diagnosticReports").doc(id);
      const updatedAt = new Date(nowFn()).toISOString();
      const outcome = await db.runTransaction(async (tx) => {
        const cur = await tx.get(ref);
        if (!cur.exists) return { status: 404, error: "Report not found." };
        const curData = cur.data() || {};
        if (curData.escalateToDeveloper !== true) {
          return { status: 403, error: "Report is not escalated to the developer." };
        }
        if ((curData.triageStatus === "fixed" || curData.triageStatus === "closed") && (status === "escalated" || status === "triaged")) {
          return { status: 409, error: "Cannot revert a fixed or closed report back to escalated or triaged." };
        }
        tx.update(ref, { triageStatus: status, developerNote, updatedAt });
        return { status: 200 };
      });
      if (outcome.status !== 200) {
        return res.status(outcome.status).json({ error: outcome.error });
      }
      return res.json({ ok: true, id, triageStatus: status, developerNote, updatedAt });
    } catch (err) {
      console.error("developer/reports patch error:", err.message);
      return res.status(500).json({ error: "Failed to update report." });
    }
  });

  app.post("/api/developer/releases", requireAuth, requireDeveloper, async (req, res) => {
    try {
      const version = String(req.body?.version || "").trim().slice(0, 32);
      const tag = String(req.body?.tag || `v${version}`).trim().slice(0, 48);
      const apkUrl = String(req.body?.apkUrl || "").trim().slice(0, 512);
      const sha256 = String(req.body?.sha256 || "").trim().toLowerCase().slice(0, 128);
      const releaseNotes = String(req.body?.releaseNotes || "").trim().slice(0, 4000);
      if (!/^\d+\.\d+\.\d+/.test(version)) return res.status(400).json({ error: "Version must look like 6.1.0." });
      if (!/^https:\/\//.test(apkUrl)) return res.status(400).json({ error: "APK URL must use HTTPS." });
      if (!/^[a-f0-9]{64}$/.test(sha256)) return res.status(400).json({ error: "SHA-256 must be 64 lowercase hex chars." });
      const nowIso = new Date(nowFn()).toISOString();
      const doc = {
        version,
        versionCode: parseVersionCode(version),
        tag,
        apkUrl,
        sha256,
        releaseNotes,
        publishedAt: nowIso,
        updatedAt: nowIso
      };
      await db.collection("appReleases").doc("latest").set(doc);
      memReleaseCache = { data: { ...doc, source: "published" }, cachedAtMs: nowFn() };
      return res.json({ ok: true, release: doc });
    } catch (err) {
      console.error("developer/releases error:", err.message);
      return res.status(500).json({ error: "Failed to publish release metadata." });
    }
  });

  app.get("*", (_req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
  });

  // Clean 413 JSON response when payload exceeds 128kb
  app.use((err, _req, res, next) => {
    if (err && (err.type === "entity.too.large" || err.status === 413)) {
      return res.status(413).json({ error: "Request body exceeds 128 KB limit." });
    }
    return next(err);
  });

  return app;
}

if (require.main === module) {
  const { initializeApp, getApps } = require("firebase-admin/app");
  const { getAuth } = require("firebase-admin/auth");
  const { getFirestore } = require("firebase-admin/firestore");
  const firebaseConfig = JSON.parse(
    fs.readFileSync(path.join(__dirname, "firebase-applet-config.json"), "utf8")
  );
  const adminApp = getApps().length
    ? getApps()[0]
    : initializeApp({ projectId: firebaseConfig.projectId });
  const app = createApp({
    firebaseConfig,
    adminAuth: getAuth(adminApp),
    db: getFirestore(adminApp, firebaseConfig.firestoreDatabaseId)
  });
  const port = Number(process.env.PORT || 8080);
  const host = process.env.K_SERVICE ? "0.0.0.0" : "127.0.0.1";
  app.listen(port, host, () => {
    console.log(`Punch.ev Care Pro Online Companion listening at http://localhost:${port}`);
  });
}

module.exports = { createApp };
