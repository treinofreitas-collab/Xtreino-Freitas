const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.resolve(__dirname, "../../artifacts/xtreino/public/script.js"), "utf8");
const start = source.indexOf("function getAvailabilityFailureMessage(");
const end = source.indexOf("async function updateOccupiedAndRefreshButtons(", start);
assert.ok(start >= 0 && end > start);
function checkWith(fetch, adminEventId = null) {
  const context = vm.createContext({
    authenticatedPaymentFetch: fetch, AbortController, setTimeout, clearTimeout, logError: () => {},
    FREE_TRAINING_TEAM_EVENT_ID: "VZ12DUp0bGGrr9VX9Lsp",
    getAvailabilityFailureMessage: () => "Não foi possível confirmar as vagas. Nenhuma cobrança foi iniciada. Tente novamente.",
    document: {
      getElementById: id => id === "scheduleModal" && adminEventId
        ? { dataset: { adminEventId } }
        : null,
    },
  });
  vm.runInContext(source.slice(start, end), context);
  return context.checkMultipleSlotAvailability;
}
function lockHelperContext() {
  const from = source.indexOf("function normalizeEventType(t) {");
  const to = source.indexOf("\nfunction parseHourFromText(", from);
  assert.ok(from >= 0 && to > from);
  const context = vm.createContext({});
  vm.runInContext(source.slice(from, to), context);
  return context;
}
function permanentLockMatcher() {
  return lockHelperContext().matchesPermanentHourLock;
}
const args = ["2026-10-14", ["Quarta - 17h"], "custom-event", 2];
const validAllocation = {
  slotCountsByHour: { "17": 1 },
  maxSlotsByHour: { "17": 1 },
  duplicateCounts: [],
};

test("client never approves failed HTTP, network, timeout, JSON or invalid contracts", async () => {
  for (const fetch of [
    async () => ({ ok: false, status: 404 }),
    async () => ({ ok: false, status: 503 }),
    async () => { throw new Error("network failed"); },
    async () => { throw Object.assign(new Error("timeout"), { name: "AbortError" }); },
    async () => ({ ok: true, json: async () => { throw new Error("invalid JSON"); } }),
    async () => ({ ok: true, json: async () => null }),
    async () => ({ ok: true, json: async () => ({}) }),
    async () => ({ ok: true, json: async () => ({ available: true }) }),
    async () => ({ ok: true, json: async () => ({ available: "true" }) }),
  ]) {
    const result = await checkWith(fetch)(...args);
    assert.equal(result.available, false);
    assert.match(result.message, /Nenhuma cobrança/);
  }
});

test("client accepts only a complete server allocation snapshot", async () => {
  const candidate = { name: "Alpha", email: "alpha@example.com" };
  const check = checkWith(async (url, options) => {
    assert.equal(url, "/.netlify/functions/check-availability");
    assert.equal(JSON.parse(options.body).eventType, "custom-event");
    assert.deepEqual(JSON.parse(options.body).teamCandidates, [candidate]);
    return {
      ok: true,
      json: async () => ({
        available: true,
        allocation: {
          ...validAllocation,
          duplicateCounts: [{ "17": 0 }],
        },
      }),
    };
  });
  const result = await check(...args, [candidate]);
  assert.equal(result.available, true);
  assert.equal(result.allocation.slotCountsByHour["17"], 1);
  const closed = checkWith(async () => ({ ok: true, json: async () => ({ available: false, message: "Lotado" }) }));
  assert.equal((await closed(...args)).message, "Lotado");
  const missingCounts = checkWith(async () => ({
    ok: true,
    json: async () => ({
      available: true,
      allocation: { slotCountsByHour: { "17": 1 }, duplicateCounts: [] },
    }),
  }));
  assert.equal((await missingCounts(...args)).available, false);
});

