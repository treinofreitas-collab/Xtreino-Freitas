const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const firebase = require("./firebase-admin");

let database;
let sellerLogoTestMetadata = null;
const sellerSpecTestBucket = {
  name: "test-bucket",
  file: path => ({
    getMetadata: async () => {
      if (!sellerLogoTestMetadata || sellerLogoTestMetadata.path !== path) {
        throw Object.assign(new Error("Logo ausente no Storage de teste."), { code: 404 });
      }
      const { path: _path, ...metadata } = sellerLogoTestMetadata;
      return [clone(metadata)];
    },
    exists: async () => [path === "seller-training/seller-panel-basics-v1.mp4"],
    getSignedUrl: async () => [`https://storage.example.test/${encodeURIComponent(path)}?signature=test`],
  }),
};
firebase.getAdmin = () => ({
  firestore: Object.assign(() => database, {
    FieldValue: { serverTimestamp: () => new Date("2026-11-30T12:00:00.000Z") },
  }),
  storage: () => sellerSpecTestBucket,
});
const {
  calculateCommissionCents,
  normalizeRole,
  SELLER_TRAINING_LESSONS,
  SELLER_TRAINING_RULES_VERSION,
  safeEventPrice,
  sellerSlotHasPassed,
  sellerCentralAction,
  settleSellerPayment,
} = require("./seller-central");

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function makeDatabase(seed = {}, { rejectFilteredOrdering = false } = {}) {
  const records = new Map(Object.entries(clone(seed)));
  for (const [userPath, user] of records) {
    if (!userPath.startsWith("users/") || normalizeRole(user?.role) !== "vendedor") continue;
    const uid = userPath.slice("users/".length);
    const profilePath = `seller_profiles/${uid}`;
    const profile = records.get(profilePath) || {};
    if (!Object.hasOwn(profile, "trainingCompletedLessonIds")) {
      profile.trainingCompletedLessonIds = SELLER_TRAINING_LESSONS.map(lesson => lesson.id);
      profile.trainingRulesAcceptedVersion = SELLER_TRAINING_RULES_VERSION;
    }
    records.set(profilePath, profile);
  }

  function snapshot(path) {
    const ref = document(path);
    const exists = records.has(path);
    const value = clone(records.get(path));
    return { ref, id: ref.id, exists, data: () => clone(value) };
  }

  function document(path) {
    const id = path.split("/").pop();
    return {
      path,
      id,
      get: async () => snapshot(path),
      create: async value => {
        if (records.has(path)) throw new Error(`Document already exists: ${path}`);
        records.set(path, clone(value));
      },
      set: async (value, options = {}) => {
        records.set(path, options.merge ? { ...(records.get(path) || {}), ...clone(value) } : clone(value));
      },
      update: async value => {
        if (!records.has(path)) throw new Error(`Document missing: ${path}`);
        records.set(path, { ...records.get(path), ...clone(value) });
      },
    };
  }

  function collection(name, filters = [], ordering = null, maxResults = Infinity) {
    return {
      doc: id => document(`${name}/${id || crypto.randomUUID()}`),
      add: async value => {
        const ref = document(`${name}/${crypto.randomUUID()}`);
        await ref.create(value);
        return ref;
      },
      where: (field, operator, value) => {
        assert.equal(operator, "==");
        return collection(name, [...filters, [field, value]], ordering, maxResults);
      },
      orderBy: (field, direction = "asc") => {
        if (rejectFilteredOrdering && filters.length) {
          const error = new Error("Filtered ordering requires an unavailable composite index.");
          error.code = 9;
          throw error;
        }
        return collection(name, filters, [field, direction], maxResults);
      },
      limit: value => collection(name, filters, ordering, value),
      get: async () => {
        let docs = [...records.keys()]
          .filter(path => path.startsWith(`${name}/`))
          .map(snapshot)
          .filter(doc => filters.every(([field, value]) => doc.data()?.[field] === value));
        if (ordering) {
          const [field, direction] = ordering;
          docs.sort((a, b) => {
            const first = a.data()?.[field] ?? "";
            const second = b.data()?.[field] ?? "";
            const result = first instanceof Date && second instanceof Date
              ? first.getTime() - second.getTime()
              : String(first).localeCompare(String(second));
            return direction === "desc" ? -result : result;
          });
        }
        docs = docs.slice(0, maxResults);
        return { docs, empty: docs.length === 0, size: docs.length };
      },
    };
  }

  function applyWrite(write) {
    const current = records.get(write.ref.path);
    if (write.type === "create" && current) throw new Error(`Document already exists: ${write.ref.path}`);
    if (write.type === "update" && !current) throw new Error(`Document missing: ${write.ref.path}`);
    records.set(write.ref.path, write.merge ? { ...(current || {}), ...clone(write.data) } : clone(write.data));
  }

  return {
    collection,
    read: path => clone(records.get(path)),
    paths: () => [...records.keys()],
    runTransaction: async callback => {
      const writes = [];
      const transaction = {
        get: async ref => snapshot(ref.path),
        set: (ref, data, options = {}) => writes.push({ type: "set", ref, data, merge: options.merge }),
        create: (ref, data) => writes.push({ type: "create", ref, data }),
        update: (ref, data) => writes.push({ type: "update", ref, data, merge: true }),
      };
      const result = await callback(transaction);
      writes.forEach(applyWrite);
      return result;
    },
    batch: () => {
      const writes = [];
      return {
        set: (ref, data, options = {}) => writes.push({ type: "set", ref, data, merge: options.merge }),
        create: (ref, data) => writes.push({ type: "create", ref, data }),
        commit: async () => writes.forEach(applyWrite),
      };
    },
  };
}

test("commission calculations use cents and round to the nearest cent", () => {
  assert.equal(calculateCommissionCents(2000, 25), 500);
  assert.equal(calculateCommissionCents(101, 25), 25);
  assert.equal(normalizeRole(" Vendedor "), "vendedor");
  assert.throws(() => calculateCommissionCents(2000, 101), /percentual inválido/);
  assert.throws(() => safeEventPrice({ entrada: "GRÁTIS", preco: 20 }), /entrada paga/);
});

test("seller dashboard avoids composite indexes, sorts sales newest first, and blocks admin actions", async () => {
  const older = new Date("2026-11-29T12:00:00.000Z");
  const newer = new Date("2026-12-02T12:00:00.000Z");
  database = makeDatabase({
    "users/vendor-a": { role: "Vendedor", email: "a@example.com" },
    "seller_profiles/vendor-a": { active: true, commissionRate: 25 },
    "seller_orders/order-old": { sellerUid: "vendor-a", amountCents: 1000, createdAt: older },
    "seller_orders/order-new": { sellerUid: "vendor-a", amountCents: 1500, createdAt: newer },
    "seller_orders/order-other": { sellerUid: "vendor-b", amountCents: 9900, createdAt: newer },
  }, { rejectFilteredOrdering: true });
  const result = await sellerCentralAction(database, "vendor-a", { action: "seller-dashboard" });
  assert.deepEqual(result.orders.map(order => order.id), ["order-new", "order-old"]);
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", { action: "admin-dashboard" }),
    error => error.statusCode === 403,
  );
});

