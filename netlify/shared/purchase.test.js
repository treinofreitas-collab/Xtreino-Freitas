const test = require("node:test");
const assert = require("node:assert/strict");
const firebase = require("./firebase-admin");
const { accountRankingTeamId } = require("./ranking-team-identity");

function fakeDatabase(seed, reads = []) {
  let records = new Map(Object.entries(structuredClone(seed)));
  let queue = Promise.resolve();
  let transactionCount = 0;
  function doc(path) {
    return {
      path, id: path.split("/").pop(),
      get: async () => { reads.push(path); return snapshot(path); },
      update: async patch => { records.set(path, { ...records.get(path), ...patch }); },
    };
  }
  function snapshot(path) {
    const exists = records.has(path);
    const data = structuredClone(records.get(path));
    return { exists, ref: doc(path), id: path.split("/").pop(), data: () => structuredClone(data) };
  }
  function collection(name, filters = [], limit = Infinity) {
    return {
      doc: id => doc(`${name}/${id}`),
      where: (key, op, value) => {
        assert.equal(op, "==");
        return collection(name, [...filters, [key, value]], limit);
      },
      limit: value => collection(name, filters, value),
      get: async () => {
        reads.push({ collection: name, filters });
        const docs = [...records.keys()].filter(path =>
          path.startsWith(`${name}/`) && filters.every(([key, value]) => records.get(path)[key] === value)
        ).slice(0, limit).map(snapshot);
        return { docs, empty: !docs.length, size: docs.length };
      },
    };
  }
  return {
    collection, doc, read: path => structuredClone(records.get(path)),
    set: (path, value) => records.set(path, structuredClone(value)),
    remove: path => records.delete(path),
    get transactionCount() { return transactionCount; },
    runTransaction: task => {
      transactionCount++;
      const job = queue.then(async () => {
        const writes = [];
        const transaction = {
          get: async ref => {
            assert.equal(writes.length, 0, "Firestore transaction reads must precede all writes");
            return snapshot(ref.path);
          },
          create: (ref, data) => writes.push(["create", ref.path, data]),
          update: (ref, data) => writes.push(["update", ref.path, data]),
          set: (ref, data) => writes.push(["set", ref.path, data]),
        };
        const result = await task(transaction);
        const next = new Map(records);
        for (const [kind, path, data] of writes) {
          if (kind === "create" && next.has(path)) throw new Error("duplicate");
          if (kind === "update" && !next.has(path)) throw new Error("missing");
          next.set(path, kind === "update" ? { ...next.get(path), ...data } : structuredClone(data));
        }
        records = next;
        return result;
      });
      queue = job.catch(() => {});
      return job;
    },
  };
}

let currentDb;
let currentBucket;
const firestore = () => currentDb;
firestore.FieldValue = { serverTimestamp: () => 1234 };
firebase.getAdmin = () => ({ firestore, storage: () => currentBucket });
const {
  preparePurchase,
  completePurchase,
  payPurchaseWithTokens,
  payPurchaseWithAssociationCredits,
  eventPrice,
  safeBackUrl,
  assertCanConfirm,
} = require("./purchase");
const { handler: webhook } = require("../functions/mp-webhook");
const crypto = require("node:crypto");

test("seller role cannot confirm another user's purchase while Operator keeps its access", async () => {
  currentDb = fakeDatabase({
    "users/vendor-a": { role: "vendedor" },
    "users/operator-a": { role: "operador" },
  });
  await assertCanConfirm("vendor-a", "vendor-a");
  await assert.rejects(
    assertCanConfirm("vendor-a", "customer-a"),
    error => error.statusCode === 403,
  );
  await assertCanConfirm("operator-a", "customer-a");
});

function fakeStorage(seed = {}) {
  const files = new Map(Object.entries(seed).map(([name, value]) => [name, {
    contents: Buffer.from(value.contents || "logo"),
    metadata: { contentType: "image/png", ...(value.metadata || {}) },
  }]));
  return {
    name: "test-bucket",
    file: name => ({
      name,
      getMetadata: async () => {
        const record = files.get(name);
        if (!record) throw Object.assign(new Error("not found"), { code: 404 });
        return [{ ...record.metadata, metadata: { ...(record.metadata.metadata || {}) } }];
      },
      exists: async () => [files.has(name)],
      download: async () => {
        const record = files.get(name);
        if (!record) throw Object.assign(new Error("not found"), { code: 404 });
        return [Buffer.from(record.contents)];
      },
      save: async (contents, options) => {
        assert.equal(options.preconditionOpts.ifGenerationMatch, 0);
        if (files.has(name)) throw Object.assign(new Error("already exists"), { code: 412 });
        files.set(name, {
          contents: Buffer.from(contents),
          metadata: { ...options.metadata, metadata: { ...options.metadata.metadata } },
        });
      },
    }),
    getFiles: async ({ prefix }) => [[...files.keys()]
      .filter(name => name.startsWith(prefix))
      .map(name => ({ name }))],
    read: name => files.get(name),
  };
}

function productSeed(balance = 20) {
  return {
    "users/buyer": { tokens: balance, role: "Usuario" },
    "products/planilhas": { name: "Planilhas", price: 8, category: "digital", downloadLink: "https://example.com/file" },
    "orders/one": { userId: "buyer", status: "pending", productId: "planilhas", type: "digital_product" },
  };
}
const payment = reference => ({ id: 987, status: "approved", currency_id: "BRL", transaction_amount: 8, external_reference: reference });

test("product checkout rejects forged prices and wrong owners", async () => {
  currentDb = fakeDatabase(productSeed());
  await assert.rejects(preparePurchase("attacker", { external_reference: "digital_one" }, "tokens"), /pertence/);
  await assert.rejects(preparePurchase("buyer", { external_reference: "digital_one", unit_price: 0.01 }, "mercadopago"), /preço mudou/);
  assert.equal(currentDb.read("purchase_checkouts/digital_one"), undefined);
  assert.equal(currentDb.read("users/buyer").tokens, 20);
});

test("aerial image Pix uses the current catalog price and matching quantity plan", async () => {
  for (const scenario of [
    {
      name: "single map current catalog price",
      product: { name: "Imagens Aéreas", price: 5.5, category: "aereas" },
      options: { maps: ["bermuda"], quantity: 1 },
      shownPrice: 5.5,
      expectedCents: 550,
    },
    {
      name: "matching two-map price plan",
      product: {
        name: "Imagens Aéreas",
        price: 5.5,
        category: "aereas",
        priceOptions: [
          { label: "1 mapa", price: 5.5 },
          { label: "2 mapas", price: 10 },
        ],
      },
      options: { maps: ["bermuda", "solara"], quantity: 2 },
      shownPrice: 10,
      expectedCents: 1000,
    },
  ]) {
    currentDb = fakeDatabase({
      "users/buyer": { tokens: 20, role: "Usuario" },
      "products/imagens": scenario.product,
      "orders/aerial_order": {
        userId: "buyer",
        status: "pending",
        productId: "imagens",
        productOptions: scenario.options,
      },
    });
    const prepared = await preparePurchase(
      "buyer",
      { external_reference: "digital_aerial_order", unit_price: scenario.shownPrice },
      "mercadopago",
    );
    assert.equal(prepared.checkout.amountCents, scenario.expectedCents, scenario.name);
    assert.equal(currentDb.read("purchase_checkouts/digital_aerial_order").amountCents, scenario.expectedCents);
  }
});

test("one purchase shares catalog/date reads but the next purchase reloads current prices", async () => {
  const reads = [];
  const seed = {
    "adminEvents/modo-liga": { name: "Modo Liga", preco: 3, status: "Aberto" },
  };
  for (let i = 1; i <= 3; i++) seed[`registrations/r${i}`] = {
    userId: "buyer", status: "pending", external_reference: "schedule_read_test",
    eventType: "modo-liga", date: "2026-10-13", schedule: `${18 + i}h`,
  };
  currentDb = fakeDatabase(seed, reads);
  const result = await preparePurchase("buyer", { external_reference: "schedule_read_test", unit_price: 9 }, "mercadopago");
  assert.equal(result.checkout.amountCents, 900);
  assert.equal(reads.filter(r => r === "adminEvents/modo-liga").length, 1);
  assert.equal(reads.filter(r => r?.collection === "schedule_overrides").length, 1);
  assert.equal(reads.filter(r => r === "purchase_checkouts/schedule_read_test").length, 1);
  const secondSeed = {
    "adminEvents/modo-liga": { name: "Modo Liga", preco: 5, status: "Aberto" },
    "registrations/new": { ...seed["registrations/r1"], external_reference: "schedule_new" },
  };
  currentDb = fakeDatabase(secondSeed, reads);
  await assert.rejects(preparePurchase("buyer", { external_reference: "schedule_new", unit_price: 3 }, "mercadopago"), /preço mudou/);
  assert.equal(currentDb.read("purchase_checkouts/schedule_new"), undefined);
  assert.equal(reads.filter(r => r === "adminEvents/modo-liga").length, 2);
});

test("approved product is delivered by webhook without any browser return; repeated webhook is safe", async () => {
  currentDb = fakeDatabase(productSeed());
  await preparePurchase("buyer", { external_reference: "digital_one", unit_price: 8 }, "mercadopago");
  const originalFetch = global.fetch;
  process.env.MP_WEBHOOK_SECRET = "test-signature-key";
  process.env.MP_ACCESS_TOKEN = "test-access";
  global.fetch = async () => ({ ok: true, json: async () => payment("digital_one") });
  const hash = crypto.createHmac("sha256", process.env.MP_WEBHOOK_SECRET).update("id:987;request-id:req;ts:123;").digest("hex");
  const event = {
    httpMethod: "POST", body: JSON.stringify({ type: "payment", data: { id: 987 } }),
    headers: { "x-signature": `ts=123,v1=${hash}`, "x-request-id": "req" },
  };
  try {
    assert.equal((await webhook(event)).statusCode, 200);
    assert.equal((await webhook(event)).statusCode, 200);
    assert.equal(currentDb.read("orders/one").status, "paid");
    assert.equal(currentDb.read("orders/one").downloadLink, "https://example.com/file");
    assert.equal(currentDb.read("users/buyer").tokens, 20);
    assert.equal((await webhook({ ...event, headers: {} })).statusCode, 401);
  } finally {
    global.fetch = originalFetch;
    delete process.env.MP_WEBHOOK_SECRET;
    delete process.env.MP_ACCESS_TOKEN;
  }
});

