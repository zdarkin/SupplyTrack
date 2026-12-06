export const SESSION_COOKIE_NAME = "supplytrack_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

export type RoleName =
  | "CSR Custodian"
  | "Clinical Instructor"
  | "Nursing Student";

export interface SessionPayload {
  userId: number;
  role: RoleName;
  idNumber: string;
  fullName: string;
  email: string;
  yearLevel: number | null;
  exp: number;
}

const VALID_ROLES = new Set<RoleName>([
  "CSR Custodian",
  "Clinical Instructor",
  "Nursing Student",
]);

const DEV_FALLBACK_SECRET = "supplytrack-dev-only-session-secret-change-in-prod";

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_SECRET environment variable is missing or shorter than 16 characters."
    );
  }
  return DEV_FALLBACK_SECRET;
}

export function getRoleHomePath(role: RoleName): string {
  switch (role) {
    case "CSR Custodian":
      return "/admin";
    case "Clinical Instructor":
      return "/ci";
    case "Nursing Student":
      return "/student";
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(input: string): Uint8Array {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + padding);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyBytes = encoder.encode(getSessionSecret());
  return crypto.subtle.importKey(
    "raw",
    keyBytes.buffer as ArrayBuffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function signSessionToken(
  payload: Omit<SessionPayload, "exp">
): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  const fullPayload: SessionPayload = { ...payload, exp };

  const encoder = new TextEncoder();
  const payloadBytes = encoder.encode(JSON.stringify(fullPayload));
  const payloadPart = toBase64Url(payloadBytes);

  const key = await importHmacKey();
  const dataBytes = encoder.encode(payloadPart);
  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    dataBytes.buffer as ArrayBuffer
  );
  const signaturePart = toBase64Url(new Uint8Array(signatureBuffer));

  return `${payloadPart}.${signaturePart}`;
}

export async function verifySessionToken(
  token: string | undefined
): Promise<SessionPayload | null> {
  if (!token || typeof token !== "string") {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const [payloadPart, signaturePart] = parts;
  if (!payloadPart || !signaturePart) {
    return null;
  }

  try {
    const encoder = new TextEncoder();
    const key = await importHmacKey();
    const dataBytes = encoder.encode(payloadPart);
    const sigBytes = fromBase64Url(signaturePart);

    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes.buffer as ArrayBuffer,
      dataBytes.buffer as ArrayBuffer
    );

    if (!isValid) {
      return null;
    }

    const decodedBytes = fromBase64Url(payloadPart);
    const jsonString = new TextDecoder().decode(decodedBytes);
    const parsed = JSON.parse(jsonString) as Partial<SessionPayload>;

    if (
      typeof parsed.userId !== "number" ||
      !parsed.role ||
      !VALID_ROLES.has(parsed.role) ||
      typeof parsed.idNumber !== "string" ||
      typeof parsed.fullName !== "string" ||
      typeof parsed.email !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSeconds) {
      return null;
    }

    return {
      userId: parsed.userId,
      role: parsed.role,
      idNumber: parsed.idNumber,
      fullName: parsed.fullName,
      email: parsed.email,
      yearLevel: typeof parsed.yearLevel === "number" ? parsed.yearLevel : null,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}
