const { getAdmin } = require("./firebase-admin");
const { toCents, validateApprovedPayment } = require("./token-purchase");
const { findAffiliateRef } = require("./credit-token-order");
const { consumeAssociationLots } = require("./association-purchases");
const { syncPaidPurchaseRegistrationLogos } = require("./ranking-logo-sync");
const {
  LINK_COLLECTION: RANKING_TEAM_LINK_COLLECTION,
  RANKING_COLLECTION,
  accountRankingTeamId,
  isGeneralRankingEvent,
  normalizeTeamName: normalizeRankingTeamName,
  teamDocumentId: rankingTeamDocumentId,
} = require("./ranking-team-identity");
const {
  SPEC_HOLD_MS,
  SPEC_LOCK_COLLECTION,
  getAvailableModoLigaSpecLetters,
  isModoLigaType,
  normalizeSpecAvatar,
  normalizeSpecHour,
  normalizeSpecLetter,
  normalizeSpecSelection,
  objectPathFromUrl,
  prepareModoLigaSpecClaims,
  registrationTeamKeyForSpec,
  specLockId,
  specPathForSelection,
} = require("./modo-liga-spec");
const { isDeepStrictEqual } = require("node:util");
const CAMP_SEASON_7_START_DATE = "2027-01-04";
const CAMP_SEASON_8_START_DATE = "2027-01-25";

function fail(message, statusCode = 409) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

function validReference(value) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,160}$/.test(value)) {
    fail("Referência de compra inválida.", 400);
  }
  return value;
}

function specClaimsForCheckout(checkout) {
  return Array.isArray(checkout?.modoLigaSpecClaims) ? checkout.modoLigaSpecClaims : [];
}

function getSpecLockRef(db, claim) {
  return db.collection(SPEC_LOCK_COLLECTION).doc(specLockId(
    claim.hour,
    claim.selection || claim.letter,
    claim.date,
  ));
}

async function syncPendingModoLigaSpecHoldExpiry(db, checkout, expiresAt) {
  const expiryMs = timestampMillis(expiresAt);
  const claims = specClaimsForCheckout(checkout);
  if (!expiryMs || !claims.length) return;

  const lockRefs = [...new Map(claims.map(claim => {
    const ref = getSpecLockRef(db, claim);
    return [ref.path, ref];
  })).values()];

  await db.runTransaction(async transaction => {
    const snapshots = await Promise.all(lockRefs.map(ref => transaction.get(ref)));
    snapshots.forEach((snapshot, index) => {
      if (!snapshot.exists) return;
      const data = snapshot.data() || {};
      if (data.status !== "pending" || data.externalReference !== checkout.externalReference) return;
      transaction.update(lockRefs[index], { expiresAt: new Date(expiryMs) });
    });
  });
}

function timestampMillis(value) {
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (value instanceof Date) return value.getTime();
  const parsed = new Date(value || 0).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeEventType(value) {
  if (typeof value !== "string") fail("Evento inválido.", 400);
  const normalized = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .trim().toLowerCase().replace(/[\s_]+/g, "-");
  const aliases = { camp: "camp-freitas", "treino-modo-liga": "modo-liga", semanal: "semanal-freitas" };
  return validReference(aliases[normalized] || normalized);
}

function associationProgramForEventType(value) {
  const type = normalizeEventType(String(value || ""));
  if (["modo-liga", "liga", "acesso"].includes(type)) return "modo-liga";
  if (["xtreino-tokens", "treino-freitas"].includes(type)) return "treino-freitas";
  return null;
}

function associationProgramForEvent(eventType, eventId, eventName, urlSlug) {
  const identifiers = [eventId, eventName, urlSlug].map(value =>
    String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(),
  );
  if (identifiers.some(value =>
    /diario[\s_-]*solo/.test(value)
    || /intensivo/.test(value)
    || /\b(fwc|fxw|fwx)\b/.test(value)
    || value.includes("freitas world champions")
  )) return null;
  return associationProgramForEventType(eventType);
}

function isCampSeason7(value) {
  const normalized = String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return normalized.includes("camp") && /\bseason\s*7\b/.test(normalized);
}

function isCampSeason8(value) {
  const normalized = String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return normalized.includes("camp") && (/\bseason\s*8\b/.test(normalized) || normalized.includes("camp-s8"));
}

function validIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) === value;
}

function siteBaseUrl() {
  return String(process.env.PUBLIC_SITE_URL || process.env.URL || "https://orgfreitas.com.br")
    .replace(/\/+$/, "");
}

function safeBackUrl(value) {
  const base = new URL(siteBaseUrl());
  try {
    const url = new URL(value);
    if (url.origin === base.origin && url.protocol === "https:") return url.toString();
  } catch (_) {}
  return `${base.origin}/client.html`;
}

// Prices come from the administrator's catalog, never from a browser total.
async function productPrice(db, order) {
  const id = validReference(order.productId);
  const snap = await db.collection("products").doc(id).get();
  if (!snap.exists) fail("Produto não encontrado no catálogo.", 404);
  const product = snap.data();
  if (product.isActive === false || product.active === false) fail("Produto indisponível.");
  const options = order.productOptions || {};
  let price = Number(product.price);
  const category = String(product.category || "").trim().toLowerCase();
  const isAerialProduct = id === "imagens" || ["aereas", "imagem", "imagens"].includes(category);
  if (isAerialProduct) {
    const quantity = Number(options.quantity || options.maps?.length || 1);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 5) {
      fail("Quantidade de mapas inválida.", 400);
    }
    const priceOptions = Array.isArray(product.priceOptions)
      ? product.priceOptions
        .map(option => ({
          label: String(option?.label || ""),
          price: Number(option?.price),
        }))
        .filter(option => Number.isFinite(option.price) && option.price >= 0)
      : [];
    const planQuantity = label => {
      const text = String(label || "");
      const match = text.match(/^\s*(\d+)\b/) || text.match(/\b(\d+)\s*mapas?\b/i);
      const parsed = match ? Number(match[1]) : 0;
      return Number.isInteger(parsed) && parsed >= 1 && parsed <= 5 ? parsed : null;
    };
    const matchingPlan = priceOptions.find(option => planQuantity(option.label) === quantity);
    if (matchingPlan) {
      price = matchingPlan.price;
    } else if (priceOptions.length) {
      price = priceOptions[0].price * quantity;
    } else if (Number.isFinite(price) && price >= 0) {
      price *= quantity;
    } else if (id === "imagens") {
      const legacyPrices = { 1: 2, 2: 4, 3: 5, 4: 6, 5: 7 };
      price = legacyPrices[quantity];
    } else {
      fail("Produto aéreo sem preço válido no catálogo.");
    }
  }
  const cents = toCents(price);
  if (cents == null || cents <= 0) fail("Produto sem preço válido.");
  const key = options.platform === "android" ? options.brand : options.platform;
  return {
    cents,
    productId: id,
    title: product.name || id,
    downloadLink: product.downloadLinks?.[key] || product.downloadLinks?.[options.platform] || product.downloadLink || "",
    productCategory: product.category || "",
  };
}