test("automatic event webhook confirms without a customer profile or browser return, keeping all payment checks", async () => {
  const reference = "schedule_auto_no_profile";
  currentDb = fakeDatabase({
    "adminEvents/liga": { name: "Liga", preco: 1, status: "Aberto" },
    ...Object.fromEntries(["a", "b"].map((id, index) => [`registrations/${id}`, {
      userId: "buyer", status: "pending", eventType: "liga", date: `2026-10-${14 + index}`,
      schedule: `Quarta - ${14 + index}h`, external_reference: reference,
    }])),
  });
  await preparePurchase("buyer", { external_reference: reference, unit_price: 2 }, "mercadopago");
  const originalFetch = global.fetch;
  const originalError = console.error;
  const reviews = [];
  let providerPayment = { ...payment(reference), status: "pending", transaction_amount: 2 };
  let fetchCalls = 0;
  process.env.MP_WEBHOOK_SECRET = "test-auto-webhook-key";
  process.env.MP_ACCESS_TOKEN = "test-access";
  global.fetch = async () => {
    fetchCalls++;
    return { ok: true, json: async () => providerPayment };
  };
  console.error = (...args) => reviews.push(args);
  const signature = crypto.createHmac("sha256", "test-auto-webhook-key")
    .update("id:987;request-id:auto-req;ts:123;").digest("hex");
  const event = {
    httpMethod: "POST", body: JSON.stringify({ type: "payment", data: { id: 987 } }),
    headers: { "x-signature": `ts=123,v1=${signature}`, "x-request-id": "auto-req" },
  };
  try {
    assert.equal((await webhook({ ...event, headers: {} })).statusCode, 401);
    assert.equal(fetchCalls, 0);
    assert.equal((await webhook(event)).statusCode, 200);
    assert.equal(currentDb.read("registrations/a").status, "pending");
    providerPayment = { ...providerPayment, status: "approved", transaction_amount: 0.01 };
    assert.equal((await webhook(event)).statusCode, 200);
    assert.equal(currentDb.read("registrations/a").status, "pending");
    assert.equal(currentDb.read("purchase_receipts/mp_987"), undefined);
    assert.deepEqual(reviews, [["Payment requires review", "amount_mismatch"]]);
    providerPayment = { ...providerPayment, transaction_amount: 2 };
    assert.equal((await webhook(event)).statusCode, 200);
    assert.equal(currentDb.read("registrations/a").status, "paid");
    assert.equal(currentDb.read("registrations/b").status, "paid");
    assert.equal(currentDb.read(`purchase_checkouts/${reference}`).status, "paid");
    assert.equal(currentDb.read(`orders/event_${reference}`).total, 2);
    assert.equal(currentDb.read("users/buyer"), undefined);
    const receipt = currentDb.read("purchase_receipts/mp_987");
    assert.equal((await webhook(event)).statusCode, 200);
    assert.deepEqual(currentDb.read("purchase_receipts/mp_987"), receipt);
    assert.equal(reviews.length, 1);
  } finally {
    global.fetch = originalFetch;
    console.error = originalError;
    delete process.env.MP_WEBHOOK_SECRET;
    delete process.env.MP_ACCESS_TOKEN;
  }
});

test("pending and amount-mismatched payments never release products", async () => {
  currentDb = fakeDatabase(productSeed());
  await preparePurchase("buyer", { external_reference: "digital_one" }, "mercadopago");
  const pending = await completePurchase("digital_one", { payment: { ...payment("digital_one"), status: "pending" } });
  const mismatch = await completePurchase("digital_one", { payment: { ...payment("digital_one"), transaction_amount: 0.01 } });
  assert.equal(pending.status, "needs_review");
  assert.equal(pending.reason, "pending");
  assert.match(pending.message, /pendente/);
  assert.equal(mismatch.status, "needs_review");
  assert.equal(mismatch.reason, "amount_mismatch");
  assert.match(mismatch.message, /valor aprovado/);
  assert.equal(currentDb.read("orders/one").status, "pending");
});

test("token debit and paid order are atomic and idempotent, including concurrent retries", async () => {
  currentDb = fakeDatabase(productSeed());
  await preparePurchase("buyer", { external_reference: "digital_one", unit_price: 8 }, "tokens");
  const results = await Promise.all([
    completePurchase("digital_one", { uid: "buyer" }),
    completePurchase("digital_one", { uid: "buyer" }),
  ]);
  assert.deepEqual(results.map(r => r.status), ["paid", "already_paid"]);
  assert.equal(currentDb.read("users/buyer").tokens, 12);
  assert.equal(currentDb.read("orders/one").tokensUsed, 8);
  assert.equal(currentDb.read("orders/one").status, "paid");
});

test("affiliate commissions are created by the server only after payment and are idempotent", async () => {
  const seed = productSeed();
  seed["orders/one"].affiliateCode = "affiliate";
  seed["users/affiliate"] = {
    role: "Afiliado",
    affiliateStatus: "active",
    email: "affiliate@example.com",
    commissionRateProducts: 12.5,
    managerId: "manager",
    managerCommissionRate: 20,
    managerEmail: "manager@example.com",
  };
  seed["users/manager"] = { role: "Gerente" };
  currentDb = fakeDatabase(seed);

  await preparePurchase("buyer", { external_reference: "digital_one", unit_price: 8 }, "mercadopago");
  assert.equal(currentDb.read("affiliate_sales/purchase_digital_one"), undefined);

  const paid = await completePurchase("digital_one", { payment: payment("digital_one") });
  assert.equal(paid.status, "paid");
  assert.deepEqual(
    currentDb.read("affiliate_sales/purchase_digital_one"),
    {
      affiliateId: "affiliate",
      orderId: "digital_one",
      productId: "planilhas",
      customerEmail: null,
      customerName: null,
      productName: "Planilhas",
      saleValue: 8,
      commissionRate: 12.5,
      commissionAmount: 1,
      saleType: "product",
      type: "affiliate",
      status: "pending",
      createdAt: 1234,
    },
  );
  assert.equal(currentDb.read("affiliate_sales/manager_purchase_digital_one").commissionAmount, 0.2);

  const retried = await completePurchase("digital_one", { payment: payment("digital_one") });
  assert.equal(retried.status, "already_paid");
  assert.equal(currentDb.read("affiliate_sales/purchase_digital_one").commissionAmount, 1);
});

test("affiliate product-specific commission overrides the digital-products default", async () => {
  const seed = productSeed();
  seed["orders/one"].affiliateCode = "affiliate";
  seed["users/affiliate"] = {
    role: "Afiliado",
    affiliateStatus: "active",
    email: "affiliate@example.com",
    commissionRateProducts: 12.5,
    commissionRatesByProduct: { planilhas: 20 },
  };
  currentDb = fakeDatabase(seed);

  await preparePurchase("buyer", { external_reference: "digital_one", unit_price: 8 }, "mercadopago");
  const result = await completePurchase("digital_one", { payment: payment("digital_one") });
  const sale = currentDb.read("affiliate_sales/purchase_digital_one");

  assert.equal(result.status, "paid");
  assert.equal(sale.productId, "planilhas");
  assert.equal(sale.commissionRate, 20);
  assert.equal(sale.commissionAmount, 1.6);
});

test("insufficient balance or a missing source rolls back everything", async () => {
  currentDb = fakeDatabase(productSeed(3));
  await preparePurchase("buyer", { external_reference: "digital_one" }, "tokens");
  await assert.rejects(completePurchase("digital_one", { uid: "buyer" }), /insuficiente/);
  assert.equal(currentDb.read("users/buyer").tokens, 3);
  assert.equal(currentDb.read("orders/one").status, "pending");
  assert.equal(currentDb.read("purchase_receipts/tokens_digital_one"), undefined);
});

test("events are all confirmed together, with one debit and one order", async () => {
  currentDb = fakeDatabase({
    "users/buyer": { tokens: 10 },
    "adminEvents/event": { name: "Modo Liga", eventType: "modo-liga", preco: 3, status: "Aberto" },
    "registrations/a": { userId: "buyer", status: "pending", eventType: "modo-liga", date: "2026-10-14", schedule: "Quarta - 21h", external_reference: "tokens_event" },
    "registrations/b": { userId: "buyer", status: "pending", eventType: "modo-liga", date: "2026-10-14", schedule: "Quarta - 21h", external_reference: "tokens_event" },
  });
  await preparePurchase("buyer", { external_reference: "tokens_event", unit_price: 6 }, "tokens");
  assert.equal((await completePurchase("tokens_event", { uid: "buyer" })).status, "paid");
  assert.equal(currentDb.read("users/buyer").tokens, 4);
  assert.equal(currentDb.read("registrations/a").status, "paid");
  assert.equal(currentDb.read("registrations/b").tokensUsed, 3);
  assert.equal(currentDb.read("orders/event_tokens_event").total, 6);
});

