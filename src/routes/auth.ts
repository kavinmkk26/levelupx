import { Router } from 'express';
import { eq, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  signSessionToken,
  verifyPassword,
} from '../lib/crypto.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { requireAuth, toSafeUser, type AuthenticatedRequest } from '../middleware/auth.ts';

const router = Router();

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  email: z.string().trim().email('Please enter a valid email address').max(160),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username may only contain letters, numbers, dots, underscores, or hyphens'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  confirmPassword: z.string(),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required').max(160),
  password: z.string().min(1, 'Password is required').max(128),
});

const adminLoginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required').max(100),
  password: z.string().min(1, 'Password is required').max(128),
});

const adminBootstrapSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  confirmPassword: z.string(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6, 'New password must be at least 6 characters').max(128),
  confirmPassword: z.string(),
});

router.get('/admin/setup-status', async (_req, res) => {
  try {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'ADMIN'));

    const envConfigured = Boolean(
      process.env['ADMIN_INITIAL_USERNAME']?.trim() &&
        process.env['ADMIN_INITIAL_PASSWORD']?.trim(),
    );

    res.json({
      hasAdmin: count > 0,
      needsSetup: count === 0 && !envConfigured,
      envConfigured,
    });
  } catch (error) {
    console.error('Admin setup status error:', error);
    res.status(500).json({ error: 'Unable to check administrator setup status.' });
  }
});

router.post('/admin/bootstrap', async (req, res) => {
  try {
    const parsed = adminBootstrapSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid setup input.' });
      return;
    }
    if (parsed.data.password !== parsed.data.confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const envPass = process.env['ADMIN_INITIAL_PASSWORD']?.trim();
    if (envPass) {
      res.status(403).json({
        error: 'Administrator credentials are configured via server environment. Please use Admin Login.',
      });
      return;
    }

    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'ADMIN'));

    if (count > 0) {
      res.status(403).json({
        error: 'Administrator account has already been initialized. Please sign in.',
      });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const normalizedUsername = parsed.data.username.toLowerCase();

    const [existing] = await db
      .select({ email: users.email, username: users.username })
      .from(users)
      .where(or(eq(users.email, normalizedEmail), eq(users.username, normalizedUsername)))
      .limit(1);

    if (existing) {
      const conflictField =
        existing.username === normalizedUsername ? 'username' : 'email address';
      res.status(409).json({
        error: `That ${conflictField} is already registered. Please choose a different ${conflictField} for the administrator account.`,
      });
      return;
    }

    const [created] = await db
      .insert(users)
      .values({
        fullName: parsed.data.fullName,
        email: normalizedEmail,
        username: normalizedUsername,
        passwordHash: hashPassword(parsed.data.password),
        role: 'ADMIN',
        isActive: true,
        mustChangePassword: false,
      })
      .returning();

    const token = signSessionToken(created.id, 'ADMIN');
    res.status(201).json({
      token,
      user: toSafeUser(created),
    });
  } catch (error: unknown) {
    const pgCode = (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '23505') {
      res.status(409).json({ error: 'Username or email is already registered.' });
      return;
    }
    console.error('Admin bootstrap error:', error);
    res.status(500).json({ error: 'Could not initialize administrator account.' });
  }
});

