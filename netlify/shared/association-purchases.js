const crypto = require("node:crypto");
const { getAdmin } = require("./firebase-admin");
const { validateApprovedPayment } = require("./token-purchase");

const ASSOCIATION_CATALOG = Object.freeze({
  "treino-freitas": Object.freeze({
    label: "Treino Freitas",
    eventType: "xtreino-tokens",
    plans: Object.freeze({
      bronze: Object.freeze({ label: "Bronze", credits: 10, amountCents: 890 }),
      prata: Object.freeze({ label: "Prata", credits: 25, amountCents: 2190 }),
      gold: Object.freeze({ label: "Gold", credits: 50, amountCents: 4290 }),
      premium: Object.freeze({ label: "Premium", credits: 80, amountCents: 6790 }),
    }),
  }),
  "modo-liga": Object.freeze({
    label: "Modo Liga",
    eventType: "modo-liga",
    plans: Object.freeze({
      bronze: Object.freeze({ label: "Bronze", credits: 5, amountCents: 1350 }),
      prata: Object.freeze({ label: "Prata", credits: 10, amountCents: 2690 }),
      gold: Object.freeze({ label: "Gold", credits: 20, amountCents: 5090 }),
      premium: Object.freeze({ label: "Premium", credits: 30, amountCents: 7650 }),
    }),
  }),
});

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

function getAssociationPlan(program, planId) {
  const selectedProgram = ASSOCIATION_CATALOG[String(program || "").trim().toLowerCase()];
  const selectedPlan = selectedProgram?.plans?.[String(planId || "").trim().toLowerCase()];
  if (!selectedProgram || !selectedPlan) fail("Escolha um plano de associado válido.");
  return {
    program: String(program).trim().toLowerCase(),
    programLabel: selectedProgram.label,
    eventType: selectedProgram.eventType,
    planId: String(planId).trim().toLowerCase(),
    planName: selectedPlan.label,
    credits: selectedPlan.credits,
    amountCents: selectedPlan.amountCents,
  };
}

function associationReference(uid, requestId) {
  if (typeof requestId !== "string" || !/^[a-zA-Z0-9_-]{12,100}$/.test(requestId)) {
    fail("Identificador da compra inválido.");
  }
  return `assoc_${crypto.createHash("sha256").update(`${uid}:${requestId}`).digest("hex").slice(0, 48)}`;
}