test("approved event purchases sync the newest logo to an existing ranking row without changing points", async () => {
  const logoTimestamp = Date.parse("2026-10-14T12:30:00.000Z");
  currentDb = fakeDatabase({
    "users/buyer": { tokens: 10 },
    "adminEvents/event": { name: "TREINO FREITAS", eventType: "treino-freitas", preco: 3, status: "Aberto" },
    "registrations/r": {
      userId: "buyer", status: "pending", eventType: "treino-freitas",
      date: "2026-10-14", schedule: "Quarta - 21h", external_reference: "event_logo_auto",
      teamName: "FOLTEST PRO", teamLogoUrl: "https://storage.example/foltest.webp",
      teamLogoUpdatedAt: logoTimestamp, createdAt: logoTimestamp - 60_000,
    },
    "registrations/new-team": {
      userId: "buyer", status: "pending", eventType: "treino-freitas",
      date: "2026-10-14", schedule: "Quarta - 21h", external_reference: "event_logo_auto",
      teamName: "EQUIPE NOVA", teamLogoUrl: "https://storage.example/new-team.webp", createdAt: 300,
    },
    "freefire_general_ranking/team_foltest_pro": {
      teamKey: "foltest pro", teamName: "FOLTEST PRO",
      baselinePoints: 40, sessionPoints: 1218, totalPoints: 1258,
      logoUrl: "https://storage.example/old.webp", logoSource: "purchase", logoUpdatedAt: logoTimestamp - 120_000,
    },
    "championship_config/freefire_modo_liga_logo_association_foltest_pro": {
      associatedFrom: "spec", logoUrl: "https://storage.example/spec.webp", updatedAtMs: logoTimestamp - 30_000,
    },
  });

  await preparePurchase("buyer", { external_reference: "event_logo_auto", unit_price: 6 }, "mercadopago");
  const result = await completePurchase("event_logo_auto", {
    payment: { ...payment("event_logo_auto"), transaction_amount: 6 },
  });

  assert.equal(result.status, "paid");
  assert.equal(currentDb.read("registrations/r").status, "paid");
  const rankingTeamId = accountRankingTeamId("buyer", "FOLTEST PRO");
  assert.equal(currentDb.read("registrations/r").rankingTeamId, rankingTeamId);
  assert.equal(currentDb.read(`freefire_general_ranking_team_links/${rankingTeamId}`).rankingDocumentId, "team_foltest_pro");
  assert.equal(currentDb.read("freefire_general_ranking/team_foltest_pro").rankingTeamId, rankingTeamId);
  assert.equal(currentDb.read("freefire_general_ranking/team_foltest_pro").logoUrl, "https://storage.example/foltest.webp");
  assert.equal(currentDb.read("freefire_general_ranking/team_foltest_pro").logoSource, "purchase");
  assert.equal(currentDb.read("freefire_general_ranking/team_foltest_pro").logoUpdatedAt, logoTimestamp);
  assert.equal(currentDb.read("freefire_general_ranking/team_foltest_pro").totalPoints, 1258);
  assert.equal(currentDb.read("freefire_general_ranking/team_equipe_nova"), undefined);
});

test("Modo Liga keeps one SPEC letter across hours, reserves it, and uploads only after payment", async () => {
  const reference = "modo_liga_spec_auto";
  const logoPath = "teams/modo-liga/logos/fox_123.png";
  const logoUrl = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(logoPath)}?alt=media`;
  currentBucket = fakeStorage({ [logoPath]: { contents: "original-png" } });
  currentDb = fakeDatabase({
    "adminEvents/modo-liga": { name: "Modo Liga", eventType: "modo-liga", preco: 3, status: "Aberto" },
    "registrations/fox-20": {
      userId: "buyer", status: "pending", eventType: "modo-liga",
      date: "2026-10-14", schedule: "Quarta - 20h", hour: "20h",
      external_reference: reference, teamName: "FOX", email: "fox@example.com",
      teamLogoUrl: logoUrl, modoLigaSpecLetter: "A",
    },
    "registrations/fox-21": {
      userId: "buyer", status: "pending", eventType: "modo-liga",
      date: "2026-10-14", schedule: "Quarta - 21h", hour: "21h",
      external_reference: reference, teamName: "FOX", email: "fox@example.com",
      teamLogoUrl: logoUrl, modoLigaSpecLetter: "A",
    },
    "registrations/other-buyer": {
      userId: "other", status: "pending", eventType: "modo-liga",
      date: "2026-10-14", schedule: "Quarta - 20h", hour: "20h",
      external_reference: "other_spec_purchase", teamName: "OTHER", email: "other@example.com",
      teamLogoUrl: logoUrl, modoLigaSpecLetter: "A",
    },
  });

  const prepared = await preparePurchase("buyer", { external_reference: reference, unit_price: 6 }, "mercadopago");
  const specHoldExpiry = currentDb.read("modo_liga_spec_letter_locks/2026-10-14_20_A").expiresAt.getTime();
  assert.ok(specHoldExpiry - Date.now() > 29 * 60 * 1000);
  assert.ok(specHoldExpiry - Date.now() <= 30 * 60 * 1000);
  assert.deepEqual(prepared.checkout.modoLigaSpecClaims.map(claim => [claim.hour, claim.letter]), [
    ["20", "A"],
    ["21", "A"],
  ]);
  assert.equal(currentDb.read("modo_liga_spec_letter_locks/2026-10-14_20_A").status, "pending");
  await assert.rejects(
    preparePurchase("other", { external_reference: "other_spec_purchase", unit_price: 3 }, "mercadopago"),
    /ocupada/,
  );
  assert.equal(currentDb.read("purchase_checkouts/other_spec_purchase"), undefined);

  const pendingResult = await completePurchase(reference, {
    payment: { ...payment(reference), status: "pending", transaction_amount: 6 },
  });
  assert.equal(pendingResult.status, "needs_review");
  assert.equal(currentBucket.read("teams/modo-liga/logos/spec/20H/902000034.png"), undefined);

  const paidResult = await completePurchase(reference, {
    payment: { ...payment(reference), transaction_amount: 6 },
  });
  assert.equal(paidResult.status, "paid");
  assert.deepEqual(paidResult.modoLigaSpec, { uploadedCount: 2, failedCount: 0, conflictCount: 0 });
  assert.equal(currentBucket.read("teams/modo-liga/logos/spec/20H/902000034.png").contents.toString(), "original-png");
  assert.equal(currentDb.read("registrations/fox-20").modoLigaSpecStatus, "uploaded");
  assert.equal(currentDb.read("registrations/fox-21").modoLigaSpecStoragePath, "teams/modo-liga/logos/spec/21H/902000034.png");
  assert.equal(currentDb.read("modo_liga_spec_letter_locks/2026-10-14_20_A").status, "paid");

  const repeated = await completePurchase(reference, {
    payment: { ...payment(reference), transaction_amount: 6 },
  });
  assert.equal(repeated.status, "already_paid");
  assert.deepEqual(repeated.modoLigaSpec, { uploadedCount: 2, failedCount: 0, conflictCount: 0 });
});

test("a paid legacy SPEC lock does not block the same letter on a later date", async () => {
  const reference = "modo_liga_spec_reuse_later_date";
  const logoPath = "teams/modo-liga/logos/reuse_later_date.png";
  const logoUrl = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(logoPath)}?alt=media`;
  currentBucket = fakeStorage({ [logoPath]: { contents: "original-png" } });
  currentDb = fakeDatabase({
    "adminEvents/modo-liga": { name: "Modo Liga", eventType: "modo-liga", preco: 3, status: "Aberto" },
    "modo_liga_spec_letter_locks/20_A": {
      hour: "20", letter: "A", status: "paid", expiresAt: null, externalReference: "old_purchase",
    },
    "registrations/reuse-later-date": {
      userId: "buyer", status: "pending", eventType: "modo-liga",
      date: "2026-11-29", schedule: "Domingo - 20h", hour: "20h",
      external_reference: reference, teamName: "NOVA DATA", email: "buyer@example.com",
      teamLogoUrl: logoUrl, modoLigaSpecLetter: "A",
    },
  });

  const prepared = await preparePurchase(
    "buyer",
    { external_reference: reference, unit_price: 3 },
    "mercadopago",
  );

  assert.equal(prepared.checkout.modoLigaSpecClaims[0].date, "2026-11-29");
  assert.equal(currentDb.read("modo_liga_spec_letter_locks/2026-11-29_20_A").status, "pending");
  assert.equal(currentDb.read("modo_liga_spec_letter_locks/20_A").status, "paid");
});

test("a confirmed SPEC assignment still blocks reuse on the same date", async () => {
  const reference = "modo_liga_spec_same_date_conflict";
  const logoPath = "teams/modo-liga/logos/same_date_conflict.png";
  const logoUrl = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(logoPath)}?alt=media`;
  currentBucket = fakeStorage({ [logoPath]: { contents: "original-png" } });
  currentDb = fakeDatabase({
    "adminEvents/modo-liga": { name: "Modo Liga", eventType: "modo-liga", preco: 3, status: "Aberto" },
    "registrations/same-date-paid": {
      userId: "another-buyer", status: "paid", eventType: "modo-liga",
      date: "2026-11-29", schedule: "Domingo - 20h", hour: "20h",
      teamName: "TIME JÁ PAGO", modoLigaSpecLetter: "A",
    },
    "registrations/same-date-pending": {
      userId: "buyer", status: "pending", eventType: "modo-liga",
      date: "2026-11-29", schedule: "Domingo - 20h", hour: "20h",
      external_reference: reference, teamName: "NOVA DATA", email: "buyer@example.com",
      teamLogoUrl: logoUrl, modoLigaSpecLetter: "A",
    },
  });

  await assert.rejects(
    preparePurchase("buyer", { external_reference: reference, unit_price: 3 }, "mercadopago"),
    /ocupada em 20h nesta data/,
  );
  assert.equal(currentDb.read(`purchase_checkouts/${reference}`), undefined);
});

test("Modo Liga requires a letter or avatar when a customer uploads a logo", async () => {
  const reference = "modo_liga_logo_requires_spec_choice";
  currentDb = fakeDatabase({
    "adminEvents/modo-liga": { name: "Modo Liga", eventType: "modo-liga", preco: 3, status: "Aberto" },
    "registrations/logo-without-choice": {
      userId: "buyer", status: "pending", eventType: "modo-liga",
      date: "2026-11-26", schedule: "Quinta - 21h", hour: "21h",
      external_reference: reference, teamName: "TIME SEM LETRA", email: "buyer@example.com",
      teamLogoUrl: "https://storage.example/team.png",
      modoLigaSpecLogoUploaded: true,
    },
  });

  await assert.rejects(
    preparePurchase("buyer", { external_reference: reference, unit_price: 3 }, "mercadopago"),
    /selecione uma letra ou um avatar/i,
  );
  assert.equal(currentDb.read(`purchase_checkouts/${reference}`), undefined);
});

test("Modo Liga rechecks the logo choice when an existing checkout is paid", async () => {
  const reference = "modo_liga_choice_rechecked_at_payment";
  const logoPath = "teams/modo-liga/logos/recheck_123.png";
  const logoUrl = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(logoPath)}?alt=media`;
  currentBucket = fakeStorage({ [logoPath]: { contents: "original-png" } });
  currentDb = fakeDatabase({
    "adminEvents/modo-liga": { name: "Modo Liga", eventType: "modo-liga", preco: 3, status: "Aberto" },
    "registrations/recheck-choice": {
      userId: "buyer", status: "pending", eventType: "modo-liga",
      date: "2026-11-26", schedule: "Quinta - 21h", hour: "21h",
      external_reference: reference, teamName: "TIME COM LOGO", email: "buyer@example.com",
      teamLogoUrl: logoUrl, modoLigaSpecLogoUploaded: true, modoLigaSpecLetter: "A",
    },
  });
  await preparePurchase("buyer", { external_reference: reference, unit_price: 3 }, "mercadopago");
  await currentDb.doc("registrations/recheck-choice").update({
    modoLigaSpecLetter: "",
    modoLigaSpecAvatar: "",
  });

  const result = await completePurchase(reference, {
    payment: { ...payment(reference), transaction_amount: 3 },
  });
  assert.equal(result.status, "needs_review");
  assert.equal(result.reason, "spec_selection_required");
  assert.equal(currentDb.read("registrations/recheck-choice").status, "pending");
  assert.equal(currentBucket.read("teams/modo-liga/logos/spec/21H/902000034.png"), undefined);
});