router.post('/admin/login', async (req, res) => {
  try {
    const parsed = adminLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login input.' });
      return;
    }

    const usernameInput = parsed.data.username.toLowerCase();
    const passwordInput = parsed.data.password;

    const envAdminUser = process.env['ADMIN_INITIAL_USERNAME']?.trim().toLowerCase();
    const envAdminPass = process.env['ADMIN_INITIAL_PASSWORD']?.trim();

    let [adminRow] = await db
      .select()
      .from(users)
      .where(or(eq(users.username, usernameInput), eq(users.email, usernameInput)))
      .limit(1);

    // First-time lazy seed from environment configuration (never overwrites existing admin)
    if (!adminRow && envAdminUser && envAdminPass && usernameInput === envAdminUser) {
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.role, 'ADMIN'));

      if (count === 0 && passwordInput === envAdminPass) {
        const [seeded] = await db
          .insert(users)
          .values({
            fullName: 'Administrator',
            email: `${envAdminUser}@levelup.local`,
            username: envAdminUser,
            passwordHash: hashPassword(envAdminPass),
            role: 'ADMIN',
            isActive: true,
            mustChangePassword: true,
          })
          .returning();
        adminRow = seeded;
      }
    }

    if (!adminRow || adminRow.role !== 'ADMIN') {
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }
    if (!adminRow.isActive) {
      res.status(403).json({ error: 'This administrator account is deactivated.' });
      return;
    }

    const envOverrideMatches =
      Boolean(envAdminUser && envAdminPass) &&
      usernameInput === envAdminUser &&
      passwordInput === envAdminPass;

    const validHash = adminRow.passwordHash
      ? verifyPassword(passwordInput, adminRow.passwordHash)
      : false;

    if (!validHash && !envOverrideMatches) {
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }

    const token = signSessionToken(adminRow.id, 'ADMIN');
    res.json({
      token,
      user: toSafeUser(adminRow),
    });
  } catch (error) {
    console.error('Admin login error:', error);
    res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

router.post('/register', async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration data.' });
      return;
    }
    if (parsed.data.password !== parsed.data.confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const normalizedUsername = parsed.data.username.toLowerCase();

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(or(eq(users.email, normalizedEmail), eq(users.username, normalizedUsername)))
      .limit(1);

    if (existing) {
      res.status(409).json({ error: 'An account with this email or username already exists.' });
      return;
    }

    // Explicitly enforce STUDENT role regardless of client payload
    const [created] = await db
      .insert(users)
      .values({
        fullName: parsed.data.fullName,
        email: normalizedEmail,
        username: normalizedUsername,
        passwordHash: hashPassword(parsed.data.password),
        role: 'STUDENT',
        isActive: true,
        mustChangePassword: false,
      })
      .returning();

    const token = signSessionToken(created.id, 'STUDENT');
    res.status(201).json({
      token,
      user: toSafeUser(created),
    });
  } catch (error) {
    console.error('Student registration error:', error);
    res.status(500).json({ error: 'Could not create student account.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid credentials.' });
      return;
    }

    const identifier = parsed.data.identifier.toLowerCase();
    const [userRow] = await db
      .select()
      .from(users)
      .where(or(eq(users.email, identifier), eq(users.username, identifier)))
      .limit(1);

    if (!userRow || userRow.role !== 'STUDENT') {
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }
    if (!userRow.isActive) {
      res.status(403).json({ error: 'Your account has been deactivated. Contact an administrator.' });
      return;
    }
    if (!userRow.passwordHash || !verifyPassword(parsed.data.password, userRow.passwordHash)) {
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }

    const token = signSessionToken(userRow.id, 'STUDENT');
    res.json({
      token,
      user: toSafeUser(userRow),
    });
  } catch (error) {
    console.error('Student login error:', error);
    res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

router.post('/firebase', async (req, res) => {
  try {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'Missing Google sign-in token.' });
      return;
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = (decoded.email ?? `${decoded.uid}@google.local`).toLowerCase();
    const displayName = decoded.name?.trim() || email.split('@')[0] || 'Student';
    const baseUsername = email
      .split('@')[0]
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 28);

    const [existingByUid] = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    let finalUser = existingByUid;

    if (!finalUser) {
      const [existingByEmail] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (existingByEmail) {
        if (existingByEmail.role === 'ADMIN') {
          res.status(403).json({ error: 'Please sign in via the Administrator Login portal.' });
          return;
        }
        const [linked] = await db
          .update(users)
          .set({ uid: decoded.uid, updatedAt: new Date() })
          .where(eq(users.id, existingByEmail.id))
          .returning();
        finalUser = linked;
      } else {
        const uniqueSuffix = decoded.uid.slice(0, 6).toLowerCase();
        const [created] = await db
          .insert(users)
          .values({
            uid: decoded.uid,
            fullName: displayName,
            email,
            username: `${baseUsername}_${uniqueSuffix}`,
            passwordHash: null,
            role: 'STUDENT',
            isActive: true,
            mustChangePassword: false,
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: { updatedAt: new Date() },
          })
          .returning();
        finalUser = created;
      }
    }

    if (!finalUser.isActive) {
      res.status(403).json({ error: 'Your account has been deactivated. Contact an administrator.' });
      return;
    }

    const token = signSessionToken(finalUser.id, finalUser.role === 'ADMIN' ? 'ADMIN' : 'STUDENT');
    res.json({
      token,
      user: toSafeUser(finalUser),
    });
  } catch (error) {
    console.error('Firebase auth sync error:', error);
    res.status(401).json({ error: 'Google Sign-In verification failed. Please try again.' });
  }
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.authUser });
});

router.post('/change-password', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid password input.' });
      return;
    }
    if (parsed.data.newPassword !== parsed.data.confirmPassword) {
      res.status(400).json({ error: 'New passwords do not match.' });
      return;
    }

    const [row] = await db
      .select()
      .from(users)
      .where(eq(users.id, req.authUser!.id))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (row.passwordHash && !verifyPassword(parsed.data.currentPassword, row.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({
        passwordHash: hashPassword(parsed.data.newPassword),
        mustChangePassword: false,
        updatedAt: new Date(),
      })
      .where(eq(users.id, row.id))
      .returning();

    res.json({
      message: 'Password updated successfully.',
      user: toSafeUser(updated),
    });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Could not update password.' });
  }
});

router.post('/forgot-password', async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email) {
      res.status(400).json({ error: 'Please provide your registered email address.' });
      return;
    }

    const [userRow] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    // Always respond cleanly without leaking account existence
    if (!userRow || userRow.role === 'ADMIN') {
      res.json({
        message: 'If an eligible student account matches that email, a reset request has been recorded.',
        emailConfigured: false,
      });
      return;
    }

    const rawToken = generateOpaqueToken();
    const tokenHash = hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + 1000 * 60 * 30);

    await db
      .update(users)
      .set({
        resetTokenHash: tokenHash,
        resetTokenExpiresAt: expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userRow.id));

    // NOTE: Email SMTP is not configured in this environment, so return a safe notice
    // and never pretend an email was delivered.
    res.json({
      message:
        'Password reset token generated in database. Because outbound email (SMTP) is not configured in this environment, use the reset token below or contact your administrator.',
      emailConfigured: false,
      resetToken: rawToken,
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Unable to process password reset request.' });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (!token || newPassword.length < 6) {
      res.status(400).json({ error: 'Valid reset token and a password of at least 6 characters are required.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const tokenHash = hashOpaqueToken(token);
    const [userRow] = await db
      .select()
      .from(users)
      .where(eq(users.resetTokenHash, tokenHash))
      .limit(1);

    if (
      !userRow ||
      !userRow.resetTokenExpiresAt ||
      userRow.resetTokenExpiresAt.getTime() < Date.now()
    ) {
      res.status(400).json({ error: 'Invalid or expired reset token.' });
      return;
    }

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        mustChangePassword: false,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userRow.id));

    res.json({ message: 'Password reset successfully. You can now sign in.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Unable to reset password.' });
  }
});

export default router;