test("seller training must be completed and accepted before Central actions", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor" },
    "users/manager-a": { role: "gerente" },
    "seller_profiles/vendor-a": {
      active: true,
      trainingCompletedLessonIds: [],
    },
    "seller_wallets/vendor-a": {
      pendingCents: 0, availableCents: 5000, processingCents: 0, paidCents: 0, refundDebtCents: 0,
    },
  });
  const status = await sellerCentralAction(database, "vendor-a", { action: "seller-training-status" });
  assert.equal(status.lessons.length, 1);
  assert.equal(status.lessons[0].title, "Como usar o Painel de Vendedor?");
  assert.match(status.lessons[0].videoUrl, /^https:\/\/storage\.example\.test\//);
  assert.equal(status.isComplete, false);
  await assert.rejects(
    sellerCentralAction(database, "manager-a", { action: "seller-training-status" }),
    error => error.statusCode === 403,
  );

  await assert.rejects(
    sellerCentralAction(database, "vendor-a", { action: "seller-dashboard" }),
    error => error.statusCode === 403 && error.code === "seller_training_required",
  );
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "request-withdrawal", amount: 30, pixKey: "seller-key", pixKeyType: "email",
    }),
    error => error.statusCode === 403 && error.code === "seller_training_required",
  );
  for (const payload of [
    { action: "seller-order-access", orderId: "order-a" },
    { action: "seller-order-statuses", orderIds: [] },
    { action: "seller-available-hours", eventId: "event-a", date: "2026-12-31", quantity: 1 },
    { action: "create-order", fulfillment: "booking" },
  ]) {
    await assert.rejects(
      sellerCentralAction(database, "vendor-a", payload),
      error => error.statusCode === 403 && error.code === "seller_training_required",
      payload.action,
    );
  }
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "seller-training-accept-rules", rulesVersion: SELLER_TRAINING_RULES_VERSION,
    }),
    error => error.statusCode === 409 && error.code === "seller_training_incomplete",
  );
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "seller-training-complete-lesson", lessonId: "unknown",
    }),
    error => error.statusCode === 404,
  );
  const lessonId = SELLER_TRAINING_LESSONS[0].id;
  const lesson = await sellerCentralAction(database, "vendor-a", {
    action: "seller-training-complete-lesson",
    lessonId,
  });
  assert.equal(lesson.allLessonsComplete, true);
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "seller-training-accept-rules", rulesVersion: "old-version",
    }),
    error => error.statusCode === 409,
  );
  const accepted = await sellerCentralAction(database, "vendor-a", {
    action: "seller-training-accept-rules",
    rulesVersion: SELLER_TRAINING_RULES_VERSION,
  });
  assert.equal(accepted.isComplete, true);
  assert.equal(database.read("seller_profiles/vendor-a").trainingRulesAcceptedVersion, SELLER_TRAINING_RULES_VERSION);
  assert.ok(database.read("seller_profiles/vendor-a").trainingRulesAcceptedAt instanceof Date);
  const dashboard = await sellerCentralAction(database, "vendor-a", { action: "seller-dashboard" });
  assert.equal(dashboard.profile.active, true);
});

test("seller training requires reaccepting the updated seller guidance", async () => {
  const lessonId = SELLER_TRAINING_LESSONS[0].id;
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor" },
    "seller_profiles/vendor-a": {
      active: true,
      trainingCompletedLessonIds: [lessonId],
      trainingRulesAcceptedVersion: "v2",
    },
  });

  const status = await sellerCentralAction(database, "vendor-a", { action: "seller-training-status" });
  assert.equal(status.isComplete, false);
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", { action: "seller-dashboard" }),
    error => error.statusCode === 403 && error.code === "seller_training_required",
  );

  const accepted = await sellerCentralAction(database, "vendor-a", {
    action: "seller-training-accept-rules",
    rulesVersion: SELLER_TRAINING_RULES_VERSION,
  });
  assert.equal(accepted.isComplete, true);
});

test("seller access links require an active seller and an approved booking order", async () => {
  const orderId = "seller_vendorA_123456789012";
  database = makeDatabase({
    "users/vendor-a": { role: "Vendedor" },
    "seller_profiles/vendor-a": { active: true },
    [`seller_orders/${orderId}`]: {
      sellerUid: "vendor-a",
      paymentStatus: "paid",
      fulfillment: "booking",
      items: [{
        eventId: "event-liga",
        eventName: "Treino Modo Liga",
        date: "2099-11-11",
        hour: "19:00",
        quantity: 2,
      }],
    },
    "adminEvents/event-liga": { name: "Treino Modo Liga", eventType: "modo-liga" },
    "event_access_links/modo-liga__19h": {
      eventType: "modo-liga", schedule: "19h", url: "https://example.test/liga19", active: true,
    },
    "seller_orders/seller_vendorA_pending123456": {
      sellerUid: "vendor-a",
      paymentStatus: "pending",
      fulfillment: "booking",
      items: [{ eventId: "event-liga", eventName: "Treino Modo Liga", date: "2099-11-11", hour: "19:00", quantity: 1 }],
    },
    "seller_orders/seller_vendorB_paid123456": {
      sellerUid: "vendor-b",
      paymentStatus: "paid",
      fulfillment: "booking",
      items: [{ eventId: "event-liga", eventName: "Treino Modo Liga", date: "2099-11-11", hour: "19:00", quantity: 1 }],
    },
  });

  const result = await sellerCentralAction(database, "vendor-a", {
    action: "seller-order-access", orderId,
  });
  assert.equal(result.access.length, 1);
  assert.equal(result.access[0].status, "available");
  assert.equal(result.access[0].url, "https://example.test/liga19");
  assert.equal(result.access[0].quantity, 2);

  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "seller-order-access", orderId: "seller_vendorA_pending123456",
    }),
    error => error.statusCode === 409 && /pagamento.*aprovado/i.test(error.message),
  );
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "seller-order-access", orderId: "seller_vendorB_paid123456",
    }),
    error => error.statusCode === 403,
  );

  database = makeDatabase({
    "users/vendor-a": { role: "Vendedor" },
    "seller_profiles/vendor-a": { active: false },
  });
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "seller-order-access", orderId,
    }),
    error => error.statusCode === 403,
  );
});

test("date-specific seller links use the purchased Season 7 date and hour", async () => {
  const orderId = "seller_vendorA_season712345";
  const date = "2099-11-15";
  database = makeDatabase({
    "users/vendor-a": { role: "Vendedor" },
    "seller_profiles/vendor-a": { active: true },
    [`seller_orders/${orderId}`]: {
      sellerUid: "vendor-a",
      paymentStatus: "paid",
      fulfillment: "booking",
      items: [{
        eventId: "season-7-event",
        eventName: "Camp Season 7",
        date,
        hour: "19:00",
        quantity: 1,
      }],
    },
    "adminEvents/season-7-event": { name: "Camp Season 7", eventType: "camp-freitas" },
    [`event_access_links/camp-freitas__season-7-event__${date}__19h`]: {
      eventType: "camp-freitas", schedule: "19h", date, eventId: "season-7-event",
      url: "https://example.test/season7", active: true,
    },
  });

  const result = await sellerCentralAction(database, "vendor-a", {
    action: "seller-order-access", orderId,
  });
  assert.equal(result.access[0].status, "available");
  assert.equal(result.access[0].url, "https://example.test/season7");
  assert.equal(result.access[0].eventDate, date);
});