async function eventPrice(db, registration, forcePay = false, reads = new Map()) {
  const type = normalizeEventType(registration.eventType);
  const hourMatch = String(registration.hour || registration.schedule || "").match(/(\d{1,2})(?:h|:|$)/);
  const hour = hourMatch ? Number(hourMatch[1]) : null;
  const date = registration.date || registration.eventDate;
  if (!validIsoDate(date) || hour == null || hour > 23) {
    fail("Data ou horário do evento inválido.", 400);
  }
  // Share only reads from this purchase, never a cross-request/stale price cache.
  const readOnce = (key, read) => {
    if (!reads.has(key)) reads.set(key, read());
    return reads.get(key);
  };
  const adminEventId = registration.adminEventId ? validReference(registration.adminEventId) : null;
  const [snap, overrides] = await Promise.all([
    readOnce(adminEventId ? `event:${type}:${adminEventId}` : `event:${type}`, async () => {
      if (adminEventId) {
        const exactEvent = await db.collection("adminEvents").doc(adminEventId).get();
        if (!exactEvent.exists) fail("Evento não encontrado no catálogo.", 404);
        return exactEvent;
      }
      const direct = await db.collection("adminEvents").doc(type).get();
      if (direct.exists) return direct;
      const found = await db.collection("adminEvents").where("eventType", "==", type).limit(1).get();
      return found.empty ? null : found.docs[0];
    }),
    readOnce(`overrides:${date}`, () => db.collection("schedule_overrides").where("date", "==", date).get()),
  ]);
  const config = snap?.exists ? snap.data() : null;
  if (adminEventId && config?.eventType && normalizeEventType(config.eventType) !== type) {
    fail("O evento selecionado não corresponde a esta reserva.", 400);
  }
  const isSeason7 = isCampSeason7(config?.name || registration.title);
  if (isSeason7 && date < CAMP_SEASON_7_START_DATE) {
    fail("As inscrições para o Camp Season 7 começam em 04/01/2027.", 400);
  }
  const isSeason8 = [config?.name, config?.urlSlug, registration.title].some(isCampSeason8);
  if (isSeason8 && date < CAMP_SEASON_8_START_DATE) {
    fail("As reservas para o Camp Season 8 começam em 25/01/2027.", 400);
  }
  if (registration.eventLinkDateScoped === true && (!adminEventId || (!isSeason7 && !isSeason8))) {
    fail("Não foi possível validar os links por data deste evento.", 400);
  }
  const defaults = { "modo-liga": 3, "camp-freitas": 8, "camp-final": 100, "semanal-freitas": 3.5, "xtreino-tokens": 1 };
  if (!config && !(type in defaults)) fail("Evento não encontrado.", 404);
  if (config?.status && !["Aberto", "Em breve"].includes(config.status)) fail("Evento indisponível.");
  const lockTypeKey = value => String(value || "").trim().toLowerCase();
  const legacySoloLockType = config?.urlSlug === "solo" && !config?.eventType
    ? config?.name
    : "";
  const overrideTypes = new Set([
    registration.eventType,
    type,
    config?.eventType,
    legacySoloLockType,
    // Treino Gratuito: o painel grava a trava pelo nome do evento.
    adminEventId === "VZ12DUp0bGGrr9VX9Lsp" ? config?.name : "",
  ].filter(Boolean).map(lockTypeKey));
  const override = overrides.docs.map(d => d.data()).find(o => {
    const overrideType = o.eventType || o.event_type || "";
    return (!overrideType || overrideTypes.has(lockTypeKey(overrideType)))
      && Number.parseInt(o.hour || o.hh, 10) === hour;
  });
  if (override?.locked === true && !override?.freeUntil) fail("Horário indisponível.");
  const freeUntil = override?.freeUntil?.toMillis?.() || new Date(override?.freeUntil || 0).getTime();
  const free = !forcePay && (freeUntil > Date.now() || override?.free === true || override?.isFree === true);
  let price = config ? (config.entrada === "GRÁTIS" ? 0 : Number(config.preco || 0)) : defaults[type];
  if (!free && price > 0) {
    if (type === "semanal-freitas" && hour === 22) price = 7;
    if (type === "camp-final") price = 100;
    const promos = {
      "2024-11-17": { price: 25, hours: [21, 22] },
      "2025-11-17": { price: 25, hours: [21, 22] },
      "2025-11-13": { price: 20, hours: [21, 22, 23] },
      "2025-11-14": { price: 20, hours: [20] },
    };
    if (type === "camp-freitas" && promos[date]?.hours.includes(hour)) price = promos[date].price;
    if (type === "camp-freitas" && ["2024-11-22", "2024-11-23", "2025-11-22", "2025-11-23"].includes(date) && hour === 17) price = 60;
  }
  const cents = toCents(free ? 0 : price);
  if (cents == null) fail("Evento sem preço válido.");
  return {
    cents,
    title: config?.name || registration.title || type,
    eventType: config?.eventType || type,
    adminEventId: adminEventId || type,
    eventName: config?.name || registration.title || type,
    urlSlug: config?.urlSlug || "",
  };
}

async function discountedPrice(db, originalCents, code, kind) {
  if (!code) return { amountCents: originalCents };
  if (typeof code !== "string" || code.length > 80) fail("Cupom inválido.", 400);
  const found = await db.collection("coupons").where("code", "==", code.trim().toUpperCase()).limit(1).get();
  if (found.empty) fail("Cupom não encontrado.");
  const coupon = found.docs[0].data();
  const expiry = coupon.expirationDate?.toDate?.() || (coupon.expirationDate ? new Date(coupon.expirationDate) : null);
  if (coupon.isActive !== true || (expiry && !(expiry.getTime() > Date.now()))) fail("Cupom inativo ou expirado.");
  if (!["both", kind === "event" ? "events" : "store"].includes(coupon.usageType || "both")) fail("Cupom não válido para esta compra.");
  const value = Number(coupon.discountValue);
  if (!Number.isFinite(value) || value <= 0 || (coupon.discountType === "percentage" && value > 100)) fail("Desconto inválido.");
  const discount = coupon.discountType === "percentage" ? Math.round(originalCents * value / 100)
    : coupon.discountType === "fixed" ? toCents(value) : null;
  if (discount == null) fail("Desconto inválido.");
  return {
    amountCents: Math.max(0, originalCents - discount),
    couponId: found.docs[0].id,
    couponCode: coupon.code,
  };
}

function eventProviderDescription(eventTitle, sources) {
  const bookedSlots = sources.map(source => {
    const registration = source.data();
    const rawHour = String(registration.hour ?? registration.schedule ?? "");
    const hourMatch = rawHour.match(/(\d{1,2})(?:h|:|$)/i);
    if (!hourMatch) return null;
    const hour = Number(hourMatch[1]);
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;

    const date = registration.date || registration.eventDate;
    const dateLabel = validIsoDate(date) ? `${date.slice(8, 10)}/${date.slice(5, 7)}` : null;
    return [dateLabel, `${String(hour).padStart(2, "0")}h`].filter(Boolean).join(" ");
  });
  const uniqueSlots = [...new Set(bookedSlots.filter(Boolean))];
  return (uniqueSlots.length ? `${eventTitle} — ${uniqueSlots.join(", ")}` : eventTitle).slice(0, 250);
}

