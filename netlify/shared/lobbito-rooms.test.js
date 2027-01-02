const assert = require("node:assert/strict");
const test = require("node:test");
const {
  createHandler,
  extractBattleRoyaleMaps,
  extractMatches,
  extractRoomTemplates,
} = require("./lobbito-rooms");

function createFirestoreMock() {
  const users = new Map([
    ["staff-user", { role: "Staff" }],
    ["manager-user", { role: "Gerente" }],
    ["designer-user", { role: "Designer" }],
    ["admin-user", { role: "Admin" }],
  ]);
  const events = new Map([
    ["event-1", { name: "X-Treino de Teste", tipo: "SQUAD" }],
  ]);
  const rooms = new Map();
  const docSnapshot = value => ({
    exists: value !== undefined,
    data: () => value,
  });

  const db = {
    collection(name) {
      if (name === "users") {
        return {
          doc: id => ({ get: async () => docSnapshot(users.get(id)) }),
        };
      }
      if (name === "adminEvents") {
        return {
          doc: id => ({ get: async () => docSnapshot(events.get(id)) }),
        };
      }
      if (name === "lobbito_rooms") {
        return {
          doc: id => ({
            id,
            create: async value => {
              if (rooms.has(id)) {
                const error = new Error("Already exists");
                error.code = 6;
                throw error;
              }
              rooms.set(id, structuredClone(value));
            },
            get: async () => docSnapshot(rooms.get(id)),
            set: async (value, options) => {
              rooms.set(id, options?.merge
                ? { ...(rooms.get(id) || {}), ...structuredClone(value) }
                : structuredClone(value));
            },
          }),
          where: (field, operator, expected) => ({
            get: async () => ({
              docs: [...rooms.entries()]
                .filter(([, value]) => value[field] === expected)
                .map(([id, value]) => ({ id, data: () => structuredClone(value) })),
            }),
          }),
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };
  return { db, rooms };
}

function providerResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => structuredClone(body),
  };
}

function request(method, body, queryStringParameters = null) {
  return {
    httpMethod: method,
    headers: { authorization: "Bearer firebase-test" },
    queryStringParameters,
    body: body == null ? null : JSON.stringify(body),
  };
}

function setup({ role = "Staff", fetchFn, apiKey = "lobbito-test-key" } = {}) {
  const { db, rooms } = createFirestoreMock();
  const handler = createHandler({
    getAdminFn: () => ({ firestore: () => db }),
    verifyFirebaseUserFn: async () => ({
      uid: ({ Gerente: "manager-user", Designer: "designer-user", Admin: "admin-user" })[role] || "staff-user",
      email: "staff@example.test",
    }),
    fetchFn,
    getApiKeyFn: typeof apiKey === "function" ? apiKey : () => apiKey,
    nowFn: () => "2027-01-01T12:00:00.000Z",
  });
  return { handler, rooms };
}

function parse(response) {
  return JSON.parse(response.body);
}

const roomInput = {
  eventId: "event-1",
  eventDate: "2027-01-10",
  schedule: "19h",
  roomLabel: "Queda 1",
  apiRoomName: "FREITAS",
  mode: "br-squad",
  maxPlayers: 48,
  maxSpectators: 30,
};

test("creates one BR room, stores credentials, and reuses the slot record on duplicate clicks", async () => {
  const providerCalls = [];
  const { handler, rooms } = setup({
    fetchFn: async (url, options) => {
      providerCalls.push({ url, options });
      return providerResponse(201, {
        id: "lobbito-room-1",
        status: "WAITING_PLAYERS",
        roomId: "987654321",
        password: "2468",
      });
    },
  });

  const first = await handler(request("POST", roomInput));
  const duplicate = await handler(request("POST", roomInput));

  assert.equal(first.statusCode, 200);
  assert.equal(parse(first).room.status, "WAITING_PLAYERS");
  assert.equal(parse(first).room.roomId, "987654321");
  assert.equal(parse(first).room.password, "2468");
  assert.equal(duplicate.statusCode, 200);
  assert.equal(parse(duplicate).alreadyCreated, true);
  assert.equal(providerCalls.length, 1);
  assert.equal(providerCalls[0].url, "https://api.lobbito.com.br/v1/rooms");
  assert.equal(providerCalls[0].options.headers.Authorization, "Bearer lobbito-test-key");
  assert.match(providerCalls[0].options.headers["Idempotency-Key"], /^xtreino-[a-f0-9]{64}$/);
  assert.deepEqual(JSON.parse(providerCalls[0].options.body), {
    mode: "br-squad",
    maxPlayers: 48,
    autoResult: true,
    settings: { scoreboardEnabled: true, maxSpectators: 30 },
    reference: `xtreino-${parse(first).room.id.slice(0, 48)}`,
    roomName: "FREITAS",
  });
  assert.equal(rooms.size, 1);
});

test("tracks asynchronous creation and retrieves credentials after the room becomes ready", async () => {
  const calls = [];
  const { handler } = setup({
    fetchFn: async (url, options) => {
      calls.push({ url, options });
      if (calls.length === 1) return providerResponse(202, { id: "request-123", status: "CREATING" });
      return providerResponse(200, {
        id: "request-123",
        status: "WAITING_PLAYERS",
        roomId: "123456789",
        password: "7890",
      });
    },
  });

  const created = await handler(request("POST", roomInput));
  assert.equal(created.statusCode, 202);
  assert.equal(parse(created).room.status, "CREATING");

  const refreshed = await handler(request("POST", {
    action: "refresh",
    eventId: "event-1",
    recordId: parse(created).room.id,
  }));
  assert.equal(refreshed.statusCode, 200);
  assert.equal(parse(refreshed).room.status, "WAITING_PLAYERS");
  assert.equal(parse(refreshed).room.password, "7890");
  assert.equal(calls[1].url, "https://api.lobbito.com.br/v1/rooms/request-123");
});

test("retries an unknown creation with the same idempotency key and request body", async () => {
  const calls = [];
  const { handler } = setup({
    fetchFn: async (url, options) => {
      calls.push({ url, options });
      if (calls.length === 1) throw new Error("network timeout");
      return providerResponse(201, {
        id: "lobbito-room-2",
        status: "WAITING_PLAYERS",
        roomId: "456789123",
        password: "1357",
      });
    },
  });

  const created = await handler(request("POST", roomInput));
  assert.equal(created.statusCode, 202);
  assert.equal(parse(created).room.status, "CREATION_UNKNOWN");

  const recovered = await handler(request("POST", {
    action: "refresh",
    eventId: "event-1",
    recordId: parse(created).room.id,
  }));
  assert.equal(recovered.statusCode, 200);
  assert.equal(parse(recovered).room.roomId, "456789123");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].options.headers["Idempotency-Key"], calls[1].options.headers["Idempotency-Key"]);
  assert.equal(calls[0].options.body, calls[1].options.body);
});