test("Modo Liga keeps selection optional when no logo was uploaded in the booking", async () => {
  const reference = "modo_liga_existing_profile_logo";
  currentDb = fakeDatabase({
    "adminEvents/modo-liga": { name: "Modo Liga", eventType: "modo-liga", preco: 3, status: "Aberto" },
    "registrations/profile-logo-no-choice": {
      userId: "buyer", status: "pending", eventType: "modo-liga",
      date: "2026-11-26", schedule: "Quinta - 21h", hour: "21h",
      external_reference: reference, teamName: "TIME COM LOGO SALVA", email: "buyer@example.com",
      teamLogoUrl: "https://storage.example/profile-logo.png",
    },
  });

  const prepared = await preparePurchase(
    "buyer",
    { external_reference: reference, unit_price: 3 },
    "mercadopago",
  );
  assert.equal(prepared.checkout.modoLigaSpecClaims, undefined);
});

test("Modo Liga SPEC logo is delivered after an atomic token payment", async () => {
  const reference = "tokens_modo_liga_spec";
  const logoPath = "teams/modo-liga/logos/team_tokens.png";
  const logoUrl = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(logoPath)}?alt=media`;
  currentBucket = fakeStorage({ [logoPath]: { contents: "token-logo" } });
  currentDb = fakeDatabase({
    "users/buyer": { tokens: 3 },
    "adminEvents/modo-liga": { name: "Modo Liga", eventType: "modo-liga", preco: 3, status: "Aberto" },
    "registrations/token-team": {
      userId: "buyer", status: "pending", eventType: "modo-liga",
      date: "2026-10-14", schedule: "Quarta - 22h", hour: "22h",
      external_reference: reference, teamName: "TOKEN TEAM", email: "token@example.com",
      teamLogoUrl: logoUrl, modoLigaSpecLetter: "E",
    },
  });

  const result = await payPurchaseWithTokens("buyer", {
    external_reference: reference,
    unit_price: 3,
  });
  assert.equal(result.status, "paid");
  assert.deepEqual(result.modoLigaSpec, { uploadedCount: 1, failedCount: 0, conflictCount: 0 });
  assert.equal(currentDb.read("users/buyer").tokens, 0);
  assert.equal(currentDb.read("registrations/token-team").modoLigaSpecStatus, "uploaded");
  assert.equal(currentBucket.read("teams/modo-liga/logos/spec/22H/902000038.png").contents.toString(), "token-logo");
});

test("Modo Liga avatar choice uploads the team logo to the selected SPEC code", async () => {
  const reference = "modo_liga_avatar_auto";
  const logoPath = "teams/modo-liga/logos/avatar_team.png";
  const logoUrl = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(logoPath)}?alt=media`;
  const avatar20Path = "teams/modo-liga/logos/spec/20H/902000007.png";
  const avatar21Path = "teams/modo-liga/logos/spec/21H/902000007.png";
  currentBucket = fakeStorage({ [logoPath]: { contents: "avatar-team-logo" } });
  currentDb = fakeDatabase({
    "adminEvents/modo-liga": { name: "Modo Liga", eventType: "modo-liga", preco: 3, status: "Aberto" },
    "registrations/avatar-20": {
      userId: "buyer", status: "pending", eventType: "modo-liga",
      date: "2026-10-14", schedule: "Quarta - 20h", hour: "20h",
      external_reference: reference, teamName: "AVATAR TEAM", email: "avatar@example.com",
      teamLogoUrl: logoUrl, modoLigaSpecAvatar: "avatar:kelly",
    },
    "registrations/avatar-21": {
      userId: "buyer", status: "pending", eventType: "modo-liga",
      date: "2026-10-14", schedule: "Quarta - 21h", hour: "21h",
      external_reference: reference, teamName: "AVATAR TEAM", email: "avatar@example.com",
      teamLogoUrl: logoUrl, modoLigaSpecAvatar: "avatar:kelly",
    },
    "registrations/avatar-other": {
      userId: "other", status: "pending", eventType: "modo-liga",
      date: "2026-10-14", schedule: "Quarta - 20h", hour: "20h",
      external_reference: "other_avatar_purchase", teamName: "OTHER AVATAR TEAM",
      email: "other-avatar@example.com", teamLogoUrl: logoUrl,
      modoLigaSpecAvatar: "avatar:kelly",
    },
  });

  const prepared = await preparePurchase("buyer", {
    external_reference: reference,
    unit_price: 6,
  }, "mercadopago");
  assert.deepEqual(prepared.checkout.modoLigaSpecClaims.map(claim => [
    claim.hour,
    claim.selection,
    claim.avatar,
  ]), [
    ["20", "avatar:kelly", "avatar:kelly"],
    ["21", "avatar:kelly", "avatar:kelly"],
  ]);
  assert.equal(currentDb.read("modo_liga_spec_letter_locks/2026-10-14_20_avatar-kelly").status, "pending");
  await assert.rejects(
    preparePurchase("other", { external_reference: "other_avatar_purchase", unit_price: 3 }, "mercadopago"),
    /ocupada/,
  );

  const result = await completePurchase(reference, {
    payment: { ...payment(reference), transaction_amount: 6 },
  });
  assert.equal(result.status, "paid");
  assert.deepEqual(result.modoLigaSpec, {
    uploadedCount: 2,
    failedCount: 0,
    conflictCount: 0,
    avatarCount: 2,
  });
  assert.equal(currentDb.read("registrations/avatar-20").modoLigaSpecStatus, "uploaded");
  assert.equal(currentDb.read("registrations/avatar-21").modoLigaSpecStoragePath, avatar21Path);
  assert.equal(currentDb.read("modo_liga_spec_letter_locks/2026-10-14_20_avatar-kelly").status, "paid");
  assert.equal(currentBucket.read(avatar20Path).contents.toString(), "avatar-team-logo");
  assert.equal(currentBucket.read(avatar21Path).contents.toString(), "avatar-team-logo");
  assert.equal(currentBucket.read(avatar20Path).metadata.metadata.selection, "avatar:kelly");
  assert.equal(currentBucket.read(avatar21Path).metadata.metadata.avatar, "avatar:kelly");
});

test("a later buyer with the same exact name receives a separate identity without taking the legacy points", async () => {
  currentDb = fakeDatabase({
    "users/buyer-one": { tokens: 0 },
    "users/buyer-two": { tokens: 0 },
    "adminEvents/freitas": { name: "TREINO FREITAS", eventType: "treino-freitas", preco: 3, status: "Aberto" },
    "registrations/first": {
      userId: "buyer-one", status: "pending", eventType: "treino-freitas",
      date: "2026-10-14", schedule: "Quarta - 21h", external_reference: "same_name_one",
      teamName: "RANGERS",
    },
    "registrations/second": {
      userId: "buyer-two", status: "pending", eventType: "treino-freitas",
      date: "2026-10-14", schedule: "Quarta - 21h", external_reference: "same_name_two",
      teamName: "RANGERS",
    },
    "freefire_general_ranking/team_rangers": {
      teamKey: "rangers", teamName: "RANGERS",
      baselinePoints: 100, sessionPoints: 20, totalPoints: 120,
    },
  });

  await preparePurchase("buyer-one", { external_reference: "same_name_one", unit_price: 3 }, "mercadopago");
  await completePurchase("same_name_one", { payment: { ...payment("same_name_one"), transaction_amount: 3 } });
  const firstId = accountRankingTeamId("buyer-one", "RANGERS");
  await preparePurchase("buyer-two", { external_reference: "same_name_two", unit_price: 3 }, "mercadopago");
  await completePurchase("same_name_two", {
    payment: { ...payment("same_name_two"), id: 988, transaction_amount: 3 },
  });
  const secondId = accountRankingTeamId("buyer-two", "RANGERS");

  assert.notEqual(firstId, secondId);
  assert.equal(currentDb.read("registrations/first").rankingTeamId, firstId);
  assert.equal(currentDb.read("registrations/second").rankingTeamId, secondId);
  assert.equal(currentDb.read("freefire_general_ranking/team_rangers").rankingTeamId, firstId);
  assert.equal(currentDb.read("freefire_general_ranking/team_rangers").totalPoints, 120);
  assert.equal(currentDb.read(`freefire_general_ranking_team_links/${secondId}`), undefined);
});

test("a verified existing team ID is preserved when the exact-name legacy row is linked", async () => {
  currentDb = fakeDatabase({
    "users/buyer": { tokens: 0 },
    "adminEvents/freitas": { name: "TREINO FREITAS", eventType: "treino-freitas", preco: 3, status: "Aberto" },
    "teams/team-profile-123": {
      nome: "FOLTEST PRO",
      capitaoId: "buyer",
      membrosUids: ["buyer", "player-two"],
    },
    "registrations/r": {
      userId: "buyer", status: "pending", eventType: "treino-freitas",
      date: "2026-10-14", schedule: "Quarta - 21h", external_reference: "existing_team_identity",
      teamName: "FOLTEST PRO", teamId: "team-profile-123",
    },
    "freefire_general_ranking/team_foltest_pro": {
      teamKey: "foltest pro", teamName: "FOLTEST PRO", teamId: "team-profile-123",
      baselinePoints: 100, sessionPoints: 25, totalPoints: 125,
    },
  });

  await preparePurchase("buyer", {
    external_reference: "existing_team_identity", unit_price: 3,
  }, "mercadopago");
  await completePurchase("existing_team_identity", {
    payment: { ...payment("existing_team_identity"), transaction_amount: 3 },
  });

  assert.equal(currentDb.read("registrations/r").teamId, "team-profile-123");
  assert.equal(currentDb.read("registrations/r").rankingTeamId, "team-profile-123");
  assert.equal(currentDb.read("freefire_general_ranking/team_foltest_pro").teamId, "team-profile-123");
  assert.equal(currentDb.read("freefire_general_ranking/team_foltest_pro").rankingTeamId, "team-profile-123");
  assert.equal(currentDb.read("freefire_general_ranking/team_foltest_pro").totalPoints, 125);
  assert.equal(
    currentDb.read("freefire_general_ranking_team_links/team-profile-123").rankingDocumentId,
    "team_foltest_pro",
  );
});

