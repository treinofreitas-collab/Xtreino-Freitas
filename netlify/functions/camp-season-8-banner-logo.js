const { getAdmin, verifyFirebaseUser } = require("../shared/firebase-admin");

const CONFIRMED_STATUSES = new Set(["paid", "confirmed", "approved"]);
const MAX_BANNER_LOGO_BYTES = 4 * 1024 * 1024;

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
    body: JSON.stringify(body),
  };
}

function parseBody(event) {
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body || "", "base64").toString("utf8")
      : event.body || "";
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isCampSeason8(registration) {
  const identity = [
    registration.eventType,
    registration.title,
    registration.eventName,
    registration.eventTitle,
    registration.event,
    registration.urlSlug,
  ].filter(Boolean).join(" ").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  return identity.includes("camp-s8")
    || (identity.includes("camp") && /\bseason[\s_-]*8\b/.test(identity));
}

function getObjectPath(value, bucketName) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    let objectPath = null;
    if (url.protocol === "gs:") {
      if (url.hostname !== bucketName) return null;
      objectPath = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    } else if (url.hostname === "firebasestorage.googleapis.com") {
      const match = url.pathname.match(/^\/v0\/b\/([^/]+)\/o\/(.+)$/);
      if (!match || decodeURIComponent(match[1]) !== bucketName) return null;
      objectPath = decodeURIComponent(match[2]);
    } else if (url.hostname === "storage.googleapis.com") {
      const path = url.pathname.replace(/^\/+/, "");
      const separator = path.indexOf("/");
      if (separator < 1 || decodeURIComponent(path.slice(0, separator)) !== bucketName) return null;
      objectPath = decodeURIComponent(path.slice(separator + 1));
    }

    if (
      !objectPath ||
      objectPath.startsWith("/") ||
      objectPath.includes("\\") ||
      objectPath.split("/").some(part => !part || part === "." || part === "..")
    ) return null;
    return objectPath;
  } catch {
    return null;
  }
}

function isOwnedUploadPath(objectPath, registration, uid) {
  const eventType = typeof registration.eventType === "string" ? registration.eventType.trim() : "";
  if (!eventType || eventType === "." || eventType === ".." || /[\\/]/.test(eventType)) return false;
  const safeEventFolder = eventType.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "evento";
  const prefixes = [
    `teams/${eventType}/logos/`,
    `profile-photos/${uid}/team-logos/${safeEventFolder}/`,
  ];
  return prefixes.some(prefix => {
    if (!objectPath.startsWith(prefix)) return false;
    const name = objectPath.slice(prefix.length);
    return Boolean(name) && !name.includes("/");
  });
}

function getContentType(metadata, fileName) {
  const type = String(metadata?.contentType || "").split(";")[0].trim().toLowerCase();
  if (["image/png", "image/jpeg", "image/webp"].includes(type)) return type;
  const extension = String(fileName || "").toLowerCase().match(/\.(png|jpe?g|webp)$/)?.[1];
  if (extension === "png") return "image/png";
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "webp") return "image/webp";
  return null;
}

function createHandler({
  getAdminFn = getAdmin,
  verifyFirebaseUserFn = verifyFirebaseUser,
} = {}) {
  return async event => {
    if (event.httpMethod !== "POST") return jsonResponse(405, { error: "Método não permitido." });

    const body = parseBody(event);
    const registrationId = typeof body?.registrationId === "string" ? body.registrationId.trim() : "";
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(registrationId)) {
      return jsonResponse(400, { error: "Inscrição inválida." });
    }

    try {
      const user = await verifyFirebaseUserFn(event);
      const admin = getAdminFn();
      const registrationSnapshot = await admin.firestore()
        .collection("registrations")
        .doc(registrationId)
        .get();
      if (!registrationSnapshot.exists) {
        return jsonResponse(404, { error: "Inscrição não encontrada." });
      }

      const registration = registrationSnapshot.data() || {};
      const isOwner = registration.userId === user.uid
        || registration.uid === user.uid
        || (Array.isArray(registration.membrosUids) && registration.membrosUids.includes(user.uid));
      if (!isOwner) return jsonResponse(403, { error: "Esta logo não pertence à sua conta." });
      if (!CONFIRMED_STATUSES.has(String(registration.status || "").trim().toLowerCase())) {
        return jsonResponse(409, { error: "O banner fica disponível depois da confirmação da inscrição." });
      }
      if (!isCampSeason8(registration) || registration.teamLogoUploadedAtPurchase !== true) {
        return jsonResponse(403, { error: "Este banner só está disponível para o Camp Season 8 com logo enviada na compra." });
      }

      const bucket = admin.storage();
      const logoUrl = registration.teamLogoUrl || registration.logoOriginalUrl;
      const objectPath = getObjectPath(logoUrl, bucket.name);
      if (!objectPath || !isOwnedUploadPath(objectPath, registration, user.uid)) {
        return jsonResponse(403, { error: "O arquivo da logo não corresponde a esta inscrição." });
      }

      const file = bucket.file(objectPath);
      const [metadata] = await file.getMetadata();
      const size = Number(metadata?.size);
      if (Number.isFinite(size) && size > MAX_BANNER_LOGO_BYTES) {
        return jsonResponse(413, { error: "A logo excede 4 MB e não pode ser carregada no banner." });
      }
      const contentType = getContentType(metadata, file.name);
      if (!contentType) {
        return jsonResponse(415, { error: "A logo precisa estar em PNG, JPG ou WebP." });
      }

      const [contents] = await file.download();
      if (contents.byteLength > MAX_BANNER_LOGO_BYTES) {
        return jsonResponse(413, { error: "A logo excede 4 MB e não pode ser carregada no banner." });
      }
      return {
        statusCode: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
        isBase64Encoded: true,
        body: contents.toString("base64"),
      };
    } catch (error) {
      const statusCode = Number(error?.statusCode);
      if ([401, 403].includes(statusCode)) return jsonResponse(statusCode, { error: error.message });
      return jsonResponse(503, { error: "Não foi possível carregar a logo para o banner." });
    }
  };
}

exports.createHandler = createHandler;
exports.handler = createHandler();
exports.isCampSeason8 = isCampSeason8;
exports.getObjectPath = getObjectPath;
exports.isOwnedUploadPath = isOwnedUploadPath;