test("date-specific seller links use the purchased Season 8 date and hour", async () => {
  const orderId = "seller_vendorA_season812345";
  const date = "2027-01-25";
  database = makeDatabase({
    "users/vendor-a": { role: "Vendedor" },
    "seller_profiles/vendor-a": { active: true },
    [`seller_orders/${orderId}`]: {
      sellerUid: "vendor-a",
      paymentStatus: "paid",
      fulfillment: "booking",
      items: [{
        eventId: "season-8-event",
        eventName: "CAMPEONATO SEASON 8",
        date,
        hour: "19:00",
        quantity: 1,
      }],
    },
    "adminEvents/season-8-event": {
      name: "CAMPEONATO SEASON 8 - R$ 1.500,00",
      urlSlug: "camp-s8",
      eventType: "camp-freitas",
    },
    [`event_access_links/camp-freitas__season-8-event__${date}__19h`]: {
      eventType: "camp-freitas", schedule: "19h", date, eventId: "season-8-event",
      url: "https://example.test/season8", active: true,
    },
  });

  const result = await sellerCentralAction(database, "vendor-a", {
    action: "seller-order-access", orderId,
  });
  assert.equal(result.access[0].status, "available");
  assert.equal(result.access[0].url, "https://example.test/season8");
  assert.equal(result.access[0].eventDate, date);
});

test("seller payment refresh returns only the requesting seller's order statuses", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "Vendedor" },
    "seller_profiles/vendor-a": { active: true },
    "seller_orders/seller_vendorA_pending123456": { sellerUid: "vendor-a", paymentStatus: "pending" },
    "seller_orders/legacy-order-1234": { sellerUid: "vendor-a", paymentStatus: "paid" },
    "seller_orders/seller_vendorB_paid123456": { sellerUid: "vendor-b", paymentStatus: "paid" },
  });
  const result = await sellerCentralAction(database, "vendor-a", {
    action: "seller-order-statuses",
    orderIds: ["seller_vendorA_pending123456", "legacy-order-1234", "seller_vendorB_paid123456"],
  });
  assert.deepEqual(result.orders, [
    { id: "seller_vendorA_pending123456", paymentStatus: "pending" },
    { id: "legacy-order-1234", paymentStatus: "paid" },
  ]);
});

test("manual seller order uses server identity and the trusted event price", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "Vendedor", email: "a@example.com", displayName: "Vendedor A" },
    "seller_profiles/vendor-a": { active: true, commissionRate: 25 },
    "adminEvents/event-a": {
      name: "Copa Freitas",
      status: "Aberto",
      entrada: "PAGO",
      preco: 12.5,
      categories: ["Duplas", "Squad"],
    },
  });
  const originalFetch = global.fetch;
  const previousToken = process.env.MP_ACCESS_TOKEN;
  const previousTestToken = process.env.MP_TEST_ACCESS_TOKEN;
  const previousSecret = process.env.MP_WEBHOOK_SECRET;
  const previousNodeEnv = process.env.NODE_ENV;
  let request;
  let paymentRequests = 0;
  delete process.env.MP_ACCESS_TOKEN;
  process.env.MP_TEST_ACCESS_TOKEN = "test-access";
  process.env.NODE_ENV = "development";
  process.env.MP_WEBHOOK_SECRET = "test-webhook";
  global.fetch = async (url, options) => {
    paymentRequests += 1;
    request = { url, options, body: JSON.parse(options.body) };
    return {
      ok: true,
      json: async () => ({
        id: 12345,
        status: "pending",
        date_of_expiration: "2026-11-30T12:30:00.000Z",
        point_of_interaction: { transaction_data: { qr_code: "pix-code", qr_code_base64: "cXJjb2Rl" } },
      }),
    };
  };
  try {
    const body = {
      action: "create-order",
      eventId: "event-a",
      category: "Duplas",
      fulfillment: "manual",
      customerName: "Cliente Teste",
      customerPhone: "11999990000",
      quantity: 2,
      requestId: "request_1234567890",
      sellerUid: "attacker-controlled-value",
    };
    const result = await sellerCentralAction(database, "vendor-a", body);
    const retry = await sellerCentralAction(database, "vendor-a", body);
    const order = database.read(`seller_orders/${result.reference}`);
    assert.equal(order.sellerUid, "vendor-a");
    assert.equal(order.category, "Duplas");
    assert.equal(order.amountCents, 2500);
    assert.equal(order.paymentStatus, "pending");
    assert.equal(request.body.transaction_amount, 25);
    assert.equal(order.customerEmail, "");
    assert.equal(request.body.payer.email, "a@example.com");
    assert.equal(request.body.external_reference, result.reference);
    assert.match(request.options.headers.Authorization, /^Bearer test-access$/);
    assert.equal(result.qrCode, "pix-code");
    assert.equal(retry.reference, result.reference);
    assert.equal(paymentRequests, 1);
    await assert.rejects(
      sellerCentralAction(database, "vendor-a", { ...body, customerName: "Outra pessoa" }),
      error => error.statusCode === 409,
    );
  } finally {
    global.fetch = originalFetch;
    if (previousToken === undefined) delete process.env.MP_ACCESS_TOKEN;
    else process.env.MP_ACCESS_TOKEN = previousToken;
    if (previousTestToken === undefined) delete process.env.MP_TEST_ACCESS_TOKEN;
    else process.env.MP_TEST_ACCESS_TOKEN = previousTestToken;
    if (previousSecret === undefined) delete process.env.MP_WEBHOOK_SECRET;
    else process.env.MP_WEBHOOK_SECRET = previousSecret;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test("Mercado Pago 401 explains the rejected token and confirms no Pix was created", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor", email: "a@example.com" },
    "seller_profiles/vendor-a": { active: true, commissionRate: 25 },
    "adminEvents/event-a": {
      name: "Copa Freitas", status: "Aberto", entrada: "PAGO", preco: 12.5,
    },
  });
  const originalFetch = global.fetch;
  const previousToken = process.env.MP_ACCESS_TOKEN;
  const previousTestToken = process.env.MP_TEST_ACCESS_TOKEN;
  const previousSecret = process.env.MP_WEBHOOK_SECRET;
  const previousNodeEnv = process.env.NODE_ENV;
  delete process.env.MP_ACCESS_TOKEN;
  process.env.MP_TEST_ACCESS_TOKEN = "rejected-test-access";
  process.env.MP_WEBHOOK_SECRET = "test-webhook";
  process.env.NODE_ENV = "development";
  global.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ cause: [{ code: 7 }] }),
  });
  try {
    await assert.rejects(
      sellerCentralAction(database, "vendor-a", {
        action: "create-order",
        eventId: "event-a",
        fulfillment: "manual",
        customerName: "Cliente Teste",
        customerPhone: "11999990000",
        quantity: 1,
        requestId: "rejected_token_12345",
      }),
      error => error.statusCode === 401
        && error.code === "MP_ACCESS_TOKEN_REJECTED"
        && /access token de teste/i.test(error.message)
        && /nenhuma cobrança pix foi criada/i.test(error.message),
    );
    const orderPath = database.paths().find(path => path.startsWith("seller_orders/"));
    const order = database.read(orderPath);
    assert.equal(order?.paymentId, undefined);
    assert.equal(order?.paymentStatus, "creating");
  } finally {
    global.fetch = originalFetch;
    if (previousToken === undefined) delete process.env.MP_ACCESS_TOKEN;
    else process.env.MP_ACCESS_TOKEN = previousToken;
    if (previousTestToken === undefined) delete process.env.MP_TEST_ACCESS_TOKEN;
    else process.env.MP_TEST_ACCESS_TOKEN = previousTestToken;
    if (previousSecret === undefined) delete process.env.MP_WEBHOOK_SECRET;
    else process.env.MP_WEBHOOK_SECRET = previousSecret;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test("seller hour lookup includes only configured public slots that remain available", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor", email: "a@example.com" },
    "seller_profiles/vendor-a": { active: true },
    "adminEvents/event-a": {
      eventType: "modo-liga", name: "Treino Modo Liga", status: "Aberto", entrada: "PAGO", preco: 3, vagas: 1,
    },
    "event_hour_locks/locked-15": { eventType: "modo-liga", hour: "15:00", locked: true },
    "schedule_overrides/locked-16": {
      eventType: "modo-liga", date: "2099-01-01", hour: "16h", locked: true,
    },
    "registrations/taken-17": {
      eventType: "modo-liga", adminEventId: "event-a", date: "2099-01-01",
      schedule: "17h", status: "paid",
    },
  });

  const result = await sellerCentralAction(database, "vendor-a", {
    action: "seller-available-hours", eventId: "event-a", date: "2099-01-01", quantity: 1,
  });
  assert.deepEqual(result.hours, [0, 14, 18, 19, 20, 21, 22, 23]);
  assert.equal(result.remainingByHour["18"], 1);
  const fullForTwo = await sellerCentralAction(database, "vendor-a", {
    action: "seller-available-hours", eventId: "event-a", date: "2099-01-01", quantity: 2,
  });
  assert.deepEqual(fullForTwo.hours, []);
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "seller-available-hours", eventId: "event-a", date: "2099-01-01", quantity: 0,
    }),
    error => error.statusCode === 400 && /quantidade/.test(error.message),
  );
});