test("event purchases paid with tokens automatically sync the team logo", async () => {
  currentDb = fakeDatabase({
    "users/buyer": { tokens: 10 },
    "adminEvents/event": { name: "MODO LIGA", eventType: "modo-liga", preco: 3, status: "Aberto" },
    "registrations/r": {
      userId: "buyer", status: "pending", eventType: "modo-liga",
      date: "2026-10-14", schedule: "Quarta - 21h", external_reference: "token_event_logo_auto",
      teamName: "TEAM ALFA", teamLogoThumb: "https://storage.example/alfa-thumb.webp", createdAt: 200,
    },
    "freefire_general_ranking/team_team_alfa": {
      teamKey: "team alfa", teamName: "TEAM ALFA",
      baselinePoints: 0, sessionPoints: 8, totalPoints: 8,
    },
  });

  const result = await payPurchaseWithTokens("buyer", {
    external_reference: "token_event_logo_auto", unit_price: 3,
  });

  assert.equal(result.status, "paid");
  assert.equal(currentDb.read("registrations/r").status, "paid");
  assert.equal(currentDb.read("freefire_general_ranking/team_team_alfa").logoUrl, "https://storage.example/alfa-thumb.webp");
  assert.equal(currentDb.read("freefire_general_ranking/team_team_alfa").totalPoints, 8);
});

test("free override ISO timestamps are honored; optional paid participation uses catalog price", async () => {
  currentDb = fakeDatabase({
    "adminEvents/event": { name: "Modo Liga", eventType: "modo-liga", preco: 3, status: "Aberto" },
    "schedule_overrides/free": { date: "2099-10-14", hour: "21h", eventType: "modo-liga", freeUntil: "2099-10-14T23:00:00Z" },
  });
  const registration = { eventType: "modo-liga", date: "2099-10-14", schedule: "Quarta - 21h" };
  assert.equal((await eventPrice(currentDb, registration)).cents, 0);
  assert.equal((await eventPrice(currentDb, registration, true)).cents, 300);
});

test("Solo purchase pricing honors existing name-scoped date locks", async () => {
  currentDb = fakeDatabase({
    "adminEvents/solo-event-id": {
      name: "DIÁRIO SOLO FREITAS",
      urlSlug: "solo",
      preco: 2,
      status: "Aberto",
    },
    "schedule_overrides/solo-lock": {
      date: "2026-11-09",
      hour: "21h",
      eventType: "DIÁRIO SOLO FREITAS",
      locked: true,
    },
  });
  await assert.rejects(eventPrice(currentDb, {
    eventType: "solo-event-id",
    adminEventId: "solo-event-id",
    date: "2026-11-09",
    schedule: "Segunda - 21h",
  }), /Horário indisponível/);
});

test("Camp Season 7 uses its exact catalog event and rejects bookings before 21/12/2026", async () => {
  currentDb = fakeDatabase({
    "adminEvents/camp-freitas": { name: "Camp Freitas", eventType: "camp-freitas", preco: 8, status: "Aberto" },
    "adminEvents/Season7Event": {
      name: "CAMPEONATO SEASON 7 - INÍCIO: 21/12",
      eventType: "camp-freitas", preco: 3, status: "Aberto",
    },
  });
  const registration = {
    eventType: "camp-freitas", adminEventId: "Season7Event", eventLinkDateScoped: true,
    title: "CAMPEONATO SEASON 7 - INÍCIO: 21/12 - Slot 1",
    date: "2026-12-20", schedule: "Domingo - 19h",
  };
  await assert.rejects(eventPrice(currentDb, registration), /começam em 21\/12\/2026/);
  registration.date = "2026-12-21";
  assert.equal((await eventPrice(currentDb, registration)).cents, 300);
});

test("Camp Season 8 accepts purchases for dates from 25/01/2027 and rejects earlier dates", async () => {
  currentDb = fakeDatabase({
    "adminEvents/camp-freitas": { name: "Camp Freitas", eventType: "camp-freitas", preco: 8, status: "Aberto" },
    "adminEvents/DSAa1JRuVhlEg4MZkKtt": {
      name: "CAMPEONATO SEASON 8 - R$ 1.500,00",
      eventType: "camp-freitas",
      urlSlug: "camp-s8",
      preco: 5,
      status: "Aberto",
    },
  });
  const registration = {
    eventType: "camp-freitas",
    adminEventId: "DSAa1JRuVhlEg4MZkKtt",
    title: "CAMPEONATO SEASON 8",
    eventLinkDateScoped: true,
    date: "2027-01-24",
    schedule: "Domingo - 19h",
  };
  await assert.rejects(eventPrice(currentDb, registration), /começam em 25\/01\/2027/);
  registration.date = "2027-01-25";
  assert.equal((await eventPrice(currentDb, registration)).cents, 500);
});

test("Camp Season 7 purchase cutoff does not reject other events on December 20", async () => {
  currentDb = fakeDatabase({
    "adminEvents/regular-event": {
      name: "TREINO FREITAS", eventType: "treino-freitas", preco: 3, status: "Aberto",
    },
  });
  const price = await eventPrice(currentDb, {
    eventType: "treino-freitas",
    adminEventId: "regular-event",
    date: "2026-12-20",
    schedule: "Terça - 19h",
  });
  assert.equal(price.cents, 300);
});

test("a different approved payment for an already-paid purchase is flagged for review", async () => {
  currentDb = fakeDatabase(productSeed());
  await preparePurchase("buyer", { external_reference: "digital_one" }, "mercadopago");
  await completePurchase("digital_one", { payment: payment("digital_one") });
  const result = await completePurchase("digital_one", { payment: { ...payment("digital_one"), id: 988 } });
  assert.equal(result.status, "needs_review");
  assert.equal(result.reason, "checkout_paid_with_other_payment");
  assert.match(result.message, /outra transação/);
});

test("return URLs cannot redirect the customer to an attacker", () => {
  process.env.PUBLIC_SITE_URL = "https://www.orgfreitas.com.br";
  assert.equal(safeBackUrl("https://attacker.test/"), "https://www.orgfreitas.com.br/client.html");
  assert.equal(safeBackUrl("https://www.orgfreitas.com.br/?ref=code"), "https://www.orgfreitas.com.br/?ref=code");
  delete process.env.PUBLIC_SITE_URL;
});

test("approved event confirms every reservation and creates the paid order automatically", async () => {
  currentDb = fakeDatabase({
    "users/buyer": { tokens: 10 },
    "adminEvents/event": { name: "XTreino Tokens", eventType: "xtreino-tokens", preco: 1, status: "Aberto" },
    "registrations/a": { userId: "buyer", status: "pending", eventType: "xtreino-tokens", date: "2026-10-14", schedule: "Quarta - 21h", phone: "+55 11 90000-0001", external_reference: "schedule_event" },
  });
  await preparePurchase("buyer", { external_reference: "schedule_event", unit_price: 1 }, "mercadopago");
  const result = await completePurchase("schedule_event", { payment: { ...payment("schedule_event"), transaction_amount: 1 } });
  assert.equal(result.status, "paid");
  assert.equal(currentDb.read("registrations/a").status, "paid");
  assert.equal(currentDb.read("orders/event_schedule_event").total, 1);
  assert.equal(currentDb.read("orders/event_schedule_event").phone, "+55 11 90000-0001");
  assert.equal(currentDb.read("users/buyer").tokens, 10);
});

test("event payment review identifies receipt or reservation conflicts without releasing the event", async () => {
  const seed = () => ({
    "users/buyer": { tokens: 0 },
    "adminEvents/xtreino-tokens": { name: "XTreino Tokens", eventType: "xtreino-tokens", preco: 1, status: "Aberto" },
    "registrations/r1": {
      userId: "buyer", status: "pending", eventType: "xtreino-tokens",
      date: "2026-10-14", schedule: "Quarta - 21h", external_reference: "schedule_review",
    },
  });
  const check = async (mutate, expectedReason) => {
    currentDb = fakeDatabase(seed());
    await preparePurchase("buyer", { external_reference: "schedule_review", unit_price: 1 }, "mercadopago");
    mutate?.();
    const result = await completePurchase("schedule_review", { payment: { ...payment("schedule_review"), transaction_amount: 1 } });
    assert.equal(result.status, "needs_review");
    assert.equal(result.reason, expectedReason);
    assert.ok(result.message);
    assert.notEqual(currentDb.read("registrations/r1")?.status, "paid");
  };

  await check(() => currentDb.set("purchase_receipts/mp_987", { reference: "schedule_review" }), "receipt_already_exists");
  await check(() => currentDb.remove("registrations/r1"), "reservation_missing");
  await check(() => currentDb.set("registrations/r1", {
    ...currentDb.read("registrations/r1"), userId: "someone_else",
  }), "reservation_owner_mismatch");
  await check(() => currentDb.set("registrations/r1", {
    ...currentDb.read("registrations/r1"), status: "confirmed",
  }), "reservation_not_pending");

  currentDb = fakeDatabase(productSeed());
  await preparePurchase("buyer", { external_reference: "digital_one", unit_price: 8 }, "tokens");
  const wrongMethod = await completePurchase("digital_one", { payment: payment("digital_one") });
  assert.equal(wrongMethod.reason, "checkout_method_mismatch");
  assert.match(wrongMethod.message, /não foi criado para pagamento pelo Mercado Pago/);
});

