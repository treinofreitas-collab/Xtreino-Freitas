const test = require("node:test");
const assert = require("node:assert/strict");
const { createHandler, getObjectPath, isCampSeason8, isOwnedUploadPath } =
  require("../functions/camp-season-8-banner-logo");

const BUCKET_NAME = "freitas-test.firebasestorage.app";
const OBJECT_PATH = "teams/camp-freitas/logos/TEAM_1735000000000";
const LOGO_URL = `https://firebasestorage.googleapis.com/v0/b/${BUCKET_NAME}/o/${encodeURIComponent(OBJECT_PATH)}?alt=media&token=not-used`;

function eventFor(registrationId = "registration-1") {
  return {
    httpMethod: "POST",
    headers: { authorization: "Bearer test-id-token" },
    body: JSON.stringify({ registrationId }),
  };
}

function makeHarness(registration, { uid = "buyer-1", fileBytes = Buffer.from("logo-bytes") } = {}) {
  let downloadedPath = null;
  const registrationSnapshot = {
    exists: Boolean(registration),
    data: () => registration,
  };
  const admin = {
    firestore: () => ({
      collection: collectionName => ({
        doc: documentId => ({
          get: async () => collectionName === "registrations" && documentId === "registration-1"
            ? registrationSnapshot
            : { exists: false },
        }),
      }),
    }),
    storage: () => ({
      name: BUCKET_NAME,
      file: path => {
        downloadedPath = path;
        return {
          name: path,
          getMetadata: async () => [{ size: String(fileBytes.byteLength), contentType: "image/png" }],
          download: async () => [fileBytes],
        };
      },
    }),
  };
  return {
    handler: createHandler({
      getAdminFn: () => admin,
      verifyFirebaseUserFn: async () => ({ uid }),
    }),
    getDownloadedPath: () => downloadedPath,
  };
}

test("proxies a confirmed Camp Season 8 logo only to the registration owner", async () => {
  const harness = makeHarness({
    userId: "buyer-1",
    eventType: "camp-freitas",
    title: "CAMPEONATO SEASON 8 - Slot 1",
    status: "paid",
    teamLogoUrl: LOGO_URL,
    teamLogoUploadedAtPurchase: true,
  });

  const response = await harness.handler(eventFor());
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["Content-Type"], "image/png");
  assert.equal(response.isBase64Encoded, true);
  assert.deepEqual(Buffer.from(response.body, "base64"), Buffer.from("logo-bytes"));
  assert.equal(harness.getDownloadedPath(), OBJECT_PATH);
});

test("rejects another user's registration before reading Storage", async () => {
  const harness = makeHarness({
    userId: "someone-else",
    eventType: "camp-freitas",
    title: "Camp Season 8",
    status: "paid",
    teamLogoUrl: LOGO_URL,
    teamLogoUploadedAtPurchase: true,
  });
  const response = await harness.handler(eventFor());
  assert.equal(response.statusCode, 403);
  assert.equal(harness.getDownloadedPath(), null);
});

test("rejects pending registrations and logos not uploaded at purchase", async () => {
  const pending = makeHarness({
    userId: "buyer-1", eventType: "camp-freitas", title: "Camp Season 8",
    status: "pending", teamLogoUrl: LOGO_URL, teamLogoUploadedAtPurchase: true,
  });
  assert.equal((await pending.handler(eventFor())).statusCode, 409);

  const savedLogo = makeHarness({
    userId: "buyer-1", eventType: "camp-freitas", title: "Camp Season 8",
    status: "paid", teamLogoUrl: LOGO_URL, teamLogoUploadedAtPurchase: false,
  });
  assert.equal((await savedLogo.handler(eventFor())).statusCode, 403);
});

test("rejects non-Season-8 registrations and upload paths outside the owner's event", async () => {
  const otherEvent = makeHarness({
    userId: "buyer-1", eventType: "camp-freitas", title: "Camp Season 7",
    status: "paid", teamLogoUrl: LOGO_URL, teamLogoUploadedAtPurchase: true,
  });
  assert.equal((await otherEvent.handler(eventFor())).statusCode, 403);

  const wrongPathUrl = `https://firebasestorage.googleapis.com/v0/b/${BUCKET_NAME}/o/${encodeURIComponent("teams/modo-liga/logos/foreign.png")}?alt=media`;
  const wrongPath = makeHarness({
    userId: "buyer-1", eventType: "camp-freitas", title: "Camp Season 8",
    status: "paid", teamLogoUrl: wrongPathUrl, teamLogoUploadedAtPurchase: true,
  });
  assert.equal((await wrongPath.handler(eventFor())).statusCode, 403);
});

test("validates safe Firebase paths and image event identity", () => {
  assert.equal(getObjectPath(LOGO_URL, BUCKET_NAME), OBJECT_PATH);
  assert.equal(getObjectPath(LOGO_URL, "other.firebasestorage.app"), null);
  assert.equal(isOwnedUploadPath(OBJECT_PATH, { eventType: "camp-freitas" }, "buyer-1"), true);
  assert.equal(isOwnedUploadPath("teams/modo-liga/logos/logo.png", { eventType: "camp-freitas" }, "buyer-1"), false);
  assert.equal(isCampSeason8({ title: "Campeonato Season 8" }), true);
  assert.equal(isCampSeason8({ title: "Camp Season 7" }), false);
});