test("limits creation and credential reads to CEO, Gerente, Staff, and Moderador", async () => {
  const { handler } = setup({
    role: "Designer",
    fetchFn: async () => {
      throw new Error("The provider must not be called for this role");
    },
  });
  const response = await handler(request("POST", roomInput));
  assert.equal(response.statusCode, 403);
});

test("does not expand the restricted Admin role into room creation", async () => {
  const { handler } = setup({
    role: "Admin",
    fetchFn: async () => {
      throw new Error("The provider must not be called for this role");
    },
  });
  const response = await handler(request("POST", roomInput));
  assert.equal(response.statusCode, 403);
});

test("rejects invalid dates, modes, and player counts before calling Lobbito", async () => {
  let calls = 0;
  const { handler } = setup({ fetchFn: async () => { calls += 1; } });

  const invalidDate = await handler(request("POST", { ...roomInput, eventDate: "2027-02-30" }));
  const invalidMode = await handler(request("POST", { ...roomInput, mode: "br-trio" }));
  const invalidCount = await handler(request("POST", { ...roomInput, maxPlayers: 24 }));
  const invalidMinLevel = await handler(request("POST", { ...roomInput, minAccountLevel: 1001 }));
  const unsupportedMinLevel = await handler(request("POST", { ...roomInput, minAccountLevel: 30 }));

  assert.equal(invalidDate.statusCode, 400);
  assert.equal(invalidMode.statusCode, 400);
  assert.equal(invalidCount.statusCode, 400);
  assert.equal(invalidMinLevel.statusCode, 400);
  assert.equal(unsupportedMinLevel.statusCode, 400);
  assert.equal(calls, 0);
});