// Resolve trusted pricing without writing a checkout yet.
async function buildPurchase(uid, body, method) {
  const reference = validReference(body.external_reference);
  const admin = getAdmin();
  const db = admin.firestore();
  const checkoutRef = db.collection("purchase_checkouts").doc(reference);
  const existing = await checkoutRef.get();
  if (existing.exists) {
    const checkout = existing.data();
    if (checkout.userId !== uid) fail("Esta compra não pertence à sua conta.", 403);
    if (checkout.method !== method) fail("Esta compra já usa outra forma de pagamento.");
    if (body.unit_price != null && toCents(body.unit_price) !== checkout.amountCents) {
      fail("O preço exibido não corresponde a este pedido. Confira a compra antes de continuar.");
    }
    return { db, checkoutRef, checkout, existing: true };
  }
  let sources, kind, product;
  if (reference.startsWith("digital_")) {
    const doc = await db.collection("orders").doc(reference.slice(8)).get();
    if (!doc.exists) fail("Pedido não encontrado. Nenhuma cobrança foi iniciada.", 404);
    sources = [doc];
    kind = "product";
    product = await productPrice(db, doc.data());
  } else {
    const found = await db.collection("registrations").where("external_reference", "==", reference).limit(101).get();
    if (found.empty || found.size > 100) fail("Reservas não encontradas ou quantidade inválida.", 404);
    sources = found.docs;
    kind = "event";
  }
  for (const source of sources) {
    if (source.data().userId !== uid) fail("Esta compra não pertence à sua conta.", 403);
    if (source.data().status !== "pending") fail("Esta compra não está pendente.");
    if (source.data().type === "tokens_purchase") fail("Use o checkout de compra de tokens.");
  }
  const logoMissingSpecChoice = kind === "event" && sources.some(source => {
    const registration = source.data() || {};
    return registration.modoLigaSpecLogoUploaded === true
      && isModoLigaType(registration.eventType)
      && !registration.modoLigaSpecLetter
      && !registration.modoLigaSpecAvatar;
  });
  if (logoMissingSpecChoice) {
    fail("Ao enviar uma logo no Modo Liga, selecione uma letra ou um avatar antes de continuar.", 400);
  }
  const reads = new Map();
  const prices = kind === "product" ? [product] : await Promise.all(sources.map(s => eventPrice(db, s.data(), body.forcePay === true, reads)));
  const originalCents = prices.reduce((sum, p) => sum + p.cents, 0);
  const discount = method === "association_credits"
    ? { amountCents: originalCents, discountCents: 0, coupon: null }
    : await discountedPrice(db, originalCents, body.couponCode || body.coupon_info?.code || sources[0].data().couponCode, kind);
  if (method === "mercadopago" && discount.amountCents <= 0) fail("Para uma reserva gratuita, use a confirmação sem cobrança.");
  if (body.unit_price != null && toCents(body.unit_price) !== discount.amountCents) {
    fail("O preço mudou. Reabra o produto ou evento antes de pagar.");
  }
  const affiliateCodes = [...new Set(sources
    .map(source => source.data().affiliateCode)
    .filter(code => typeof code === "string" && code.trim())
    .map(code => code.trim()))];
  const affiliateRef = affiliateCodes.length === 1
    ? await findAffiliateRef(db, affiliateCodes[0])
    : null;
  const firstSource = sources[0].data();
  const associationProgram = method === "association_credits"
    ? associationProgramForEvent(
      prices[0]?.eventType || firstSource.eventType || firstSource.event_type,
      prices[0]?.adminEventId || firstSource.adminEventId,
      prices[0]?.eventName || firstSource.title,
      prices[0]?.urlSlug,
    )
    : null;
  if (method === "association_credits") {
    if (kind !== "event" || !associationProgram) {
      fail("Vagas de associado só podem ser usadas no Treino Freitas ou no Modo Liga.");
    }
    if (sources.some((source, index) => {
      const data = source.data();
      const price = prices[index] || {};
      return associationProgramForEvent(
        price.eventType || data.eventType || data.event_type,
        price.adminEventId || data.adminEventId,
        price.eventName || data.title,
        price.urlSlug,
      ) !== associationProgram;
    })) {
      fail("Uma compra só pode usar vagas de um programa de associado por vez.");
    }
  }
  const modoLigaSpecClaims = kind === "event" && sources.some(source =>
    Boolean(source.data()?.modoLigaSpecLetter || source.data()?.modoLigaSpecAvatar),
  )
    ? await prepareModoLigaSpecClaims(sources, {
      reference,
      userId: uid,
      bucket: admin.storage(),
      db,
    })
    : [];
  const eventTitle = kind === "event" ? prices[0].title : null;
  const checkout = {
    userId: uid, kind, method, externalReference: reference, orderId: reference,
    sourcePaths: sources.map(s => s.ref.path), sourceAmountCents: prices.map(p => p.cents),
    ...(modoLigaSpecClaims.length ? { modoLigaSpecClaims } : {}),
    title: kind === "product" ? product.title : `${prices[0].title} (${sources.length} reserva(s))`,
    providerDescription: kind === "event" ? eventProviderDescription(eventTitle, sources) : product.title,
    originalCents, ...discount, status: "pending", currency: "BRL",
    ...(affiliateRef ? { affiliateId: affiliateRef.id } : {}),
    ...(associationProgram ? { associationProgram } : {}),
    customerEmail: firstSource.email || firstSource.buyerEmail || firstSource.customer || null,
    customerName: firstSource.teamName || firstSource.customerName || null,
    ...(product ? {
      productId: product.productId,
      downloadLink: product.downloadLink,
      productCategory: product.productCategory,
    } : {}),
  };
  return { db, checkoutRef, checkout, sources, existing: false };
}

async function preparePurchase(uid, body, method) {
  const prepared = await buildPurchase(uid, body, method);
  const { db, checkoutRef, checkout, sources } = prepared;
  if (prepared.existing) return { db, checkoutRef, checkout };
  const admin = getAdmin();
  const specClaims = specClaimsForCheckout(checkout);
  const specLockRefs = [...new Map(specClaims.map(claim => {
    const ref = getSpecLockRef(db, claim);
    return [ref.path, ref];
  })).values()];
  const legacySpecLockRefs = [...new Map(specClaims
    .filter(claim => claim.date)
    .map(claim => {
      const ref = db.collection(SPEC_LOCK_COLLECTION).doc(
        specLockId(claim.hour, claim.selection || claim.letter),
      );
      return [ref.path, ref];
    })).values()];
  const lockRefsToCheck = [...new Map([...specLockRefs, ...legacySpecLockRefs]
    .map(ref => [ref.path, ref])).values()];
  // Serialize concurrent attempts for the same reference.
  const saved = await db.runTransaction(async transaction => {
    const [current, freshSources, existingLocks] = await Promise.all([
      transaction.get(checkoutRef),
      Promise.all(sources.map(s => transaction.get(s.ref))),
      Promise.all(lockRefsToCheck.map(ref => transaction.get(ref))),
    ]);
    const existingLockByPath = new Map(lockRefsToCheck.map((ref, index) => [
      ref.path,
      existingLocks[index],
    ]));
    if (current.exists) {
      if (current.data().userId !== uid || current.data().method !== method) fail("Referência já utilizada.");
      return current.data();
    }
    if (freshSources.some(s => !s.exists || s.data().userId !== uid || s.data().status !== "pending")) {
      fail("O pedido mudou. Tente novamente.");
    }
    if (freshSources.some((source, index) =>
      !isDeepStrictEqual(sourcePricingFields(source.data()), sourcePricingFields(sources[index].data())))) {
      fail("O pedido mudou. Tente novamente.");
    }
    const now = Date.now();
    for (let index = 0; index < specLockRefs.length; index++) {
      const claim = specClaims.find(item =>
        specLockId(item.hour, item.selection || item.letter, item.date) === specLockRefs[index].id);
      const lockToCheck = [specLockRefs[index]];
      if (claim?.date) {
        lockToCheck.push(db.collection(SPEC_LOCK_COLLECTION).doc(
          specLockId(claim.hour, claim.selection || claim.letter),
        ));
      }
      for (const ref of lockToCheck) {
        const lock = existingLockByPath.get(ref.path);
        if (!lock?.exists) continue;
        const data = lock.data() || {};
        const isLegacyPaidLock = Boolean(claim?.date)
          && ref.path !== specLockRefs[index].path
          && data.status === "paid";
        const stillHeld = data.status === "paid" || timestampMillis(data.expiresAt) > now;
        if (data.externalReference !== checkout.externalReference && stillHeld && !isLegacyPaidLock) {
          fail("A opção escolhida para a vaga acabou de ficar ocupada neste horário. Atualize as opções e escolha outra.");
        }
      }
    }
    transaction.create(checkoutRef, { ...checkout, createdAt: admin.firestore.FieldValue.serverTimestamp() });
    specLockRefs.forEach((ref, index) => {
      const claim = specClaims.find(item =>
        specLockId(item.hour, item.selection || item.letter, item.date) === ref.id);
      transaction.set(ref, {
        ...(claim.date ? { date: claim.date } : {}),
        hour: claim.hour,
        selection: claim.selection || claim.letter,
        ...(claim.letter ? { letter: claim.letter } : {}),
        ...(claim.avatar ? { avatar: claim.avatar } : {}),
        status: "pending",
        externalReference: checkout.externalReference,
        userId: uid,
        teamName: claim.teamName,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        expiresAt: new Date(now + SPEC_HOLD_MS),
      });
    });
    return checkout;
  });
  return { db, checkoutRef, checkout: saved };
}

