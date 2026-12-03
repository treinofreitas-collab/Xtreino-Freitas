const crypto = require("node:crypto");
const { getAdmin, verifyFirebaseUser } = require("./firebase-admin");
const { checkAvailability } = require("./availability");
const { preparePurchase, siteBaseUrl } = require("./purchase");
const { jsonResponse, parseJsonBody } = require("./token-purchase");

const SELLER_ROLES = new Set(["vendedor"]);
const ADMIN_ROLES = new Set(["ceo", "gerente"]);
const ACTIVE_PAYMENT_STATUSES = new Set(["approved"]);
const FAILED_PAYMENT_STATUSES = new Set(["cancelled", "rejected", "expired"]);
const REVERSED_PAYMENT_STATUSES = new Set(["refunded", "charged_back"]);
const MAX_SELLER_QUANTITY = 20;

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

function normalizeRole(value) {
  return String(value || "").trim().toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function toCents(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
}

function calculateCommissionCents(baseCents, rate) {
  const base = Number(baseCents);
  const percent = Number(rate);
  if (!Number.isInteger(base) || base < 0 || !Number.isFinite(percent) || percent < 0 || percent > 100) {
    throw new Error("Base de comissão ou percentual inválido.");
  }
  return Math.round(base * percent / 100);
}

function walletBalanceCents(wallet = {}) {
  return (Number(wallet.pendingCents) || 0)
    + (Number(wallet.availableCents) || 0)
    + (Number(wallet.processingCents) || 0)
    - (Number(wallet.refundDebtCents) || 0);
}

function safeText(value, maxLength, label, { required = false } = {}) {
  const text = String(value ?? "").trim();
  if (required && !text) fail(`${label} é obrigatório.`);
  if (text.length > maxLength) fail(`${label} excede o tamanho permitido.`);
  return text;
}

function validEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    fail("Informe um e-mail válido para o cliente.");
  }
  return email;
}

function validDate(value) {
  return typeof value === "string"
    && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime())
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function todayInSaoPaulo() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function safeEventPrice(event) {
  if (String(event?.entrada || "").trim().toUpperCase() !== "PAGO") {
    fail("A Central aceita apenas eventos com entrada paga.");
  }
  const cents = toCents(event?.preco);
  if (cents == null || cents <= 0) fail("O evento não tem um preço válido.");
  return cents;
}

function paymentState(status) {
  if (ACTIVE_PAYMENT_STATUSES.has(status)) return "paid";
  if (REVERSED_PAYMENT_STATUSES.has(status)) return status === "charged_back" ? "charged_back" : "refunded";
  if (FAILED_PAYMENT_STATUSES.has(status)) return status;
  return "pending";
}

function isoDate(value) {
  if (value?.toDate) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return value ?? null;
}

function serialize(value) {
  if (value == null) return value;
  if (value?.toDate) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(serialize);
  if (typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serialize(item)]));
  }
  return value;
}

function serializeSnapshot(snapshot) {
  return snapshot.docs.map(document => ({ id: document.id, ...serialize(document.data()) }));
}

function serializeSnapshotNewestFirst(snapshot) {
  return serializeSnapshot(snapshot).sort((first, second) => {
    const firstTime = Date.parse(first.createdAt || "") || 0;
    const secondTime = Date.parse(second.createdAt || "") || 0;
    return secondTime - firstTime;
  });
}

async function requireRole(db, uid, roles) {
  const userSnap = await db.collection("users").doc(uid).get();
  if (!userSnap.exists || !roles.has(normalizeRole(userSnap.data()?.role))) {
    fail("Sem permissão para esta ação.", 403);
  }
  return userSnap.data();
}

async function requireSeller(db, uid, { active = false } = {}) {
  const user = await requireRole(db, uid, SELLER_ROLES);
  const profileRef = db.collection("seller_profiles").doc(uid);
  const profileSnap = await profileRef.get();
  const profile = profileSnap.exists ? profileSnap.data() : {};
  if (active && profile.active !== true) {
    fail("Seu acesso à Central de Vendedores ainda não está ativo. Fale com a organização.", 403);
  }
  return { user, profile, profileRef };
}

async function requireSellerAdmin(db, uid) {
  return requireRole(db, uid, ADMIN_ROLES);
}

function orderDocId(uid, requestId) {
  const safeRequestId = String(requestId || "").trim();
  if (!/^[A-Za-z0-9_-]{12,80}$/.test(safeRequestId)) {
    fail("Identificador da venda inválido.");
  }
  const sellerKey = crypto.createHash("sha256").update(uid).digest("hex").slice(0, 24);
  return `seller_${sellerKey}_${safeRequestId}`;
}

function eventTypeForBooking(event, eventId) {
  const value = String(event?.eventType || eventId || "").trim();
  if (!/^[\w.-]{1,128}$/.test(value)) fail("O evento não possui uma modalidade de reserva válida.");
  return value;
}

function eventCategory(event, requestedCategory) {
  const options = Array.isArray(event?.categories) ? event.categories
    : Array.isArray(event?.modalidades) ? event.modalidades
      : Array.isArray(event?.categoryOptions) ? event.categoryOptions
        : Array.isArray(event?.category) ? event.category : [];
  if (!options.length) return safeText(event?.category, 120, "Categoria");
  const requested = safeText(requestedCategory, 120, "Modalidade ou categoria", { required: true });
  const match = options.map(option => {
    if (typeof option === "string") return { value: option, label: option };
    return {
      value: String(option?.id ?? option?.value ?? option?.name ?? option?.label ?? ""),
      label: String(option?.label ?? option?.name ?? option?.value ?? ""),
    };
  }).find(option => option.value === requested || option.label === requested);
  if (!match) fail("Selecione uma modalidade ou categoria válida para este evento.");
  return match.value;
}

function normalizeHour(value) {
  const hour = Number(value);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) fail("Selecione um horário válido.");
  return `${String(hour).padStart(2, "0")}:00`;
}