test("creates a room with the requested minimum account level", async () => {
  let providerPayload;
  const { handler, rooms } = setup({
    fetchFn: async (_url, options) => {
      providerPayload = JSON.parse(options.body);
      return providerResponse(201, {
        id: "lobbito-room-level",
        status: "WAITING_PLAYERS",
        roomId: "987654321",
        password: "2468",
      });
    },
  });

  const response = await handler(request("POST", { ...roomInput, minAccountLevel: 20 }));
  const record = [...rooms.values()][0];

  assert.equal(response.statusCode, 200);
  assert.equal(parse(response).room.minAccountLevel, 20);
  assert.equal(providerPayload.settings.minAccountLevel, 20);
  assert.equal(record.requestBody.settings.minAccountLevel, 20);
});

test("omitting minimum level preserves template rules and leaves the default unrestricted", async () => {
  const providerPayloads = [];
  const { handler } = setup({
    fetchFn: async (_url, options) => {
      providerPayloads.push(JSON.parse(options.body));
      return providerResponse(201, {
        id: `lobbito-room-${providerPayloads.length}`,
        status: "WAITING_PLAYERS",
        roomId: "987654321",
        password: "2468",
      });
    },
  });

  await handler(request("POST", roomInput));
  await handler(request("POST", { ...roomInput, roomLabel: "Queda 2", templateId: "tpl-bermuda" }));

  assert.equal(Object.hasOwn(providerPayloads[0].settings, "minAccountLevel"), false);
  assert.equal(Object.hasOwn(providerPayloads[1].settings, "minAccountLevel"), false);
});

test("reports missing Lobbito configuration without attempting an API request", async () => {
  let calls = 0;
  const { handler } = setup({
    fetchFn: async () => { calls += 1; },
    apiKey: "",
  });
  const response = await handler(request("POST", roomInput));
  assert.equal(response.statusCode, 503);
  assert.equal(parse(response).code, "lobbito_key_missing");
  assert.equal(calls, 0);
});

test("still lets authorized staff read stored credentials if the API key is unavailable", async () => {
  let apiKey = "lobbito-test-key";
  const { handler } = setup({
    fetchFn: async () => providerResponse(201, {
      id: "lobbito-room-3",
      status: "WAITING_PLAYERS",
      roomId: "789123456",
      password: "8642",
    }),
    apiKey: () => apiKey,
  });

  const created = await handler(request("POST", roomInput));
  assert.equal(created.statusCode, 200);
  apiKey = "";
  const response = await handler(request("GET", null, { eventId: "event-1" }));

  assert.equal(response.statusCode, 200);
  assert.equal(parse(response).rooms.length, 1);
  assert.equal(parse(response).rooms[0].roomId, "789123456");
});

test("extracts the map list in the format returned by Lobbito", () => {
  const maps = extractBattleRoyaleMaps({
    object: "list",
    data: [{ id: "br-squad", gameMode: "battle_royale" }],
    maps: [
      { id: 3, name: "Purgatório", image: "/maps/purgatorio.png" },
      { id: 1, name: "Bermuda", image: "/maps/bermuda.png" },
    ],
    settings: { characters: [{ id: 101000005, name: "Olivia" }] },
  });

  assert.deepEqual(maps, [
    { mapId: 1, name: "Bermuda" },
    { mapId: 3, name: "Purgatório" },
  ]);
});

test("returns the current Battle Royale maps without exposing provider data", async () => {
  const calls = [];
  const { handler } = setup({
    fetchFn: async (url, options) => {
      calls.push({ url, options });
      return providerResponse(200, {
        maps: [{ id: 12, name: "Alpine" }],
      });
    },
  });

  const response = await handler(request("POST", { action: "maps", eventId: "event-1" }));

  assert.equal(response.statusCode, 200);
  assert.deepEqual(parse(response).maps, [{ mapId: 12, name: "Alpine" }]);
  assert.equal(calls[0].url, "https://api.lobbito.com.br/v1/modes");
  assert.equal(calls[0].options.method, "GET");
});

test("extracts saved Battle Royale templates from the Lobbito list envelope", () => {
  const templates = extractRoomTemplates({
    object: "list",
    data: [
      { id: "tpl-bermuda", name: "Treino Bermuda", mode: "br-squad", mapId: 1, map: "Bermuda" },
      { id: "tpl-purgatorio", name: "Treino Purgatório", mode: "br-squad", mapId: 2, map: "Purgatório" },
      { id: "tpl-cs", name: "Contra Squad", mode: "4x4", mapId: 1, map: "Bermuda" },
      { id: "bad id", name: "Modelo inválido", mode: "br-squad" },
    ],
    hasMore: false,
  });

  assert.deepEqual(templates, [
    { id: "tpl-bermuda", name: "Treino Bermuda", mode: "br-squad", mapId: 1, mapName: "Bermuda", updatedAt: null },
    { id: "tpl-purgatorio", name: "Treino Purgatório", mode: "br-squad", mapId: 2, mapName: "Purgatório", updatedAt: null },
  ]);
});

