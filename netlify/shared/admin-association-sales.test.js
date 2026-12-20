const assert = require("node:assert/strict");
const test = require("node:test");
const { createHandler } = require("../functions/admin-association-sales");

function createHarness({ role = "ceo", orders = [] } = {}) {
  const constraints = [];
  let collectionReadCount = 0;
  const db = {
    collection(name) {
      if (name === "users") {
        return { doc: uid => ({
          get: async () => ({ data: () => ({ role: uid === "admin-1" ? role : "" }) }),
        }) };
      }
      assert.equal(name, "association_orders");
      return {
        where(...constraint) {
          constraints.push(constraint);
          return this;
        },
        async get() {
          collectionReadCount += 1;
          const docs = orders.map(({ id, ...data }) => ({
            id,
            data: () => data,
          }));
          return { forEach: callback => docs.forEach(callback) };
        },
      };
    },
  };
  const handler = createHandler({
    getAdminFn: () => ({ firestore: () => db }),
    verifyFirebaseUserFn: async () => ({ uid: "admin-1" }),
  });
  return { handler, constraints, get collectionReadCount() { return collectionReadCount; } };
}

function request(start = "2026-12-20T00:00:00.000Z", end = "2026-12-21T00:00:00.000Z") {
  return {
    httpMethod: "POST",
    body: JSON.stringify({ start, end }),
    headers: { authorization: "Bearer test-token" },
  };
}

function responseBody(response) {
  return JSON.parse(response.body);
}

test("returns only paid, server-confirmed association sales within the requested period", async () => {
  const harness = createHarness({
    role: "Sócio",
    orders: [
      {
        id: "assoc-paid",
        status: "paid",
        paymentId: "provider-payment",
        program: "modo-liga",
        programLabel: "Modo Liga",
        planName: "Premium",
        credits: 30,
        amountCents: 7650,
        createdAt: new Date("2026-12-20T12:00:00.000Z"),
      },
      {
        id: "assoc-pending",
        status: "pending",
        paymentId: "pending-payment",
        amountCents: 7650,
        createdAt: new Date("2026-12-20T12:00:00.000Z"),
      },
      {
        id: "assoc-unverified",
        status: "paid",
        amountCents: 7650,
        createdAt: new Date("2026-12-20T12:00:00.000Z"),
      },
      {
        id: "assoc-invalid-amount",
        status: "paid",
        paymentId: "bad-amount",
        amountCents: 76.5,
        createdAt: new Date("2026-12-20T12:00:00.000Z"),
      },
    ],
  });

  const response = await harness.handler(request());
  assert.equal(response.statusCode, 200);
  assert.deepEqual(responseBody(response).orders, [{
    id: "assoc-paid",
    program: "modo-liga",
    programLabel: "Modo Liga",
    planName: "Premium",
    credits: 30,
    amountCents: 7650,
    createdAtMs: new Date("2026-12-20T12:00:00.000Z").getTime(),
  }]);
  assert.deepEqual(harness.constraints, [
    ["createdAt", ">=", new Date("2026-12-20T00:00:00.000Z")],
    ["createdAt", "<", new Date("2026-12-21T00:00:00.000Z")],
  ]);
});

test("blocks users without CEO or partner financial access before reading sales", async () => {
  const harness = createHarness({ role: "Gerente" });
  const response = await harness.handler(request());
  assert.equal(response.statusCode, 403);
  assert.equal(harness.collectionReadCount, 0);
});

test("rejects invalid or oversized reporting periods", async () => {
  const harness = createHarness();
  const invalid = await harness.handler(request("not-a-date", "2026-12-21T00:00:00.000Z"));
  const oversized = await harness.handler(request("2026-01-01T00:00:00.000Z", "2026-03-01T00:00:00.000Z"));
  assert.equal(invalid.statusCode, 400);
  assert.equal(oversized.statusCode, 400);
  assert.equal(harness.collectionReadCount, 0);
});

test("rejects methods other than POST", async () => {
  const harness = createHarness();
  const response = await harness.handler({ httpMethod: "GET" });
  assert.equal(response.statusCode, 405);
  assert.equal(harness.collectionReadCount, 0);
});
