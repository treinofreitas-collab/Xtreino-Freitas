const { getAdmin, verifyFirebaseUser } = require("../shared/firebase-admin");
const { jsonResponse, parseJsonBody } = require("../shared/token-purchase");

const FINANCIAL_ROLES = new Set(["ceo", "socio"]);
const MAX_PERIOD_MS = 32 * 24 * 60 * 60 * 1000;

function normalizeRole(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();
}

function parsePeriod(body) {
  if (typeof body?.start !== "string" || typeof body?.end !== "string") {
    const error = new Error("Período de consulta inválido.");
    error.statusCode = 400;
    throw error;
  }
  const start = new Date(body.start);
  const end = new Date(body.end);
  const duration = end.getTime() - start.getTime();
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())
      || duration <= 0 || duration > MAX_PERIOD_MS) {
    const error = new Error("Período de consulta inválido.");
    error.statusCode = 400;
    throw error;
  }
  return { start, end };
}

function toMillis(value) {
  if (value && typeof value.toDate === "function") return value.toDate().getTime();
  if (value instanceof Date) return value.getTime();
  return NaN;
}

function createHandler({
  getAdminFn = getAdmin,
  verifyFirebaseUserFn = verifyFirebaseUser,
  jsonResponseFn = jsonResponse,
  parseJsonBodyFn = parseJsonBody,
} = {}) {
  return async event => {
    if (event.httpMethod === "OPTIONS") return jsonResponseFn(200, {});
    if (event.httpMethod !== "POST") {
      return jsonResponseFn(405, { error: "Método não permitido." });
    }

    try {
      const user = await verifyFirebaseUserFn(event);
      const { start, end } = parsePeriod(parseJsonBodyFn(event));
      const db = getAdminFn().firestore();
      const profile = await db.collection("users").doc(user.uid).get();
      const role = normalizeRole(profile.data()?.role);
      if (!FINANCIAL_ROLES.has(role)) {
        return jsonResponseFn(403, { error: "Acesso restrito ao faturamento financeiro." });
      }

      const snapshot = await db.collection("association_orders")
        .where("createdAt", ">=", start)
        .where("createdAt", "<", end)
        .get();
      const orders = [];
      snapshot.forEach(document => {
        const order = document.data() || {};
        const amountCents = Number(order.amountCents);
        const createdAtMs = toMillis(order.createdAt);
        if (String(order.status || "").toLowerCase() !== "paid"
            || !String(order.paymentId || "").trim()
            || !Number.isInteger(amountCents) || amountCents <= 0
            || !Number.isFinite(createdAtMs)) return;
        orders.push({
          id: document.id,
          program: String(order.program || ""),
          programLabel: String(order.programLabel || ""),
          planName: String(order.planName || ""),
          credits: Math.max(0, Math.floor(Number(order.credits) || 0)),
          amountCents,
          createdAtMs,
        });
      });
      return jsonResponseFn(200, { orders });
    } catch (error) {
      const status = Number(error.statusCode) || 503;
      if (status >= 500) console.error("Unable to load association sales", error.code || "server_error");
      return jsonResponseFn(status, {
        error: status >= 500 ? "Não foi possível carregar as vendas de associados." : error.message,
      });
    }
  };
}

exports.handler = createHandler();
exports.createHandler = createHandler;
