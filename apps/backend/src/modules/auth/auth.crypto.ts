import { createHash, randomBytes, randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const PASSWORD_ROUNDS = 12;

export async function hashPassword(password: string) {
  return bcrypt.hash(password, PASSWORD_ROUNDS);
}

export async function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash);
}

export function createOpaqueToken() {
  return randomBytes(48).toString("base64url");
}

export function createOtp() {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function signAccessToken(
  payload: { userId: string; sessionId: string },
  secret: string,
  expiresInSeconds: number,
) {
  return jwt.sign(payload, secret, { algorithm: "HS256", expiresIn: expiresInSeconds });
}

export function verifyAccessToken(token: string, secret: string) {
  const decoded = jwt.verify(token, secret, { algorithms: ["HS256"] });
  if (typeof decoded !== "object" || decoded === null) {
    throw new Error("Invalid access token");
  }

  const userId = "userId" in decoded ? decoded.userId : undefined;
  const sessionId = "sessionId" in decoded ? decoded.sessionId : undefined;
  if (typeof userId !== "string" || typeof sessionId !== "string") {
    throw new Error("Invalid access token");
  }

  return { userId, sessionId };
}
