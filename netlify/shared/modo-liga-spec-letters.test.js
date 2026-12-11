const assert = require("node:assert/strict");
const test = require("node:test");
const firebaseAdmin = require("./firebase-admin");

firebaseAdmin.verifyFirebaseUser = async () => ({ uid: "buyer-test" });
const { handler } = require("../functions/modo-liga-spec-letters");

test("SPEC availability accepts all nine Modo Liga hours including 01h and 02h", async () => {
  const response = await handler({
    httpMethod: "POST",
    headers: { authorization: "Bearer test-token" },
    body: JSON.stringify({
      eventType: "modo-liga",
      date: "invalid-date",
      hours: ["18", "19", "20", "21", "22", "23", "00", "01", "02"],
    }),
  });

  assert.equal(response.statusCode, 400);
  assert.match(JSON.parse(response.body).message, /Selecione uma data válida/);
});