async function completePurchase(reference, { payment = null, uid = null } = {}) {
  validReference(reference);
  const admin = getAdmin();
  const db = admin.firestore();
  const checkoutRef = db.collection("purchase_checkouts").doc(reference);
  const existingCheckout = await checkoutRef.get();
  const affiliateRef = existingCheckout.exists && existingCheckout.data().affiliateId
    ? db.collection("users").doc(existingCheckout.data().affiliateId)
    : null;
  const result = await db.runTransaction(transaction => settlePurchase(transaction, reference, {
    payment, uid, admin, db, checkoutRef, affiliateRef,
  }));
  if (["paid", "already_paid"].includes(result.status) && existingCheckout.exists) {
    const settledCheckoutSnapshot = await checkoutRef.get();
    const settledCheckout = settledCheckoutSnapshot.exists
      ? settledCheckoutSnapshot.data()
      : existingCheckout.data();
    await syncPaidPurchaseLogosSafely(db, settledCheckout);
    const modoLigaSpec = await syncPaidModoLigaSpecLogosSafely(db, settledCheckout);
    return specClaimsForCheckout(settledCheckout).length
      ? { ...result, modoLigaSpec }
      : result;
  }
  return result;
}

// Tokens create the checkout, debit, receipt and delivery in one atomic commit.
async function payPurchaseWithTokens(uid, body) {
  const prepared = await buildPurchase(uid, body, "tokens");
  const { db, checkoutRef, checkout, sources } = prepared;
  const admin = getAdmin();
  const affiliateRef = checkout.affiliateId ? db.collection("users").doc(checkout.affiliateId) : null;
  const result = await db.runTransaction(transaction => settlePurchase(transaction, checkout.externalReference, {
    uid, admin, db, checkoutRef, preparedCheckout: checkout,
    preparedSources: sources, expectedTotal: body.unit_price, affiliateRef,
  }));
  if (["paid", "already_paid"].includes(result.status)) {
    const settledCheckoutSnapshot = await checkoutRef.get();
    const settledCheckout = settledCheckoutSnapshot.exists ? settledCheckoutSnapshot.data() : checkout;
    await syncPaidPurchaseLogosSafely(db, settledCheckout);
    const modoLigaSpec = await syncPaidModoLigaSpecLogosSafely(db, settledCheckout);
    return specClaimsForCheckout(settledCheckout).length
      ? { ...result, modoLigaSpec }
      : result;
  }
  return result;
}

async function payPurchaseWithAssociationCredits(uid, body) {
  const prepared = await buildPurchase(uid, body, "association_credits");
  const { db, checkoutRef, checkout, sources } = prepared;
  if (checkout.kind !== "event" || !checkout.associationProgram) {
    fail("As vagas de associado não podem ser usadas neste evento.");
  }
  const admin = getAdmin();
  const result = await db.runTransaction(transaction => settlePurchase(transaction, checkout.externalReference, {
    uid, admin, db, checkoutRef, preparedCheckout: checkout,
    preparedSources: sources,
  }));
  if (["paid", "already_paid"].includes(result.status)) {
    const settledCheckoutSnapshot = await checkoutRef.get();
    const settledCheckout = settledCheckoutSnapshot.exists ? settledCheckoutSnapshot.data() : checkout;
    await syncPaidPurchaseLogosSafely(db, settledCheckout);
    const modoLigaSpec = await syncPaidModoLigaSpecLogosSafely(db, settledCheckout);
    return specClaimsForCheckout(settledCheckout).length
      ? { ...result, modoLigaSpec }
      : result;
  }
  return result;
}

async function syncPaidPurchaseLogosSafely(db, checkout) {
  try {
    return await syncPaidPurchaseRegistrationLogos(
      db,
      checkout,
      getAdmin().firestore.FieldValue,
    );
  } catch (error) {
    console.warn("[Ranking Geral] Falha ao sincronizar logo da compra:", error?.code || error?.name || "unknown");
    return null;
  }
}

