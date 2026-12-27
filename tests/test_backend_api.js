"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { createApp } = require("../backend/server");

function makeMockDb() {
  const store = new Map(); // colName -> Map(id -> obj)
  let seq = 1;
  const colMap = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    return store.get(name);
  };
  const makeDocRef = (colName, id) => ({
    id,
    _col: colName,
    async get() {
      const data = colMap(colName).get(id);
      return {
        id,
        exists: data !== undefined,
        data: () => (data === undefined ? undefined : structuredClone(data))
      };
    },
    async set(obj) {
      colMap(colName).set(id, structuredClone(obj));
    },
    async update(patch) {
      const cur = colMap(colName).get(id);
      if (cur === undefined) throw new Error(`Doc missing: ${colName}/${id}`);
      colMap(colName).set(id, { ...cur, ...structuredClone(patch) });
    },
    async delete() {
      colMap(colName).delete(id);
    }
  });

  const db = {
    _store: store,
    collection(name) {
      return {
        doc(id) {
          return makeDocRef(name, id);
        },
        async add(obj) {
          const id = `${name}_${seq++}`;
          colMap(name).set(id, structuredClone(obj));
          return makeDocRef(name, id);
        },
        where(field, op, value) {
          assert.equal(op, "==");
          let lim = Infinity;
          const q = {
            limit(n) {
              lim = n;
              return q;
            },
            async get() {
              const docs = [];
              for (const [id, data] of colMap(name).entries()) {
                if (data && data[field] === value) {
                  docs.push({
                    id,
                    ref: makeDocRef(name, id),
                    data: () => structuredClone(data)
                  });
                  if (docs.length >= lim) break;
                }
              }
              return { docs };
            }
          };
          return q;
        }
      };
    },
    batch() {
      const ops = [];
      return {
        delete(ref) {
          ops.push(() => ref.delete());
        },
        async commit() {
          for (const op of ops) await op();
        }
      };
    },
    async runTransaction(fn) {
      db._txCount = (db._txCount || 0) + 1;
      if (typeof db._onBeforeTx === "function") await db._onBeforeTx(db._txCount);
      const txOps = [];
      const tx = {
        get: (ref) => ref.get(),
        set: (ref, obj) => txOps.push(() => ref.set(obj)),
        update: (ref, patch) => txOps.push(() => ref.update(patch))
      };
      const result = await fn(tx);
      for (const op of txOps) await op();
      return result;
    }
  };
  return db;
}

const TOKENS = {
  "tok-user-a": { uid: "userA", email: "usera@example.com", email_verified: true },
  "tok-user-b": { uid: "userB", email: "userb@example.com", email_verified: true },
  "tok-fake-dev": { uid: "fakeDev", email: "tharappeljosejames@gmail.com", email_verified: false },
  "tok-real-dev": { uid: "realDev", email: "tharappeljosejames@gmail.com", email_verified: true }
};

function makeAdminAuth() {
  return {
    async verifyIdToken(tok) {
      if (!TOKENS[tok]) throw new Error("invalid token");
      return TOKENS[tok];
    }
  };
}

const FIREBASE_CFG = {
  apiKey: "test-api-key",
  appId: "1:123:web:abc",
  authDomain: "test.firebaseapp.com",
  messagingSenderId: "123",
  projectId: "test-proj",
  storageBucket: "test.appspot.com",
  firestoreDatabaseId: "test-db"
};

