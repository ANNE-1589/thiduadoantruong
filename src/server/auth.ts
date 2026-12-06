import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { eq, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import type { UserProfile, UserRole } from '../types/index.ts';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || EPHEMERAL_SESSION_SECRET;
}

export const SESSION_COOKIE_NAME = 'scb_session';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

interface SessionPayload {
  uid: string;
  userId: number;
  impersonatedBy?: number;
  exp: number;
}

export function signSessionToken(
  userId: number,
  uid: string,
  impersonatedBy?: number
): string {
  const payload: SessionPayload = {
    userId,
    uid,
    ...(impersonatedBy ? { impersonatedBy } : {}),
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [data, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(data)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function parseCookie(req: Request, name: string): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const items = cookieHeader.split(';');
  for (const item of items) {
    const idx = item.indexOf('=');
    if (idx === -1) continue;
    const k = item.slice(0, idx).trim();
    const v = item.slice(idx + 1).trim();
    if (k === name) return decodeURIComponent(v);
  }
  return null;
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 1000 * 60 * 60 * 24 * 7,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

export interface AuthRequest extends Request {
  dbUser?: UserProfile;
}

function toSafeUserProfile(row: typeof users.$inferSelect): UserProfile {
  return {
    id: row.id,
    uid: row.uid,
    username: row.username,
    fullName: row.fullName,
    email: row.email,
    phone: row.phone,
    role: row.role as UserRole,
    classId: row.classId,
    status: row.status as 'active' | 'locked',
    mustChangePassword: row.mustChangePassword,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function resolveUserFromRequest(req: AuthRequest): Promise<UserProfile | undefined> {
  const authHeader = req.headers.authorization;
  let bearerToken: string | null = null;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    bearerToken = authHeader.slice(7).trim();
  }

  // 1. Try custom HMAC session token (from Bearer or HttpOnly cookie)
  const cookieToken = parseCookie(req, SESSION_COOKIE_NAME);
  const candidateToken = bearerToken || cookieToken;
  if (candidateToken) {
    const session = verifySessionToken(candidateToken);
    if (session) {
      const found = await db
        .select()
        .from(users)
        .where(eq(users.id, session.userId))
        .limit(1);
      if (found[0] && found[0].status === 'active') {
        const profile = toSafeUserProfile(found[0]);
        if (session.impersonatedBy) {
          const adminRows = await db
            .select({ id: users.id, fullName: users.fullName, role: users.role, status: users.status })
            .from(users)
            .where(eq(users.id, session.impersonatedBy))
            .limit(1);
          if (adminRows[0] && adminRows[0].role === 'ADMIN' && adminRows[0].status === 'active') {
            profile.impersonatedBy = {
              id: adminRows[0].id,
              fullName: adminRows[0].fullName,
            };
          } else {
            return undefined;
          }
        }
        return profile;
      }
      return undefined;
    }
  }

  // 2. If Bearer token is a Firebase ID token, verify via Firebase Admin
  if (bearerToken) {
    try {
      const decoded = await adminAuth.verifyIdToken(bearerToken);
      const email = decoded.email || '';
      const byUidOrEmail = await db
        .select()
        .from(users)
        .where(
          email
            ? or(eq(users.uid, decoded.uid), eq(users.email, email))
            : eq(users.uid, decoded.uid)
        )
        .limit(1);
      if (byUidOrEmail[0]) {
        if (byUidOrEmail[0].status !== 'active') return undefined;
        return toSafeUserProfile(byUidOrEmail[0]);
      }
    } catch {
      // Invalid Firebase token -> treat as unauthenticated
    }
  }

  return undefined;
}

export const attachUser = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  try {
    req.dbUser = await resolveUserFromRequest(req);
  } catch (err) {
    console.error('attachUser error:', err);
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.dbUser) {
    req.dbUser = await resolveUserFromRequest(req);
  }
  if (!req.dbUser) {
    return res.status(401).json({
      error: 'Bạn chưa đăng nhập hoặc phiên đăng nhập đã hết hạn.',
    });
  }
  if (req.dbUser.status !== 'active') {
    return res.status(403).json({
      error: 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Quản trị viên.',
    });
  }
  next();
};

export const requireRole = (...allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      return res.status(401).json({ error: 'Vui lòng đăng nhập để thực hiện thao tác này.' });
    }
    if (!allowedRoles.includes(req.dbUser.role)) {
      return res.status(403).json({
        error: 'Bạn không có quyền thực hiện thao tác này.',
      });
    }
    next();
  };
};