test("returns the saved BR templates for the authenticated account", async () => {
  const calls = [];
  const { handler } = setup({
    fetchFn: async (url, options) => {
      calls.push({ url, options });
      return providerResponse(200, {
        data: [{ id: "tpl-bermuda", name: "Treino Bermuda", mode: "br-squad", mapId: 1, map: "Bermuda" }],
        hasMore: false,
      });
    },
  });

  const response = await handler(request("POST", { action: "templates" }));

  assert.equal(response.statusCode, 200);
  assert.deepEqual(parse(response).templates, [
    { id: "tpl-bermuda", name: "Treino Bermuda", mode: "br-squad", mapId: 1, mapName: "Bermuda", updatedAt: null },
  ]);
  assert.equal(calls[0].url, "https://api.lobbito.com.br/v1/templates?limit=100");
  assert.equal(calls[0].options.method, "GET");
});

test("creates a room from a saved template without overriding its map or rules", async () => {
  const providerCalls = [];
  const { handler } = setup({
    fetchFn: async (url, options) => {
      providerCalls.push({ url, options });
      return providerResponse(201, {
        id: "lobbito-room-template",
        status: "WAITING_PLAYERS",
        roomId: "987654321",
        password: "2468",
      });
    },
  });

  const response = await handler(request("POST", {
    ...roomInput,
    templateId: "tpl-bermuda",
    templateName: "Treino Bermuda",
  }));

  assert.equal(response.statusCode, 200);
  assert.equal(parse(response).room.templateName, "Treino Bermuda");
  const payload = JSON.parse(providerCalls[0].options.body);
  assert.equal(payload.template, "tpl-bermuda");
  assert.equal(payload.mode, "br-squad");
  assert.equal(payload.maxPlayers, 48);
  assert.equal(payload.autoResult, true);
  assert.deepEqual(payload.settings, { maxSpectators: 30 });
  assert.ok(!Object.hasOwn(payload, "mapId"));
});

test("rejects malformed saved template IDs before reserving a room record", async () => {
  let providerCalls = 0;
  const { handler } = setup({
    fetchFn: async () => {
      providerCalls += 1;
      return providerResponse(201, {});
    },
  });

  const response = await handler(request("POST", {
    ...roomInput,
    templateId: "invalid template id",
  }));

  assert.equal(response.statusCode, 400);
  assert.equal(providerCalls, 0);
});

test("rejects unsupported spectator counts before calling Lobbito", async () => {
  let calls = 0;
  const { handler } = setup({ fetchFn: async () => { calls += 1; } });

  for (const maxSpectators of [undefined, 0, 3, 31]) {
    const response = await handler(request("POST", { ...roomInput, maxSpectators }));
    assert.equal(response.statusCode, 400);
  }
  assert.equal(calls, 0);
});

test("changes a room map only to an available BR map and stores the selected map", async () => {
  const calls = [];
  const { handler, rooms } = setup({
    fetchFn: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/rooms")) {
        return providerResponse(201, {
          id: "lobbito-room-map",
          status: "WAITING_PLAYERS",
          roomId: "987654321",
          password: "2468",
          roomOpen: true,
        });
      }
      if (url.endsWith("/modes")) {
        return providerResponse(200, {
          maps: [{ id: 12, name: "Alpine" }],
        });
      }
      if (url.endsWith("/rooms/lobbito-room-map/map")) {
        return providerResponse(200, {
          id: "lobbito-room-map",
          status: "WAITING_PLAYERS",
          mapId: 12,
          map: "Alpine",
          roomOpen: true,
        });
      }
      throw new Error(`Unexpected Lobbito URL: ${url}`);
    },
  });
  const created = await handler(request("POST", roomInput));
  const recordId = parse(created).room.id;

  const response = await handler(request("POST", {
    action: "changeMap",
    eventId: "event-1",
    recordId,
    mapId: 12,
  }));

  assert.equal(response.statusCode, 200);
  assert.equal(parse(response).room.mapId, 12);
  assert.equal(parse(response).room.mapName, "Alpine");

  await handler(request("POST", { action: "changeMap", eventId: "event-1", recordId, mapId: 12 }));
  const keys = calls.filter(call => call.url.endsWith("/map")).map(call => call.options.headers["Idempotency-Key"]);
  assert.equal(new Set(keys).size, 2);
  assert.equal(calls[2].url, "https://api.lobbito.com.br/v1/rooms/lobbito-room-map/map");
  assert.deepEqual(JSON.parse(calls[2].options.body), { mapId: 12 });
  assert.equal(rooms.get(recordId).mapName, "Alpine");
});

