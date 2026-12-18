const test = require("node:test");
const assert = require("node:assert/strict");
const firebase = require("./firebase-admin");

function fakeDatabase(seed = {}) {
  let records = new Map(Object.entries(structuredClone(seed)));
  let queue = Promise.resolve();
  function doc(path) {
    return {
      path,
      id: path.split("/").pop(),
      get: async () => snapshot(path),
      update: async patch => records.set(path, { ...records.get(path), ...structuredClone(patch) }),
    };
  }
  function snapshot(path) {
    const exists = records.has(path);
    const data = structuredClone(records.get(path));
    return { exists, ref: doc(path), id: path.split("/").pop(), data: () => structuredClone(data) };
  }
  const db = {
    collection: name => ({ doc: id => doc(`${name}/${id}`) }),
    read: path => structuredClone(records.get(path)),
    runTransaction: task => {
      const job = queue.then(async () => {
        const writes = [];
        const transaction = {
          get: async ref => snapshot(ref.path),
          create: (ref, data) => writes.push(["create", ref.path, structuredClone(data)]),
          update: (ref, data) => writes.push(["update", ref.path, structuredClone(data)]),
          set: (ref, data, options = {}) => writes.push(["set", ref.path, structuredClone(data), options]),
        };
        const result = await task(transaction);
        const next = new Map(records);
        for (const [kind, path, data, options] of writes) {
          if (kind === "create" && next.has(path)) throw new Error(`duplicate ${path}`);
          if (kind === "update" && !next.has(path)) throw new Error(`missing ${path}`);
          if (kind === "set" && options.merge && next.has(path)) {
            next.set(path, { ...next.get(path), ...data });
          } else if (kind === "update" || kind === "set") {
            next.set(path, { ...next.get(path), ...data });
          } else {
            next.set(path, data);
          }
        }
        records = next;
        return result;
      });
      queue = job.catch(() => {});
      return job;
    },
  };
  return db;
}

const firestore = () => currentDb;
firestore.FieldValue = { serverTimestamp: () => 1234 };
let currentDb;
const originalVerifyFirebaseUser = firebase.verifyFirebaseUser;
firebase.getAdmin = () => ({ firestore });
const {
  createAssociationCheckout,
  getAssociationPlan,
  settleAssociationPayment,
  consumeAssociationLots,
  carryAssociationLots,
} = require("./association-purchases");

test("association plan catalog uses the approved fixed price and quota", () => {
  assert.deepEqual(
    (({ planName, credits, amountCents }) => ({ planName, credits, amountCents }))(
      getAssociationPlan("treino-freitas", "bronze"),
    ),
    { planName: "Bronze", credits: 10, amountCents: 890 },
  );
  assert.deepEqual(
    (({ planName, credits, amountCents }) => ({ planName, credits, amountCents }))(
      getAssociationPlan("modo-liga", "premium"),
    ),
    { planName: "Premium", credits: 30, amountCents: 7650 },
  );
  assert.throws(() => getAssociationPlan("modo-liga", "custom"), /plano de associado válido/);
});

test("approved association payment credits the wallet once after exact amount validation", async () => {
  currentDb = fakeDatabase();
  const { checkout } = await createAssociationCheckout("member-1", {
    program: "modo-liga",
    planId: "bronze",
    requestId: "request_1234567890",
  });
  const payment = {
    id: 887766,
    status: "approved",
    currency_id: "BRL",
    transaction_amount: 13.5,
    external_reference: checkout.externalReference,
  };

  assert.deepEqual(await settleAssociationPayment({ ...payment, transaction_amount: 1 }), {
    status: "needs_review",
    reason: "amount_mismatch",
  });
  assert.equal(currentDb.read("association_wallets/member-1"), undefined);

  assert.deepEqual(await settleAssociationPayment(payment), {
    status: "paid",
    program: "modo-liga",
    credits: 5,
    balance: 5,
  });
  assert.equal(currentDb.read("association_wallets/member-1").balances["modo-liga"], 5);
  assert.equal(currentDb.read("association_orders/" + checkout.externalReference).status, "paid");

  assert.deepEqual(await settleAssociationPayment(payment), {
    status: "already_paid",
    program: "modo-liga",
    balance: 5,
  });
  assert.equal(currentDb.read("association_wallets/member-1").balances["modo-liga"], 5);
});

