const { creditApprovedTokenOrder, fetchPaymentById } = require("../shared/credit-token-order");
const { completePurchase } = require("../shared/purchase");
const { getAdmin } = require("../shared/firebase-admin");
const { settleSellerPayment } = require("../shared/seller-central");
const { settleAssociationPayment } = require("../shared/association-purchases");
const {
  getHeader,
  jsonResponse,
  parseJsonBody,
  verifyMercadoPagoSignature,
} = require("../shared/token-purchase");

function paymentIdFromEvent(event, body) {
  const query = event.queryStringParameters || {};
  const id = body?.data?.id || query["data.id"] || query.id;
  return id == null ? "" : String(id);
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { error: "Método não permitido." });
  }

  let body;
  try {
    body = parseJsonBody(event);
  } catch {
    return jsonResponse(400, { error: "Notificação inválida." });
  }

  const query = event.queryStringParameters || {};
  const type = body.type || body.topic || query.type || query.topic;
  if (type !== "payment") return jsonResponse(200, { received: true });

  const paymentId = paymentIdFromEvent(event, body);
  const webhookSecret = process.env.MP_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("MP_WEBHOOK_SECRET is not configured");
    return jsonResponse(503, { error: "Webhook ainda não configurado." });
  }
  if (!/^\d{1,24}$/.test(paymentId)) {
    return jsonResponse(400, { error: "Identificador de pagamento inválido." });
  }

  const validSignature = verifyMercadoPagoSignature({
    signature: getHeader(event, "x-signature"),
    requestId: getHeader(event, "x-request-id"),
    dataId: paymentId,
    secret: webhookSecret,
  });
  if (!validSignature) {
    return jsonResponse(401, { error: "Assinatura inválida." });
  }

  try {
    const payment = await fetchPaymentById(paymentId);
    if (
      String(payment.id) !== paymentId
      || !payment.external_reference
    ) {
      return jsonResponse(200, { received: true });
    }

    const db = getAdmin().firestore();
    const sellerOrderRef = db.collection("seller_orders").doc(String(payment.external_reference));
    const sellerOrder = await sellerOrderRef.get();
    if (sellerOrder.exists) {
      const order = sellerOrder.data() || {};
      const reportedRefundCents = Number(payment.transaction_amount_refunded);
      const fullRefundByAmount = Number.isFinite(reportedRefundCents)
        && Number(payment.transaction_amount) > 0
        && reportedRefundCents >= Number(payment.transaction_amount);
      const isFullyRefundedApprovedPayment = payment.status === "approved" && fullRefundByAmount;
      if (order.fulfillment === "booking" && payment.status === "approved" && !isFullyRefundedApprovedPayment) {
        const purchaseResult = await completePurchase(String(payment.external_reference), { payment });
        if (!["paid", "already_paid"].includes(purchaseResult.status)) {
          console.error("Seller reservation requires review", purchaseResult.reason || purchaseResult.status);
          return jsonResponse(200, { received: true });
        }
      }
      const sellerResult = await settleSellerPayment(db, payment);
      if (!["not_seller_order", "paid", "already_paid", "pending", "cancelled", "rejected", "expired",
        "refunded", "charged_back", "reversed_without_commission", "already_adjusted", "adjusted", "ignored"].includes(sellerResult.status)) {
        console.error("Seller payment requires review", sellerResult.reason || sellerResult.status);
      }
      const isFullReversal = ["refunded", "charged_back"].includes(payment.status)
        && (!Number.isFinite(reportedRefundCents) || reportedRefundCents <= 0
          || fullRefundByAmount)
        || (payment.status === "approved" && fullRefundByAmount);
      const isFailedPayment = ["cancelled", "rejected", "expired"].includes(payment.status)
        && sellerResult.status === payment.status;
      if ((isFullReversal || isFailedPayment)
          && Array.isArray(order.registrationIds) && order.registrationIds.length) {
        const batch = db.batch();
        for (const registrationId of order.registrationIds) {
          const registrationRef = db.collection("registrations").doc(registrationId);
          batch.set(registrationRef, {
            status: isFullReversal
              ? "refunded"
              : "cancelled",
            sellerPaymentStatus: payment.status,
            sellerPaymentUpdatedAt: getAdmin().firestore.FieldValue.serverTimestamp(),
          }, { merge: true });
        }
        await batch.commit();
      }
      return jsonResponse(200, { received: true });
    }

    const associationResult = await settleAssociationPayment(payment);
    if (associationResult.status !== "not_association") {
      if (associationResult.status === "needs_review") {
        console.error("Association payment requires review", associationResult.reason || "validation_failed");
      }
      return jsonResponse(200, { received: true });
    }

    if (payment.status !== "approved") return jsonResponse(200, { received: true });
    let result = await creditApprovedTokenOrder(payment);
    if (result.status === "not_found") {
      result = await completePurchase(String(payment.external_reference), { payment });
    }
    if (!["not_found", "credited", "already_credited", "paid", "already_paid"].includes(result.status)) {
      console.error("Payment requires review", result.reason || result.status);
    }
    return jsonResponse(200, { received: true });
  } catch (error) {
    console.error("Unable to process Mercado Pago webhook", error.code || "server_error");
    return jsonResponse(500, { error: "Notificação não processada." });
  }
};