test("approved MP events confirm without an optional profile, never creating or crediting an account", async () => {
  currentDb = fakeDatabase({
    "adminEvents/liga": { name: "Liga", preco: 1, status: "Aberto" },
    "registrations/r": {
      userId: "buyer", status: "pending", eventType: "liga", date: "2026-10-14",
      schedule: "Quarta - 14h", external_reference: "schedule_no_profile",
    },
  });
  await preparePurchase("buyer", { external_reference: "schedule_no_profile", unit_price: 1 }, "mercadopago");
  const approved = { ...payment("schedule_no_profile"), transaction_amount: 1 };
  const badPayment = await completePurchase("schedule_no_profile", {
    payment: { ...approved, transaction_amount: 0.01 },
  });
  assert.equal(badPayment.reason, "amount_mismatch");
  assert.equal(currentDb.read("registrations/r").status, "pending");
  assert.equal(currentDb.read("purchase_receipts/mp_987"), undefined);
  assert.equal((await completePurchase("schedule_no_profile", { payment: approved })).status, "paid");
  assert.equal(currentDb.read("registrations/r").status, "paid");
  assert.equal(currentDb.read("orders/event_schedule_no_profile").userId, "buyer");
  assert.equal(currentDb.read("users/buyer"), undefined);
  assert.equal((await completePurchase("schedule_no_profile", { payment: approved })).status, "already_paid");
});

test("missing profiles still block token debits and non-event delivery without any writes", async () => {
  for (const kind of ["tokens", "mercadopago"]) {
    currentDb = fakeDatabase(productSeed());
    await preparePurchase("buyer", { external_reference: "digital_one", unit_price: 8 }, kind);
    currentDb.remove("users/buyer");
    const result = kind === "tokens"
      ? await payPurchaseWithTokens("buyer", { external_reference: "digital_one", unit_price: 8 })
      : await completePurchase("digital_one", { payment: payment("digital_one") });
    assert.equal(result.reason, "account_missing");
    assert.equal(currentDb.read("orders/one").status, "pending");
    assert.equal(currentDb.read("purchase_checkouts/digital_one").status, "pending");
    assert.equal(currentDb.read(`purchase_receipts/${kind === "tokens" ? "tokens_digital_one" : "mp_987"}`), undefined);
  }
});