test("rejects a map not present in the live catalog before changing the room", async () => {
  let mapChanges = 0;
  const { handler } = setup({
    fetchFn: async (url, options) => {
      if (url.endsWith("/rooms")) {
        return providerResponse(201, {
          id: "lobbito-room-map",
          status: "WAITING_PLAYERS",
          roomId: "987654321",
          password: "2468",
          roomOpen: true,
        });
      }
      if (url.endsWith("/modes")) {
        return providerResponse(200, {
          maps: [{ id: 12, name: "Alpine" }],
        });
      }
      if (url.endsWith("/map")) mapChanges += 1;
      throw new Error(`Unexpected Lobbito URL: ${url}`);
    },
  });
  const created = await handler(request("POST", roomInput));

  const response = await handler(request("POST", {
    action: "changeMap",
    eventId: "event-1",
    recordId: parse(created).room.id,
    mapId: 999,
  }));

  assert.equal(response.statusCode, 400);
  assert.equal(mapChanges, 0);
});

test("closes an open room and persists its final state", async () => {
  const calls = [];
  const { handler, rooms } = setup({
    fetchFn: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/rooms")) {
        return providerResponse(201, {
          id: "lobbito-room-close",
          status: "WAITING_PLAYERS",
          roomId: "987654321",
          password: "2468",
          roomOpen: true,
        });
      }
      if (url.endsWith("/rooms/lobbito-room-close/close")) {
        return providerResponse(200, {
          id: "lobbito-room-close",
          status: "CANCELLED",
          roomOpen: false,
        });
      }
      throw new Error(`Unexpected Lobbito URL: ${url}`);
    },
  });
  const created = await handler(request("POST", roomInput));
  const recordId = parse(created).room.id;

  const response = await handler(request("POST", {
    action: "close",
    eventId: "event-1",
    recordId,
  }));

  assert.equal(response.statusCode, 200);
  assert.equal(parse(response).room.status, "CANCELLED");
  assert.equal(parse(response).room.roomOpen, false);
  assert.equal(calls[1].url, "https://api.lobbito.com.br/v1/rooms/lobbito-room-close/close");
  assert.deepEqual(JSON.parse(calls[1].options.body), {});
  assert.equal(rooms.get(recordId).roomOpen, false);
});

test("starts a waiting room once and records the in-progress status", async () => {
  const calls = [];
  const { handler, rooms } = setup({
    fetchFn: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/rooms")) {
        return providerResponse(201, {
          id: "lobbito-room-start",
          status: "WAITING_PLAYERS",
          roomId: "987654321",
          password: "2468",
          roomOpen: true,
        });
      }
      if (url.endsWith("/rooms/lobbito-room-start/start")) {
        return providerResponse(200, {
          id: "lobbito-room-start",
          status: "IN_PROGRESS",
          roomOpen: true,
        });
      }
      throw new Error(`Unexpected Lobbito URL: ${url}`);
    },
  });
  const created = await handler(request("POST", roomInput));
  const recordId = parse(created).room.id;
  const response = await handler(request("POST", {
    action: "start",
    eventId: "event-1",
    recordId,
  }));
  const duplicate = await handler(request("POST", {
    action: "start",
    eventId: "event-1",
    recordId,
  }));

  assert.equal(response.statusCode, 200);
  assert.equal(parse(response).room.status, "IN_PROGRESS");
  assert.equal(duplicate.statusCode, 409);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, "https://api.lobbito.com.br/v1/rooms/lobbito-room-start/start");
  assert.deepEqual(JSON.parse(calls[1].options.body), {});
  assert.equal(rooms.get(recordId).status, "IN_PROGRESS");
});