test("seller hours expire after the start minute in Brasília time", () => {
  assert.equal(sellerSlotHasPassed("2026-12-12", "19:00", new Date("2026-12-12T22:00:59.000Z")), false);
  assert.equal(sellerSlotHasPassed("2026-12-12", "19:00", new Date("2026-12-12T22:01:00.000Z")), true);
  assert.equal(sellerSlotHasPassed("2026-12-12", "18:00", new Date("2026-12-12T22:00:00.000Z")), true);
  assert.equal(sellerSlotHasPassed("2026-12-13", "00:00", new Date("2026-12-12T22:01:00.000Z")), false);
});

test("seller hour lookup returns remaining capacity after bookings and date adjustments", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor", email: "a@example.com" },
    "seller_profiles/vendor-a": { active: true },
    "adminEvents/event-a": {
      eventType: "modo-liga", name: "Treino Modo Liga", status: "Aberto", entrada: "PAGO", preco: 3, vagas: 12,
    },
    "registrations/paid-1": {
      eventType: "modo-liga", adminEventId: "event-a", date: "2099-01-01", schedule: "19h", status: "paid",
    },
    "registrations/paid-2": {
      eventType: "modo-liga", adminEventId: "event-a", date: "2099-01-01", schedule: "19h", status: "confirmed",
    },
    "registrations/paid-3": {
      eventType: "modo-liga", adminEventId: "event-a", date: "2099-01-01", schedule: "19h", status: "approved",
    },
    "registrations/pending": {
      eventType: "modo-liga", adminEventId: "event-a", date: "2099-01-01", schedule: "19h", status: "pending",
    },
    "schedule_overrides/extra": {
      eventType: "modo-liga", date: "2099-01-01", hour: "19h", extraOccupied: 2,
    },
  });

  const result = await sellerCentralAction(database, "vendor-a", {
    action: "seller-available-hours", eventId: "event-a", date: "2099-01-01", quantity: 1,
  });

  assert.ok(result.hours.includes(19));
  assert.equal(result.remainingByHour["19"], 7);
  assert.equal(result.remainingByHour["20"], 12);
});

test("booking order preserves a distinct team name for each vacancy", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor", email: "vendedor@example.com" },
    "seller_profiles/vendor-a": { active: true, commissionRate: 25 },
    "adminEvents/event-a": {
      name: "Treino Freitas", eventType: "xtreino-tokens", status: "Aberto",
      entrada: "PAGO", preco: 5, vagas: 12,
    },
  });
  const originalFetch = global.fetch;
  const previousToken = process.env.MP_ACCESS_TOKEN;
  const previousSecret = process.env.MP_WEBHOOK_SECRET;
  let paymentRequest;
  process.env.MP_ACCESS_TOKEN = "test-access";
  process.env.MP_WEBHOOK_SECRET = "test-webhook";
  global.fetch = async (_url, options) => {
    paymentRequest = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({
        id: 54321,
        status: "pending",
        point_of_interaction: { transaction_data: { qr_code: "pix-code", qr_code_base64: "cXJjb2Rl" } },
      }),
    };
  };
  try {
    const result = await sellerCentralAction(database, "vendor-a", {
      action: "create-order",
      requestId: "booking_request_123456",
      fulfillment: "booking",
      customerPhone: "11999990000",
      items: [{
        eventId: "event-a",
        date: "2099-01-01",
        hour: "14",
        quantity: 2,
        teamNames: ["Team Freitas Alpha", "Team Freitas Bravo"],
      }],
    });
    const order = database.read(`seller_orders/${result.reference}`);
    const registrations = [1, 2].map(index => database.read(`registrations/${result.reference}_${index}`));
    assert.deepEqual(order.teamNames, ["Team Freitas Alpha", "Team Freitas Bravo"]);
    assert.deepEqual(registrations.map(registration => registration.teamName), ["Team Freitas Alpha", "Team Freitas Bravo"]);
    assert.equal(order.customerEmail, "");
    assert.equal(order.customerName, "Team Freitas Alpha");
    assert.equal(order.customerPhone, "11999990000");
    assert.equal(paymentRequest.payer.email, "vendedor@example.com");
    assert.equal(result.amountCents, 1000);
  } finally {
    global.fetch = originalFetch;
    if (previousToken === undefined) delete process.env.MP_ACCESS_TOKEN;
    else process.env.MP_ACCESS_TOKEN = previousToken;
    if (previousSecret === undefined) delete process.env.MP_WEBHOOK_SECRET;
    else process.env.MP_WEBHOOK_SECRET = previousSecret;
  }
});

test("booking order requires one team name per vacancy", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor" },
    "seller_profiles/vendor-a": { active: true },
    "adminEvents/event-a": {
      name: "Treino Freitas", eventType: "xtreino-tokens", status: "Aberto", entrada: "PAGO", preco: 5, vagas: 12,
    },
  });
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "create-order",
      requestId: "missing_team_names_1234",
      fulfillment: "booking",
      customerPhone: "11999990000",
      items: [{
        eventId: "event-a", date: "2099-01-01", hour: "14", quantity: 2,
        teamNames: ["Only One Team"],
      }],
    }),
    error => error.statusCode === 400 && /nome de time para cada vaga/.test(error.message),
  );
});