test("association credits consume oldest lots first and reject insufficient balances", () => {
  const lots = [
    { orderId: "newer", createdAtMs: 20, remaining: 4 },
    { orderId: "older", createdAtMs: 10, remaining: 3 },
  ];
  assert.deepEqual(consumeAssociationLots(lots, 5), [
    { orderId: "newer", createdAtMs: 20, remaining: 2 },
  ]);
  assert.throws(() => consumeAssociationLots(lots, 8), /Saldo de vagas insuficiente/);
});

test("manual renewal keeps at most one previous quota and preserves FIFO lots", () => {
  const kept = carryAssociationLots([
    { orderId: "oldest", createdAtMs: 1, remaining: 7 },
    { orderId: "newer", createdAtMs: 2, remaining: 5 },
  ], 10);
  assert.deepEqual(kept, [
    { orderId: "oldest", createdAtMs: 1, remaining: 7 },
    { orderId: "newer", createdAtMs: 2, remaining: 3 },
  ]);
});

test("association Pix uses the fixed plan price, resumes the same QR, then confirms securely", async () => {
  currentDb = fakeDatabase();
  firebase.verifyFirebaseUser = async () => ({ uid: "member-2", email: "member@example.com" });
  process.env.MP_ACCESS_TOKEN = "test-token";
  process.env.MP_WEBHOOK_SECRET = "test-webhook-secret";
  const originalFetch = global.fetch;
  const calls = [];
  let providerPayment = null;
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (options.method === "POST") {
      const submitted = JSON.parse(options.body);
      providerPayment = {
        id: 654321,
        status: "pending",
        currency_id: "BRL",
        transaction_amount: submitted.transaction_amount,
        external_reference: submitted.external_reference,
        date_of_expiration: submitted.date_of_expiration,
        point_of_interaction: {
          transaction_data: { qr_code: "pix-code", qr_code_base64: "cGl4LWltYWdl" },
        },
      };
    } else if (providerPayment?.status === "approved") {
      // Keep the approved provider payment for the confirmation request.
    }
    return { ok: true, status: 200, json: async () => structuredClone(providerPayment) };
  };

  try {
    const create = require("../functions/create-association-pix").handler;
    const confirm = require("../functions/confirm-association-pix").handler;
    const request = {
      httpMethod: "POST",
      headers: {},
      body: JSON.stringify({
        program: "treino-freitas",
        planId: "bronze",
        requestId: "request_1234567890",
      }),
    };
    const first = await create(request);
    const firstBody = JSON.parse(first.body);
    assert.equal(first.statusCode, 200);
    assert.equal(firstBody.qr_code, "pix-code");
    assert.equal(JSON.parse(calls[0].options.body).transaction_amount, 8.9);
    assert.match(JSON.parse(calls[0].options.body).external_reference, /^assoc_[a-f0-9]{48}$/);

    const second = await create(request);
    assert.equal(second.statusCode, 200);
    assert.equal(JSON.parse(second.body).qr_code, "pix-code");
    assert.equal(calls.filter(call => call.options.method === "POST").length, 1);

    providerPayment.status = "approved";
    const confirmed = await confirm({
      httpMethod: "POST",
      headers: {},
      body: JSON.stringify({ external_reference: firstBody.external_reference }),
    });
    assert.equal(confirmed.statusCode, 200);
    assert.equal(JSON.parse(confirmed.body).status, "paid");
    assert.equal(currentDb.read("association_wallets/member-2").balances["treino-freitas"], 10);
  } finally {
    global.fetch = originalFetch;
    delete process.env.MP_ACCESS_TOKEN;
    delete process.env.MP_WEBHOOK_SECRET;
    firebase.verifyFirebaseUser = originalVerifyFirebaseUser;
  }
});