async function createPendingRegistrations(db, {
  reference,
  uid,
  eventId,
  event,
  date,
  hour,
  quantity,
  teamNames,
  customerName,
  customerEmail,
  customerPhone,
  category,
  availability,
}) {
  const admin = getAdmin();
  const eventType = eventTypeForBooking(event, eventId);
  const hourKey = String(Number(hour.split(":")[0])).padStart(2, "0");
  const firstSlot = Number(availability?.allocation?.maxSlotsByHour?.[hourKey] || 0) + 1;
  const isModoLiga = String(event?.modo || "").toUpperCase().includes("LIGA")
    || eventType.toLowerCase().includes("modo-liga");
  const registrations = [];
  const batch = db.batch();
  const collection = db.collection("registrations");
  for (let index = 0; index < quantity; index += 1) {
    const slotNumber = firstSlot + index;
    const registrationRef = collection.doc(`${reference}_${index + 1}`);
    const teamName = teamNames[index];
    const registration = {
      userId: uid,
      sellerOrderId: reference,
      sellerUid: uid,
      leaderName: customerName,
      customerName,
      email: customerEmail,
      phone: customerPhone,
      teamName,
      teamLogoUrl: null,
      teamLogoThumb: null,
      teamId: null,
      membrosUids: null,
      schedule: hour,
      hour,
      date,
      eventType,
      adminEventId: eventId,
      eventName: event.name || "Evento",
      category: category || "",
      title: `${event.name || "Evento"} — ${hour}`,
      price: Number(event.preco),
      slot: slotNumber,
      slotNumber,
      slotDisplay: isModoLiga ? `Letra ${String.fromCharCode(64 + slotNumber)}` : `Slot ${slotNumber}`,
      status: "pending",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      external_reference: reference,
      groupLink: null,
      whatsappLink: null,
      sellerCreated: true,
    };
    batch.create(registrationRef, registration);
    registrations.push(registrationRef);
  }
  await batch.commit();
  return registrations;
}

async function createPixPayment({ amountCents, reference, description, payerEmail }) {
  const token = process.env.MP_ACCESS_TOKEN;
  const webhookSecret = process.env.MP_WEBHOOK_SECRET;
  if (!token || !webhookSecret) fail("A cobrança Pix está temporariamente indisponível.", 503);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const response = await fetch("https://api.mercadopago.com/v1/payments", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": `seller_${crypto.createHash("sha256").update(reference).digest("hex").slice(0, 60)}`,
    },
    body: JSON.stringify({
      transaction_amount: amountCents / 100,
      description: String(description || "Inscrição de evento").slice(0, 250),
      payment_method_id: "pix",
      external_reference: reference,
      notification_url: `${siteBaseUrl()}/.netlify/functions/mp-webhook`,
      date_of_expiration: expiresAt,
      payer: { email: payerEmail },
      additional_info: {
        items: [{
          id: reference,
          title: String(description || "Inscrição de evento").slice(0, 100),
          quantity: 1,
          unit_price: amountCents / 100,
        }],
      },
    }),
  });
  const payment = await response.json().catch(() => ({}));
  if (!response.ok || payment?.id == null) {
    console.error("[Seller Central] Mercado Pago recusou a cobrança", response.status, payment?.cause?.[0]?.code || "provider_error");
    fail("Não foi possível gerar o Pix agora. Nenhuma confirmação foi registrada.", 502);
  }
  const transaction = payment.point_of_interaction?.transaction_data || {};
  if (payment.status !== "approved" && (!transaction.qr_code || !transaction.qr_code_base64)) {
    fail("O Mercado Pago não retornou o QR Code Pix. Tente novamente.", 502);
  }
  return {
    paymentId: String(payment.id),
    status: String(payment.status || "pending"),
    qrCode: transaction.qr_code || "",
    qrCodeBase64: transaction.qr_code_base64 || "",
    expiresAt: payment.date_of_expiration || expiresAt,
  };
}