test("seller combines different events and hours in one Pix with per-item reservations", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor", email: "vendedor@example.com" },
    "seller_profiles/vendor-a": { active: true, commissionRate: 25 },
    "adminEvents/event-a": {
      name: "Treino Freitas", eventType: "xtreino-tokens",
      status: "Aberto", entrada: "PAGO", preco: 5, vagas: 20,
    },
    "adminEvents/event-b": {
      name: "Arena BMX", eventType: "arena-bmx",
      status: "Aberto", entrada: "PAGO", preco: 7.5, vagas: 20,
    },
  });
  const originalFetch = global.fetch;
  const previousToken = process.env.MP_ACCESS_TOKEN;
  const previousSecret = process.env.MP_WEBHOOK_SECRET;
  let paymentRequest;
  let paymentRequests = 0;
  process.env.MP_ACCESS_TOKEN = "test-access";
  process.env.MP_WEBHOOK_SECRET = "test-webhook";
  global.fetch = async (_url, options) => {
    paymentRequests += 1;
    paymentRequest = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({
        id: 65432,
        status: "pending",
        point_of_interaction: { transaction_data: { qr_code: "combined-pix", qr_code_base64: "cXJjb2Rl" } },
      }),
    };
  };
  try {
    const body = {
      action: "create-order",
      requestId: "multi_booking_12345",
      fulfillment: "booking",
      customerPhone: "11999990000",
      items: [
        { eventId: "event-a", date: "2099-01-01", hour: "14", quantity: 2, teamNames: ["Squad A", "Squad B"] },
        { eventId: "event-a", date: "2099-01-01", hour: "15", quantity: 1, teamNames: ["Squad C"] },
        { eventId: "event-b", date: "2099-01-02", hour: "16", quantity: 1, teamNames: ["Squad D"] },
      ],
    };
    const result = await sellerCentralAction(database, "vendor-a", body);
    const order = database.read(`seller_orders/${result.reference}`);
    assert.equal(result.amountCents, 2250);
    assert.equal(result.quantity, 4);
    assert.equal(result.items.length, 3);
    assert.equal(order.amountCents, 2250);
    assert.equal(order.itemCount, 3);
    assert.deepEqual(order.items.map(item => item.amountCents), [1000, 500, 750]);
    assert.equal(order.registrationIds.length, 4);
    assert.deepEqual(order.teamNames, ["Squad A", "Squad B", "Squad C", "Squad D"]);
    assert.equal(paymentRequest.transaction_amount, 22.5);
    assert.equal(paymentRequest.payer.email, "vendedor@example.com");
    assert.match(paymentRequest.description, /Treino Freitas \+ Arena BMX/);
    const registrations = order.registrationIds.map(id => database.read(`registrations/${id}`));
    assert.deepEqual(registrations.map(registration => [
      registration.adminEventId, registration.date, registration.hour, registration.teamName,
    ]), [
      ["event-a", "2099-01-01", "14:00", "Squad A"],
      ["event-a", "2099-01-01", "14:00", "Squad B"],
      ["event-a", "2099-01-01", "15:00", "Squad C"],
      ["event-b", "2099-01-02", "16:00", "Squad D"],
    ]);
    assert.ok(registrations.every(registration => registration.external_reference === result.reference));

    const retry = await sellerCentralAction(database, "vendor-a", body);
    assert.equal(retry.reference, result.reference);
    assert.equal(retry.amountCents, 2250);
    assert.equal(paymentRequests, 1);
    const settlement = await settleSellerPayment(database, {
      id: "65432",
      external_reference: result.reference,
      status: "approved",
      transaction_amount: 22.5,
      transaction_amount_refunded: 0,
    });
    assert.equal(settlement.status, "paid");
    assert.equal(database.read(`seller_commissions/${result.reference}`).baseAmountCents, 2250);
    assert.equal(database.read(`seller_commissions/${result.reference}`).amountCents, 563);
    await assert.rejects(
      sellerCentralAction(database, "vendor-a", {
        ...body,
        items: [body.items[0], body.items[1], { ...body.items[2], hour: "17" }],
      }),
      error => error.statusCode === 409,
    );
  } finally {
    global.fetch = originalFetch;
    if (previousToken === undefined) delete process.env.MP_ACCESS_TOKEN;
    else process.env.MP_ACCESS_TOKEN = previousToken;
    if (previousSecret === undefined) delete process.env.MP_WEBHOOK_SECRET;
    else process.env.MP_WEBHOOK_SECRET = previousSecret;
  }
});

test("one unavailable cart item prevents every reservation and the Pix charge", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor", email: "vendedor@example.com" },
    "seller_profiles/vendor-a": { active: true },
    "adminEvents/event-a": {
      name: "Treino Freitas", eventType: "xtreino-tokens",
      status: "Aberto", entrada: "PAGO", preco: 5, vagas: 20,
    },
    "adminEvents/event-b": {
      name: "Arena BMX", eventType: "arena-bmx",
      status: "Aberto", entrada: "PAGO", preco: 7.5, vagas: 20,
    },
    "schedule_overrides/locked-event-b": {
      eventType: "arena-bmx", date: "2099-01-02", hour: "16h", locked: true,
    },
  });
  const originalFetch = global.fetch;
  const previousToken = process.env.MP_ACCESS_TOKEN;
  const previousSecret = process.env.MP_WEBHOOK_SECRET;
  let paymentRequests = 0;
  process.env.MP_ACCESS_TOKEN = "test-access";
  process.env.MP_WEBHOOK_SECRET = "test-webhook";
  global.fetch = async () => {
    paymentRequests += 1;
    throw new Error("Pix should not be created for an unavailable item");
  };
  try {
    await assert.rejects(
      sellerCentralAction(database, "vendor-a", {
        action: "create-order",
        requestId: "unavailable_cart_123",
        fulfillment: "booking",
        teamName: "Squad Freitas",
        customerPhone: "11999990000",
        items: [
          { eventId: "event-a", date: "2099-01-01", hour: "14", quantity: 1 },
          { eventId: "event-b", date: "2099-01-02", hour: "16", quantity: 1 },
        ],
      }),
      error => error.statusCode === 400 && /não há vagas suficientes/i.test(error.message),
    );
    assert.equal(paymentRequests, 0);
    assert.equal(database.paths().some(path => path.startsWith("seller_orders/")), false);
    assert.equal(database.paths().some(path => path.startsWith("registrations/")), false);
  } finally {
    global.fetch = originalFetch;
    if (previousToken === undefined) delete process.env.MP_ACCESS_TOKEN;
    else process.env.MP_ACCESS_TOKEN = previousToken;
    if (previousSecret === undefined) delete process.env.MP_WEBHOOK_SECRET;
    else process.env.MP_WEBHOOK_SECRET = previousSecret;
  }
});

