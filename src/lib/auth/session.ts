import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { QuotaExceededError } from "@/services/saas/metering.service";

export const SESSION_COOKIE_NAME = "hppin_session";

export interface SessionUser {
  userId: string;
  tenantId: string;
  tenantName: string;
  outletId: string;
  fullName: string;
  email: string;
  role: "OWNER" | "STAFF";
  isSuperAdmin?: boolean;
}

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.JWT_SECRET || "hppin-local-dev-secret-change-in-production-2026";
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(payload: SessionUser): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (
      typeof payload.userId !== "string" ||
      typeof payload.tenantId !== "string" ||
      typeof payload.outletId !== "string"
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      tenantId: payload.tenantId,
      tenantName: String(payload.tenantName ?? ""),
      outletId: payload.outletId,
      fullName: String(payload.fullName ?? ""),
      email: String(payload.email ?? ""),
      role: payload.role === "STAFF" ? "STAFF" : "OWNER",
      isSuperAdmin: Boolean(payload.isSuperAdmin),
    };
  } catch {
    return null;
  }
}

export async function getSessionFromCookies(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

export async function requireSession(
  allowedRoles?: Array<"OWNER" | "STAFF">
): Promise<SessionUser> {
  const session = await getSessionFromCookies();
  if (!session) {
    throw new AuthError("Sesi tidak ditemukan. Silakan masuk terlebih dahulu.", 401);
  }
  if (allowedRoles && !allowedRoles.includes(session.role)) {
    throw new AuthError("Akses ditolak untuk peran akun Anda.", 403);
  }
  return session;
}

export async function requireSuperAdmin(): Promise<SessionUser> {
  const session = await requireSession();
  if (!session.isSuperAdmin) {
    throw new AuthError("Halaman ini khusus pengelola platform HPPin.", 403);
  }
  return session;
}

export function attachSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function handleApiError(error: unknown) {
  if (error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof QuotaExceededError) {
    return NextResponse.json(
      { error: error.message, code: "QUOTA_EXCEEDED" },
      { status: error.status }
    );
  }
  console.error("[API Error]", error);
  const message =
    error instanceof Error ? error.message : "Terjadi kesalahan internal server";
  return NextResponse.json({ error: message }, { status: 500 });
}
