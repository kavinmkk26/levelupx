import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import authRoutes from './routes/auth.ts';
import subjectRoutes from './routes/subjects.ts';
import pyqRoutes from './routes/pyq.ts';
import examRoutes from './routes/exams.ts';
import analyticsRoutes from './routes/analytics.ts';
import assistantRoutes from './routes/assistant.ts';
import adminRoutes from './routes/admin.ts';

const app = express();
app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  frameguard: false,
}));

const envOrigins = (process.env['ALLOWED_ORIGINS'] ?? '')
  .split(',').map((s) => s.trim()).filter(Boolean);
const appUrl = process.env['APP_URL']?.trim();
const allowedOrigins = new Set([
  ...envOrigins,
  ...(appUrl ? [appUrl] : []),
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    if (allowedOrigins.has(origin)) return cb(null, true);
    return cb(null, false);
  },
  credentials: false,
}));
app.use(express.json({ limit: '2mb' }));

// Vercel rewrites /api/* to this function and passes the original path in ?route=.
app.use((req, _res, next) => {
  const incomingUrl = new URL(req.url, 'http://localhost');
  const routedPath = incomingUrl.searchParams.get('route');
  if (routedPath && routedPath.startsWith('/api/')) {
    incomingUrl.searchParams.delete('route');
    const remainingQuery = incomingUrl.searchParams.toString();
    req.url = `${routedPath}${remainingQuery ? `?${remainingQuery}` : ''}`;
  }
  next();
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000, max: 180,
  standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down briefly.' },
});
const authLimiter = rateLimit({
  windowMs: 60 * 1000, max: 30,
  standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in a minute.' },
});

app.use('/api', apiLimiter);
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/subjects', subjectRoutes);
app.use('/api/pyq', pyqRoutes);
app.use('/api/exams', examRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/admin', adminRoutes);
app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'level-up' }));

app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled API error:', err);
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message: unknown }).message);
    if (msg.includes('Only PDF') || msg.includes('File too large')) {
      res.status(400).json({ error: msg });
      return;
    }
  }
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

export default app;