test("simultaneous different token purchases cannot overdraw the balance", async () => {
  currentDb = fakeDatabase({ ...productSeed(10),
    "orders/two": { userId: "buyer", status: "pending", productId: "planilhas", type: "digital_product" },
  });
  await preparePurchase("buyer", { external_reference: "digital_one" }, "tokens");
  await preparePurchase("buyer", { external_reference: "digital_two" }, "tokens");
  const results = await Promise.allSettled([
    completePurchase("digital_one", { uid: "buyer" }),
    completePurchase("digital_two", { uid: "buyer" }),
  ]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(currentDb.read("users/buyer").tokens, 2);
  assert.equal(currentDb.read("orders/two").status, "pending");
});

test("coupon is validated on server and an old checkout cannot silently change the displayed price", async () => {
  currentDb = fakeDatabase({ ...productSeed(),
    "coupons/half": { code: "METADE", isActive: true, usageType: "store", discountType: "percentage", discountValue: 50 },
  });
  await preparePurchase("buyer", { external_reference: "digital_one", couponCode: "METADE", unit_price: 4 }, "tokens");
  await assert.rejects(preparePurchase("buyer", { external_reference: "digital_one", unit_price: 8 }, "tokens"), /preço exibido/);
  await completePurchase("digital_one", { uid: "buyer" });
  assert.equal(currentDb.read("users/buyer").tokens, 16);
});

test("new token purchase creates the paid checkout and delivers the product in exactly one transaction", async () => {
  currentDb = fakeDatabase(productSeed());
  const result = await payPurchaseWithTokens("buyer", { external_reference: "digital_one", unit_price: 8 });
  assert.deepEqual(result, { status: "paid", balance: 12 });
  assert.equal(currentDb.transactionCount, 1);
  assert.equal(currentDb.read("purchase_checkouts/digital_one").status, "paid");
  assert.equal(currentDb.read("orders/one").downloadLink, "https://example.com/file");
  assert.equal(currentDb.read("orders/one").verifiedOnServer, true);
  assert.equal(currentDb.read("purchase_receipts/tokens_digital_one").amountCents, 800);
});

test("new token events confirm all dates/hours and allocate the coupon total in one transaction", async () => {
  currentDb = fakeDatabase({
    "users/buyer": { tokens: 10 },
    "adminEvents/modo-liga": { name: "Liga", preco: 3, status: "Aberto" },
    "coupons/half": { code: "METADE", isActive: true, usageType: "events", discountType: "percentage", discountValue: 50 },
    ...Object.fromEntries(["a", "b"].map((id, index) => [`registrations/${id}`, {
      userId: "buyer", status: "pending", eventType: "modo-liga", date: `2026-10-${14 + index}`,
      schedule: `Quarta - ${21 + index}h`, external_reference: "tokens_multi",
    }])),
  });
  assert.deepEqual(await payPurchaseWithTokens("buyer", {
    external_reference: "tokens_multi", unit_price: 3, couponCode: "METADE",
  }), { status: "paid", balance: 7 });
  assert.equal(currentDb.transactionCount, 1);
  assert.equal(currentDb.read("registrations/a").tokensUsed, 1.5);
  assert.equal(currentDb.read("registrations/b").tokensUsed, 1.5);
  assert.equal(currentDb.read("orders/event_tokens_multi").quantity, 2);
  assert.equal(currentDb.read("purchase_checkouts/tokens_multi").couponId, "half");
});

test("association credits confirm eligible event reservations atomically without debiting tokens", async () => {
  currentDb = fakeDatabase({
    "users/buyer": { tokens: 17 },
    "adminEvents/xtreino-tokens": { name: "Treino Freitas", preco: 1, status: "Aberto" },
    "association_wallets/buyer": {
      balances: { "treino-freitas": 3, "modo-liga": 0 },
      lots: {
        "treino-freitas": [
          { orderId: "oldest", createdAtMs: 1, remaining: 2 },
          { orderId: "newer", createdAtMs: 2, remaining: 1 },
        ],
      },
    },
    "registrations/assoc_reg": {
      userId: "buyer",
      status: "pending",
      eventType: "xtreino-tokens",
      date: "2026-10-14",
      schedule: "Quarta - 19h",
      external_reference: "association_credits_use1",
    },
  });
  const body = { external_reference: "association_credits_use1" };
  assert.deepEqual(await payPurchaseWithAssociationCredits("buyer", body), {
    status: "paid",
    balance: 17,
    associationCreditsBalance: 2,
  });
  assert.equal(currentDb.read("users/buyer").tokens, 17);
  assert.equal(currentDb.read("registrations/assoc_reg").paidWithAssociationCredits, true);
  assert.equal(currentDb.read("registrations/assoc_reg").associationProgram, "treino-freitas");
  assert.equal(currentDb.read("registrations/assoc_reg").tokensUsed, undefined);
  assert.equal(currentDb.read("association_wallets/buyer").balances["treino-freitas"], 2);
  assert.deepEqual(currentDb.read("association_wallets/buyer").lots["treino-freitas"], [
    { orderId: "oldest", createdAtMs: 1, remaining: 1 },
    { orderId: "newer", createdAtMs: 2, remaining: 1 },
  ]);
  assert.equal(currentDb.read("orders/event_association_credits_use1").amount, 0);
  assert.equal(currentDb.transactionCount, 1);
  assert.equal((await payPurchaseWithAssociationCredits("buyer", body)).status, "already_paid");
  assert.equal(currentDb.read("association_wallets/buyer").balances["treino-freitas"], 2);
});

test("association credits cannot be used for Diário Solo, Intensivo or FWC events", async () => {
  for (const [id, name, urlSlug] of [
    ["diario-solo-freitas", "Diário Solo Freitas", "solo"],
    ["intensivo-freitas", "Intensivo Freitas", "intensivo"],
    ["fwc-freitas", "FWC - Freitas World Champions", "fwc"],
  ]) {
    currentDb = fakeDatabase({
      "users/buyer": { tokens: 0 },
      [`adminEvents/${id}`]: {
        name,
        urlSlug,
        eventType: "xtreino-tokens",
        preco: 2,
        status: "Aberto",
      },
      "association_wallets/buyer": {
        balances: { "treino-freitas": 10 },
        lots: { "treino-freitas": [{ orderId: "package", createdAtMs: 1, remaining: 10 }] },
      },
      [`registrations/${id}-registration`]: {
        userId: "buyer",
        status: "pending",
        eventType: "xtreino-tokens",
        adminEventId: id,
        title: name,
        date: "2026-10-14",
        schedule: "Quarta - 19h",
        external_reference: `association_credits_${id}`,
      },
    });
    await assert.rejects(
      payPurchaseWithAssociationCredits("buyer", { external_reference: `association_credits_${id}` }),
      /só podem ser usadas no Treino Freitas ou no Modo Liga/,
    );
    assert.equal(currentDb.read("association_wallets/buyer").balances["treino-freitas"], 10);
    assert.equal(currentDb.read(`registrations/${id}-registration`).status, "pending");
  }
});

test("optimized token retries, including concurrent requests, debit only once", async () => {
  currentDb = fakeDatabase(productSeed());
  const body = { external_reference: "digital_one", unit_price: 8 };
  const results = await Promise.all([
    payPurchaseWithTokens("buyer", body), payPurchaseWithTokens("buyer", body),
  ]);
  assert.deepEqual(results.map(result => result.status), ["paid", "already_paid"]);
  assert.equal((await payPurchaseWithTokens("buyer", body)).status, "already_paid");
  assert.equal(currentDb.read("users/buyer").tokens, 12);
});

test("free event confirmation still uses the token endpoint without deducting any balance", async () => {
  currentDb = fakeDatabase({
    "users/buyer": { tokens: 0 },
    "adminEvents/free": { name: "Grátis", entrada: "GRÁTIS", status: "Aberto" },
    "registrations/free": {
      userId: "buyer", status: "pending", eventType: "free", date: "2026-10-14",
      schedule: "Quarta - 19h", external_reference: "free_test",
      isFreeEvent: true, freeParticipationStatus: "lisagem_gratis",
    },
  });
  assert.deepEqual(await payPurchaseWithTokens("buyer", {
    external_reference: "free_test", unit_price: 0,
  }), { status: "paid", balance: 0 });
  assert.equal(currentDb.transactionCount, 1);
  assert.equal(currentDb.read("registrations/free").status, "lisagem_gratis");
  assert.equal(currentDb.read("users/buyer").tokens, 0);
});

test("optimized concurrent distinct purchases never overdraw the account", async () => {
  currentDb = fakeDatabase({
    ...productSeed(10), "orders/two": { ...productSeed()["orders/one"] },
  });
  const results = await Promise.allSettled(["one", "two"].map(id =>
    payPurchaseWithTokens("buyer", { external_reference: `digital_${id}`, unit_price: 8 })));
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(currentDb.read("users/buyer").tokens, 2);
  assert.equal(currentDb.read("purchase_checkouts/digital_two"), undefined);
});

test("optimized insufficient balance and failed commit leave no checkout, debit or receipt", async () => {
  for (const failure of ["balance", "commit"]) {
    currentDb = fakeDatabase(productSeed(failure === "balance" ? 3 : 20));
    if (failure === "commit") {
      const run = currentDb.runTransaction;
      currentDb.runTransaction = task => run(async transaction => {
        await task(transaction);
        throw new Error("commit failed");
      });
    }
    await assert.rejects(payPurchaseWithTokens("buyer", { external_reference: "digital_one" }),
      failure === "balance" ? /insuficiente/ : /commit failed/);
    assert.equal(currentDb.read("orders/one").status, "pending");
    assert.equal(currentDb.read("users/buyer").tokens, failure === "balance" ? 3 : 20);
    assert.equal(currentDb.read("purchase_checkouts/digital_one"), undefined);
    assert.equal(currentDb.read("purchase_receipts/tokens_digital_one"), undefined);
  }
});

test("optimized tokens reject wrong owners, forged prices and invalid coupons before writing", async () => {
  for (const [uid, body, message] of [
    ["attacker", {}, /pertence/], ["buyer", { unit_price: 0.01 }, /preço mudou/],
    ["buyer", { couponCode: "INVALIDO" }, /Cupom/],
  ]) {
    currentDb = fakeDatabase(productSeed());
    await assert.rejects(payPurchaseWithTokens(uid, { external_reference: "digital_one", ...body }), message);
    assert.equal(currentDb.read("orders/one").status, "pending");
    assert.equal(currentDb.read("users/buyer").tokens, 20);
    assert.equal(currentDb.read("purchase_checkouts/digital_one"), undefined);
  }
});

test("optimized tokens resume legacy pending token checkouts but refuse Mercado Pago checkouts", async () => {
  currentDb = fakeDatabase(productSeed());
  await preparePurchase("buyer", { external_reference: "digital_one", unit_price: 8 }, "tokens");
  const before = currentDb.transactionCount;
  assert.equal((await payPurchaseWithTokens("buyer", { external_reference: "digital_one", unit_price: 8 })).status, "paid");
  assert.equal(currentDb.transactionCount - before, 1);
  currentDb = fakeDatabase(productSeed());
  await preparePurchase("buyer", { external_reference: "digital_one", unit_price: 8 }, "mercadopago");
  await assert.rejects(payPurchaseWithTokens("buyer", { external_reference: "digital_one" }), /outra forma/);
  assert.equal(currentDb.read("users/buyer").tokens, 20);
});

test("a source removed or changed between pricing and the atomic token commit never debits", async () => {
  for (const mutation of ["missing", "owner", "status", "options"]) {
    currentDb = fakeDatabase(productSeed());
    const run = currentDb.runTransaction;
    currentDb.runTransaction = task => {
      if (mutation === "missing") currentDb.remove("orders/one");
      else currentDb.set("orders/one", { ...currentDb.read("orders/one"),
        ...(mutation === "owner" ? { userId: "attacker" }
          : mutation === "status" ? { status: "canceled" }
            : { productOptions: { quantity: 10 } }),
      });
      return run(task);
    };
    const attempt = payPurchaseWithTokens("buyer", { external_reference: "digital_one" });
    if (mutation === "options") await assert.rejects(attempt, /pedido mudou/);
    else assert.equal((await attempt).status, "needs_review");
    assert.equal(currentDb.read("users/buyer").tokens, 20);
    assert.equal(currentDb.read("purchase_checkouts/digital_one"), undefined);
    assert.equal(currentDb.read("purchase_receipts/tokens_digital_one"), undefined);
  }
});

test("a concurrent conflicting checkout is revalidated inside the token transaction", async () => {
  for (const patch of [{ method: "mercadopago" }, { amountCents: 1 }]) {
    currentDb = fakeDatabase(productSeed());
    const run = currentDb.runTransaction;
    currentDb.runTransaction = task => {
      currentDb.set("purchase_checkouts/digital_one", {
        userId: "buyer", method: "tokens", amountCents: 800, status: "pending", ...patch,
      });
      return run(task);
    };
    await assert.rejects(payPurchaseWithTokens("buyer", { external_reference: "digital_one", unit_price: 8 }),
      patch.method ? /Forma de pagamento/ : /preço exibido/);
    assert.equal(currentDb.read("users/buyer").tokens, 20);
  }
});

test("payment endpoints reject unauthenticated requests before any data or payment processing", async () => {
  for (const name of ["create-preference", "create-pix-payment", "create-token-preference", "confirm-purchase", "confirm-token-purchase", "pay-with-tokens", "check-pix-status", "check-payment-status"]) {
    const { handler } = require(`../functions/${name}`);
    const result = await handler({ httpMethod: "POST", headers: {}, body: "{}" });
    assert.equal(result.statusCode, 401, name);
  }
});

test("Pix checkout labels the sale and includes all purchased event dates and hours", async () => {
  const path = require.resolve("../functions/create-pix-payment");
  const verify = firebase.verifyFirebaseUser;
  const originalFetch = global.fetch;
  const reference = "schedule_direct_pix";
  const expirationDate = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const providerPayment = {
    id: 123456,
    status: "pending",
    external_reference: reference,
    date_of_expiration: expirationDate,
    point_of_interaction: {
      transaction_data: { qr_code: "pix-copy-code", qr_code_base64: "png-base64" },
    },
  };
  const requests = [];
  delete require.cache[path];
  firebase.verifyFirebaseUser = async () => ({ uid: "buyer", email: "buyer@example.com" });
  process.env.MP_ACCESS_TOKEN = "test-access";
  process.env.MP_WEBHOOK_SECRET = "test-webhook";
  global.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), method: options.method || "GET", headers: options.headers, body: options.body });
    return { ok: true, json: async () => providerPayment };
  };
  try {
    currentDb = fakeDatabase({
      "adminEvents/modo-liga": { name: "Treino Modo Liga", preco: 3, status: "Aberto" },
      "registrations/r1": {
        userId: "buyer", status: "pending", eventType: "modo-liga",
        date: "2026-10-21", schedule: "Quarta - 20h", external_reference: reference,
        teamName: "TEAM", email: "buyer@example.com",
        teamLogoUrl: `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent("teams/modo-liga/logos/pix-team.png")}?alt=media`,
        modoLigaSpecLetter: "A",
      },
      "registrations/r2": {
        userId: "buyer", status: "pending", eventType: "modo-liga",
        date: "2026-10-22", schedule: "Quinta - 21h", external_reference: reference,
      },
    });
    currentBucket = fakeStorage({ "teams/modo-liga/logos/pix-team.png": { contents: "pix-team-logo" } });
    const { handler } = require(path);
    const event = {
      httpMethod: "POST",
      body: JSON.stringify({ external_reference: reference, unit_price: 6 }),
    };

    const firstResponse = await handler(event);
    assert.equal(firstResponse.statusCode, 200);
    assert.deepEqual(JSON.parse(firstResponse.body), {
      payment_id: "123456",
      payment_status: "pending",
      external_reference: reference,
      qr_code: "pix-copy-code",
      qr_code_base64: "png-base64",
      expiration_date: expirationDate,
    });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "https://api.mercadopago.com/v1/payments");
    assert.equal(requests[0].method, "POST");
    assert.equal(requests[0].headers.Authorization, "Bearer test-access");
    assert.equal(requests[0].headers["X-Idempotency-Key"].length, 64);
    const pixRequestBody = JSON.parse(requests[0].body);
    assert.deepEqual(pixRequestBody, {
      transaction_amount: 6,
      description: "Treino Modo Liga — 21/10 20h, 22/10 21h",
      payment_method_id: "pix",
      external_reference: reference,
      notification_url: "https://orgfreitas.com.br/.netlify/functions/mp-webhook",
      date_of_expiration: pixRequestBody.date_of_expiration,
      payer: { email: "buyer@example.com" },
      additional_info: {
        items: [{
          id: reference,
          title: "Treino Modo Liga — 21/10 20h, 22/10 21h",
          description: "Treino Modo Liga — 21/10 20h, 22/10 21h",
          quantity: 1,
          unit_price: 6,
        }],
      },
    });
    const expirationDelta = new Date(pixRequestBody.date_of_expiration).getTime() - Date.now();
    assert.ok(expirationDelta > 29 * 60 * 1000 && expirationDelta <= 30 * 60 * 1000);
    assert.equal(currentDb.read(`purchase_checkouts/${reference}`).pixPaymentId, "123456");
    const firstRegistration = currentDb.read("registrations/r1") || currentDb.read("registrations/r");
    assert.equal(firstRegistration.pixExpiresAt, expirationDate);
    assert.equal(currentDb.read("registrations/r2").pixExpiresAt, expirationDate);

    const retryResponse = await handler(event);
    assert.equal(retryResponse.statusCode, 200);
    assert.deepEqual(JSON.parse(retryResponse.body), JSON.parse(firstResponse.body));
    assert.equal(requests.length, 2);
    assert.equal(requests[1].method, "GET");
    assert.match(requests[1].url, /\/v1\/payments\/123456$/);
  } finally {
    firebase.verifyFirebaseUser = verify;
    global.fetch = originalFetch;
    delete process.env.MP_ACCESS_TOKEN;
    delete process.env.MP_WEBHOOK_SECRET;
    delete require.cache[path];
  }
});