async function syncPaidModoLigaSpecLogos(db, checkout) {
  const claims = specClaimsForCheckout(checkout);
  if (checkout?.status !== "paid" || checkout?.kind !== "event" || !claims.length) {
    return { uploadedCount: 0, failedCount: 0, conflictCount: 0 };
  }
  const bucket = getAdmin().storage();
  const summary = { uploadedCount: 0, failedCount: 0, conflictCount: 0 };
  for (const claim of claims) {
    const selection = normalizeSpecSelection(claim.selection || claim.letter);
    const expectedStoragePath = specPathForSelection(claim.hour, selection);
    const registrationPaths = [...new Set(claim.registrationPaths || [])]
      .filter(path => checkout.sourcePaths?.includes(path) && /^registrations\/[^/]+$/.test(path));
    let failureKind = "failed";
    try {
      if (!expectedStoragePath || claim.storagePath !== expectedStoragePath || !registrationPaths.length) {
        throw new Error("invalid_claim");
      }
      const snapshots = await Promise.all(registrationPaths.map(path => db.doc(path).get()));
      const registrations = snapshots.map(snapshot => snapshot.data() || {});
      if (registrations.some(registration => registration.modoLigaSpecStatus === "conflict")) {
        failureKind = "conflict";
        throw new Error("spec_reservation_conflict");
      }
      if (snapshots.some((snapshot, index) => !snapshot.exists
          || registrations[index].status !== "paid"
          || normalizeSpecSelection(
            registrations[index].modoLigaSpecLetter || registrations[index].modoLigaSpecAvatar,
          ) !== selection
          || normalizeSpecHour(registrations[index].hour || registrations[index].schedule) !== claim.hour)) {
        throw new Error("registration_mismatch");
      }
      const sourceFile = bucket.file(claim.logoObjectPath);
      const [sourceMetadata] = await sourceFile.getMetadata();
      if (!String(claim.logoObjectPath || "").startsWith("teams/")
          || !String(sourceMetadata?.contentType || "").toLowerCase().startsWith("image/png")) {
        throw new Error("source_unavailable");
      }
      const [[contents], targetExists] = await Promise.all([
        sourceFile.download(),
        bucket.file(expectedStoragePath).exists(),
      ]);
      const targetFile = bucket.file(expectedStoragePath);
      let alreadyUploaded = false;
      if (targetExists[0]) {
        const [targetMetadata] = await targetFile.getMetadata();
        const customMetadata = targetMetadata?.metadata || {};
        alreadyUploaded = String(customMetadata.modoLigaSpecReference || "") === String(checkout.externalReference)
          && String(customMetadata.sourceObjectPath || "") === claim.logoObjectPath;
        if (!alreadyUploaded) {
          failureKind = "conflict";
          throw new Error("spec_target_occupied");
        }
      } else {
        try {
          await targetFile.save(contents, {
            resumable: false,
            preconditionOpts: { ifGenerationMatch: 0 },
            metadata: {
              contentType: "image/png",
              cacheControl: "public, max-age=3600",
              metadata: {
                modoLigaSpecReference: String(checkout.externalReference),
                sourceObjectPath: claim.logoObjectPath,
                teamName: String(claim.teamName || ""),
                hour: String(claim.hour),
                selection: String(selection),
                ...(claim.letter ? { letter: String(claim.letter) } : {}),
                ...(claim.avatar ? { avatar: String(claim.avatar) } : {}),
              },
            },
          });
        } catch (uploadError) {
          if (![409, 412].includes(Number(uploadError?.code))) throw uploadError;
          const [concurrentMetadata] = await targetFile.getMetadata();
          const customMetadata = concurrentMetadata?.metadata || {};
          alreadyUploaded = String(customMetadata.modoLigaSpecReference || "") === String(checkout.externalReference)
            && String(customMetadata.sourceObjectPath || "") === claim.logoObjectPath;
          if (!alreadyUploaded) throw uploadError;
        }
      }
      await Promise.all(registrationPaths.map(path => db.doc(path).update({
        modoLigaSpecStatus: "uploaded",
        modoLigaSpecStoragePath: expectedStoragePath,
        modoLigaSpecUploadedAt: getAdmin().firestore.FieldValue.serverTimestamp(),
      })));
      summary.uploadedCount += 1;
      if (claim.avatar) summary.avatarCount = (summary.avatarCount || 0) + 1;
    } catch (error) {
      if (error?.code === 412 || error?.code === 409) failureKind = "conflict";
      await Promise.all(registrationPaths.map(path => db.doc(path).update({
        modoLigaSpecStatus: failureKind,
      }).catch(() => {})));
      if (failureKind === "conflict") summary.conflictCount += 1;
      else summary.failedCount += 1;
      console.warn("[Modo Liga SPEC] Falha ao enviar logo:", error?.code || error?.name || "unknown");
    }
  }
  return summary;
}

async function syncPaidModoLigaSpecLogosSafely(db, checkout) {
  try {
    return await syncPaidModoLigaSpecLogos(db, checkout);
  } catch (error) {
    console.warn("[Modo Liga SPEC] Falha ao concluir envio:", error?.code || error?.name || "unknown");
    const claims = specClaimsForCheckout(checkout);
    return { uploadedCount: 0, failedCount: claims.length, conflictCount: 0 };
  }
}

function sourcePricingFields(source) {
  const fields = ["userId", "type", "productId", "productOptions", "eventType",
    "adminEventId", "eventLinkDateScoped", "date", "eventDate", "hour", "schedule",
    "couponCode", "isFreeEvent", "freeParticipationStatus", "modoLigaSpecLetter", "modoLigaSpecAvatar",
    "teamLogoUrl", "logoOriginalUrl"];
  return Object.fromEntries(fields.map(field => [field, source[field]]));
}

async function resolvePurchaseRankingIdentities(transaction, db, sourceSnapshots, ownerUid) {
  const candidates = sourceSnapshots.map((snapshot, index) => {
    const registration = snapshot.data() || {};
    const teamName = String(registration.teamName || registration.team || registration.squadName || "").trim();
    const nameKey = normalizeRankingTeamName(teamName);
    if (
      !teamName
      || !nameKey
      || !isGeneralRankingEvent(registration.eventType)
      || registration.userId !== ownerUid
    ) return null;
    const requestedTeamId = String(registration.teamId || "").trim();
    const validTeamId = /^[A-Za-z0-9_-]{1,128}$/.test(requestedTeamId) ? requestedTeamId : "";
    return {
      index,
      sourceRef: snapshot.ref,
      registration,
      teamName,
      nameKey,
      validTeamId,
      teamRef: validTeamId ? db.collection("teams").doc(validTeamId) : null,
    };
  }).filter(Boolean);
  if (!candidates.length) return { get: () => null, links: new Map() };

  const teamSnapshots = new Map();
  for (const candidate of candidates) {
    if (candidate.teamRef && !teamSnapshots.has(candidate.validTeamId)) {
      teamSnapshots.set(candidate.validTeamId, await transaction.get(candidate.teamRef));
    }
  }
  for (const candidate of candidates) {
    const snapshot = teamSnapshots.get(candidate.validTeamId);
    const profile = snapshot?.exists ? snapshot.data() : null;
    const memberUids = Array.isArray(profile?.membrosUids) ? profile.membrosUids : [];
    const belongsToBuyer = profile && (
      profile.capitaoId === ownerUid || memberUids.includes(ownerUid)
    );
    const profileName = normalizeRankingTeamName(profile?.nome || profile?.name || "");
    const verifiedTeam = belongsToBuyer && profileName === candidate.nameKey ? profile : null;
    candidate.teamId = verifiedTeam ? candidate.validTeamId : "";
    candidate.rankingTeamId = verifiedTeam
      ? String(verifiedTeam.rankingTeamId || candidate.validTeamId)
      : accountRankingTeamId(ownerUid, candidate.teamName);
  }

  const distinctIdsByName = new Map();
  for (const candidate of candidates) {
    const ids = distinctIdsByName.get(candidate.nameKey) || new Set();
    ids.add(candidate.rankingTeamId);
    distinctIdsByName.set(candidate.nameKey, ids);
  }
  const links = new Map();
  const linkRefs = new Map();
  const legacyRefs = new Map();
  for (const candidate of candidates) {
    if (!linkRefs.has(candidate.rankingTeamId)) {
      linkRefs.set(
        candidate.rankingTeamId,
        db.collection(RANKING_TEAM_LINK_COLLECTION).doc(candidate.rankingTeamId),
      );
    }
    if (!legacyRefs.has(candidate.nameKey)) {
      legacyRefs.set(
        candidate.nameKey,
        db.collection(RANKING_COLLECTION).doc(rankingTeamDocumentId(candidate.nameKey)),
      );
    }
  }
  const linkSnapshots = new Map();
  for (const [teamId, ref] of linkRefs) linkSnapshots.set(teamId, await transaction.get(ref));
  const legacySnapshots = new Map();
  for (const [nameKey, ref] of legacyRefs) legacySnapshots.set(nameKey, await transaction.get(ref));

  for (const candidate of candidates) {
    const linkSnapshot = linkSnapshots.get(candidate.rankingTeamId);
    const legacySnapshot = legacySnapshots.get(candidate.nameKey);
    const legacy = legacySnapshot?.exists ? legacySnapshot.data() : null;
    const existingIdentity = String(legacy?.rankingTeamId || legacy?.teamId || "").trim();
    const uniqueIdentityForName = distinctIdsByName.get(candidate.nameKey)?.size === 1;
    const mayClaimLegacy = uniqueIdentityForName
      && legacySnapshot?.exists
      && (!existingIdentity || existingIdentity === candidate.rankingTeamId)
      && (!linkSnapshot?.exists || String(linkSnapshot.data()?.rankingDocumentId || "") === legacySnapshot.id);
    if (mayClaimLegacy) {
      links.set(candidate.rankingTeamId, {
        rankingTeamId: candidate.rankingTeamId,
        teamId: candidate.teamId,
        teamName: candidate.teamName,
        legacyRef: legacySnapshot.ref,
        linkRef: linkRefs.get(candidate.rankingTeamId),
        claimLegacy: !legacy?.rankingTeamId,
        createLink: !linkSnapshot?.exists,
      });
    }
  }
  const plans = new Map(candidates.map(candidate => [
    candidate.sourceRef.path,
    { rankingTeamId: candidate.rankingTeamId, teamId: candidate.teamId },
  ]));
  return { get: path => plans.get(path) || null, links };
}

