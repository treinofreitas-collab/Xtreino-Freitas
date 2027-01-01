const assert = require("node:assert/strict");
const test = require("node:test");
const { createHandler } = require("./lobbito-rooms");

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
    settings: { scoreboardEnabled: true, maxSpectators: 1 },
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

  assert.equal(invalidDate.statusCode, 400);
  assert.equal(invalidMode.statusCode, 400);
  assert.equal(invalidCount.statusCode, 400);
  assert.equal(calls, 0);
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