async function createAssociationCheckout(uid, body) {
  if (!uid) fail("Faça login para comprar um plano.", 401);
  const plan = getAssociationPlan(body?.program, body?.planId);
  const reference = associationReference(uid, body?.requestId);
  const admin = getAdmin();
  const db = admin.firestore();
  const checkoutRef = db.collection("association_checkouts").doc(reference);
  const checkout = {
    externalReference: reference,
    orderId: reference,
    userId: uid,
    method: "mercadopago",
    kind: "association",
    program: plan.program,
    programLabel: plan.programLabel,
    eventType: plan.eventType,
    planId: plan.planId,
    planName: plan.planName,
    credits: plan.credits,
    amountCents: plan.amountCents,
    amount: plan.amountCents / 100,
    currency: "BRL",
    title: `Plano ${plan.planName} — ${plan.programLabel}`,
    status: "pending",
  };

  const saved = await db.runTransaction(async transaction => {
    const current = await transaction.get(checkoutRef);
    if (current.exists) {
      const existing = current.data() || {};
      if (existing.userId !== uid) fail("Esta compra não pertence à sua conta.", 403);
      if (existing.program !== plan.program || existing.planId !== plan.planId) {
        fail("Este identificador já foi usado para outro plano.");
      }
      return existing;
    }
    transaction.create(checkoutRef, {
      ...checkout,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return checkout;
  });

  return { db, checkoutRef, checkout: saved };
}

function associationPixPayload(payment, externalReference) {
  const transaction = payment?.point_of_interaction?.transaction_data || {};
  return {
    payment_id: payment?.id == null ? "" : String(payment.id),
    payment_status: payment?.status || "pending",
    external_reference: externalReference,
    qr_code: transaction.qr_code || "",
    qr_code_base64: transaction.qr_code_base64 || "",
    expiration_date: payment?.date_of_expiration || null,
  };
}

async function persistAssociationPix(checkoutRef, payment, fallbackExpiry = null) {
  const expiry = payment?.date_of_expiration || fallbackExpiry || null;
  await checkoutRef.update({
    pixPaymentId: payment?.id == null ? null : String(payment.id),
    pixStatus: payment?.status || "pending",
    ...(expiry ? { pixExpiresAt: expiry } : {}),
  });
}

function consumeAssociationLots(lots, amount) {
  let remaining = Number(amount);
  if (!Array.isArray(lots) || !Number.isInteger(remaining) || remaining < 1) {
    fail("Saldo de vagas insuficiente.");
  }
  const updatedLots = lots.map(lot => ({ ...lot }));
  const ordered = updatedLots
    .map((lot, index) => ({ lot, index }))
    .sort((a, b) => Number(a.lot.createdAtMs || 0) - Number(b.lot.createdAtMs || 0));
  for (const { lot, index } of ordered) {
    if (remaining <= 0) break;
    const available = Math.max(0, Math.floor(Number(lot.remaining ?? lot.credits) || 0));
    const used = Math.min(remaining, available);
    updatedLots[index].remaining = available - used;
    remaining -= used;
  }
  if (remaining > 0) fail("Saldo de vagas insuficiente.");
  return updatedLots.filter(lot => Number(lot.remaining) > 0);
}

function carryAssociationLots(lots, maximumCarry) {
  let remaining = Math.max(0, Math.floor(Number(maximumCarry) || 0));
  if (!Array.isArray(lots) || !remaining) return [];
  const ordered = lots
    .map(lot => ({ ...lot }))
    .sort((a, b) => Number(a.createdAtMs || 0) - Number(b.createdAtMs || 0));
  const carried = [];
  for (const lot of ordered) {
    if (remaining <= 0) break;
    const available = Math.max(0, Math.floor(Number(lot.remaining ?? lot.credits) || 0));
    const kept = Math.min(remaining, available);
    if (!kept) continue;
    carried.push({ ...lot, remaining: kept });
    remaining -= kept;
  }
  return carried;
}

async function settleAssociationPayment(payment) {
  const reference = String(payment?.external_reference || "");
  if (!/^assoc_[a-f0-9]{48}$/.test(reference)) return { status: "not_association" };
  const admin = getAdmin();
  const db = admin.firestore();
  const checkoutRef = db.collection("association_checkouts").doc(reference);
  const initial = await checkoutRef.get();
  if (!initial.exists) return { status: "not_association" };
  if (payment?.status !== "approved") return { status: payment?.status || "pending" };

  return db.runTransaction(async transaction => {
    const checkoutSnapshot = await transaction.get(checkoutRef);
    if (!checkoutSnapshot.exists) return { status: "not_association" };
    const checkout = checkoutSnapshot.data() || {};
    const validation = validateApprovedPayment(payment, checkout);
    if (!validation.valid) return { status: "needs_review", reason: validation.status };

    const userId = String(checkout.userId || "");
    const walletRef = db.collection("association_wallets").doc(userId);
    const orderRef = db.collection("association_orders").doc(reference);
    const receiptRef = db.collection("association_payment_receipts").doc(String(payment.id));
    const [walletSnapshot, orderSnapshot, receiptSnapshot] = await Promise.all([
      transaction.get(walletRef),
      transaction.get(orderRef),
      transaction.get(receiptRef),
    ]);
    if (checkout.status === "paid") {
      if (String(checkout.paymentId || "") !== String(payment.id)) {
        return { status: "needs_review", reason: "checkout_paid_with_other_payment" };
      }
      const wallet = walletSnapshot.data() || {};
      return {
        status: "already_paid",
        program: checkout.program,
        balance: Number(wallet.balances?.[checkout.program] || 0),
      };
    }
    if (orderSnapshot.exists || receiptSnapshot.exists) {
      return { status: "needs_review", reason: "association_receipt_already_exists" };
    }

    const wallet = walletSnapshot.data() || { userId, balances: {}, lots: {} };
    const now = Date.now();
    const lot = {
      orderId: reference,
      planId: checkout.planId,
      planName: checkout.planName,
      credits: Number(checkout.credits),
      remaining: Number(checkout.credits),
      createdAtMs: now,
    };
    const timestamp = admin.firestore.FieldValue.serverTimestamp();
    const previousLots = Array.isArray(wallet.lots?.[checkout.program]) ? wallet.lots[checkout.program] : [];
    const carriedLots = carryAssociationLots(previousLots, Number(checkout.credits));
    const carriedBalance = carriedLots.reduce((sum, item) => sum + Number(item.remaining || 0), 0);
    const nextBalance = carriedBalance + Number(checkout.credits);

    transaction.set(walletRef, {
      userId,
      balances: { ...(wallet.balances || {}), [checkout.program]: nextBalance },
      lots: { ...(wallet.lots || {}), [checkout.program]: [...carriedLots, lot] },
      updatedAt: timestamp,
    }, { merge: true });
    transaction.create(orderRef, {
      externalReference: reference,
      userId,
      program: checkout.program,
      programLabel: checkout.programLabel,
      eventType: checkout.eventType,
      planId: checkout.planId,
      planName: checkout.planName,
      credits: Number(checkout.credits),
      amountCents: Number(checkout.amountCents),
      paymentId: String(payment.id),
      status: "paid",
      createdAt: timestamp,
      createdAtMs: now,
      paidAt: timestamp,
    });
    transaction.create(receiptRef, {
      externalReference: reference,
      userId,
      amountCents: Number(checkout.amountCents),
      createdAt: timestamp,
    });
    transaction.update(checkoutRef, {
      status: "paid",
      paymentId: String(payment.id),
      paidAt: timestamp,
    });
    return {
      status: "paid",
      program: checkout.program,
      credits: Number(checkout.credits),
      balance: nextBalance,
    };
  });
}

module.exports = {
  ASSOCIATION_CATALOG,
  associationPixPayload,
  carryAssociationLots,
  consumeAssociationLots,
  createAssociationCheckout,
  getAssociationPlan,
  persistAssociationPix,
  settleAssociationPayment,
};