async function startServer(t, extraDeps = {}) {
  const db = extraDeps.db || makeMockDb();
  const app = createApp({
    firebaseConfig: FIREBASE_CFG,
    adminAuth: makeAdminAuth(),
    db,
    isProd: extraDeps.isProd !== undefined ? extraDeps.isProd : true,
    ...extraDeps
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const port = server.address().port;
  return { base: `http://127.0.0.1:${port}`, db };
}

const SAMPLE_READINGS = [
  { key: "VECU:34FD", name: "Brake Pedal sensor 2", eq: "(A*256+B)*0.01", val: 482.02, hex: "BC4A", unit: "V" },
  { key: "BMS:3414", name: "BMS Insulation Enable", eq: "GetBit(A,2)", val: 0, hex: "01", unit: "" }
];

test("401 unauthenticated on protected routes", async (t) => {
  const { base } = await startServer(t);
  for (const [method, p] of [
    ["POST", "/api/diagnostics/audit"],
    ["GET", "/api/reports/mine"],
    ["DELETE", "/api/reports/mine"],
    ["GET", "/api/developer/reports"],
    ["POST", "/api/auth/handoff"]
  ]) {
    const resp = await fetch(`${base}${p}`, {
      method,
      headers: method === "POST" ? { "Content-Type": "application/json" } : {},
      body: method === "POST" ? JSON.stringify({}) : undefined
    });
    assert.equal(resp.status, 401, `${method} ${p} should return 401`);
  }
});

test("403 non-admin and unverified developer email blocked on /api/developer/*", async (t) => {
  const { base } = await startServer(t);
  for (const tok of ["tok-user-a", "tok-fake-dev"]) {
    const r1 = await fetch(`${base}/api/developer/reports`, {
      headers: { Authorization: `Bearer ${tok}` }
    });
    assert.equal(r1.status, 403, `${tok} should get 403 on GET /api/developer/reports`);
    const r2 = await fetch(`${base}/api/developer/reports/any`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
      body: JSON.stringify({ triageStatus: "fixed", developerNote: "nope" })
    });
    assert.equal(r2.status, 403, `${tok} should get 403 on PATCH /api/developer/reports/:id`);
  }
});

test("PATCH /api/developer/reports/:id rejects non-escalated and accepts escalated reports", async (t) => {
  const { base, db } = await startServer(t);
  await db.collection("diagnosticReports").doc("rep_priv").set({
    ownerId: "userA", modelId: "punch_ev_lr", capKwh: 35, summary: "Private",
    escalateToDeveloper: false, triageStatus: "open", createdAt: "2026-12-27T00:00:00.000Z", updatedAt: "2026-12-27T00:00:00.000Z"
  });
  await db.collection("diagnosticReports").doc("rep_esc").set({
    ownerId: "userA", modelId: "punch_ev_lr", capKwh: 35, summary: "Escalated",
    escalateToDeveloper: true, triageStatus: "escalated", createdAt: "2026-12-27T00:00:00.000Z", updatedAt: "2026-12-27T00:00:00.000Z"
  });

  const denied = await fetch(`${base}/api/developer/reports/rep_priv`, {
    method: "PATCH",
    headers: { Authorization: "Bearer tok-real-dev", "Content-Type": "application/json" },
    body: JSON.stringify({ triageStatus: "triaged", developerNote: "should fail" })
  });
  assert.equal(denied.status, 403);

  const ok = await fetch(`${base}/api/developer/reports/rep_esc`, {
    method: "PATCH",
    headers: { Authorization: "Bearer tok-real-dev", "Content-Type": "application/json" },
    body: JSON.stringify({ triageStatus: "triaged", developerNote: "Checking F190: \"ABCDEF\" and 9876543210" })
  });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.triageStatus, "triaged");
  assert.ok(!body.developerNote.includes("ABCDEF"));

  const badOpen = await fetch(`${base}/api/developer/reports/rep_esc`, {
    method: "PATCH",
    headers: { Authorization: "Bearer tok-real-dev", "Content-Type": "application/json" },
    body: JSON.stringify({ triageStatus: "open", developerNote: "invalid transition" })
  });
  assert.equal(badOpen.status, 400);

  const markFixed = await fetch(`${base}/api/developer/reports/rep_esc`, {
    method: "PATCH",
    headers: { Authorization: "Bearer tok-real-dev", "Content-Type": "application/json" },
    body: JSON.stringify({ triageStatus: "fixed", developerNote: "Patched in v6.1.0" })
  });
  assert.equal(markFixed.status, 200);

  const badRevert = await fetch(`${base}/api/developer/reports/rep_esc`, {
    method: "PATCH",
    headers: { Authorization: "Bearer tok-real-dev", "Content-Type": "application/json" },
    body: JSON.stringify({ triageStatus: "escalated", developerNote: "should fail" })
  });
  assert.equal(badRevert.status, 409);
});

