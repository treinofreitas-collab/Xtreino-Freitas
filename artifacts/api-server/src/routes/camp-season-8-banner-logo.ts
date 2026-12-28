import { cert, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { Router, type IRouter, type Request } from "express";

const router: IRouter = Router();
const CONFIRMED_STATUSES = new Set(["paid", "confirmed", "approved"]);
const MAX_BANNER_LOGO_BYTES = 4 * 1024 * 1024;

class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

function getFirebaseApp() {
  if (getApps().some((app) => app.name === "[DEFAULT]")) return getApp();

  const rawCredentials = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawCredentials) {
    throw new ApiError(503, "O carregamento da logo está temporariamente indisponível.");
  }

  let credentials: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawCredentials);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("Invalid Firebase service account");
    }
    credentials = parsed as Record<string, unknown>;
  } catch {
    throw new ApiError(503, "O carregamento da logo está temporariamente indisponível.");
  }

  if (
    typeof credentials.project_id !== "string" ||
    typeof credentials.client_email !== "string" ||
    typeof credentials.private_key !== "string"
  ) {
    throw new ApiError(503, "O carregamento da logo está temporariamente indisponível.");
  }

  try {
    return initializeApp({
      credential: cert({
        projectId: credentials.project_id,
        clientEmail: credentials.client_email,
        privateKey: credentials.private_key.replace(/\\n/g, "\n"),
      }),
      projectId: credentials.project_id,
    });
  } catch {
    throw new ApiError(503, "O carregamento da logo está temporariamente indisponível.");
  }
}

async function requireUser(req: Request) {
  const authorization = req.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) throw new ApiError(401, "Entre novamente na sua conta.");

  const app = getFirebaseApp();
  try {
    return {
      app,
      decodedToken: await getAuth(app).verifyIdToken(match[1]),
    };
  } catch {
    throw new ApiError(401, "Sua sessão expirou. Entre novamente na sua conta.");
  }
}

function isCampSeason8(registration: Record<string, unknown>): boolean {
  const identity = [
    registration.eventType,
    registration.title,
    registration.eventName,
    registration.eventTitle,
    registration.event,
    registration.urlSlug,
  ].filter(Boolean).join(" ")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  return identity.includes("camp-s8")
    || (identity.includes("camp") && /\bseason[\s_-]*8\b/.test(identity));
}

function getObjectPath(value: unknown, bucketName: string): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    let objectPath: string | null = null;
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
      objectPath.split("/").some((part) => !part || part === "." || part === "..")
    ) return null;
    return objectPath;
  } catch {
    return null;
  }
}

function isOwnedUploadPath(
  objectPath: string,
  registration: Record<string, unknown>,
  uid: string,
): boolean {
  const eventType = typeof registration.eventType === "string" ? registration.eventType.trim() : "";
  if (!eventType || eventType === "." || eventType === ".." || /[\\/]/.test(eventType)) return false;
  const safeEventFolder = eventType.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "evento";
  const prefixes = [
    `teams/${eventType}/logos/`,
    `profile-photos/${uid}/team-logos/${safeEventFolder}/`,
  ];
  return prefixes.some((prefix) => {
    if (!objectPath.startsWith(prefix)) return false;
    const name = objectPath.slice(prefix.length);
    return Boolean(name) && !name.includes("/");
  });
}

function getContentType(metadata: Record<string, unknown>, fileName: string): string | null {
  const type = String(metadata.contentType || "").split(";")[0].trim().toLowerCase();
  if (["image/png", "image/jpeg", "image/webp"].includes(type)) return type;
  const extension = fileName.toLowerCase().match(/\.(png|jpe?g|webp)$/)?.[1];
  if (extension === "png") return "image/png";
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "webp") return "image/webp";
  return null;
}

router.post("/camp-season-8-banner-logo", async (req: Request, res): Promise<void> => {
  try {
    const registrationId = typeof req.body?.registrationId === "string"
      ? req.body.registrationId.trim()
      : "";
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(registrationId)) {
      res.status(400).json({ error: "Inscrição inválida." });
      return;
    }

    const { app, decodedToken } = await requireUser(req);
    const registrationSnapshot = await getFirestore(app)
      .collection("registrations")
      .doc(registrationId)
      .get();
    if (!registrationSnapshot.exists) {
      res.status(404).json({ error: "Inscrição não encontrada." });
      return;
    }

    const registration = registrationSnapshot.data() as Record<string, unknown>;
    const members = Array.isArray(registration.membrosUids) ? registration.membrosUids : [];
    const isOwner = registration.userId === decodedToken.uid
      || registration.uid === decodedToken.uid
      || members.includes(decodedToken.uid);
    if (!isOwner) throw new ApiError(403, "Esta logo não pertence à sua conta.");
    if (!CONFIRMED_STATUSES.has(String(registration.status || "").trim().toLowerCase())) {
      throw new ApiError(409, "O banner fica disponível depois da confirmação da inscrição.");
    }
    if (!isCampSeason8(registration) || registration.teamLogoUploadedAtPurchase !== true) {
      throw new ApiError(403, "Este banner só está disponível para o Camp Season 8 com logo enviada na compra.");
    }

    const projectId = String(app.options.projectId || "").trim();
    if (!projectId) throw new ApiError(503, "O armazenamento das logos está indisponível.");
    const bucketName = process.env.FIREBASE_STORAGE_BUCKET?.trim()
      || `${projectId}.firebasestorage.app`;
    const bucket = getStorage(app).bucket(bucketName);
    const objectPath = getObjectPath(registration.teamLogoUrl || registration.logoOriginalUrl, bucket.name);
    if (!objectPath || !isOwnedUploadPath(objectPath, registration, decodedToken.uid)) {
      throw new ApiError(403, "O arquivo da logo não corresponde a esta inscrição.");
    }

    const file = bucket.file(objectPath);
    const [metadata] = await file.getMetadata();
    const size = Number(metadata.size);
    if (Number.isFinite(size) && size > MAX_BANNER_LOGO_BYTES) {
      throw new ApiError(413, "A logo excede 4 MB e não pode ser carregada no banner.");
    }
    const contentType = getContentType(metadata as Record<string, unknown>, file.name);
    if (!contentType) throw new ApiError(415, "A logo precisa estar em PNG, JPG ou WebP.");

    const [contents] = await file.download();
    if (contents.byteLength > MAX_BANNER_LOGO_BYTES) {
      throw new ApiError(413, "A logo excede 4 MB e não pode ser carregada no banner.");
    }
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.status(200).send(contents);
  } catch (error) {
    const statusCode = error instanceof ApiError ? error.statusCode : 503;
    const message = error instanceof ApiError
      ? error.message
      : "Não foi possível carregar a logo para o banner.";
    res.setHeader("Cache-Control", "private, no-store");
    res.status(statusCode).json({ error: message });
  }
});

export default router;
