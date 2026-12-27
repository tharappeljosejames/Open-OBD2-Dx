"use strict";
/**
 * Firestore Security Rules unit tests using @firebase/rules-unit-testing.
 * Run with Firestore Emulator:
 *   npm i -D @firebase/rules-unit-testing firebase
 *   firebase emulators:exec --only firestore "node tests/firestore.rules.test.js"
 * Set REQUIRE_RULES_TESTS=1 in CI to fail if the package is missing.
 */
const fs = require("fs");
const path = require("path");

async function main() {
  let testing;
  try {
    testing = require("@firebase/rules-unit-testing");
  } catch (_) {
    const msg = "SKIP: @firebase/rules-unit-testing not installed (emulator suite ready for CI/local).";
    if (process.env.REQUIRE_RULES_TESTS === "1") {
      console.error(`ERROR: ${msg}`);
      process.exit(1);
    }
    console.log(msg);
    return;
  }

  const { initializeTestEnvironment, assertSucceeds, assertFails } = testing;
  const rules = fs.readFileSync(path.resolve(__dirname, "..", "firestore.rules"), "utf8");
  const testEnv = await initializeTestEnvironment({
    projectId: "punchev-rules-test",
    firestore: { rules, host: "127.0.0.1", port: 8080 }
  });

  const NOW = "2026-12-27T05:00:00.000Z";
  const T1 = "2026-12-27T05:01:00.000Z";
  const T2 = "2026-12-27T05:02:00.000Z";
  const T3 = "2026-12-27T05:03:00.000Z";
  const baseReport = (ownerId, escalate = false, status = "open") => ({
    ownerId,
    modelId: "punch_ev_lr",
    capKwh: 35,
    appVersion: "6.1.0",
    summary: "Punch.ev LR audit summary",
    issueCount: 3,
    oorCount: 1,
    industryCount: 1,
    capacityCount: 1,
    escalateToDeveloper: escalate,
    triageStatus: status,
    developerNote: "",
    createdAt: NOW,
    updatedAt: NOW
  });

  try {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const sdb = ctx.firestore();
      await sdb.collection("diagnosticReports").doc("r_owner_open").set(baseReport("userA", false, "open"));
      await sdb.collection("diagnosticReports").doc("r_owner_esc").set(baseReport("userA", true, "escalated"));
      await sdb.collection("diagnosticReports").doc("r_owner_triaged").set(baseReport("userA", true, "triaged"));
      await sdb.collection("diagnosticReports").doc("r_owner_fixed").set(baseReport("userA", true, "fixed"));
      await sdb.collection("diagnosticReports").doc("r_owner_del").set(baseReport("userA", false, "open"));
      await sdb.collection("aiPatchHistory").doc("p_a").set({ ownerId: "userA", reportId: "r_owner_open", modelId: "punch_ev_lr", source: "rule-auditor", patchFormat: "punchev_ai_patch_v1", patchJson: "{}", overrideCount: 0, createdAt: NOW });
      await sdb.collection("appReleases").doc("latest").set({ version: "6.1.0", versionCode: 610, tag: "v6.1.0", apkUrl: "https://github.com/tharappeljosejames/Open-OBD2-Dx/releases", sha256: "a".repeat(64), publishedAt: NOW, updatedAt: NOW });
      await sdb.collection("appReleases").doc("draft").set({ version: "6.2.0", versionCode: 620, tag: "v6.2.0-draft" });
      await sdb.collection("systemCache").doc("latestRelease").set({ payload: {}, cachedAtMs: 1 });
      await sdb.collection("userQuotas").doc("userA_20261227").set({ ownerId: "userA", day: "2026-12-27", count: 1, updatedAt: NOW });
    });

    const unauth = testEnv.unauthenticatedContext().firestore();
    const userA = testEnv.authenticatedContext("userA", { email: "usera@example.com", email_verified: true }).firestore();
    const userB = testEnv.authenticatedContext("userB", { email: "userb@example.com", email_verified: true }).firestore();
    const fakeDev = testEnv.authenticatedContext("fakeDev", { email: "tharappeljosejames@gmail.com", email_verified: false }).firestore();
    const dev = testEnv.authenticatedContext("realDev", { email: "tharappeljosejames@gmail.com", email_verified: true }).firestore();

    // Unauthenticated denied everywhere
    await assertFails(unauth.collection("diagnosticReports").doc("r_owner_open").get());
    await assertFails(unauth.collection("appReleases").doc("latest").get());
    await assertFails(unauth.collection("systemCache").doc("latestRelease").get());

    // Client-direct report creation blocked (must go through scrubbing backend)
    await assertFails(userA.collection("diagnosticReports").doc("forged").set(baseReport("userA", false, "open")));

    // Cross-UID isolation (get, list, update, delete)
    await assertSucceeds(userA.collection("diagnosticReports").doc("r_owner_open").get());
    await assertSucceeds(userA.collection("diagnosticReports").where("ownerId", "==", "userA").get());
    await assertFails(userA.collection("diagnosticReports").get());
    await assertFails(userB.collection("diagnosticReports").doc("r_owner_open").get());
    await assertFails(userB.collection("diagnosticReports").doc("r_owner_open").update({ escalateToDeveloper: true, triageStatus: "escalated", updatedAt: T1 }));
    await assertFails(userB.collection("diagnosticReports").doc("r_owner_open").delete());

    // aiPatchHistory owner read ok; cross-UID & all client writes denied
    await assertSucceeds(userA.collection("aiPatchHistory").doc("p_a").get());
    await assertSucceeds(userA.collection("aiPatchHistory").where("ownerId", "==", "userA").get());
    await assertFails(userB.collection("aiPatchHistory").doc("p_a").get());
    await assertFails(userA.collection("aiPatchHistory").doc("p_a").delete());
    await assertFails(userA.collection("aiPatchHistory").doc("p_new").set({ ownerId: "userA" }));

    // Owner update: escalate & de-escalate allowed while open/escalated
    await assertSucceeds(userA.collection("diagnosticReports").doc("r_owner_open").update({
      escalateToDeveloper: true, triageStatus: "escalated", updatedAt: T1
    }));
    await assertSucceeds(userA.collection("diagnosticReports").doc("r_owner_open").update({
      escalateToDeveloper: false, triageStatus: "open", updatedAt: T2
    }));

    // Owner summary overwrite, uncoupled state, admin status, immutable fields & bad timestamps rejected
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_open").update({
      summary: "spoofed unscrubbed VIN MAT627000", updatedAt: T3
    }));
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_open").update({
      escalateToDeveloper: false, triageStatus: "escalated", updatedAt: T3
    }));
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_open").update({
      escalateToDeveloper: true, triageStatus: "triaged", updatedAt: T3
    }));
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_open").update({
      ownerId: "userB", updatedAt: T3
    }));
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_open").update({
      modelId: "nexon_ev_lr", updatedAt: T3
    }));
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_open").update({
      capKwh: 45, updatedAt: T3
    }));
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_open").update({
      developerNote: "forged", updatedAt: T3
    }));
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_open").update({
      createdAt: T1, updatedAt: T3
    }));
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_open").update({
      issueCount: 1.5, updatedAt: T3
    }));
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_open").update({
      extraField: "nope", updatedAt: T3
    }));
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_triaged").update({
      escalateToDeveloper: false, triageStatus: "open", updatedAt: T3
    }));
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_open").update({
      escalateToDeveloper: true, triageStatus: "escalated", updatedAt: "9999-99-99T99:99:99Z"
    }));
    await assertFails(userA.collection("diagnosticReports").doc("r_owner_open").update({
      escalateToDeveloper: true, triageStatus: "escalated", updatedAt: "not-a-timestamp"
    }));

    // Owner delete allowed; admin delete denied
    await assertFails(dev.collection("diagnosticReports").doc("r_owner_del").delete());
    await assertSucceeds(userA.collection("diagnosticReports").doc("r_owner_del").delete());

    // Forged unverified developer email denied
    await assertFails(fakeDev.collection("diagnosticReports").doc("r_owner_esc").get());
    await assertFails(fakeDev.collection("diagnosticReports").doc("r_owner_esc").update({ triageStatus: "fixed", updatedAt: NOW }));

    // Verified developer allowed ONLY on escalated reports with valid transitions
    await assertFails(dev.collection("diagnosticReports").doc("r_owner_open").get());
    await assertSucceeds(dev.collection("diagnosticReports").doc("r_owner_esc").get());
    await assertSucceeds(dev.collection("diagnosticReports").where("escalateToDeveloper", "==", true).get());
    await assertSucceeds(dev.collection("diagnosticReports").doc("r_owner_esc").update({
      triageStatus: "triaged", developerNote: "Investigating", updatedAt: T3
    }));
    await assertFails(dev.collection("diagnosticReports").doc("r_owner_esc").update({
      triageStatus: "open", developerNote: "bad", updatedAt: T3
    }));
    await assertFails(dev.collection("diagnosticReports").doc("r_owner_esc").update({
      summary: "tamper", updatedAt: T3
    }));
    await assertFails(dev.collection("diagnosticReports").doc("r_owner_esc").update({
      escalateToDeveloper: false, updatedAt: T3
    }));
    await assertFails(dev.collection("diagnosticReports").doc("r_owner_fixed").update({
      triageStatus: "escalated", updatedAt: T3
    }));
    await assertFails(dev.collection("diagnosticReports").doc("r_owner_fixed").update({
      triageStatus: "triaged", updatedAt: T3
    }));
    await assertFails(dev.collection("diagnosticReports").doc("r_owner_esc").update({
      triageStatus: "triaged", developerNote: "x".repeat(1001), updatedAt: T3
    }));
    await assertFails(userA.collection("aiPatchHistory").doc("p_a").update({ overrideCount: 1 }));
    await assertFails(userB.collection("aiPatchHistory").where("ownerId", "==", "userA").get());

    // appReleases: 'latest' readable by auth; 'draft', list, and writes denied
    await assertSucceeds(userA.collection("appReleases").doc("latest").get());
    await assertFails(userA.collection("appReleases").doc("draft").get());
    await assertFails(userA.collection("appReleases").get());
    await assertFails(userA.collection("appReleases").doc("latest").set({ version: "9.9.9" }));

    // Server-only collections blocked (read & write)
    await assertFails(userA.collection("systemCache").doc("latestRelease").get());
    await assertFails(userA.collection("systemCache").doc("latestRelease").set({ payload: {} }));
    await assertFails(userA.collection("userQuotas").doc("userA_20261227").get());
    await assertFails(userA.collection("userQuotas").doc("userA_20261227").set({ count: 0 }));

    // userSettings strict schema, update uid re-assertion, delete, & no list
    await assertSucceeds(userA.collection("userSettings").doc("userA").set({
      uid: "userA", modelId: "punch_ev_lr", onlineSyncEnabled: false, autoCheckUpdates: true, updatedAt: NOW
    }));
    await assertSucceeds(userA.collection("userSettings").doc("userA").update({
      onlineSyncEnabled: true, updatedAt: T1
    }));
    await assertFails(userA.collection("userSettings").doc("userA").update({
      uid: "userB", updatedAt: T2
    }));
    await assertFails(userA.collection("userSettings").doc("userA").update({
      modelId: "INVALID MODEL!", updatedAt: T2
    }));
    await assertFails(userA.collection("userSettings").doc("userA").update({
      onlineSyncEnabled: "yes", updatedAt: T2
    }));
    await assertFails(userA.collection("userSettings").get());
    await assertFails(userB.collection("userSettings").doc("userA").get());
    await assertFails(userB.collection("userSettings").doc("userA").set({
      uid: "userA", modelId: "punch_ev_lr", onlineSyncEnabled: false, autoCheckUpdates: true, updatedAt: NOW
    }));
    await assertFails(userA.collection("userSettings").doc("userA").set({
      uid: "userA", modelId: "punch_ev_lr", onlineSyncEnabled: false, autoCheckUpdates: true, updatedAt: "2026-13-45T25:99:99Z"
    }));
    await assertSucceeds(userA.collection("userSettings").doc("userA").delete());

    console.log("FIRESTORE RULES UNIT TESTS: ALL PASSED");
  } finally {
    await testEnv.cleanup();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
