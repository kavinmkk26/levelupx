import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/crypto.ts';

export interface SafeUser {
  id: number;
  uid: string | null;
  fullName: string;
  email: string;
  username: string;
  role: 'STUDENT' | 'ADMIN';
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: Date;
}

export interface AuthenticatedRequest extends Request {
  authUser?: SafeUser;
}

export function toSafeUser(row: typeof users.$inferSelect): SafeUser {
  return {
    id: row.id,
    uid: row.uid,
    fullName: row.fullName,
    email: row.email,
    username: row.username,
    role: row.role === 'ADMIN' ? 'ADMIN' : 'STUDENT',
    isActive: row.isActive,
    mustChangePassword: row.mustChangePassword,
    createdAt: row.createdAt,
  };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is missing.' });
    return;
  }

  try {
    // 1. Check server-signed app session token first
    const sessionPayload = verifySessionToken(token);
    if (sessionPayload) {
      const [row] = await db
        .select()
        .from(users)
        .where(eq(users.id, sessionPayload.userId))
        .limit(1);

      if (!row) {
        res.status(401).json({ error: 'Account no longer exists.' });
        return;
      }
      if (!row.isActive) {
        res.status(403).json({ error: 'Your account has been deactivated. Contact an administrator.' });
        return;
      }
      req.authUser = toSafeUser(row);
      next();
      return;
    }

    // 2. Fallback: verify Firebase ID token (Google Sign-In)
    const decoded = await adminAuth.verifyIdToken(token);
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    if (!existing) {
      res.status(401).json({ error: 'Account not initialized. Please complete Google Sign-In.' });
      return;
    }
    if (!existing.isActive) {
      res.status(403).json({ error: 'Your account has been deactivated. Contact an administrator.' });
      return;
    }

    req.authUser = toSafeUser(existing);
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.role !== 'ADMIN') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  next();
}

export function requireStudent(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.role !== 'STUDENT') {
    res.status(403).json({ error: 'Student account required.' });
    return;
  }
  next();
}