test("Treino Gratuito sends the stable team ID for duplicate checks", async () => {
  const eventId = "VZ12DUp0bGGrr9VX9Lsp";
  const check = checkWith(async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.adminEventId, eventId);
    assert.deepEqual(body.teamCandidates, [{
      name: "FLUXO (TESTE)",
      email: "captain@example.com",
      teamId: "team-fluxo",
    }]);
    return {
      ok: true,
      json: async () => ({
        available: true,
        allocation: {
          slotCountsByHour: { "14": 0 },
          maxSlotsByHour: { "14": 0 },
          duplicateCounts: [{ "14": 0 }],
        },
      }),
    };
  }, eventId);
  const result = await check("2026-12-31", ["Quinta - 14h"], eventId, 1, [{
    id: "team-fluxo",
    name: "FLUXO (TESTE)",
    email: "captain@example.com",
  }]);
  assert.equal(result.available, true);
});

test("invalid client input never starts the request", async () => {
  const check = checkWith(async () => { throw new Error("must not request"); });
  assert.equal((await check("", [], null, 0)).available, false);
});

test("customer calendar matches permanent locks by canonical type and Firestore event ID", () => {
  const matches = permanentLockMatcher();
  const config = { eventType: "event-document-id", label: "TREINO MODO LIGA" };
  assert.equal(matches({ locked: true, eventType: "modo-liga" }, "event-document-id", config), true);
  assert.equal(matches({ locked: true, eventType: "event-document-id" }, "event-document-id", config), true);
  assert.equal(matches({ locked: true, eventType: "treino-freitas" }, "event-document-id", config), false);
  assert.equal(matches({ locked: true }, "event-document-id", config), true);
  assert.equal(matches({ locked: false, eventType: "modo-liga" }, "event-document-id", config), false);
});

test("calendar lock scope matches the server's canonical event mapping", () => {
  const helpers = lockHelperContext();
  const config = { name: "TREINO MODO LIGA" };
  assert.deepEqual(
    Array.from(helpers.bookingLockEventTypes("EventDocumentBb", config)),
    ["EventDocumentBb", "modo-liga"],
  );
  assert.equal(helpers.bookingLockAppliesToEvent({ eventType: "modo-liga" }, "EventDocumentBb", config), true);
  assert.equal(helpers.bookingLockAppliesToEvent({ eventType: "treino-freitas" }, "EventDocumentBb", config), false);
  assert.equal(helpers.bookingLockAppliesToEvent({}, "EventDocumentBb", config), true);
  assert.equal(helpers.bookingLockAppliesToEvent({ eventType: "TREINO MODO LIGA" }, "EventDocumentBb", config), true);
});

test("permanent locks match Intensivo Freitas by name without affecting other events", () => {
  const matches = permanentLockMatcher();
  const intensive = {
    urlSlug: "intensivo",
    label: "INTENSIVO FREITAS",
    adminEventId: "intensivo-event-document",
  };
  assert.equal(matches({
    locked: true, eventType: "INTENSIVO FREITAS", hour: "15",
  }, "intensivo-event-document", intensive), true);
  assert.equal(matches({
    locked: true, event_type: "intensivo_freitas", hour: "21",
  }, "intensivo-event-document", intensive), true);
  assert.equal(matches({
    locked: true, eventType: "INTENSIVO FREITAS", hour: "15",
  }, "other-event-document", {
    urlSlug: "other", label: "Outro Evento",
  }), false);
  assert.equal(matches({
    locked: true, eventType: "outro-evento", hour: "15",
  }, "intensivo-event-document", intensive), false);
});

test("initial and refreshed customer calendars use the same lock matching rules", () => {
  const renderStart = source.indexOf("async function renderScheduleTimes(");
  const renderEnd = source.indexOf("function highlightSelectedSlot(", renderStart);
  const refreshStart = source.indexOf("async function updateOccupiedAndRefreshButtons(");
  const refreshEnd = source.indexOf("\nfunction addTeam(", refreshStart);
  assert.ok(renderStart >= 0 && renderEnd > renderStart);
  assert.ok(refreshStart >= 0 && refreshEnd > refreshStart);
  const initialRender = source.slice(renderStart, renderEnd);
  const refresh = source.slice(refreshStart, refreshEnd);
  assert.match(initialRender, /bookingLockAppliesToEvent\(ov,\s*eventType,\s*cfg\)/);
  assert.match(refresh, /matchesPermanentHourLock\(data,\s*eventType,\s*eventConfig\)/);
  assert.match(refresh, /bookingLockAppliesToEvent\(ov,\s*eventType,\s*eventConfig\)/);
  assert.doesNotMatch(refresh, /docEv === curEv/);
});