test("missing Pix configuration blocks booking before creating an order or reservations", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor", email: "vendedor@example.com" },
    "seller_profiles/vendor-a": { active: true, commissionRate: 25 },
    "adminEvents/event-a": {
      name: "Treino Freitas", eventType: "xtreino-tokens",
      status: "Aberto", entrada: "PAGO", preco: 5, vagas: 20,
    },
  });
  const previousToken = process.env.MP_ACCESS_TOKEN;
  const previousTestToken = process.env.MP_TEST_ACCESS_TOKEN;
  const previousSecret = process.env.MP_WEBHOOK_SECRET;
  const previousNodeEnv = process.env.NODE_ENV;
  delete process.env.MP_ACCESS_TOKEN;
  delete process.env.MP_TEST_ACCESS_TOKEN;
  delete process.env.MP_WEBHOOK_SECRET;
  process.env.NODE_ENV = "development";
  try {
    await assert.rejects(
      sellerCentralAction(database, "vendor-a", {
        action: "create-order",
        requestId: "missing_pix_config_123",
        fulfillment: "booking",
        teamName: "Squad Freitas",
        customerPhone: "11999990000",
        items: [{ eventId: "event-a", date: "2099-01-01", hour: "14", quantity: 1 }],
      }),
      error => error.statusCode === 503
        && error.code === "PIX_CONFIG_MISSING"
        && /nenhum novo pedido ou reserva foi criado/i.test(error.message),
    );
    assert.equal(database.paths().some(path => path.startsWith("seller_orders/")), false);
    assert.equal(database.paths().some(path => path.startsWith("registrations/")), false);
  } finally {
    if (previousToken === undefined) delete process.env.MP_ACCESS_TOKEN;
    else process.env.MP_ACCESS_TOKEN = previousToken;
    if (previousTestToken === undefined) delete process.env.MP_TEST_ACCESS_TOKEN;
    else process.env.MP_TEST_ACCESS_TOKEN = previousTestToken;
    if (previousSecret === undefined) delete process.env.MP_WEBHOOK_SECRET;
    else process.env.MP_WEBHOOK_SECRET = previousSecret;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test("payment webhook settlement is idempotent and refunds create immutable adjustments", async () => {
  const reference = "seller_abcdefghijklmnopqrstuv_request_123456789";
  database = makeDatabase({
    [`seller_orders/${reference}`]: {
      sellerUid: "vendor-a",
      eventId: "event-a",
      eventName: "Copa Freitas",
      amountCents: 1000,
      commissionRate: 25,
      paymentId: "98765",
      paymentStatus: "pending",
      refundedCents: 0,
    },
  });
  const payment = {
    id: "98765",
    external_reference: reference,
    status: "approved",
    transaction_amount: 10,
    transaction_amount_refunded: 0,
  };
  assert.deepEqual(await settleSellerPayment(database, payment), { status: "paid", commissionCents: 250 });
  assert.deepEqual(await settleSellerPayment(database, payment), { status: "already_paid" });
  assert.equal(database.read(`seller_wallets/vendor-a`).pendingCents, 0);
  assert.equal(database.read(`seller_wallets/vendor-a`).availableCents, 250);
  assert.equal(database.read(`seller_commissions/${reference}`).status, "available");
  assert.equal(database.read(`seller_commissions/${reference}`).amountCents, 250);
  assert.equal(database.read(`seller_ledger/commission_${reference}`).creditCents, 250);

  const partialRefund = await settleSellerPayment(database, {
    ...payment,
    transaction_amount_refunded: 4,
  });
  assert.equal(partialRefund.status, "adjusted");
  assert.equal(database.read(`seller_commissions/${reference}`).amountCents, 150);
  assert.equal(database.read(`seller_wallets/vendor-a`).pendingCents, 0);
  assert.equal(database.read(`seller_wallets/vendor-a`).availableCents, 150);
  assert.equal(database.read(`seller_ledger/refund_${reference}_400`).debitCents, 100);

  const fullRefund = await settleSellerPayment(database, {
    ...payment,
    status: "refunded",
    transaction_amount_refunded: 10,
  });
  assert.equal(fullRefund.status, "adjusted");
  assert.equal(database.read(`seller_commissions/${reference}`).status, "reversed");
  assert.equal(database.read(`seller_wallets/vendor-a`).pendingCents, 0);
  assert.equal(database.read(`seller_wallets/vendor-a`).availableCents, 0);
  assert.equal(database.read(`seller_ledger/refund_${reference}_1000`).debitCents, 150);
  assert.equal(database.read(`seller_orders/${reference}`).paymentStatus, "refunded");
});

test("signed Mercado Pago webhook settles seller sales only after approval", async () => {
  const reference = "seller_ghijklmnopqrstuvwx123456_request_123456789";
  database = makeDatabase({
    [`seller_orders/${reference}`]: {
      sellerUid: "vendor-a",
      eventId: "event-a",
      eventName: "Copa Freitas",
      amountCents: 2000,
      commissionRate: 25,
      paymentId: "98765",
      paymentStatus: "pending",
    },
  });
  const originalFetch = global.fetch;
  const previousToken = process.env.MP_ACCESS_TOKEN;
  const previousSecret = process.env.MP_WEBHOOK_SECRET;
  process.env.MP_ACCESS_TOKEN = "test-access";
  process.env.MP_WEBHOOK_SECRET = "seller-webhook-secret";
  let providerPayment = {
    id: 98765,
    external_reference: reference,
    status: "pending",
    transaction_amount: 20,
  };
  global.fetch = async () => ({ ok: true, json: async () => providerPayment });
  const signature = () => crypto.createHmac("sha256", "seller-webhook-secret")
    .update("id:98765;request-id:seller-hook-1;ts:123;").digest("hex");
  const webhookEvent = {
    httpMethod: "POST",
    body: JSON.stringify({ type: "payment", data: { id: 98765 } }),
    headers: { "x-signature": `ts=123,v1=${signature()}`, "x-request-id": "seller-hook-1" },
  };
  try {
    const { handler } = require("../functions/mp-webhook");
    assert.equal((await handler({ ...webhookEvent, headers: {} })).statusCode, 401);
    assert.equal((await handler(webhookEvent)).statusCode, 200);
    assert.equal(database.read(`seller_orders/${reference}`).paymentStatus, "pending");
    assert.equal(database.read(`seller_wallets/vendor-a`), undefined);
    providerPayment = { ...providerPayment, status: "approved" };
    assert.equal((await handler(webhookEvent)).statusCode, 200);
    assert.equal(database.read(`seller_orders/${reference}`).paymentStatus, "paid");
    assert.equal(database.read(`seller_wallets/vendor-a`).pendingCents, 0);
    assert.equal(database.read(`seller_wallets/vendor-a`).availableCents, 500);
    assert.equal((await handler(webhookEvent)).statusCode, 200);
    assert.equal(database.read(`seller_wallets/vendor-a`).availableCents, 500);
    assert.equal(database.read(`seller_commissions/${reference}`).amountCents, 500);
  } finally {
    global.fetch = originalFetch;
    if (previousToken === undefined) delete process.env.MP_ACCESS_TOKEN;
    else process.env.MP_ACCESS_TOKEN = previousToken;
    if (previousSecret === undefined) delete process.env.MP_WEBHOOK_SECRET;
    else process.env.MP_WEBHOOK_SECRET = previousSecret;
  }
});

test("withdrawals require at least R$30 and reserve available balance", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor" },
    "seller_profiles/vendor-a": { active: true },
    "seller_wallets/vendor-a": {
      pendingCents: 0, availableCents: 5000, processingCents: 0, paidCents: 0, refundDebtCents: 0,
    },
  });
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "request-withdrawal", amount: 29.99, pixKey: "seller-key", pixKeyType: "email",
    }),
    error => error.statusCode === 409 && /mínimo.*30,00/.test(error.message),
  );
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "request-withdrawal", amount: 50.01, pixKey: "seller-key", pixKeyType: "email",
    }),
    error => error.statusCode === 409,
  );
  const result = await sellerCentralAction(database, "vendor-a", {
    action: "request-withdrawal", amount: 30, pixKey: "seller-key", pixKeyType: "random",
  });
  assert.equal(result.status, "requested");
  assert.equal(database.read("seller_wallets/vendor-a").availableCents, 2000);
  assert.equal(database.read("seller_wallets/vendor-a").processingCents, 3000);
  const withdrawal = database.read(`seller_withdrawals/${result.withdrawalId}`);
  assert.equal(withdrawal.amountCents, 3000);
  assert.equal(withdrawal.status, "requested");
  assert.equal(withdrawal.pixKeyType, "random");
  assert.equal(database.read("seller_profiles/vendor-a").pixKeyType, "random");
});

test("withdrawals reject missing or unsupported Pix key types", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor" },
    "seller_profiles/vendor-a": { active: true },
    "seller_wallets/vendor-a": {
      pendingCents: 0, availableCents: 5000, processingCents: 0, paidCents: 0, refundDebtCents: 0,
    },
  });
  for (const pixKeyType of ["", "cnpj", "unknown"]) {
    await assert.rejects(
      sellerCentralAction(database, "vendor-a", {
        action: "request-withdrawal",
        amount: 30,
        pixKey: "seller-key",
        pixKeyType,
      }),
      error => error.statusCode === 400 && /tipo válido/.test(error.message),
    );
  }
});

