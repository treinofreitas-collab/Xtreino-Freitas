const { createHash } = require("node:crypto");
const { getAdmin, verifyFirebaseUser } = require("./firebase-admin");

const LOBBITO_API = "https://api.lobbito.com.br/v1";
const ALLOWED_ROLES = new Set(["ceo", "gerente", "staff", "moderador"]);
const ALLOWED_MODES = new Set(["br-solo", "br-duo", "br-squad"]);
const ALLOWED_PLAYER_COUNTS = new Set([20, 32, 48]);

function normalizeRole(value) {
  return typeof value === "string"
    ? value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim()
    : "";
}

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
    body: JSON.stringify(body),
  };
}

function parseRequestBody(event) {
  if (!event.body) return {};
  try {
    return JSON.parse(event.body);
  } catch {
    const error = new Error("O corpo da solicitação não contém JSON válido.");
    error.statusCode = 400;
    throw error;
  }
}

function normalizeRoomResponse(body, httpStatus) {
  const candidates = [
    body?.room,
    body?.data?.room,
    body?.data,
    body,
  ].filter(value => value && typeof value === "object" && !Array.isArray(value));
  const room = candidates.find(value =>
    value.status || value.roomId || value.password || value.apiRoomId
  ) || body || {};
  const status = String(room.status || body?.status
    || (httpStatus === 201 ? "WAITING_PLAYERS" : "CREATING")).toUpperCase();

  return {
    apiRoomId: String(body?.id || room.apiRoomId || room.id || "").trim() || null,
    status,
    roomId: String(room.roomId || body?.roomId || "").trim() || null,
    password: String(room.password || body?.password || "").trim() || null,
    inviteLink: String(room.inviteLink || body?.inviteLink || "").trim() || null,
  };
}

function publicRoom(record, id) {
  return {
    id,
    eventId: record.eventId,
    eventName: record.eventName,
    eventDate: record.eventDate || "",
    schedule: record.schedule || "",
    roomLabel: record.roomLabel,
    mode: record.mode,
    maxPlayers: record.maxPlayers,
    status: record.status,
    roomId: record.roomId || null,
    password: record.password || null,
    inviteLink: record.inviteLink || null,
    errorCode: record.errorCode || null,
    errorMessage: record.errorMessage || null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt || record.createdAt,
  };
}

function makeSlotKey({ eventId, eventDate, schedule, roomLabel }) {
  return createHash("sha256")
    .update(JSON.stringify([eventId, eventDate, schedule.toLowerCase(), roomLabel.toLowerCase()]))
    .digest("hex");
}

function validateCreatePayload(body) {
  const eventId = String(body.eventId || "").trim();
  const eventDate = String(body.eventDate || "").trim();
  const schedule = String(body.schedule || "").trim();
  const roomLabel = String(body.roomLabel || "").trim();
  const mode = String(body.mode || "").trim();
  const maxPlayers = Number(body.maxPlayers);

  if (!/^[A-Za-z0-9_-]{1,128}$/.test(eventId)) {
    return { error: "Selecione um evento válido." };
  }
  if (eventDate) {
    const match = eventDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return { error: "Informe uma data válida para o evento." };
    const parsedDate = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    if (parsedDate.toISOString().slice(0, 10) !== eventDate) {
      return { error: "Informe uma data válida para o evento." };
    }
  }
  if (schedule.length > 32) {
    return { error: "O horário deve ter até 32 caracteres." };
  }
  if (!roomLabel || roomLabel.length > 60) {
    return { error: "Informe uma identificação de sala com até 60 caracteres." };
  }
  if (!ALLOWED_MODES.has(mode)) {
    return { error: "O modo de Battle Royale selecionado não é válido." };
  }
  if (!Number.isSafeInteger(maxPlayers) || !ALLOWED_PLAYER_COUNTS.has(maxPlayers)) {
    return { error: "A sala deve ter 20, 32 ou 48 jogadores." };
  }

  return { eventId, eventDate, schedule, roomLabel, mode, maxPlayers };
}

function isDefinitelyNotCreated(errorCode) {
  return new Set([
    "invalid_request",
    "invalid_json",
    "unauthorized",
    "plan_required",
    "plan_feature",
    "key_permission_denied",
    "not_found",
    "key_room_limit",
    "quota_exceeded",
    "concurrency_limit",
    "capacity_unavailable",
    "creation_failed",
  ]).has(errorCode);
}