async function createSellerOrder(db, uid, body) {
  const { user, profile } = await requireSeller(db, uid, { active: true });
  const admin = getAdmin();
  const eventId = safeText(body.eventId, 160, "Evento", { required: true });
  if (eventId.includes("/")) fail("Evento inválido.");
  const eventSnap = await db.collection("adminEvents").doc(eventId).get();
  if (!eventSnap.exists) fail("Evento não encontrado.", 404);
  const event = eventSnap.data() || {};
  if (String(event.status || "") !== "Aberto") {
    fail("Este evento não está disponível para vendas.");
  }
  const unitCents = safeEventPrice(event);
  const quantity = Number(body.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_SELLER_QUANTITY) {
    fail(`A quantidade deve ser entre 1 e ${MAX_SELLER_QUANTITY}.`);
  }
  const customerName = safeText(body.customerName, 120, "Nome do cliente", { required: true });
  const customerEmail = validEmail(body.customerEmail);
  const customerPhone = safeText(body.customerPhone, 40, "Telefone do cliente", { required: true });
  const bookingMode = body.fulfillment === "booking";
  if (!bookingMode && body.fulfillment !== "manual") fail("Escolha como a inscrição será concluída.");
  const commissionRate = Number(profile.commissionRate ?? 25);
  if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
    fail("O percentual de comissão desta conta é inválido.", 503);
  }
  const reference = orderDocId(uid, body.requestId);
  const orderRef = db.collection("seller_orders").doc(reference);
  const currentOrder = await orderRef.get();
  if (currentOrder.exists && currentOrder.data()?.sellerUid !== uid) fail("Esta venda não pertence a esta conta.", 403);

  const eventTitle = safeText(event.name || "Evento", 200, "Nome do evento", { required: true });
  const category = eventCategory(event, body.category);
  const teamNames = Array.isArray(body.teamNames)
    ? body.teamNames.map((name, index) => safeText(name, 100, `Nome da vaga ${index + 1}`, { required: true }))
    : [];
  const existingOrderData = currentOrder.exists ? currentOrder.data() : null;
  if (existingOrderData && (
    existingOrderData.fulfillment !== body.fulfillment
    || existingOrderData.eventId !== eventId
    || existingOrderData.category !== category
    || existingOrderData.customerName !== customerName
    || existingOrderData.customerEmail !== customerEmail
    || existingOrderData.customerPhone !== customerPhone
    || Number(existingOrderData.quantity) !== quantity
    || (bookingMode && JSON.stringify(existingOrderData.teamNames || []) !== JSON.stringify(teamNames))
  )) {
    fail("Esta referência já está vinculada a outra venda.", 409);
  }
  if (bookingMode && teamNames.length !== quantity) {
    fail("Informe um nome de jogador ou equipe para cada vaga.");
  }
  if (new Set(teamNames.map(name => name.toLocaleLowerCase("pt-BR"))).size !== teamNames.length) {
    fail("Use nomes diferentes para cada vaga.");
  }

  let date = null;
  let hour = null;
  let registrations = [];
  let checkout = null;
  if (bookingMode) {
    date = safeText(body.date, 10, "Data", { required: true });
    if (!validDate(date) || date < todayInSaoPaulo()) fail("Selecione uma data válida de hoje ou futura.");
    hour = normalizeHour(body.hour);
    const eventType = eventTypeForBooking(event, eventId);
    if (existingOrderData && (existingOrderData.date !== date || existingOrderData.hour !== hour)) {
      fail("Esta referência já está vinculada a outra data ou horário.", 409);
    }
    let availability = null;
    if (!existingOrderData) {
      availability = await checkAvailability(db, {
        date,
        eventType,
        adminEventId: eventId,
        selectedTimes: [hour],
        numberOfTeams: quantity,
        teamCandidates: [],
      });
      if (!availability.available) fail(availability.message || "Não há vagas suficientes nesse horário.");
      await orderRef.create({
        sellerUid: uid,
        sellerEmail: String(user.email || "").toLowerCase(),
        sellerName: user.displayName || user.email || "",
        eventId,
        eventName: eventTitle,
        category,
        fulfillment: "booking",
        customerName,
        customerEmail,
        customerPhone,
        teamNames,
        quantity,
        unitPriceCents: unitCents,
        amountCents: unitCents * quantity,
        commissionRate,
        paymentStatus: "creating",
        commissionStatus: "none",
        date,
        hour,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      registrations = await createPendingRegistrations(db, {
        reference, uid, eventId, event, date, hour, quantity, teamNames,
        customerName, customerEmail, customerPhone, availability,
        category,
      });
    } else {
      if (existingOrderData.fulfillment !== "booking"
          || existingOrderData.eventId !== eventId
          || existingOrderData.date !== date
          || existingOrderData.hour !== hour) {
        fail("Esta referência já está vinculada a outra venda.", 409);
      }
      const existingRegistrations = await db.collection("registrations")
        .where("external_reference", "==", reference).get();
      registrations = existingRegistrations.docs.map(document => document.ref);
      if (!registrations.length) {
        availability = await checkAvailability(db, {
          date,
          eventType,
          adminEventId: eventId,
          selectedTimes: [hour],
          numberOfTeams: quantity,
          teamCandidates: [],
        });
        if (!availability.available) fail(availability.message || "Não há vagas suficientes nesse horário.");
        registrations = await createPendingRegistrations(db, {
          reference, uid, eventId, event, date, hour, quantity, teamNames,
          customerName, customerEmail, customerPhone, category, availability,
        });
      }
    }

    const prepared = await preparePurchase(uid, { external_reference: reference }, "mercadopago");
    checkout = prepared.checkout;
    await orderRef.set({
      registrationIds: registrations.map(ref => ref.id),
      amountCents: checkout.amountCents,
      unitPriceCents: Math.round(checkout.amountCents / quantity),
      checkoutCreatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  } else if (!currentOrder.exists) {
    await orderRef.create({
      sellerUid: uid,
      sellerEmail: String(user.email || "").toLowerCase(),
      sellerName: user.displayName || user.email || "",
      eventId,
      eventName: eventTitle,
      category,
      fulfillment: "manual",
      enrollmentStatus: "pending",
      customerName,
      customerEmail,
      customerPhone,
      quantity,
      unitPriceCents: unitCents,
      amountCents: unitCents * quantity,
      commissionRate,
      paymentStatus: "creating",
      commissionStatus: "none",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }

  const orderSnapshot = await orderRef.get();
  const order = orderSnapshot.data();
  if (order.paymentStatus === "paid") {
    return {
      reference,
      amountCents: order.amountCents,
      quantity: order.quantity,
      eventName: order.eventName,
      paymentStatus: "paid",
    };
  }
  if (order.paymentId && order.qrCode) {
    return {
      reference,
      amountCents: order.amountCents,
      quantity: order.quantity,
      eventName: order.eventName,
      qrCode: order.qrCode,
      qrCodeBase64: order.qrCodeBase64 || "",
      expiresAt: isoDate(order.pixExpiresAt),
      paymentStatus: order.paymentStatus,
    };
  }
  const amountCents = Number(order.amountCents);
  if (!Number.isInteger(amountCents) || amountCents < 1) fail("O valor da venda não é válido.", 503);
  const pix = await createPixPayment({
    amountCents,
    reference,
    description: `${eventTitle} — ${customerName}`,
    payerEmail: customerEmail,
  });

  await db.runTransaction(async transaction => {
    const paymentOrder = await transaction.get(orderRef);
    if (!paymentOrder.exists) fail("A ordem da venda não foi encontrada.", 404);
    const current = paymentOrder.data() || {};
    if (current.paymentId && String(current.paymentId) !== pix.paymentId) {
      fail("A ordem já está vinculada a outra cobrança. Fale com a organização.", 409);
    }
    const preserveFinalStatus = ["paid", "refunded", "charged_back", ...FAILED_PAYMENT_STATUSES]
      .includes(current.paymentStatus);
    transaction.set(orderRef, {
      paymentId: pix.paymentId,
      paymentStatus: preserveFinalStatus ? current.paymentStatus : paymentState(pix.status),
      qrCode: pix.qrCode,
      qrCodeBase64: pix.qrCodeBase64,
      pixExpiresAt: pix.expiresAt,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  });
  if (checkout) {
    await db.collection("purchase_checkouts").doc(reference).set({
      sellerOrderId: reference,
      sellerUid: uid,
      pixPaymentId: pix.paymentId,
      pixStatus: pix.status,
      pixExpiresAt: pix.expiresAt,
    }, { merge: true });
  }
  const finalOrder = await orderRef.get();
  return {
    reference,
    amountCents,
    quantity: order.quantity,
    eventName: eventTitle,
    qrCode: pix.qrCode,
    qrCodeBase64: pix.qrCodeBase64,
    expiresAt: pix.expiresAt,
    paymentStatus: finalOrder.data()?.paymentStatus || paymentState(pix.status),
  };
}

async function sellerDashboard(db, uid) {
  await requireSeller(db, uid);
  const [profile, wallet, orders, commissions, withdrawals, ledger] = await Promise.all([
    db.collection("seller_profiles").doc(uid).get(),
    db.collection("seller_wallets").doc(uid).get(),
    db.collection("seller_orders").where("sellerUid", "==", uid).get(),
    db.collection("seller_commissions").where("sellerUid", "==", uid).get(),
    db.collection("seller_withdrawals").where("sellerUid", "==", uid).get(),
    db.collection("seller_ledger").where("sellerUid", "==", uid).get(),
  ]);
  return {
    profile: profile.exists ? serialize(profile.data()) : { active: false, commissionRate: 25 },
    wallet: wallet.exists ? serialize(wallet.data()) : {
      pendingCents: 0, availableCents: 0, processingCents: 0, paidCents: 0, refundDebtCents: 0,
    },
    orders: serializeSnapshotNewestFirst(orders),
    commissions: serializeSnapshotNewestFirst(commissions),
    withdrawals: serializeSnapshotNewestFirst(withdrawals),
    ledger: serializeSnapshotNewestFirst(ledger),
  };
}

async function adminDashboard(db, uid) {
  await requireSellerAdmin(db, uid);
  const [usersSnapshot, profilesSnapshot, ordersSnapshot, commissionsSnapshot, withdrawalsSnapshot, walletsSnapshot] = await Promise.all([
    db.collection("users").get(),
    db.collection("seller_profiles").get(),
    db.collection("seller_orders").orderBy("createdAt", "desc").get(),
    db.collection("seller_commissions").orderBy("createdAt", "desc").get(),
    db.collection("seller_withdrawals").orderBy("createdAt", "desc").get(),
    db.collection("seller_wallets").get(),
  ]);
  const profiles = new Map(profilesSnapshot.docs.map(doc => [doc.id, doc.data()]));
  const wallets = new Map(walletsSnapshot.docs.map(doc => [doc.id, doc.data()]));
  const sellers = usersSnapshot.docs
    .filter(doc => normalizeRole(doc.data()?.role) === "vendedor")
    .map(doc => ({
      uid: doc.id,
      name: doc.data()?.name || doc.data()?.displayName || doc.data()?.email || doc.id,
      email: doc.data()?.email || "",
      role: doc.data()?.role || "",
      profile: profiles.get(doc.id) || { active: false, commissionRate: 25 },
      wallet: wallets.get(doc.id) || {
        pendingCents: 0, availableCents: 0, processingCents: 0, paidCents: 0, refundDebtCents: 0,
      },
    }));
  return {
    sellers: serialize(sellers),
    orders: serializeSnapshot(ordersSnapshot).map(order => {
      const { qrCode, qrCodeBase64, ...adminOrder } = order;
      return adminOrder;
    }),
    commissions: serializeSnapshot(commissionsSnapshot),
    withdrawals: serializeSnapshot(withdrawalsSnapshot),
    wallets: serializeSnapshot(walletsSnapshot),
    ledger: serializeSnapshot(await db.collection("seller_ledger").orderBy("createdAt", "desc").get()),
  };
}

async function configureSeller(db, actorUid, body) {
  await requireSellerAdmin(db, actorUid);
  const sellerUid = safeText(body.sellerUid, 128, "Vendedor", { required: true });
  const userRef = db.collection("users").doc(sellerUid);
  const userSnap = await userRef.get();
  if (!userSnap.exists || normalizeRole(userSnap.data()?.role) !== "vendedor") {
    fail("O usuário precisa ter o cargo Vendedor.", 400);
  }
  const active = body.active === true;
  const rate = Number(body.commissionRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    fail("A comissão deve ficar entre 0% e 100%.");
  }
  const ref = db.collection("seller_profiles").doc(sellerUid);
  const previousSnapshot = await ref.get();
  const previous = previousSnapshot.exists ? previousSnapshot.data() : {};
  const admin = getAdmin();
  const now = admin.firestore.FieldValue.serverTimestamp();
  const auditRef = db.collection("seller_audit_logs").doc(`profile_${sellerUid}_${crypto.randomUUID()}`);
  const batch = db.batch();
  batch.set(ref, {
    uid: sellerUid,
    active,
    commissionRate: rate,
    pixKey: previous.pixKey || "",
    createdAt: previous.createdAt || now,
    updatedAt: now,
    updatedBy: actorUid,
  }, { merge: true });
  batch.create(auditRef, {
    action: "seller_profile_updated",
    sellerUid,
    actorUid,
    previous: { active: previous.active === true, commissionRate: Number(previous.commissionRate ?? 25) },
    next: { active, commissionRate: rate },
    createdAt: now,
  });
  await batch.commit();
  return { status: "updated" };
}

async function requestWithdrawal(db, uid, body) {
  const { profile } = await requireSeller(db, uid);
  const amountCents = toCents(body.amount);
  if (!Number.isInteger(amountCents) || amountCents <= 0) fail("Informe um valor de saque válido.");
  const pixKey = safeText(body.pixKey || profile.pixKey, 140, "Chave Pix", { required: true });
  const admin = getAdmin();
  const walletRef = db.collection("seller_wallets").doc(uid);
  const withdrawalRef = db.collection("seller_withdrawals").doc(`withdraw_${crypto.randomUUID()}`);
  const ledgerRef = db.collection("seller_ledger").doc(`withdrawal_requested_${withdrawalRef.id}`);
  await db.runTransaction(async transaction => {
    const [walletSnapshot, profileSnapshot] = await Promise.all([
      transaction.get(walletRef),
      transaction.get(db.collection("seller_profiles").doc(uid)),
    ]);
    const wallet = walletSnapshot.exists ? walletSnapshot.data() : {};
    const availableCents = Number(wallet.availableCents) || 0;
    if ((Number(wallet.refundDebtCents) || 0) > 0) {
      fail("Resolva primeiro os ajustes de estorno pendentes com a organização.", 409);
    }
    if (amountCents > availableCents) fail("O valor solicitado supera seu saldo disponível.", 409);
    const profileData = profileSnapshot.exists ? profileSnapshot.data() : {};
    transaction.set(walletRef, {
      pendingCents: Number(wallet.pendingCents) || 0,
      availableCents: availableCents - amountCents,
      processingCents: (Number(wallet.processingCents) || 0) + amountCents,
      paidCents: Number(wallet.paidCents) || 0,
      refundDebtCents: Number(wallet.refundDebtCents) || 0,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    transaction.set(withdrawalRef, {
      sellerUid: uid,
      sellerName: profileData.name || "",
      amountCents,
      pixKey,
      status: "requested",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    transaction.set(db.collection("seller_profiles").doc(uid), {
      pixKey,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    transaction.create(ledgerRef, {
      sellerUid: uid,
      type: "withdrawal_requested",
      description: "Valor reservado para solicitação de saque",
      debitCents: amountCents,
      creditCents: amountCents,
      reference: withdrawalRef.id,
      balanceAfterCents: walletBalanceCents({
        pendingCents: wallet.pendingCents,
        availableCents: availableCents - amountCents,
        processingCents: (Number(wallet.processingCents) || 0) + amountCents,
        refundDebtCents: wallet.refundDebtCents,
      }),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      actorUid: uid,
    });
    transaction.create(db.collection("seller_audit_logs").doc(`withdrawal_requested_${withdrawalRef.id}`), {
      action: "withdrawal_requested",
      sellerUid: uid,
      withdrawalId: withdrawalRef.id,
      amountCents,
      actorUid: uid,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  return { status: "requested", withdrawalId: withdrawalRef.id };
}

async function releaseCommission(db, actorUid, commissionId) {
  await requireSellerAdmin(db, actorUid);
  const ref = db.collection("seller_commissions").doc(safeText(commissionId, 200, "Comissão", { required: true }));
  const admin = getAdmin();
  const ledgerRef = db.collection("seller_ledger").doc(`commission_released_${ref.id}`);
  await db.runTransaction(async transaction => {
    const commissionSnapshot = await transaction.get(ref);
    if (!commissionSnapshot.exists) fail("Comissão não encontrada.", 404);
    const commission = commissionSnapshot.data();
    if (commission.status !== "pending") fail("Esta comissão já foi processada.", 409);
    const walletRef = db.collection("seller_wallets").doc(commission.sellerUid);
    const walletSnapshot = await transaction.get(walletRef);
    const wallet = walletSnapshot.exists ? walletSnapshot.data() : {};
    const amountCents = Number(commission.amountCents) || 0;
    const debtRepaymentCents = Math.min(Number(wallet.refundDebtCents) || 0, amountCents);
    const releasedCents = amountCents - debtRepaymentCents;
    transaction.update(ref, {
      status: "available",
      debtRepaidCents: debtRepaymentCents,
      releasedCents,
      releasedAt: admin.firestore.FieldValue.serverTimestamp(),
      releasedBy: actorUid,
    });
    transaction.set(walletRef, {
      pendingCents: Math.max(0, (Number(wallet.pendingCents) || 0) - amountCents),
      availableCents: (Number(wallet.availableCents) || 0) + releasedCents,
      processingCents: Number(wallet.processingCents) || 0,
      paidCents: Number(wallet.paidCents) || 0,
      refundDebtCents: (Number(wallet.refundDebtCents) || 0) - debtRepaymentCents,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    transaction.create(ledgerRef, {
      sellerUid: commission.sellerUid,
      type: "commission_released",
      description: debtRepaymentCents
        ? `Comissão liberada; R$ ${(debtRepaymentCents / 100).toFixed(2)} compensados em estornos`
        : "Comissão liberada para saque",
      debitCents: amountCents,
      creditCents: amountCents,
      reference: ref.id,
      balanceAfterCents: walletBalanceCents({
        pendingCents: (Number(wallet.pendingCents) || 0) - amountCents,
        availableCents: (Number(wallet.availableCents) || 0) + releasedCents,
        processingCents: wallet.processingCents,
        refundDebtCents: (Number(wallet.refundDebtCents) || 0) - debtRepaymentCents,
      }),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      actorUid,
    });
    const auditRef = db.collection("seller_audit_logs").doc(`release_${ref.id}`);
    transaction.create(auditRef, {
      action: "commission_released",
      sellerUid: commission.sellerUid,
      commissionId: ref.id,
      amountCents,
      debtRepaidCents: debtRepaymentCents,
      releasedCents,
      actorUid,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  return { status: "released" };
}

async function updateWithdrawal(db, actorUid, body) {
  await requireSellerAdmin(db, actorUid);
  const withdrawalId = safeText(body.withdrawalId, 200, "Saque", { required: true });
  const requestedStatus = String(body.status || "");
  const allowedStatuses = new Set(["in_review", "approved", "paid", "rejected", "cancelled"]);
  if (!allowedStatuses.has(requestedStatus)) fail("Status de saque inválido.");
  const transactionId = safeText(body.transactionId, 160, "Comprovante de transferência");
  if (requestedStatus === "paid" && !transactionId) {
    fail("Informe o identificador da transferência antes de marcar o saque como pago.");
  }
  const ref = db.collection("seller_withdrawals").doc(withdrawalId);
  const admin = getAdmin();
  await db.runTransaction(async transaction => {
    const withdrawalSnapshot = await transaction.get(ref);
    if (!withdrawalSnapshot.exists) fail("Solicitação de saque não encontrada.", 404);
    const withdrawal = withdrawalSnapshot.data();
    const previousStatus = withdrawal.status;
    if (requestedStatus === previousStatus) {
      if (requestedStatus === "paid" && transactionId !== withdrawal.transactionId) {
        fail("Este saque já foi pago com outro identificador de transferência.", 409);
      }
      return;
    }
    const allowedFrom = {
      in_review: ["requested", "in_review"],
      approved: ["requested", "in_review"],
      paid: ["approved"],
      rejected: ["requested", "in_review", "approved"],
      cancelled: ["requested", "in_review", "approved"],
    };
    if (!allowedFrom[requestedStatus]?.includes(previousStatus)) {
      fail("Esta mudança de status não é permitida.", 409);
    }
    const walletRef = db.collection("seller_wallets").doc(withdrawal.sellerUid);
    const walletSnapshot = await transaction.get(walletRef);
    const wallet = walletSnapshot.exists ? walletSnapshot.data() : {};
    const amountCents = Number(withdrawal.amountCents) || 0;
    const refundDebtCents = Number(wallet.refundDebtCents) || 0;
    if (requestedStatus === "paid" && refundDebtCents > 0) {
      fail("Resolva o ajuste de estorno antes de concluir este saque.", 409);
    }
    const patch = {
      status: requestedStatus,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedBy: actorUid,
    };
    if (requestedStatus === "paid") {
      transaction.set(walletRef, {
        pendingCents: Number(wallet.pendingCents) || 0,
        availableCents: Number(wallet.availableCents) || 0,
        processingCents: Math.max(0, (Number(wallet.processingCents) || 0) - amountCents),
        paidCents: (Number(wallet.paidCents) || 0) + amountCents,
        refundDebtCents: Number(wallet.refundDebtCents) || 0,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      patch.transactionId = transactionId;
      patch.paidAt = admin.firestore.FieldValue.serverTimestamp();
    }
    if (["rejected", "cancelled"].includes(requestedStatus)) {
      const debtRepaymentCents = Math.min(refundDebtCents, amountCents);
      transaction.set(walletRef, {
        pendingCents: Number(wallet.pendingCents) || 0,
        availableCents: (Number(wallet.availableCents) || 0) + amountCents - debtRepaymentCents,
        processingCents: Math.max(0, (Number(wallet.processingCents) || 0) - amountCents),
        paidCents: Number(wallet.paidCents) || 0,
        refundDebtCents: refundDebtCents - debtRepaymentCents,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      patch.resolutionNote = safeText(body.note, 500, "Observação");
      patch.debtRepaidCents = debtRepaymentCents;
    }
    transaction.update(ref, patch);
    const ledgerRef = db.collection("seller_ledger").doc(`withdrawal_${requestedStatus}_${withdrawalId}`);
    if (["paid", "rejected", "cancelled"].includes(requestedStatus)) {
      transaction.create(ledgerRef, {
        sellerUid: withdrawal.sellerUid,
        type: `withdrawal_${requestedStatus}`,
        description: requestedStatus === "paid"
          ? "Saque pago manualmente pelo administrador"
          : `Saque ${requestedStatus === "rejected" ? "rejeitado" : "cancelado"}; saldo conciliado`,
        debitCents: amountCents,
        creditCents: requestedStatus === "paid" ? 0 : amountCents,
        reference: withdrawalId,
        balanceAfterCents: walletBalanceCents({
          pendingCents: wallet.pendingCents,
          availableCents: ["rejected", "cancelled"].includes(requestedStatus)
            ? (Number(wallet.availableCents) || 0) + amountCents - Math.min(refundDebtCents, amountCents)
            : wallet.availableCents,
          processingCents: ["paid", "rejected", "cancelled"].includes(requestedStatus)
            ? Math.max(0, (Number(wallet.processingCents) || 0) - amountCents)
            : wallet.processingCents,
          refundDebtCents: ["rejected", "cancelled"].includes(requestedStatus)
            ? refundDebtCents - Math.min(refundDebtCents, amountCents)
            : refundDebtCents,
        }),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        actorUid,
        ...(requestedStatus === "paid" ? { transactionId } : {}),
      });
    }
    const auditRef = db.collection("seller_audit_logs").doc(`withdrawal_${requestedStatus}_${withdrawalId}`);
    transaction.create(auditRef, {
      action: `withdrawal_${requestedStatus}`,
      sellerUid: withdrawal.sellerUid,
      withdrawalId,
      amountCents,
      previousStatus,
      nextStatus: requestedStatus,
      actorUid,
      ...(requestedStatus === "paid" ? { transactionId } : {}),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  return { status: requestedStatus };
}

async function completeManualEnrollment(db, actorUid, orderId) {
  await requireSellerAdmin(db, actorUid);
  const reference = safeText(orderId, 200, "Venda", { required: true });
  const orderRef = db.collection("seller_orders").doc(reference);
  const admin = getAdmin();
  await db.runTransaction(async transaction => {
    const orderSnapshot = await transaction.get(orderRef);
    if (!orderSnapshot.exists) fail("Venda não encontrada.", 404);
    const order = orderSnapshot.data();
    if (order.fulfillment !== "manual") fail("Esta venda já usa inscrição automática.", 409);
    if (order.paymentStatus !== "paid") fail("A inscrição só pode ser concluída após o pagamento.", 409);
    if (order.enrollmentStatus === "completed") return;
    transaction.update(orderRef, {
      enrollmentStatus: "completed",
      enrollmentCompletedAt: admin.firestore.FieldValue.serverTimestamp(),
      enrollmentCompletedBy: actorUid,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    transaction.create(db.collection("seller_audit_logs").doc(`manual_enrollment_${reference}`), {
      action: "manual_enrollment_completed",
      sellerUid: order.sellerUid,
      orderId: reference,
      eventId: order.eventId,
      actorUid,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  return { status: "completed" };
}

async function settleSellerPayment(db, payment) {
  const reference = String(payment?.external_reference || "");
  if (!/^seller_[A-Za-z0-9_-]{12,120}$/.test(reference)) return { status: "not_seller_order" };
  const orderRef = db.collection("seller_orders").doc(reference);
  const existingOrder = await orderRef.get();
  if (!existingOrder.exists) return { status: "not_seller_order" };
  const order = existingOrder.data() || {};
  const paymentId = String(payment?.id || "");
  if (!paymentId || String(payment.external_reference) !== reference) {
    return { status: "needs_review", reason: "payment_reference_mismatch" };
  }
  if (order.paymentId && String(order.paymentId) !== paymentId) {
    return { status: "needs_review", reason: "payment_id_mismatch" };
  }
  const status = String(payment.status || "");
  const expectedCents = Number(order.amountCents);
  const amountCents = toCents(payment.transaction_amount);
  if (!Number.isInteger(expectedCents) || amountCents !== expectedCents) {
    return { status: "needs_review", reason: "amount_mismatch" };
  }
  const admin = getAdmin();
  const commissionRef = db.collection("seller_commissions").doc(reference);
  const walletRef = db.collection("seller_wallets").doc(order.sellerUid);
  const saleLedgerRef = db.collection("seller_ledger").doc(`commission_${reference}`);

  return db.runTransaction(async transaction => {
    const [orderSnapshot, commissionSnapshot, walletSnapshot] = await Promise.all([
      transaction.get(orderRef),
      transaction.get(commissionRef),
      transaction.get(walletRef),
    ]);
    if (!orderSnapshot.exists) return { status: "not_seller_order" };
    const freshOrder = orderSnapshot.data();
    const commission = commissionSnapshot.exists ? commissionSnapshot.data() : null;
    const wallet = walletSnapshot.exists ? walletSnapshot.data() : {};
    if (ACTIVE_PAYMENT_STATUSES.has(status)) {
      if (commission) {
        const refundedCents = Math.max(0, Math.min(expectedCents, toCents(payment.transaction_amount_refunded) || 0));
        const previousRefundedCents = Number(freshOrder.refundedCents) || 0;
        if (refundedCents <= previousRefundedCents) return { status: "already_paid" };
        transaction.create(db.collection("seller_audit_logs").doc(`payment_partial_refund_${reference}_${refundedCents}`), {
          action: "payment_partial_refund",
          sellerUid: freshOrder.sellerUid,
          orderId: reference,
          paymentId,
          refundedCents,
          actorUid: "mercado_pago",
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        const nextBaseCents = expectedCents - refundedCents;
        const oldCommissionCents = Number(commission.amountCents) || 0;
        const nextCommissionCents = calculateCommissionCents(nextBaseCents, Number(freshOrder.commissionRate ?? 25));
        const adjustmentCents = Math.max(0, oldCommissionCents - nextCommissionCents);
        if (adjustmentCents > 0) {
          let pendingCents = Number(wallet.pendingCents) || 0;
          let availableCents = Number(wallet.availableCents) || 0;
          let refundDebtCents = Number(wallet.refundDebtCents) || 0;
          if (commission.status === "pending") {
            pendingCents = Math.max(0, pendingCents - adjustmentCents);
          } else {
            const recovered = Math.min(availableCents, adjustmentCents);
            availableCents -= recovered;
            refundDebtCents += adjustmentCents - recovered;
          }
          transaction.set(walletRef, {
            pendingCents,
            availableCents,
            processingCents: Number(wallet.processingCents) || 0,
            paidCents: Number(wallet.paidCents) || 0,
            refundDebtCents,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          }, { merge: true });
          transaction.update(commissionRef, {
            baseAmountCents: nextBaseCents,
            amountCents: nextCommissionCents,
            status: nextCommissionCents === 0 ? "reversed" : commission.status,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
          transaction.create(db.collection("seller_ledger").doc(`refund_${reference}_${refundedCents}`), {
            sellerUid: freshOrder.sellerUid,
            type: "refund_adjustment",
            description: "Ajuste de comissão por reembolso parcial",
            debitCents: adjustmentCents,
            creditCents: 0,
            balanceAfterCents: walletBalanceCents({
              pendingCents,
              availableCents,
              processingCents: wallet.processingCents,
              refundDebtCents,
            }),
            reference,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            actorUid: "mercado_pago",
          });
          transaction.create(db.collection("seller_audit_logs").doc(`refund_${reference}_${refundedCents}`), {
            action: "commission_refunded",
            sellerUid: freshOrder.sellerUid,
            orderId: reference,
            adjustmentCents,
            refundedCents,
            actorUid: "mercado_pago",
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }
        transaction.set(orderRef, {
          paymentId,
          paymentStatus: refundedCents >= expectedCents ? "refunded" : "paid",
          refundedCents,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        return { status: adjustmentCents > 0 ? "adjusted" : "refund_recorded", adjustmentCents };
      }
      const refundedCents = Math.max(0, Math.min(expectedCents, toCents(payment.transaction_amount_refunded) || 0));
      const effectiveCents = expectedCents - refundedCents;
      const rate = Number(freshOrder.commissionRate ?? 25);
      const commissionCents = calculateCommissionCents(effectiveCents, rate);
      const firstApproval = !["paid", "refunded", "charged_back"].includes(freshOrder.paymentStatus);
      transaction.set(orderRef, {
        paymentId,
        paymentStatus: refundedCents >= expectedCents ? "refunded" : "paid",
        paidAt: admin.firestore.FieldValue.serverTimestamp(),
        refundedCents,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      if (firstApproval) {
        transaction.create(db.collection("seller_audit_logs").doc(`payment_approved_${reference}`), {
          action: "payment_approved",
          sellerUid: freshOrder.sellerUid,
          orderId: reference,
          paymentId,
          amountCents: effectiveCents,
          actorUid: "mercado_pago",
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
      if (commissionCents > 0) {
        transaction.create(commissionRef, {
          sellerUid: freshOrder.sellerUid,
          orderId: reference,
          eventId: freshOrder.eventId,
          eventName: freshOrder.eventName,
          customerName: freshOrder.customerName,
          customerEmail: freshOrder.customerEmail,
          baseAmountCents: effectiveCents,
          rate,
          amountCents: commissionCents,
          status: refundedCents >= expectedCents ? "reversed" : "pending",
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        if (refundedCents < expectedCents) {
          transaction.set(walletRef, {
            pendingCents: (Number(wallet.pendingCents) || 0) + commissionCents,
            availableCents: Number(wallet.availableCents) || 0,
            processingCents: Number(wallet.processingCents) || 0,
            paidCents: Number(wallet.paidCents) || 0,
            refundDebtCents: Number(wallet.refundDebtCents) || 0,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          }, { merge: true });
          transaction.create(saleLedgerRef, {
            sellerUid: freshOrder.sellerUid,
            type: "commission_pending",
            description: `Comissão pendente — ${freshOrder.eventName}`,
            debitCents: 0,
            creditCents: commissionCents,
            balanceAfterCents: walletBalanceCents({
              pendingCents: (Number(wallet.pendingCents) || 0) + commissionCents,
              availableCents: wallet.availableCents,
              processingCents: wallet.processingCents,
              refundDebtCents: wallet.refundDebtCents,
            }),
            reference,
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            actorUid: "mercado_pago",
          });
          transaction.create(db.collection("seller_audit_logs").doc(`commission_${reference}`), {
            action: "commission_generated",
            sellerUid: freshOrder.sellerUid,
            orderId: reference,
            amountCents: commissionCents,
            rate,
            actorUid: "mercado_pago",
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }
      }
      return { status: "paid", commissionCents };
    }

    if (REVERSED_PAYMENT_STATUSES.has(status)) {
      const reportedRefund = toCents(payment.transaction_amount_refunded);
      const refundedCents = Math.max(0, Math.min(expectedCents,
        reportedRefund != null && reportedRefund > 0 ? reportedRefund : expectedCents));
      const alreadyRefundedCents = Number(freshOrder.refundedCents) || 0;
      const refundDeltaCents = Math.max(0, refundedCents - alreadyRefundedCents);
      transaction.set(orderRef, {
        paymentId,
        paymentStatus: paymentState(status),
        refundedCents: Math.max(alreadyRefundedCents, refundedCents),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      if (refundDeltaCents <= 0) return { status: "reversed_without_commission" };
      transaction.create(db.collection("seller_audit_logs").doc(`payment_${status}_${reference}_${refundedCents}`), {
        action: `payment_${status}`,
        sellerUid: freshOrder.sellerUid,
        orderId: reference,
        paymentId,
        refundedCents,
        actorUid: "mercado_pago",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      if (!commission) return { status: "reversed_without_commission" };
      const oldCommissionCents = Number(commission.amountCents) || 0;
      const nextBaseCents = Math.max(0, expectedCents - refundedCents);
      const nextCommissionCents = calculateCommissionCents(nextBaseCents, Number(freshOrder.commissionRate ?? 25));
      const adjustmentCents = Math.max(0, oldCommissionCents - nextCommissionCents);
      if (adjustmentCents <= 0) return { status: "already_adjusted" };
      let pendingCents = Number(wallet.pendingCents) || 0;
      let availableCents = Number(wallet.availableCents) || 0;
      let refundDebtCents = Number(wallet.refundDebtCents) || 0;
      if (commission.status === "pending") {
        pendingCents = Math.max(0, pendingCents - adjustmentCents);
      } else {
        const recovered = Math.min(availableCents, adjustmentCents);
        availableCents -= recovered;
        refundDebtCents += adjustmentCents - recovered;
      }
      transaction.set(walletRef, {
        pendingCents,
        availableCents,
        processingCents: Number(wallet.processingCents) || 0,
        paidCents: Number(wallet.paidCents) || 0,
        refundDebtCents,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      transaction.update(commissionRef, {
        baseAmountCents: nextBaseCents,
        amountCents: nextCommissionCents,
        status: nextCommissionCents === 0 ? "reversed" : commission.status,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      const adjustmentRef = db.collection("seller_ledger").doc(`refund_${reference}_${refundedCents}`);
      transaction.create(adjustmentRef, {
        sellerUid: freshOrder.sellerUid,
        type: status === "charged_back" ? "chargeback_adjustment" : "refund_adjustment",
        description: "Ajuste de comissão por estorno ou reembolso",
        debitCents: adjustmentCents,
        creditCents: 0,
        balanceAfterCents: walletBalanceCents({
          pendingCents,
          availableCents,
          processingCents: wallet.processingCents,
          refundDebtCents,
        }),
        reference,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        actorUid: "mercado_pago",
      });
      const auditRef = db.collection("seller_audit_logs").doc(`refund_${reference}_${refundedCents}`);
      transaction.create(auditRef, {
        action: "commission_refunded",
        sellerUid: freshOrder.sellerUid,
        orderId: reference,
        adjustmentCents,
        refundedCents,
        actorUid: "mercado_pago",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return { status: "adjusted", adjustmentCents };
    }

    if (FAILED_PAYMENT_STATUSES.has(status) && freshOrder.paymentStatus !== "paid") {
      if (freshOrder.paymentStatus === paymentState(status)) return { status: paymentState(status) };
      transaction.set(orderRef, {
        paymentId,
        paymentStatus: paymentState(status),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      transaction.create(db.collection("seller_audit_logs").doc(`payment_${status}_${reference}`), {
        action: `payment_${status}`,
        sellerUid: freshOrder.sellerUid,
        orderId: reference,
        paymentId,
        amountCents: expectedCents,
        actorUid: "mercado_pago",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return { status: paymentState(status) };
    }
    return { status: "ignored" };
  });
}

async function sellerCentralAction(db, uid, body) {
  const action = String(body.action || "");
  switch (action) {
    case "seller-dashboard":
      return sellerDashboard(db, uid);
    case "create-order":
      return createSellerOrder(db, uid, body);
    case "request-withdrawal":
      return requestWithdrawal(db, uid, body);
    case "admin-dashboard":
      return adminDashboard(db, uid);
    case "admin-configure-seller":
      return configureSeller(db, uid, body);
    case "admin-release-commission":
      return releaseCommission(db, uid, body.commissionId);
    case "admin-update-withdrawal":
      return updateWithdrawal(db, uid, body);
    case "admin-complete-manual-enrollment":
      return completeManualEnrollment(db, uid, body.orderId);
    default:
      fail("Ação da Central de Vendedores inválida.", 400);
  }
}

async function handler(event) {
  if (event.httpMethod === "OPTIONS") return jsonResponse(200, {});
  if (event.httpMethod !== "POST") return jsonResponse(405, { error: "Método não permitido." });
  try {
    const user = await verifyFirebaseUser(event);
    const body = parseJsonBody(event);
    const result = await sellerCentralAction(getAdmin().firestore(), user.uid, body);
    return jsonResponse(200, serialize(result));
  } catch (error) {
    const status = Number(error.statusCode) || 503;
    if (status >= 500) console.error("[Seller Central] Request failed", error.code || error.name || "server_error");
    return jsonResponse(status, {
      error: status >= 500 ? "A Central de Vendedores está temporariamente indisponível." : error.message,
    });
  }
}

module.exports = {
  calculateCommissionCents,
  handler,
  normalizeRole,
  safeEventPrice,
  settleSellerPayment,
  sellerCentralAction,
  toCents,
};
