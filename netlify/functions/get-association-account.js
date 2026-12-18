const { getAdmin, verifyFirebaseUser } = require("../shared/firebase-admin");
const { jsonResponse, parseJsonBody } = require("../shared/token-purchase");

const PROGRAMS = ["treino-freitas", "modo-liga"];

function nonnegativeInteger(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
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
      const body = parseJsonBodyFn(event);
      const db = getAdminFn().firestore();
      const walletPromise = db.collection("association_wallets").doc(user.uid).get();
      const ordersPromise = body.includeOrders === true
        ? db.collection("association_orders").where("userId", "==", user.uid).get()
        : Promise.resolve(null);
      const [walletSnapshot, ordersSnapshot] = await Promise.all([walletPromise, ordersPromise]);
      const walletData = walletSnapshot.exists ? walletSnapshot.data() || {} : {};
      const balances = Object.fromEntries(PROGRAMS.map(program => [
        program,
        nonnegativeInteger(walletData.balances?.[program]),
      ]));

      const response = { wallet: { balances } };
      if (ordersSnapshot) {
        response.orders = ordersSnapshot.docs
          .map(snapshot => {
            const order = snapshot.data() || {};
            if (order.status !== "paid" || !PROGRAMS.includes(order.program)) return null;
            return {
              program: order.program,
              planId: String(order.planId || ""),
              planName: String(order.planName || "Plano de associado"),
              credits: nonnegativeInteger(order.credits),
              amountCents: nonnegativeInteger(order.amountCents),
              createdAtMs: nonnegativeInteger(order.createdAtMs),
            };
          })
          .filter(Boolean)
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
      }

      return jsonResponseFn(200, response);
    } catch (error) {
      const status = Number(error.statusCode) || 500;
      if (status >= 500) console.error("Unable to read association account", error.code || "server_error");
      return jsonResponseFn(status, {
        error: status >= 500 ? "Não foi possível carregar suas vagas agora. Tente novamente." : error.message,
      });
    }
  };
}

exports.handler = createHandler();
exports.createHandler = createHandler;