function createHandler({
  getAdminFn = getAdmin,
  verifyFirebaseUserFn = verifyFirebaseUser,
  fetchFn = (...args) => fetch(...args),
  getApiKeyFn = () => process.env.LOBBITO_KEY,
  nowFn = () => new Date().toISOString(),
} = {}) {
  async function requireRoomStaff(event) {
    const user = await verifyFirebaseUserFn(event);
    const db = getAdminFn().firestore();
    const profile = await db.collection("users").doc(user.uid).get();
    const role = normalizeRole(profile.data()?.role);
    if (!ALLOWED_ROLES.has(role)) {
      const error = new Error("A criação e consulta de salas está disponível apenas para CEO, Gerente, Staff e Moderador.");
      error.statusCode = 403;
      throw error;
    }
    return { user, db };
  }

  async function callLobbito({ method, path, key, idempotencyKey, payload }) {
    const headers = { Authorization: `Bearer ${key}` };
    const options = {
      method,
      headers,
      signal: AbortSignal.timeout(25_000),
    };
    if (payload) {
      headers["Content-Type"] = "application/json";
      headers["Idempotency-Key"] = idempotencyKey;
      options.body = JSON.stringify(payload);
    }
    const response = await fetchFn(`${LOBBITO_API}${path}`, options);
    let body = {};
    try {
      body = await response.json();
    } catch {
      // Some provider failures may not contain JSON.
    }
    return { response, body };
  }

  async function persistProviderResponse(recordRef, record, response, body, now) {
    const normalized = normalizeRoomResponse(body, response.status);
    const failed = !response.ok;
    const errorCode = failed ? String(body?.error?.code || "provider_error").slice(0, 80) : null;
    const status = failed
      ? (isDefinitelyNotCreated(errorCode) ? "FAILED" : "CREATION_UNKNOWN")
      : normalized.status;
    const errorMessage = failed
      ? (isDefinitelyNotCreated(errorCode)
        ? `A Lobbito recusou a criação (${errorCode}).`
        : "A Lobbito não confirmou se a sala foi criada. Consulte o status antes de tentar novamente.")
      : null;
    const updated = {
      ...record,
      apiRoomId: normalized.apiRoomId || record.apiRoomId || null,
      status,
      roomId: normalized.roomId,
      password: normalized.password,
      inviteLink: normalized.inviteLink,
      errorCode,
      errorMessage,
      updatedAt: now,
    };
    await recordRef.set(updated, { merge: true });
    return { record: updated, providerStatus: response.status };
  }

  async function submitOrRecover(recordRef, record, key) {
    const now = nowFn();
    try {
      const { response, body } = await callLobbito({
        method: "POST",
        path: "/rooms",
        key,
        idempotencyKey: record.idempotencyKey,
        payload: record.requestBody,
      });
      return await persistProviderResponse(recordRef, record, response, body, now);
    } catch {
      const updated = {
        ...record,
        status: "CREATION_UNKNOWN",
        errorCode: "network_unknown",
        errorMessage: "A Lobbito não confirmou se a sala foi criada. Consulte o status antes de tentar novamente.",
        updatedAt: now,
      };
      await recordRef.set(updated, { merge: true });
      return { record: updated, providerStatus: 202 };
    }
  }

  return async event => {
    if (!["GET", "POST"].includes(event.httpMethod)) {
      return jsonResponse(405, { error: "Método não permitido." });
    }

    try {
      const { user, db } = await requireRoomStaff(event);
      const apiKey = String(getApiKeyFn() || "").trim();
      const roomsCollection = db.collection("lobbito_rooms");

      if (event.httpMethod === "GET") {
        const eventId = String(event.queryStringParameters?.eventId || "").trim();
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(eventId)) {
          return jsonResponse(400, { error: "Evento inválido." });
        }
        const snapshot = await roomsCollection.where("eventId", "==", eventId).get();
        const rooms = snapshot.docs
          .map(document => publicRoom(document.data(), document.id))
          .sort((first, second) => String(second.createdAt).localeCompare(String(first.createdAt)));
        return jsonResponse(200, { rooms });
      }

      if (!apiKey) {
        return jsonResponse(503, {
          error: "A integração com a Lobbito ainda não foi configurada no servidor.",
          code: "lobbito_key_missing",
        });
      }

      const body = parseRequestBody(event);
      const action = String(body.action || "create");
      if (action === "create") {
        const input = validateCreatePayload(body);
        if (input.error) return jsonResponse(400, { error: input.error });

        const eventSnapshot = await db.collection("adminEvents").doc(input.eventId).get();
        if (!eventSnapshot.exists) return jsonResponse(404, { error: "O evento selecionado não existe mais." });
        const eventData = eventSnapshot.data() || {};
        const eventName = String(eventData.name || "").trim();
        if (!eventName) return jsonResponse(400, { error: "O evento selecionado não tem um nome válido." });

        const slotKey = makeSlotKey(input);
        const recordRef = roomsCollection.doc(slotKey);
        const now = nowFn();
        const roomName = String(body.apiRoomName || "").trim();
        if (roomName && (roomName.length > 15 || !/^[\p{L}\p{N} _.-]+$/u.test(roomName))) {
          return jsonResponse(400, { error: "O nome visível da sala aceita até 15 letras, números, espaços, ponto, hífen ou sublinhado." });
        }
        const requestBody = {
          mode: input.mode,
          maxPlayers: input.maxPlayers,
          autoResult: true,
          settings: { scoreboardEnabled: true, maxSpectators: 1 },
          reference: `xtreino-${slotKey.slice(0, 48)}`,
          ...(roomName ? { roomName } : {}),
        };
        const record = {
          eventId: input.eventId,
          eventName,
          eventDate: input.eventDate,
          schedule: input.schedule,
          roomLabel: input.roomLabel,
          mode: input.mode,
          maxPlayers: input.maxPlayers,
          idempotencyKey: `xtreino-${slotKey}`,
          requestBody,
          status: "CREATING",
          roomId: null,
          password: null,
          inviteLink: null,
          createdByUid: user.uid,
          createdByEmail: String(user.email || "").slice(0, 200),
          createdAt: now,
          updatedAt: now,
        };

        try {
          await recordRef.create(record);
        } catch (error) {
          if (error?.code !== 6 && error?.code !== "already-exists") throw error;
          const existing = await recordRef.get();
          if (!existing.exists) throw error;
          return jsonResponse(200, { room: publicRoom(existing.data(), recordRef.id), alreadyCreated: true });
        }

        const result = await submitOrRecover(recordRef, record, apiKey);
        const statusCode = result.record.status === "CREATION_UNKNOWN" || result.record.status === "CREATING"
          ? 202
          : result.record.status === "FAILED" ? 502 : 200;
        return jsonResponse(statusCode, { room: publicRoom(result.record, recordRef.id) });
      }

      if (action === "refresh") {
        const recordId = String(body.recordId || "").trim();
        if (!/^[a-f0-9]{64}$/.test(recordId)) {
          return jsonResponse(400, { error: "Identificação da sala inválida." });
        }
        const recordRef = roomsCollection.doc(recordId);
        const snapshot = await recordRef.get();
        if (!snapshot.exists) return jsonResponse(404, { error: "Sala não encontrada." });
        let record = snapshot.data();
        if (record.eventId !== String(body.eventId || "")) {
          return jsonResponse(404, { error: "Sala não encontrada para este evento." });
        }

        if (["WAITING_PLAYERS", "IN_PROGRESS", "FINISHED", "CANCELLED", "FAILED"].includes(record.status)) {
          return jsonResponse(200, { room: publicRoom(record, recordId) });
        }
        if (!record.apiRoomId) {
          const result = await submitOrRecover(recordRef, record, apiKey);
          const statusCode = result.record.status === "CREATION_UNKNOWN" || result.record.status === "CREATING"
            ? 202
            : result.record.status === "FAILED" ? 502 : 200;
          return jsonResponse(statusCode, { room: publicRoom(result.record, recordId) });
        }

        try {
          const { response, body: providerBody } = await callLobbito({
            method: "GET",
            path: `/rooms/${encodeURIComponent(record.apiRoomId)}`,
            key: apiKey,
          });
          if (!response.ok) {
            const errorCode = String(providerBody?.error?.code || "provider_error").slice(0, 80);
            return jsonResponse(response.status === 404 ? 404 : 502, {
              error: `Não foi possível consultar a sala na Lobbito (${errorCode}).`,
              code: errorCode,
            });
          }
          const normalized = normalizeRoomResponse(providerBody, response.status);
          record = {
            ...record,
            apiRoomId: normalized.apiRoomId || record.apiRoomId,
            status: normalized.status,
            roomId: normalized.roomId,
            password: normalized.password,
            inviteLink: normalized.inviteLink,
            errorCode: null,
            errorMessage: null,
            updatedAt: nowFn(),
          };
          await recordRef.set(record, { merge: true });
          return jsonResponse(200, { room: publicRoom(record, recordId) });
        } catch {
          return jsonResponse(502, {
            error: "Não foi possível consultar a sala agora. Tente novamente sem criar outra.",
            code: "provider_unavailable",
          });
        }
      }

      return jsonResponse(400, { error: "Ação de sala desconhecida." });
    } catch (error) {
      const statusCode = Number(error?.statusCode);
      if ([400, 401, 403].includes(statusCode)) {
        return jsonResponse(statusCode, { error: error.message });
      }
      return jsonResponse(503, { error: "Não foi possível processar a sala neste momento." });
    }
  };
}

exports.createHandler = createHandler;
exports.handler = createHandler();
exports.normalizeRoomResponse = normalizeRoomResponse;
exports.publicRoom = publicRoom;