test("direct Pix payment includes the exact catalog product name", async () => {
  const path = require.resolve("../functions/create-pix-payment");
  const verify = firebase.verifyFirebaseUser;
  const originalFetch = global.fetch;
  const reference = "digital_order123";
  const requests = [];
  delete require.cache[path];
  firebase.verifyFirebaseUser = async () => ({ uid: "buyer", email: "buyer@example.com" });
  process.env.MP_ACCESS_TOKEN = "test-access";
  process.env.MP_WEBHOOK_SECRET = "test-webhook";
  global.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), body: JSON.parse(options.body) });
    return {
      ok: true,
      json: async () => ({
        id: 123457,
        status: "pending",
        point_of_interaction: {
          transaction_data: { qr_code: "product-pix-code", qr_code_base64: "png-base64" },
        },
      }),
    };
  };
  try {
    currentDb = fakeDatabase({
      "products/camisa-oficial": { name: "Camisa Oficial Org Freitas", price: 89.9, isActive: true },
      "orders/order123": { userId: "buyer", status: "pending", productId: "camisa-oficial" },
    });
    const { handler } = require(path);
    const response = await handler({
      httpMethod: "POST",
      body: JSON.stringify({ external_reference: reference, unit_price: 89.9 }),
    });

    assert.equal(response.statusCode, 200);
    const pixRequestBody = requests[0].body;
    assert.equal(pixRequestBody.description, "Camisa Oficial Org Freitas");
    assert.deepEqual(pixRequestBody.additional_info.items, [{
      id: reference,
      title: "Camisa Oficial Org Freitas",
      description: "Camisa Oficial Org Freitas",
      quantity: 1,
      unit_price: 89.9,
    }]);
  } finally {
    firebase.verifyFirebaseUser = verify;
    global.fetch = originalFetch;
    delete process.env.MP_ACCESS_TOKEN;
    delete process.env.MP_WEBHOOK_SECRET;
    delete require.cache[path];
  }
});

test("Mercado Pago preference labels the sale and includes the event name, date, and hour", async () => {
  const path = require.resolve("../functions/create-preference");
  const verify = firebase.verifyFirebaseUser;
  const originalFetch = global.fetch;
  const reference = "schedule_preference_label";
  const requests = [];
  delete require.cache[path];
  firebase.verifyFirebaseUser = async () => ({ uid: "buyer" });
  process.env.MP_ACCESS_TOKEN = "test-access";
  global.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), body: JSON.parse(options.body) });
    return { ok: true, json: async () => ({ id: "pref-123", init_point: "https://checkout.example/pref-123" }) };
  };
  try {
    currentDb = fakeDatabase({
      "adminEvents/modo-liga": { name: "Treino Modo Liga", preco: 3, status: "Aberto" },
      "registrations/event": {
        userId: "buyer", status: "pending", eventType: "modo-liga",
        date: "2026-10-21", schedule: "Quarta - 20h", external_reference: reference,
      },
    });
    const { handler } = require(path);
    const response = await handler({
      httpMethod: "POST",
      body: JSON.stringify({ external_reference: reference, unit_price: 3 }),
    });

    assert.equal(response.statusCode, 200);
    assert.equal(requests[0].url, "https://api.mercadopago.com/checkout/preferences");
    assert.deepEqual(requests[0].body.items, [{
      title: "Treino Modo Liga — 21/10 20h",
      quantity: 1,
      unit_price: 3,
      currency_id: "BRL",
      description: "Treino Modo Liga — 21/10 20h",
    }]);
  } finally {
    firebase.verifyFirebaseUser = verify;
    global.fetch = originalFetch;
    delete process.env.MP_ACCESS_TOKEN;
    delete require.cache[path];
  }
});

test("Mercado Pago product preference includes the exact catalog name in the item title", async () => {
  const path = require.resolve("../functions/create-preference");
  const verify = firebase.verifyFirebaseUser;
  const originalFetch = global.fetch;
  const requests = [];
  delete require.cache[path];
  firebase.verifyFirebaseUser = async () => ({ uid: "buyer" });
  process.env.MP_ACCESS_TOKEN = "test-access";
  global.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), body: JSON.parse(options.body) });
    return { ok: true, json: async () => ({ id: "pref-product-123", init_point: "https://checkout.example/pref-product-123" }) };
  };
  try {
    currentDb = fakeDatabase({
      "products/camisa-oficial": { name: "Camisa Oficial Org Freitas", price: 89.9, isActive: true },
      "orders/order-product-pref": { userId: "buyer", status: "pending", productId: "camisa-oficial" },
    });
    const { handler } = require(path);
    const response = await handler({
      httpMethod: "POST",
      body: JSON.stringify({ external_reference: "digital_order-product-pref", unit_price: 89.9 }),
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(requests[0].body.items, [{
      title: "Camisa Oficial Org Freitas",
      quantity: 1,
      unit_price: 89.9,
      currency_id: "BRL",
      description: "Camisa Oficial Org Freitas",
    }]);
  } finally {
    firebase.verifyFirebaseUser = verify;
    global.fetch = originalFetch;
    delete process.env.MP_ACCESS_TOKEN;
    delete require.cache[path];
  }
});

test("the token endpoint returns the existing response contract using the single-transaction path", async () => {
  const path = require.resolve("../functions/pay-with-tokens");
  const verify = firebase.verifyFirebaseUser;
  delete require.cache[path];
  firebase.verifyFirebaseUser = async () => ({ uid: "buyer" });
  try {
    const { handler } = require(path);
    currentDb = fakeDatabase(productSeed());
    const response = await handler({
      httpMethod: "POST", body: JSON.stringify({ external_reference: "digital_one", unit_price: 8 }),
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(JSON.parse(response.body), { status: "paid", balance: 12 });
    assert.equal(currentDb.transactionCount, 1);
    const retry = await handler({
      httpMethod: "POST", body: JSON.stringify({ external_reference: "digital_one", unit_price: 8 }),
    });
    assert.equal(retry.statusCode, 200);
    assert.deepEqual(JSON.parse(retry.body), { status: "already_paid", balance: 12 });
  } finally {
    firebase.verifyFirebaseUser = verify;
    delete require.cache[path];
  }
});

test("CEO Verificar validates the provider amount before confirming an event with no customer profile", async () => {
  const path = require.resolve("../functions/confirm-purchase");
  const provider = require("./credit-token-order");
  const verify = firebase.verifyFirebaseUser;
  const findPayments = provider.findPaymentsByExternalReference;
  let providerAmount = 0.01;
  let providerCalls = 0;
  delete require.cache[path];
  firebase.verifyFirebaseUser = async () => ({ uid: "ceo" });
  provider.findPaymentsByExternalReference = async reference => {
    providerCalls++;
    return [{ ...payment(reference), transaction_amount: providerAmount }];
  };
  try {
    const { handler } = require(path);
    currentDb = fakeDatabase({
      "users/ceo": { role: "CEO" },
      "adminEvents/liga": { name: "Liga", preco: 1, status: "Aberto" },
      "registrations/r": {
        userId: "buyer", status: "pending", eventType: "liga", date: "2026-10-14",
        schedule: "Quarta - 14h", external_reference: "schedule_admin_check",
      },
    });
    await preparePurchase("buyer", { external_reference: "schedule_admin_check", unit_price: 1 }, "mercadopago");
    const request = { httpMethod: "POST", body: JSON.stringify({ external_reference: "schedule_admin_check" }) };
    const mismatch = await handler(request);
    assert.equal(mismatch.statusCode, 409);
    assert.equal(JSON.parse(mismatch.body).reason, "amount_mismatch");
    assert.equal(currentDb.read("registrations/r").status, "pending");
    providerAmount = 1;
    const confirmed = await handler(request);
    assert.equal(confirmed.statusCode, 200);
    assert.equal(JSON.parse(confirmed.body).status, "paid");
    assert.equal(currentDb.read("registrations/r").status, "paid");
    assert.equal(currentDb.read("users/buyer"), undefined);
    assert.equal((await handler(request)).statusCode, 200);
    assert.equal(providerCalls, 2);
  } finally {
    firebase.verifyFirebaseUser = verify;
    provider.findPaymentsByExternalReference = findPayments;
    delete require.cache[path];
  }
});

test("Admin cannot confirm another user's purchase", async () => {
  currentDb = fakeDatabase({
    "users/admin": { role: "Admin" },
    "users/buyer": { role: "Usuario" },
  });
  await assert.rejects(assertCanConfirm("admin", "buyer"), error => error.statusCode === 403);
});

test("confirm-purchase checks a direct Pix by its saved payment ID instead of search indexing", async () => {
  const path = require.resolve("../functions/confirm-purchase");
  const provider = require("./credit-token-order");
  const verify = firebase.verifyFirebaseUser;
  const fetchPayment = provider.fetchPaymentById;
  const findPayments = provider.findPaymentsByExternalReference;
  let paymentApproved = false;
  let directCalls = 0;
  let searchCalls = 0;
  delete require.cache[path];
  firebase.verifyFirebaseUser = async () => ({ uid: "buyer" });
  provider.fetchPaymentById = async id => {
    directCalls++;
    assert.equal(id, "mp-pix-123");
    return {
      ...payment("schedule_pix_direct_lookup"),
      id,
      status: paymentApproved ? "approved" : "pending",
      transaction_amount: 1,
    };
  };
  provider.findPaymentsByExternalReference = async () => {
    searchCalls++;
    return [];
  };
  try {
    const { handler } = require(path);
    currentDb = fakeDatabase({
      "users/buyer": { tokens: 0 },
      "adminEvents/liga": { name: "Liga", preco: 1, status: "Aberto" },
      "registrations/r": {
        userId: "buyer", status: "pending", eventType: "liga", date: "2026-10-14",
        schedule: "Quarta - 14h", external_reference: "schedule_pix_direct_lookup",
      },
    });
    const prepared = await preparePurchase(
      "buyer",
      { external_reference: "schedule_pix_direct_lookup", unit_price: 1 },
      "mercadopago",
    );
    await prepared.checkoutRef.update({ pixPaymentId: "mp-pix-123" });
    const request = {
      httpMethod: "POST",
      body: JSON.stringify({ external_reference: "schedule_pix_direct_lookup" }),
    };

    const pending = await handler(request);
    assert.equal(JSON.parse(pending.body).status, "pending");
    assert.equal(currentDb.read("registrations/r").status, "pending");

    paymentApproved = true;
    const confirmed = await handler(request);
    assert.equal(confirmed.statusCode, 200);
    assert.equal(JSON.parse(confirmed.body).status, "paid");
    assert.equal(currentDb.read("registrations/r").status, "paid");
    assert.equal(directCalls, 2);
    assert.equal(searchCalls, 0);
  } finally {
    firebase.verifyFirebaseUser = verify;
    provider.fetchPaymentById = fetchPayment;
    provider.findPaymentsByExternalReference = findPayments;
    delete require.cache[path];
  }
});
