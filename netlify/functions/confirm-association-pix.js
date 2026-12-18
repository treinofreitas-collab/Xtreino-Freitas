const { verifyFirebaseUser } = require("../shared/firebase-admin");
const { fetchPaymentById } = require("../shared/credit-token-order");
const { settleAssociationPayment } = require("../shared/association-purchases");
const { jsonResponse, parseJsonBody } = require("../shared/token-purchase");

exports.handler = async event => {
  if (event.httpMethod === "OPTIONS") return jsonResponse(200, {});
  if (event.httpMethod !== "POST") return jsonResponse(405, { error: "Método não permitido." });
  try {
    const user = await verifyFirebaseUser(event);
    if (!process.env.MP_ACCESS_TOKEN) return jsonResponse(503, { error: "Pagamento ainda não configurado." });
    const body = parseJsonBody(event);
    const reference = String(body.external_reference || "");
    if (!/^assoc_[a-f0-9]{48}$/.test(reference)) return jsonResponse(400, { error: "Referência inválida." });

    const db = require("../shared/firebase-admin").getAdmin().firestore();
    const checkoutRef = db.collection("association_checkouts").doc(reference);
    const checkoutSnapshot = await checkoutRef.get();
    if (!checkoutSnapshot.exists) return jsonResponse(404, { error: "Compra não encontrada." });
    const checkout = checkoutSnapshot.data() || {};
    if (checkout.userId !== user.uid) return jsonResponse(403, { error: "Esta compra não pertence à sua conta." });
    if (checkout.status === "paid") {
      const walletSnapshot = await db.collection("association_wallets").doc(user.uid).get();
      return jsonResponse(200, {
        status: "paid",
        program: checkout.program,
        balance: Number(walletSnapshot.data()?.balances?.[checkout.program] || 0),
      });
    }
    if (!checkout.pixPaymentId) return jsonResponse(409, { status: "needs_review", message: "O QR Pix desta compra ainda não foi registrado." });

    const payment = await fetchPaymentById(checkout.pixPaymentId);
    if (
      String(payment?.id) !== String(checkout.pixPaymentId)
      || String(payment?.external_reference || "") !== reference
    ) {
      return jsonResponse(409, { status: "needs_review", message: "Não foi possível validar este Pix com segurança. Não faça outro pagamento." });
    }
    if (payment.status !== "approved") {
      return jsonResponse(200, { status: ["rejected", "cancelled"].includes(payment.status) ? payment.status : "pending" });
    }
    const result = await settleAssociationPayment(payment);
    return jsonResponse(result.status === "needs_review" ? 409 : 200, result);
  } catch (error) {
    const status = Number(error.statusCode) || 503;
    if (status >= 500) console.error("Unable to confirm association Pix", error.code || "server_error");
    return jsonResponse(status, { error: status >= 500 ? "Confirmação do Pix indisponível. Tente novamente." : error.message });
  }
};