test("rate limiting: burst (>5) and daily quota (dailyAuditLimit=2) return 429 with Retry-After", async (t) => {
  const { base: dailyBase } = await startServer(t, { dailyAuditLimit: 2 });
  for (let i = 0; i < 2; i++) {
    const r = await fetch(`${dailyBase}/api/diagnostics/audit`, {
      method: "POST",
      headers: { Authorization: "Bearer tok-user-a", "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: "punch_ev_lr", readings: SAMPLE_READINGS })
    });
    assert.equal(r.status, 200);
  }
  const daily429 = await fetch(`${dailyBase}/api/diagnostics/audit`, {
    method: "POST",
    headers: { Authorization: "Bearer tok-user-a", "Content-Type": "application/json" },
    body: JSON.stringify({ modelId: "punch_ev_lr", readings: SAMPLE_READINGS })
  });
  assert.equal(daily429.status, 429);
  assert.ok(Number(daily429.headers.get("retry-after")) >= 60);

  const { base: burstBase } = await startServer(t, { dailyAuditLimit: 100 });
  for (let i = 0; i < 5; i++) {
    const r = await fetch(`${burstBase}/api/diagnostics/audit`, {
      method: "POST",
      headers: { Authorization: "Bearer tok-user-a", "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: "punch_ev_lr", readings: SAMPLE_READINGS })
    });
    assert.equal(r.status, 200);
  }
  const burst429 = await fetch(`${burstBase}/api/diagnostics/audit`, {
    method: "POST",
    headers: { Authorization: "Bearer tok-user-a", "Content-Type": "application/json" },
    body: JSON.stringify({ modelId: "punch_ev_lr", readings: SAMPLE_READINGS })
  });
  assert.equal(burst429.status, 429);
  assert.ok(Number(burst429.headers.get("retry-after")) >= 1);
});

test("DELETE /api/reports/mine erases only caller docs across all user collections", async (t) => {
  const { base, db } = await startServer(t);
  await db.collection("diagnosticReports").doc("ra").set({ ownerId: "userA", summary: "A" });
  await db.collection("diagnosticReports").doc("rb").set({ ownerId: "userB", summary: "B" });
  await db.collection("aiPatchHistory").doc("pa").set({ ownerId: "userA", patchJson: "{}" });
  await db.collection("aiPatchHistory").doc("pb").set({ ownerId: "userB", patchJson: "{}" });
  await db.collection("userQuotas").doc("qa").set({ ownerId: "userA", count: 1 });
  await db.collection("userQuotas").doc("qb").set({ ownerId: "userB", count: 1 });
  await db.collection("userSettings").doc("userA").set({ uid: "userA", modelId: "punch_ev_lr" });
  await db.collection("userSettings").doc("userB").set({ uid: "userB", modelId: "punch_ev_lr" });

  const resp = await fetch(`${base}/api/reports/mine`, {
    method: "DELETE",
    headers: { Authorization: "Bearer tok-user-a" }
  });
  assert.equal(resp.status, 200);
  const out = await resp.json();
  assert.equal(out.deletedReports, 1);
  assert.equal(out.deletedPatches, 1);
  assert.equal(out.deletedQuotas, 1);
  assert.equal(out.deletedSettings, 1);

  assert.equal((await db.collection("diagnosticReports").doc("ra").get()).exists, false);
  assert.equal((await db.collection("diagnosticReports").doc("rb").get()).exists, true);
  assert.equal((await db.collection("aiPatchHistory").doc("pb").get()).exists, true);
  assert.equal((await db.collection("userQuotas").doc("qb").get()).exists, true);
  assert.equal((await db.collection("userSettings").doc("userB").get()).exists, true);
});

test("quoted & unquoted secret DID scrubbing + Gemini fallback without leaking API key", async (t) => {
  const secretKey = "AIzaSyFakeSecretTestKey1234567890ABCD";
  let seenGeminiPrompt = "";
  const fetchImpl = async (url, opts) => {
    if (String(url).includes("generativelanguage.googleapis.com")) {
      seenGeminiPrompt = JSON.parse(opts.body).contents[0].parts[0].text;
      throw new Error(`network failure contacting ${url} with key ${secretKey}`);
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  const { base, db } = await startServer(t, { fetchImpl });

  const resp = await fetch(`${base}/api/diagnostics/audit`, {
    method: "POST",
    headers: { Authorization: "Bearer tok-user-a", "Content-Type": "application/json" },
    body: JSON.stringify({
      modelId: "punch_ev_lr",
      readings: [
        ...SAMPLE_READINGS,
        { key: "BMS:F190", name: "VIN", eq: "A", val: 1, hex: "DEADBEEF" }
      ],
      userNote: 'Check F190: "MAT627000TEST1234" and F18C=9988776655 email owner@example.com',
      userGeminiApiKey: secretKey
    })
  });
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.source, "rule-auditor");
  assert.ok(data.aiNotice && data.aiNotice.includes("safe rule audit"));
  assert.ok(!data.aiNotice.includes(secretKey), "API key must NEVER leak in aiNotice");
  assert.ok(!data.aiNotice.includes("key=AIza"), "key query param must NEVER leak");
  assert.ok(!seenGeminiPrompt.includes("MAT627000TEST1234"), "quoted F190 scrubbed from prompt");
  assert.ok(!seenGeminiPrompt.includes("9988776655"), "unquoted F18C scrubbed from prompt");
  assert.ok(!seenGeminiPrompt.includes("owner@example.com"), "email scrubbed from prompt");
  assert.ok(!seenGeminiPrompt.includes("DEADBEEF"), "F190 reading dropped/scrubbed");

  const stored = (await db.collection("diagnosticReports").doc(data.reportId).get()).data();
  assert.ok(!stored.summary.includes("MAT627000TEST1234"));
  assert.ok(!stored.summary.includes("9988776655"));
  assert.ok(!stored.summary.includes("owner@example.com"));
  assert.ok(!stored.summary.includes(secretKey));
});

test("PKCE handoff -> exchange succeeds once, rejects replay, bad verifier, and invalid params", async (t) => {
  const { base } = await startServer(t);
  const verifier = crypto.randomBytes(32).toString("base64url");
  const wrongVerifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const state = crypto.randomBytes(24).toString("base64url");

  // Invalid state/challenge -> 400
  const badHandoff = await fetch(`${base}/api/auth/handoff`, {
    method: "POST",
    headers: { Authorization: "Bearer tok-user-a", "Content-Type": "application/json" },
    body: JSON.stringify({ state: "short", codeChallenge: "short" })
  });
  assert.equal(badHandoff.status, 400);

  // Valid handoff
  const okHandoff = await fetch(`${base}/api/auth/handoff`, {
    method: "POST",
    headers: { Authorization: "Bearer tok-user-a", "Content-Type": "application/json" },
    body: JSON.stringify({ state, codeChallenge: challenge })
  });
  assert.equal(okHandoff.status, 200);
  const { code, redirectUrl } = await okHandoff.json();
  assert.ok(redirectUrl.startsWith("punchev://auth/callback?"));

  // Wrong verifier -> 403
  const badEx = await fetch(`${base}/api/auth/exchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, codeVerifier: wrongVerifier })
  });
  assert.equal(badEx.status, 403);

  // Valid verifier -> 200
  const okEx = await fetch(`${base}/api/auth/exchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, codeVerifier: verifier })
  });
  assert.equal(okEx.status, 200);
  const exData = await okEx.json();
  assert.equal(exData.idToken, "tok-user-a");
  assert.equal(exData.uid, "userA");

  // Replay -> 404
  const replay = await fetch(`${base}/api/auth/exchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, codeVerifier: verifier })
  });
  assert.equal(replay.status, 404);
});

test("GitHub release cache layers: memory hit, Firestore 30m cold-start hit, stale fallback on 403", async (t) => {
  let nowMs = Date.UTC(2026, 11, 27, 5, 0, 0);
  let ghCalls = 0;
  let ghStatus = 200;
  const fetchImpl = async () => {
    ghCalls += 1;
    if (ghStatus !== 200) return { ok: false, status: ghStatus };
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          tag_name: "v6.1.0",
          body: "Release sha " + "b".repeat(64),
          published_at: "2026-12-27T04:00:00.000Z",
          html_url: "https://github.com/tharappeljosejames/Open-OBD2-Dx/releases/tag/v6.1.0",
          assets: [{ name: "TataEV_Care_Pro_v6_1_0.apk", browser_download_url: "https://github.com/tharappeljosejames/Open-OBD2-Dx/releases/download/v6.1.0/TataEV_Care_Pro_v6_1_0.apk" }]
        };
      }
    };
  };

  const db = makeMockDb();
  const s1 = await startServer(t, { db, fetchImpl, nowFn: () => nowMs });
  const r1 = await (await fetch(`${s1.base}/api/updates/latest`)).json();
  assert.equal(r1.cacheLayer, "github");
  assert.equal(r1.stale, false);
  assert.equal(r1.version, "6.1.0");
  assert.equal(ghCalls, 1);

  // Memory cache hit within 15 min
  nowMs += 5 * 60 * 1000;
  const r2 = await (await fetch(`${s1.base}/api/updates/latest`)).json();
  assert.equal(r2.cacheLayer, "memory");
  assert.equal(ghCalls, 1);

  // Fresh app instance (cold start) hits Firestore 30-min cache
  const s2 = await startServer(t, { db, fetchImpl, nowFn: () => nowMs });
  const r3 = await (await fetch(`${s2.base}/api/updates/latest`)).json();
  assert.equal(r3.cacheLayer, "firestore-cache");
  assert.equal(r3.stale, false);
  assert.equal(ghCalls, 1);

  // Advance past 30 min and simulate GitHub 403 rate limit -> stale fallback
  nowMs += 40 * 60 * 1000;
  ghStatus = 403;
  const s3 = await startServer(t, { db, fetchImpl, nowFn: () => nowMs });
  const r4 = await (await fetch(`${s3.base}/api/updates/latest`)).json();
  assert.equal(r4.cacheLayer, "fallback");
  assert.equal(r4.stale, true);
  assert.equal(r4.version, "6.1.0");
  assert.equal(ghCalls, 2);
});

test("strict CORS allowlist in production and 128kb JSON payload limit", async (t) => {
  const { base } = await startServer(t, { isProd: true });

  const allowed = await fetch(`${base}/api/diagnostics/audit`, {
    method: "OPTIONS",
    headers: { Origin: "https://appassets.androidplatform.net" }
  });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://appassets.androidplatform.net");
  assert.ok((allowed.headers.get("access-control-allow-methods") || "").includes("DELETE"));

  for (const badOrigin of ["null", "https://evil.example", "http://localhost:3000"]) {
    const denied = await fetch(`${base}/api/diagnostics/audit`, {
      method: "OPTIONS",
      headers: { Origin: badOrigin }
    });
    assert.equal(denied.status, 403, `Origin ${badOrigin} must be blocked in production`);
  }

  const huge = await fetch(`${base}/api/diagnostics/audit`, {
    method: "POST",
    headers: { Authorization: "Bearer tok-user-a", "Content-Type": "application/json" },
    body: JSON.stringify({ modelId: "punch_ev_lr", userNote: "x".repeat(140 * 1024), readings: SAMPLE_READINGS })
  });
  assert.equal(huge.status, 413);
});

test("developerNote is scrubbed BEFORE slicing to <=1000 chars (no redaction overflow or split secret)", async (t) => {
  const { base, db } = await startServer(t);
  await db.collection("diagnosticReports").doc("rep_scrub").set({
    ownerId: "userA", modelId: "punch_ev_lr", capKwh: 35, summary: "Escalated",
    escalateToDeveloper: true, triageStatus: "escalated", createdAt: "2026-12-27T00:00:00.000Z", updatedAt: "2026-12-27T00:00:00.000Z"
  });

  // Phone number starts at index 994 (straddling 1000) and expands to [REDACTED_PHONE] (16 chars)
  const noteWithBoundarySecret = "a".repeat(993) + " 9876543210";
  const resp = await fetch(`${base}/api/developer/reports/rep_scrub`, {
    method: "PATCH",
    headers: { Authorization: "Bearer tok-real-dev", "Content-Type": "application/json" },
    body: JSON.stringify({ triageStatus: "triaged", developerNote: noteWithBoundarySecret })
  });
  assert.equal(resp.status, 200);
  const body = await resp.json();
  assert.ok(body.developerNote.length <= 1000, `expected <=1000 chars, got ${body.developerNote.length}`);
  assert.ok(!body.developerNote.includes("987654"), "partial phone prefix must NOT survive");

  const stored = (await db.collection("diagnosticReports").doc("rep_scrub").get()).data();
  assert.equal(stored.developerNote.length, 1000);
  assert.ok(!stored.developerNote.includes("987654"));
});

test("PATCH /api/developer/reports/:id uses transaction and rejects concurrent delete or de-escalation", async (t) => {
  const { base, db } = await startServer(t);
  await db.collection("diagnosticReports").doc("rep_race_del").set({
    ownerId: "userA", modelId: "punch_ev_lr", capKwh: 35, summary: "Race del",
    escalateToDeveloper: true, triageStatus: "escalated", createdAt: "2026-12-27T00:00:00.000Z", updatedAt: "2026-12-27T00:00:00.000Z"
  });
  await db.collection("diagnosticReports").doc("rep_race_deesc").set({
    ownerId: "userA", modelId: "punch_ev_lr", capKwh: 35, summary: "Race deesc",
    escalateToDeveloper: true, triageStatus: "escalated", createdAt: "2026-12-27T00:00:00.000Z", updatedAt: "2026-12-27T00:00:00.000Z"
  });

  // Simulate user DELETE /api/reports/mine completing just as triage transaction starts
  db._onBeforeTx = async (n) => {
    if (n === 1) await db.collection("diagnosticReports").doc("rep_race_del").delete();
    if (n === 2) await db.collection("diagnosticReports").doc("rep_race_deesc").update({ escalateToDeveloper: false, triageStatus: "open" });
  };

  const rDel = await fetch(`${base}/api/developer/reports/rep_race_del`, {
    method: "PATCH",
    headers: { Authorization: "Bearer tok-real-dev", "Content-Type": "application/json" },
    body: JSON.stringify({ triageStatus: "triaged", developerNote: "Late triage" })
  });
  assert.equal(rDel.status, 404);
  assert.equal(db._txCount, 1);
  assert.equal((await db.collection("diagnosticReports").doc("rep_race_del").get()).exists, false);

  const rDeesc = await fetch(`${base}/api/developer/reports/rep_race_deesc`, {
    method: "PATCH",
    headers: { Authorization: "Bearer tok-real-dev", "Content-Type": "application/json" },
    body: JSON.stringify({ triageStatus: "triaged", developerNote: "Late triage" })
  });
  assert.equal(rDeesc.status, 403);
  assert.equal(db._txCount, 2);
  assert.equal((await db.collection("diagnosticReports").doc("rep_race_deesc").get()).data().triageStatus, "open");
});
