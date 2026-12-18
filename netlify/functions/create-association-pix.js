const crypto = require("node:crypto");
const { verifyFirebaseUser } = require("../shared/firebase-admin");
const { fetchPaymentById } = require("../shared/credit-token-order");
const {
  associationPixPayload,
  createAssociationCheckout,
  persistAssociationPix,
  settleAssociationPayment,
} = require("../shared/association-purchases");
const { jsonResponse, parseJsonBody } = require("../shared/token-purchase");

const PIX_EXPIRATION_MINUTES = 30;

exports.handler = async event => {
  if (event.httpMethod === "OPTIONS") return jsonResponse(200, {});
  if (event.httpMethod !== "POST") return jsonResponse(405, { error: "Método não permitido." });
  try {
    const user = await verifyFirebaseUser(event);
    if (!process.env.MP_ACCESS_TOKEN) return jsonResponse(503, { error: "Pagamento ainda não configurado." });
    if (!process.env.MP_WEBHOOK_SECRET) return jsonResponse(503, { error: "Confirmação automática do Pix ainda não configurada." });

    const body = parseJsonBody(event);
    const { db, checkoutRef, checkout } = await createAssociationCheckout(user.uid, body);
    if (checkout.status === "paid") {
      return jsonResponse(200, {
        payment_status: "approved",
        external_reference: checkout.externalReference,
        amount: checkout.amount,
      });
    }

    if (checkout.pixPaymentId) {
      const existing = await fetchPaymentById(checkout.pixPaymentId);
      if (String(existing?.external_reference || "") !== checkout.externalReference) {
        return jsonResponse(409, { error: "Não foi possível validar o Pix anterior. Não gere outro pagamento." });
      }
      if (existing.status === "approved") {
        await settleAssociationPayment(existing);
        return jsonResponse(200, associationPixPayload(existing, checkout.externalReference));
      }
      const expiry = Date.parse(existing.date_of_expiration || checkout.pixExpiresAt || "");
      if (existing.status !== "pending" || (Number.isFinite(expiry) && expiry <= Date.now())) {
        return jsonResponse(409, { error: "Este Pix expirou ou foi encerrado. Inicie uma nova compra." });
      }
      return jsonResponse(200, associationPixPayload(existing, checkout.externalReference));
    }

    const payerEmail = String(user.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payerEmail)) {
      return jsonResponse(400, { error: "Atualize seu e-mail no cadastro antes de gerar o Pix." });
    }

    const expirationDate = new Date(Date.now() + PIX_EXPIRATION_MINUTES * 60 * 1000).toISOString();
    const description = `${checkout.programLabel} — Plano ${checkout.planName} (${checkout.credits} vagas)`;
    const response = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
        "X-Idempotency-Key": `association_${crypto.createHash("sha256").update(checkout.externalReference).digest("hex").slice(0, 60)}`,
      },
      body: JSON.stringify({
        transaction_amount: checkout.amountCents / 100,
        description,
        payment_method_id: "pix",
        external_reference: checkout.externalReference,
        notification_url: `${require("../shared/purchase").siteBaseUrl()}/.netlify/functions/mp-webhook`,
        date_of_expiration: expirationDate,
        payer: { email: payerEmail },
        additional_info: {
          items: [{
            id: `${checkout.program}_${checkout.planId}`,
            title: description,
            description,
            quantity: 1,
            unit_price: checkout.amountCents / 100,
          }],
        },
      }),
    });
    const payment = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("Mercado Pago association Pix failed", response.status, payment?.cause?.[0]?.code || "provider_error");
      return jsonResponse(502, { error: "Não foi possível gerar o Pix agora. Nenhuma confirmação foi registrada." });
    }
    if (payment?.id == null) return jsonResponse(502, { error: "O Mercado Pago não retornou um identificador de pagamento." });

    await persistAssociationPix(checkoutRef, payment, expirationDate);
    const result = associationPixPayload(payment, checkout.externalReference);
    if (!result.qr_code || !result.qr_code_base64) {
      if (payment.status === "approved") {
        await settleAssociationPayment(payment);
        return jsonResponse(200, result);
      }
      return jsonResponse(502, { error: "O Mercado Pago não retornou o QR Code. Retome este Pix antes de iniciar outro pagamento." });
    }
    return jsonResponse(200, result);
  } catch (error) {
    const status = Number(error.statusCode) || 500;
    if (status >= 500) console.error("Unable to create association Pix", error.code || "server_error");
    return jsonResponse(status, { error: status >= 500 ? "Pagamento Pix indisponível. Tente novamente." : error.message });
  }
};