test("administrators configure seller access with an audit record and register manual payouts", async () => {
  database = makeDatabase({
    "users/manager-a": { role: "Gerente" },
    "users/vendor-a": { role: "vendedor", email: "a@example.com" },
    "seller_wallets/vendor-a": {
      pendingCents: 0, availableCents: 0, processingCents: 1000, paidCents: 0, refundDebtCents: 0,
    },
    "seller_withdrawals/withdraw-a": {
      sellerUid: "vendor-a", amountCents: 1000, status: "requested", pixKey: "seller-key",
    },
    "seller_orders/manual-a": {
      sellerUid: "vendor-a", eventId: "event-a", fulfillment: "manual",
      paymentStatus: "paid", enrollmentStatus: "pending",
    },
  });
  await sellerCentralAction(database, "manager-a", {
    action: "admin-configure-seller", sellerUid: "vendor-a", active: true, commissionRate: 18.5,
  });
  assert.equal(database.read("seller_profiles/vendor-a").active, true);
  assert.equal(database.read("seller_profiles/vendor-a").commissionRate, 18.5);
  assert.ok(database.paths().some(path => path.startsWith("seller_audit_logs/profile_vendor-a_")));
  await sellerCentralAction(database, "manager-a", {
    action: "admin-update-withdrawal", withdrawalId: "withdraw-a", status: "approved",
  });
  await sellerCentralAction(database, "manager-a", {
    action: "admin-update-withdrawal",
    withdrawalId: "withdraw-a",
    status: "paid",
    transactionId: "mp-transfer-42",
  });
  assert.equal(database.read("seller_withdrawals/withdraw-a").status, "paid");
  assert.equal(database.read("seller_withdrawals/withdraw-a").transactionId, "mp-transfer-42");
  assert.equal(database.read("seller_wallets/vendor-a").processingCents, 0);
  assert.equal(database.read("seller_wallets/vendor-a").paidCents, 1000);
  assert.equal(database.read("seller_ledger/withdrawal_paid_withdraw-a").debitCents, 1000);
  const enrollmentResult = await sellerCentralAction(database, "manager-a", {
    action: "admin-complete-manual-enrollment", orderId: "manual-a",
  });
  assert.equal(enrollmentResult.status, "completed");
  assert.equal(database.read("seller_orders/manual-a").enrollmentStatus, "completed");
  assert.ok(database.read("seller_audit_logs/manual_enrollment_manual-a"));
});

test("seller dashboard automatically releases legacy commissions and repays refund debt", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor" },
    "seller_profiles/vendor-a": { active: true },
    "seller_commissions/commission-a": {
      sellerUid: "vendor-a", orderId: "order-a", amountCents: 500, status: "pending",
    },
    "seller_wallets/vendor-a": {
      pendingCents: 500, availableCents: 0, processingCents: 0, paidCents: 0, refundDebtCents: 200,
    },
  });
  const result = await sellerCentralAction(database, "vendor-a", { action: "seller-dashboard" });
  assert.equal(result.wallet.pendingCents, 0);
  assert.equal(result.wallet.availableCents, 300);
  assert.equal(database.read("seller_wallets/vendor-a").availableCents, 300);
  assert.equal(database.read("seller_wallets/vendor-a").pendingCents, 0);
  assert.equal(database.read("seller_wallets/vendor-a").refundDebtCents, 0);
  assert.equal(database.read("seller_commissions/commission-a").status, "available");
  assert.equal(database.read("seller_commissions/commission-a").releasedCents, 300);
  assert.equal(database.read("seller_ledger/commission_released_commission-a").balanceAfterCents, 300);
  const refreshed = await sellerCentralAction(database, "vendor-a", { action: "seller-dashboard" });
  assert.equal(refreshed.wallet.availableCents, 300);
});

test("seller Modo Liga logo uploads cannot be attached to other events", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor", email: "vendedor@example.com" },
    "seller_profiles/vendor-a": { active: true, commissionRate: 25 },
    "adminEvents/event-freitas": {
      name: "XTreino Freitas", eventType: "xtreino-tokens",
      status: "Aberto", entrada: "PAGO", preco: 1,
    },
  });
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "create-order",
      fulfillment: "booking",
      requestId: "seller_logo_request_123",
      teamName: "Time Teste",
      customerPhone: "11999990000",
      items: [{
        eventId: "event-freitas",
        date: "2099-01-01",
        hour: "14",
        quantity: 1,
        logoStoragePath: "profile-photos/vendor-a/team-logos/seller-modo-liga/seller_logo_request_123/0.png",
      }],
    }),
    error => error.statusCode === 400 && /só pode ser enviada para vagas do Modo Liga/.test(error.message),
  );
});

test("seller Modo Liga order rejects a missing uploaded logo object", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor", email: "vendedor@example.com" },
    "seller_profiles/vendor-a": { active: true, commissionRate: 25 },
    "adminEvents/event-liga": {
      name: "XTreino Modo Liga", eventType: "modo-liga",
      status: "Aberto", entrada: "PAGO", preco: 3,
    },
  });
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "create-order",
      fulfillment: "booking",
      requestId: "seller_logo_missing_123",
      teamName: "Time Liga",
      customerPhone: "11999990000",
      items: [{
        eventId: "event-liga",
        date: "2099-01-01",
        hour: "18",
        quantity: 1,
        logoStoragePath: "profile-photos/vendor-a/team-logos/seller-modo-liga/seller_logo_missing_123/0.png",
        teamLogoUrl: "https://firebasestorage.googleapis.com/v0/b/test-bucket/o/profile-photos%2Fvendor-a%2Fteam-logos%2Fseller-modo-liga%2Fseller_logo_missing_123%2F0.png?alt=media&token=test",
        modoLigaSpecLetter: "A",
      }],
    }),
    error => error.statusCode === 409 && /não foi possível confirmar o arquivo da logo/i.test(error.message),
  );
});

test("seller Modo Liga letter cannot be submitted without its logo", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor", email: "vendedor@example.com" },
    "seller_profiles/vendor-a": { active: true, commissionRate: 25 },
    "adminEvents/event-liga": {
      name: "XTreino Modo Liga", eventType: "modo-liga",
      status: "Aberto", entrada: "PAGO", preco: 3,
    },
  });
  await assert.rejects(
    sellerCentralAction(database, "vendor-a", {
      action: "create-order",
      fulfillment: "booking",
      requestId: "seller_letter_without_logo_123",
      teamName: "Time Liga",
      customerPhone: "11999990000",
      items: [{
        eventId: "event-liga",
        date: "2099-01-01",
        hour: "18",
        quantity: 1,
        modoLigaSpecLetter: "A",
      }],
    }),
    error => error.statusCode === 400 && /Envie a logo e escolha uma letra ou avatar disponível/.test(error.message),
  );
});