async function settlePurchase(transaction, reference, {
  payment = null, uid = null, admin, db, checkoutRef,
  preparedCheckout = null, preparedSources = null, expectedTotal = null, affiliateRef = null,
}) {
  const review = (reason, message) => ({ status: "needs_review", reason, message });
    const snapshot = await transaction.get(checkoutRef);
    if (!snapshot.exists && !preparedCheckout) return { status: "not_found" };
    const checkout = snapshot.exists ? snapshot.data() : preparedCheckout;
    if (uid && checkout.userId !== uid) fail("Esta compra não pertence à sua conta.", 403);
    if (expectedTotal != null && toCents(expectedTotal) !== checkout.amountCents) {
      fail("O preço exibido não corresponde a este pedido. Confira a compra antes de continuar.");
    }
    if (payment) {
      if (checkout.method !== "mercadopago") {
        return review("checkout_method_mismatch", "Este checkout não foi criado para pagamento pelo Mercado Pago.");
      }
      const paymentCheck = validateApprovedPayment(payment, checkout);
      if (!paymentCheck.valid) {
        const paymentMessages = {
          not_found: "Não foi possível localizar o pagamento no Mercado Pago.",
          pending: "O Mercado Pago ainda informa que este pagamento está pendente.",
          rejected: "O Mercado Pago informa que este pagamento foi rejeitado.",
          cancelled: "O Mercado Pago informa que este pagamento foi cancelado.",
          external_reference_mismatch: "A referência do pagamento não corresponde à referência do checkout.",
          currency_mismatch: "A moeda do pagamento não corresponde a BRL.",
          amount_mismatch: "O valor aprovado não corresponde ao valor salvo no checkout.",
        };
        return review(paymentCheck.status, paymentMessages[paymentCheck.status] || "Os dados do pagamento não passaram na validação.");
      }
    } else if (!uid || !["tokens", "association_credits"].includes(checkout.method)) {
      fail("Forma de pagamento inválida.", 403);
    }
    const refs = checkout.sourcePaths.map(path => db.doc(path));
    const specClaims = specClaimsForCheckout(checkout);
    const specLockRefs = specClaims.map(claim => getSpecLockRef(db, claim));
    const legacySpecLockRefs = [...new Map(specClaims
      .filter(claim => claim.date)
      .map(claim => {
        const ref = db.collection(SPEC_LOCK_COLLECTION).doc(
          specLockId(claim.hour, claim.selection || claim.letter),
        );
        return [ref.path, ref];
      })).values()];
    const userRef = db.collection("users").doc(checkout.userId);
    const receiptId = payment
      ? `mp_${payment.id}`
      : checkout.method === "association_credits"
        ? `association_${reference}`
        : `tokens_${reference}`;
    const receiptRef = db.collection("purchase_receipts").doc(receiptId);
    const associationWalletRef = checkout.method === "association_credits"
      ? db.collection("association_wallets").doc(checkout.userId)
      : null;
    const [sources, user, receipt, specLockSnapshots, legacySpecLockSnapshots, associationWalletSnapshot] = await Promise.all([
      Promise.all(refs.map(ref => transaction.get(ref))),
      transaction.get(userRef),
      transaction.get(receiptRef),
      Promise.all(specLockRefs.map(ref => transaction.get(ref))),
      Promise.all(legacySpecLockRefs.map(ref => transaction.get(ref))),
      associationWalletRef ? transaction.get(associationWalletRef) : Promise.resolve(null),
    ]);
    const legacyLockByPath = new Map(legacySpecLockRefs.map((ref, index) => [
      ref.path,
      legacySpecLockSnapshots[index],
    ]));
    const affiliateSaleRef = db.collection("affiliate_sales").doc(`purchase_${reference}`);
    const managerSaleRef = db.collection("affiliate_sales").doc(`manager_purchase_${reference}`);
    const [affiliateSnap, affiliateSaleSnap, managerSaleSnap] = await Promise.all([
      affiliateRef ? transaction.get(affiliateRef) : Promise.resolve(null),
      transaction.get(affiliateSaleRef),
      transaction.get(managerSaleRef),
    ]);
    const balance = Number(user.data()?.tokens || 0);
    const associationWallet = associationWalletSnapshot?.data() || {};
    const associationProgram = checkout.associationProgram || null;
    const associationBalance = Math.max(0, Math.floor(Number(
      associationWallet.balances?.[associationProgram] || 0,
    )));
    if (checkout.status === "paid") {
      if (payment && String(checkout.paymentId) !== String(payment.id)) {
        return review("checkout_paid_with_other_payment", "Este checkout já está marcado como pago com outra transação.");
      }
      return {
        status: "already_paid",
        balance,
        ...(checkout.method === "association_credits"
          ? { associationCreditsBalance: associationBalance }
          : {}),
      };
    }
    if (receipt.exists) {
      return review("receipt_already_exists", "Já existe um comprovante desta transação, mas o checkout ainda não está conciliado.");
    }
    const claimsByRegistration = new Map();
    specClaims.forEach(claim => {
      for (const path of claim.registrationPaths || []) claimsByRegistration.set(path, claim);
    });
    for (let index = 0; index < sources.length; index++) {
      const registration = sources[index].data() || {};
      const claim = claimsByRegistration.get(refs[index].path);
      const selectedLetter = normalizeSpecLetter(registration.modoLigaSpecLetter);
      const selectedAvatar = normalizeSpecAvatar(registration.modoLigaSpecAvatar);
      const selectedChoice = selectedLetter || selectedAvatar;
      if (
        registration.modoLigaSpecLogoUploaded === true
        && isModoLigaType(registration.eventType)
        && !selectedChoice
      ) {
        return review(
          "spec_selection_required",
          "Ao enviar uma logo no Modo Liga, selecione uma letra ou um avatar antes de continuar.",
        );
      }
      if (!selectedChoice && !claim) continue;
      if (
        !claim
        || selectedChoice !== normalizeSpecSelection(claim.selection || claim.letter)
        || !isModoLigaType(registration.eventType)
        || normalizeSpecHour(registration.hour || registration.schedule) !== claim.hour
        || registrationTeamKeyForSpec(registration) !== claim.teamKey
        || (objectPathFromUrl(
          registration.teamLogoUrl || registration.logoOriginalUrl,
          String(claim.bucketName || ""),
        ) !== claim.logoObjectPath)
      ) {
        return review("spec_letter_selection_changed", "A escolha de letra/avatar ou a logo foi alterada depois da criação do checkout.");
      }
    }
    const specConflicts = new Set();
    for (let index = 0; index < specClaims.length; index++) {
      const lock = specLockSnapshots[index];
      const lockData = lock?.exists ? lock.data() || {} : {};
      const currentStillHeld = lock?.exists
        && (lockData.status === "paid" || timestampMillis(lockData.expiresAt) > Date.now());
      const claim = specClaims[index];
      const legacyRef = claim?.date
        ? db.collection(SPEC_LOCK_COLLECTION).doc(
          specLockId(claim.hour, claim.selection || claim.letter),
        )
        : null;
      const legacyLock = legacyRef ? legacyLockByPath.get(legacyRef.path) : null;
      const legacyData = legacyLock?.exists ? legacyLock.data() || {} : {};
      const legacyStillHeld = legacyLock?.exists
        && legacyData.status === "pending"
        && timestampMillis(legacyData.expiresAt) > Date.now();
      if (
        (currentStillHeld && lockData.externalReference !== reference)
        || (legacyStillHeld && legacyData.externalReference !== reference)
      ) {
        if (!payment) {
          fail("A opção escolhida para a vaga foi ocupada por outra compra. Atualize as opções e tente novamente.");
        }
        if (currentStillHeld && lockData.externalReference !== reference) {
          specConflicts.add(specLockRefs[index].path);
        }
        if (legacyStillHeld && legacyData.externalReference !== reference) {
          specConflicts.add(specLockRefs[index].path);
        }
      }
    }
    // A users document is a profile, not proof of an approved event payment.
    // Token debits still require that document; MP events use the trusted
    // checkout, exact provider payment and reservation ownership instead.
    if (!user.exists && (
      checkout.kind !== "event"
      || (!payment && checkout.method !== "association_credits")
    )) {
      return review("account_missing", "O cadastro da conta responsável pelo checkout não foi encontrado.");
    }
    const invalidSource = sources.find(source => !source.exists
      || source.data()?.userId !== checkout.userId
      || source.data()?.status !== "pending");
    if (invalidSource) {
      if (!invalidSource.exists) {
        return review("reservation_missing", "Uma das inscrições vinculadas ao checkout não foi encontrada.");
      }
      if (invalidSource.data()?.userId !== checkout.userId) {
        return review("reservation_owner_mismatch", "Uma das inscrições vinculadas não pertence à conta deste checkout.");
      }
      return review("reservation_not_pending", "Uma das inscrições vinculadas já não está pendente; é necessária uma conferência.");
    }
    const rankingIdentityPlans = await resolvePurchaseRankingIdentities(
      transaction,
      db,
      sources,
      checkout.userId,
    );
    if (!snapshot.exists && preparedSources && sources.some((source, index) =>
      !isDeepStrictEqual(sourcePricingFields(source.data()), sourcePricingFields(preparedSources[index].data())))) {
      fail("O pedido mudou. Tente novamente.");
    }
    const debit = checkout.amountCents / 100;
    if (!payment && checkout.method === "tokens" && (!Number.isFinite(balance) || balance < debit)) {
      fail("Saldo de tokens insuficiente.");
    }
    let associationLotsAfterDebit = null;
    let associationBalanceAfterDebit = associationBalance;
    if (checkout.method === "association_credits") {
      if (!associationWalletSnapshot?.exists) fail("Você não tem vagas de associado disponíveis.");
      if (sources.length > associationBalance) fail("Saldo de vagas de associado insuficiente.");
      associationLotsAfterDebit = consumeAssociationLots(
        associationWallet.lots?.[associationProgram] || [],
        sources.length,
      );
      associationBalanceAfterDebit = associationBalance - sources.length;
    }
    let affiliateCommission = null;
    let managerCommission = null;
    const affiliate = affiliateSnap?.exists ? affiliateSnap.data() : null;
    const buyerEmail = String(checkout.customerEmail || sources[0]?.data()?.email || "").toLowerCase();
    const saleTitle = String(checkout.title || "");
    const productId = String(checkout.productId || sources[0]?.data()?.productId || "").trim().toLowerCase();
    const isShirt = checkout.kind === "product" && (
      ["camisa", "camisa-oficial", "camiseta", "camiseta-oficial"].includes(productId)
      || /camisa|camiseta|manto|shirt/i.test(saleTitle)
    );
    if (
      checkout.method !== "association_credits"
      && affiliate
      && affiliate.role === "Afiliado"
      && affiliate.affiliateStatus !== "inactive"
      && affiliateRef.id !== checkout.userId
      && String(affiliate.email || "").toLowerCase() !== buyerEmail
      && !isShirt
      && !affiliateSaleSnap?.exists
    ) {
      const productRates = affiliate.commissionRatesByProduct
        && typeof affiliate.commissionRatesByProduct === "object"
        && !Array.isArray(affiliate.commissionRatesByProduct)
        ? affiliate.commissionRatesByProduct
        : {};
      const productRate = Object.prototype.hasOwnProperty.call(productRates, productId)
        ? productRates[productId]
        : undefined;
      const commissionRate = Number(
        checkout.kind === "event"
          ? (affiliate.commissionRateEvents ?? affiliate.commissionRate ?? 10)
          : (productRate ?? affiliate.commissionRateProducts ?? affiliate.commissionRate ?? 10),
      );
      const saleValue = Number(checkout.amountCents) / 100;
      const commissionAmount = saleValue * commissionRate / 100;
      if (
        Number.isFinite(commissionRate)
        && commissionRate >= 0
        && commissionRate <= 100
        && saleValue > 0
        && commissionAmount > 0
      ) {
        affiliateCommission = {
          affiliateId: affiliateRef.id,
          ...(productId ? { productId } : {}),
          saleValue,
          commissionRate,
          commissionAmount,
        };
        const managerId = affiliate.managerId;
        const managerCommissionRate = Number(affiliate.managerCommissionRate);
        if (
          managerId
          && managerId !== checkout.userId
          && managerId !== affiliateRef.id
          && !managerSaleSnap?.exists
          && Number.isFinite(managerCommissionRate)
          && managerCommissionRate > 0
          && managerCommissionRate <= 100
        ) {
          const managerRef = db.collection("users").doc(managerId);
          const managerSnap = await transaction.get(managerRef);
          const managerCommissionAmount = commissionAmount * managerCommissionRate / 100;
          if (managerSnap.exists && managerCommissionAmount > 0) {
            managerCommission = {
              affiliateId: managerId,
              managerEmail: affiliate.managerEmail || null,
              sourceAffiliateId: affiliateRef.id,
              saleValue,
              affiliateCommissionAmount: commissionAmount,
              commissionRate: managerCommissionRate,
              commissionAmount: managerCommissionAmount,
            };
          }
        }
      }
    }
    const timestamp = admin.firestore.FieldValue.serverTimestamp();
    const patch = {
      status: "paid", paidAt: timestamp,
      external_reference: reference, verifiedOnServer: true,
      ...(payment
        ? { paymentId: String(payment.id) }
        : checkout.method === "association_credits"
          ? {
            paidWithAssociationCredits: true,
            associationProgram,
            associationCreditsUsed: 1,
          }
          : { paidWithTokens: true, tokensUsed: debit }),
    };
    specClaims.forEach((claim, index) => {
      const lockRef = specLockRefs[index];
      if (specConflicts.has(lockRef.path)) return;
      transaction.set(lockRef, {
        ...(claim.date ? { date: claim.date } : {}),
        hour: claim.hour,
        selection: claim.selection || claim.letter,
        ...(claim.letter ? { letter: claim.letter } : {}),
        ...(claim.avatar ? { avatar: claim.avatar } : {}),
        status: "paid",
        externalReference: reference,
        userId: checkout.userId,
        teamName: claim.teamName,
        createdAt: timestamp,
        expiresAt: null,
      });
    });
    let allocatedCents = 0;
    sources.forEach((source, index) => {
      const cents = index === sources.length - 1 ? checkout.amountCents - allocatedCents
        : Math.floor(checkout.amountCents * checkout.sourceAmountCents[index] / (checkout.originalCents || 1));
      allocatedCents += cents;
      const claim = claimsByRegistration.get(refs[index].path);
      const claimLockPath = claim ? getSpecLockRef(db, claim).path : "";
      transaction.update(refs[index], {
      ...patch,
      ...(claim ? { modoLigaSpecStatus: specConflicts.has(claimLockPath) ? "conflict" : "reserved" } : {}),
      ...(rankingIdentityPlans.get(refs[index].path) ? {
        rankingTeamId: rankingIdentityPlans.get(refs[index].path).rankingTeamId,
      } : {}),
      ...(checkout.kind === "event" && checkout.originalCents === 0 && source.data().isFreeEvent === true
        ? { status: source.data().freeParticipationStatus === "lisagem_gratis" ? "lisagem_gratis" : "confirmed" } : {}),
       ...(!payment && checkout.method === "tokens" ? { tokensUsed: cents / 100 } : {}),
       ...(checkout.method === "association_credits" ? {
         amount: 0,
         total: 0,
         paidWithAssociationCredits: true,
         associationProgram,
         associationCreditsUsed: 1,
       } : {}),
      ...(checkout.kind === "product" ? {
        downloadLink: checkout.downloadLink || "", productCategory: checkout.productCategory || "",
        amount: debit, total: debit,
      } : {}),
      });
    });
    for (const link of rankingIdentityPlans.links.values()) {
      if (link.claimLegacy) {
        transaction.update(link.legacyRef, {
          rankingTeamId: link.rankingTeamId,
          ...(link.teamId ? { teamId: link.teamId } : {}),
          identityLinkedAt: timestamp,
          identityLinkedBy: "confirmed_purchase",
          updatedAt: timestamp,
        });
      }
      if (link.createLink) {
        transaction.create(link.linkRef, {
          rankingTeamId: link.rankingTeamId,
          rankingDocumentId: link.legacyRef.id,
          teamName: link.teamName,
          linkedBy: "confirmed_purchase",
          linkedAt: timestamp,
        });
      }
    }
    if (checkout.kind === "event") {
      const first = sources[0].data();
      transaction.set(db.collection("orders").doc(`event_${reference}`), {
        ...patch, type: "event", title: checkout.title, item: checkout.title,
        userId: checkout.userId, uid: checkout.userId,
        customer: first.email || "", customerName: first.teamName || "",
        phone: first.phone || first.teamPhone || first.contact || "",
        eventType: first.eventType || "", eventDate: first.date || "", schedule: first.schedule || "",
        amount: checkout.method === "association_credits" ? 0 : debit,
        total: checkout.method === "association_credits" ? 0 : debit,
        ...(checkout.method === "association_credits" ? {
          paymentMethod: "association_credits",
          associationProgram,
          associationCreditsUsed: sources.length,
        } : {}),
        quantity: sources.length, createdAt: timestamp,
      });
    }
    if (!payment && checkout.method === "tokens") {
      transaction.update(userRef, { tokens: Number((balance - debit).toFixed(2)), updatedAt: timestamp });
    }
    if (checkout.method === "association_credits") {
      transaction.set(associationWalletRef, {
        balances: {
          ...(associationWallet.balances || {}),
          [associationProgram]: associationBalanceAfterDebit,
        },
        lots: {
          ...(associationWallet.lots || {}),
          [associationProgram]: associationLotsAfterDebit,
        },
        updatedAt: timestamp,
      }, { merge: true });
      transaction.create(db.collection("association_credit_usages").doc(reference), {
        externalReference: reference,
        userId: checkout.userId,
        program: associationProgram,
        creditsUsed: sources.length,
        registrationIds: sources.map(source => source.id),
        createdAt: timestamp,
      });
    }
    transaction.create(receiptRef, {
      reference,
      userId: checkout.userId,
      amountCents: checkout.amountCents,
      ...(checkout.method === "association_credits" ? {
        kind: "association_credit_use",
        associationProgram,
        creditsUsed: sources.length,
      } : {}),
      createdAt: timestamp,
    });
    if (affiliateCommission) {
      transaction.create(affiliateSaleRef, {
        affiliateId: affiliateCommission.affiliateId,
        orderId: reference,
        ...(affiliateCommission.productId ? { productId: affiliateCommission.productId } : {}),
        customerEmail: checkout.customerEmail || null,
        customerName: checkout.customerName || null,
        productName: checkout.title || "",
        saleValue: affiliateCommission.saleValue,
        commissionRate: affiliateCommission.commissionRate,
        commissionAmount: affiliateCommission.commissionAmount,
        saleType: checkout.kind,
        type: "affiliate",
        status: "pending",
        createdAt: timestamp,
      });
    }
    if (managerCommission) {
      transaction.create(managerSaleRef, {
        affiliateId: managerCommission.affiliateId,
        managerEmail: managerCommission.managerEmail,
        sourceAffiliateId: managerCommission.sourceAffiliateId,
        sourceAffiliateEmail: checkout.customerEmail || null,
        orderId: reference,
        ...(affiliateCommission.productId ? { productId: affiliateCommission.productId } : {}),
        customerEmail: checkout.customerEmail || null,
        customerName: checkout.customerName || null,
        productName: checkout.title || "",
        saleValue: managerCommission.saleValue,
        affiliateCommissionAmount: managerCommission.affiliateCommissionAmount,
        commissionRate: managerCommission.commissionRate,
        commissionAmount: managerCommission.commissionAmount,
        saleType: checkout.kind,
        type: "manager_commission",
        status: "pending",
        createdAt: timestamp,
      });
    }
    const paidCheckout = { status: "paid", paidAt: timestamp, ...(payment ? { paymentId: String(payment.id) } : {}) };
    if (snapshot.exists) transaction.update(checkoutRef, paidCheckout);
    else transaction.create(checkoutRef, { ...checkout, ...paidCheckout, createdAt: timestamp });
    return {
      status: "paid",
      balance: payment || checkout.method === "association_credits"
        ? balance
        : Number((balance - debit).toFixed(2)),
      ...(checkout.method === "association_credits"
        ? { associationCreditsBalance: associationBalanceAfterDebit }
        : {}),
    };
}

module.exports = {
  preparePurchase,
  syncPendingModoLigaSpecHoldExpiry,
  completePurchase,
  payPurchaseWithTokens,
  payPurchaseWithAssociationCredits,
  syncPaidPurchaseLogosSafely,
  syncPaidModoLigaSpecLogosSafely,
  safeBackUrl,
  siteBaseUrl,
  productPrice,
  eventPrice,
  discountedPrice,
};

module.exports.assertCanConfirm = async (uid, ownerUid) => {
  if (uid === ownerUid) return;
  const profile = await getAdmin().firestore().collection("users").doc(uid).get();
  const role = String(profile.data()?.role || "").toLowerCase();
  if (!["ceo", "gerente", "staff", "moderador", "operador"].includes(role)) {
    fail("Esta compra não pertence à sua conta.", 403);
  }
};