test("marks an uncertain start for status check instead of retrying the start", async () => {
  const calls = [];
  const { handler } = setup({
    fetchFn: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/rooms")) {
        return providerResponse(201, {
          id: "lobbito-room-start-unknown",
          status: "WAITING_PLAYERS",
          roomId: "987654321",
          password: "2468",
          roomOpen: true,
        });
      }
      if (url.endsWith("/rooms/lobbito-room-start-unknown/start")) {
        throw new Error("connection interrupted");
      }
      if (url.endsWith("/rooms/lobbito-room-start-unknown")) {
        return providerResponse(200, {
          id: "lobbito-room-start-unknown",
          status: "IN_PROGRESS",
          roomOpen: true,
        });
      }
      throw new Error(`Unexpected Lobbito URL: ${url}`);
    },
  });
  const created = await handler(request("POST", roomInput));
  const recordId = parse(created).room.id;
  const start = await handler(request("POST", {
    action: "start",
    eventId: "event-1",
    recordId,
  }));
  const refresh = await handler(request("POST", {
    action: "refresh",
    eventId: "event-1",
    recordId,
  }));

  assert.equal(start.statusCode, 202);
  assert.equal(parse(start).room.status, "START_UNKNOWN");
  assert.equal(refresh.statusCode, 200);
  assert.equal(parse(refresh).room.status, "IN_PROGRESS");
  assert.equal(calls.filter(call => call.url.endsWith("/start")).length, 1);
});

test("reads match history and exposes only the supported result fields", async () => {
  const calls = [];
  const { handler } = setup({
    fetchFn: async (url, options) => {
      calls.push({ url, options });
      if (url.endsWith("/rooms")) {
        return providerResponse(201, {
          id: "lobbito-room-results",
          status: "WAITING_PLAYERS",
          roomId: "987654321",
          password: "2468",
        });
      }
      if (url.endsWith("/matches?limit=100")) {
        return providerResponse(200, {
          data: [{
            matchNumber: 2,
            mode: "br-squad",
            map: "Bermuda",
            status: "FINISHED",
            startedAt: "2027-01-01T12:00:00.000Z",
            endedAt: "2027-01-01T12:15:00.000Z",
            endReason: "Resultado confirmado.",
            teams: { T1: ["uid-1"] },
            result: {
              status: "CONFIRMED",
              winner: "T1",
              source: "AUTO",
              stats: { kills: 4 },
              note: null,
              confirmedAt: "2027-01-01T12:15:00.000Z",
              unrecognizedSecret: "must not be returned",
            },
            unrecognizedSecret: "must not be returned",
          }],
          hasMore: false,
        });
      }
      throw new Error(`Unexpected Lobbito URL: ${url}`);
    },
  });
  const created = await handler(request("POST", roomInput));

  const response = await handler(request("POST", {
    action: "results",
    eventId: "event-1",
    recordId: parse(created).room.id,
  }));

  assert.equal(response.statusCode, 200);
  assert.equal(calls[1].url, "https://api.lobbito.com.br/v1/rooms/lobbito-room-results/matches?limit=100");
  assert.deepEqual(parse(response).matches[0], {
    matchNumber: 2,
    mode: "br-squad",
    map: "Bermuda",
    status: "FINISHED",
    startedAt: "2027-01-01T12:00:00.000Z",
    endedAt: "2027-01-01T12:15:00.000Z",
    endReason: "Resultado confirmado.",
    result: {
      status: "CONFIRMED",
      winner: "T1",
      source: "AUTO",
      stats: { kills: 4 },
      note: null,
      confirmedAt: "2027-01-01T12:15:00.000Z",
    },
  });
});

test("does not allow closing a room that is already terminal", async () => {
  let calls = 0;
  const { handler } = setup({
    fetchFn: async url => {
      calls += 1;
      if (url.endsWith("/rooms")) {
        return providerResponse(201, {
          id: "lobbito-room-close",
          status: "WAITING_PLAYERS",
          roomId: "987654321",
          password: "2468",
          roomOpen: true,
        });
      }
      if (url.endsWith("/rooms/lobbito-room-close/close")) {
        return providerResponse(200, {
          id: "lobbito-room-close",
          status: "CANCELLED",
          roomOpen: false,
        });
      }
      throw new Error(`Unexpected Lobbito URL: ${url}`);
    },
  });
  const created = await handler(request("POST", roomInput));
  const recordId = parse(created).room.id;
  const closeRequest = request("POST", {
    action: "close",
    eventId: "event-1",
    recordId,
  });
  const firstClose = await handler(closeRequest);
  const repeatedClose = await handler(closeRequest);

  assert.equal(firstClose.statusCode, 200);
  assert.equal(repeatedClose.statusCode, 409);
  assert.equal(calls, 2);
});