test("seller Modo Liga letter is reserved in the same SPEC checkout as its uploaded logo", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor", email: "vendedor@example.com" },
    "seller_profiles/vendor-a": { active: true, commissionRate: 25 },
    "adminEvents/event-liga": {
      name: "XTreino Modo Liga", eventType: "modo-liga",
      status: "Aberto", entrada: "PAGO", preco: 3, vagas: 12,
    },
  });
  const requestId = "seller_logo_ready_123";
  const logoStoragePath = `profile-photos/vendor-a/team-logos/seller-modo-liga/${requestId}/0.png`;
  const teamLogoUrl = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(logoStoragePath)}?alt=media&token=test`;
  sellerLogoTestMetadata = {
    path: logoStoragePath,
    contentType: "image/png",
    size: 128,
    metadata: {
      source: "seller-modo-liga-logo-request",
      sellerUid: "vendor-a",
      requestId,
    },
  };
  const originalFetch = global.fetch;
  const previousToken = process.env.MP_ACCESS_TOKEN;
  const previousSecret = process.env.MP_WEBHOOK_SECRET;
  process.env.MP_ACCESS_TOKEN = "test-access";
  process.env.MP_WEBHOOK_SECRET = "test-webhook";
  const idempotencyKeys = [];
  let paymentAttempts = 0;
  global.fetch = async (_url, options) => {
    idempotencyKeys.push(options.headers["X-Idempotency-Key"]);
    paymentAttempts += 1;
    if (paymentAttempts <= 2) throw new TypeError("fetch failed");
    return {
      ok: true,
      json: async () => ({
        id: 54322,
        status: "pending",
        point_of_interaction: { transaction_data: { qr_code: "pix-code", qr_code_base64: "cXJjb2Rl" } },
      }),
    };
  };
  try {
    const request = {
      action: "create-order",
      requestId,
      fulfillment: "booking",
      teamName: "Time Liga",
      customerPhone: "11999990000",
      items: [{
        eventId: "event-liga",
        date: "2099-01-01",
        hour: "18",
        quantity: 1,
        logoStoragePath,
        teamLogoUrl,
        modoLigaSpecLetter: "A",
      }],
    };
    await assert.rejects(
      sellerCentralAction(database, "vendor-a", request),
      error => error.statusCode === 502
        && error.code === "MP_CONNECTION_FAILED"
        && /pedido e a logo foram preservados/i.test(error.message),
    );
    const existingOrderPath = database.paths().find(path => path.startsWith("seller_orders/"));
    assert.equal(database.read(existingOrderPath).paymentStatus, "creating");
    assert.equal(database.paths().filter(path => path.startsWith("registrations/")).length, 1);

    const result = await sellerCentralAction(database, "vendor-a", request);
    const order = database.read(`seller_orders/${result.reference}`);
    const registration = database.read(`registrations/${result.reference}_1`);
    const checkout = database.read(`purchase_checkouts/${result.reference}`);
    assert.equal(order.items[0].modoLigaSpecLetter, "A");
    assert.equal(registration.modoLigaSpecLetter, "A");
    assert.equal(registration.teamLogoUrl, teamLogoUrl);
    assert.equal(checkout.modoLigaSpecClaims[0].letter, "A");
    assert.equal(database.read("modo_liga_spec_letter_locks/2099-01-01_18_A").status, "pending");
    assert.equal(paymentAttempts, 3);
    assert.equal(database.paths().filter(path => path.startsWith("registrations/")).length, 1);
    assert.equal(new Set(idempotencyKeys).size, 1);
  } finally {
    global.fetch = originalFetch;
    sellerLogoTestMetadata = null;
    if (previousToken === undefined) delete process.env.MP_ACCESS_TOKEN;
    else process.env.MP_ACCESS_TOKEN = previousToken;
    if (previousSecret === undefined) delete process.env.MP_WEBHOOK_SECRET;
    else process.env.MP_WEBHOOK_SECRET = previousSecret;
  }
});

test("seller Modo Liga avatar is reserved in the same SPEC checkout as its uploaded logo", async () => {
  database = makeDatabase({
    "users/vendor-a": { role: "vendedor", email: "vendedor@example.com" },
    "seller_profiles/vendor-a": { active: true, commissionRate: 25 },
    "adminEvents/event-liga": {
      name: "XTreino Modo Liga", eventType: "modo-liga",
      status: "Aberto", entrada: "PAGO", preco: 3, vagas: 12,
    },
  });
  const requestId = "seller_avatar_ready_123";
  const logoStoragePath = `profile-photos/vendor-a/team-logos/seller-modo-liga/${requestId}/0.png`;
  const teamLogoUrl = `https://firebasestorage.googleapis.com/v0/b/test-bucket/o/${encodeURIComponent(logoStoragePath)}?alt=media&token=test`;
  sellerLogoTestMetadata = {
    path: logoStoragePath,
    contentType: "image/png",
    size: 128,
    metadata: {
      source: "seller-modo-liga-logo-request",
      sellerUid: "vendor-a",
      requestId,
    },
  };
  const originalFetch = global.fetch;
  const previousToken = process.env.MP_ACCESS_TOKEN;
  const previousSecret = process.env.MP_WEBHOOK_SECRET;
  process.env.MP_ACCESS_TOKEN = "test-access";
  process.env.MP_WEBHOOK_SECRET = "test-webhook";
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      id: 54323,
      status: "pending",
      point_of_interaction: { transaction_data: { qr_code: "pix-code", qr_code_base64: "cXJjb2Rl" } },
    }),
  });
  try {
    const result = await sellerCentralAction(database, "vendor-a", {
      action: "create-order",
      requestId,
      fulfillment: "booking",
      teamName: "Time Liga",
      customerPhone: "11999990000",
      items: [{
        eventId: "event-liga",
        date: "2099-01-01",
        hour: "18",
        quantity: 1,
        logoStoragePath,
        teamLogoUrl,
        modoLigaSpecAvatar: "avatar:kelly",
      }],
    });
    const order = database.read(`seller_orders/${result.reference}`);
    const registration = database.read(`registrations/${result.reference}_1`);
    const checkout = database.read(`purchase_checkouts/${result.reference}`);
    assert.equal(order.items[0].modoLigaSpecAvatar, "avatar:kelly");
    assert.equal(registration.modoLigaSpecAvatar, "avatar:kelly");
    assert.equal(registration.modoLigaSpecLetter, undefined);
    assert.equal(checkout.modoLigaSpecClaims[0].avatar, "avatar:kelly");
    assert.equal(database.read("modo_liga_spec_letter_locks/2099-01-01_18_avatar-kelly").status, "pending");
  } finally {
    global.fetch = originalFetch;
    sellerLogoTestMetadata = null;
    if (previousToken === undefined) delete process.env.MP_ACCESS_TOKEN;
    else process.env.MP_ACCESS_TOKEN = previousToken;
    if (previousSecret === undefined) delete process.env.MP_WEBHOOK_SECRET;
    else process.env.MP_WEBHOOK_SECRET = previousSecret;
  }
});

test("seller Firestore rules keep financial collections private and server-write-only", () => {
  for (const rulesPath of [
    path.resolve(__dirname, "../../public/config/firestore.rules"),
    path.resolve(__dirname, "../../artifacts/xtreino/public/config/firestore.rules"),
  ]) {
    const rules = fs.readFileSync(rulesPath, "utf8");
    for (const collection of [
      "seller_profiles", "seller_orders", "seller_commissions",
      "seller_wallets", "seller_ledger", "seller_withdrawals", "seller_audit_logs",
    ]) {
      const escaped = collection.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = rules.match(new RegExp(`match /${escaped}/\\{[^}]+\\} \\{([\\s\\S]*?)\\n    \\}`));
      assert.ok(match, `Missing Firestore rule for ${collection} in ${rulesPath}`);
      assert.match(match[1], /allow create, update, delete: if false;/);
    }
    assert.match(rules, /isSellerCentralUser\(\) && resource\.data\.sellerUid == request\.auth\.uid/);
  }

  const adminJs = fs.readFileSync(path.resolve(__dirname, "../../artifacts/xtreino/public/admin.js"), "utf8");
  const operatorRoleBlock = adminJs.match(/operador: \[([\s\S]*?)\],\s*\/\/ SUPORTE/);
  assert.ok(operatorRoleBlock);
  assert.doesNotMatch(operatorRoleBlock[1], /sectionSellerCentral/);
});
