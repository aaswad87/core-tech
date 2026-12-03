import { createHash, randomBytes } from "node:crypto";

/**
 * Signing links carry a random 256-bit token. Only its SHA-256 is stored, so a database leak can't be
 * turned into working links, and the link is shown/sent once when the document is issued.
 */
export function newSigningToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashSigningToken(token) };
}

export function hashSigningToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** base64url of 32 bytes = 43 characters. Anything else is rejected before touching the database. */
export function isSigningToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

/** Same as the database's private.offer_body_sha256(): SHA-256 of the UTF-8 text, hex. */
export function documentSha256(body: string): string {
  return createHash("sha256").update(body, "utf8").digest("hex");
}

export const signingUrl = (siteUrl: string, token: string) => `${siteUrl}/sign/${token}`;
