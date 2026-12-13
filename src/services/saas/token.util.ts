import { createHash, randomBytes } from "crypto";

export function generateOpaqueToken(): { rawToken: string; tokenHash: string } {
  const rawToken = randomBytes(32).toString("hex");
  return {
    rawToken,
    tokenHash: hashOpaqueToken(rawToken),
  };
}

export function hashOpaqueToken(rawToken: string): string {
  return createHash("sha256").update(rawToken.trim()).digest("hex");
}
