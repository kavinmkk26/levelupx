import 'dotenv/config';
import path from 'node:path';
import app from './src/app.ts';

const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function start() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use((await import('express')).default.static(distDir));
    app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }
  app.listen(PORT, '0.0.0.0', () => console.log(`LEVEL UP server running on http://0.0.0.0:${PORT}`));
}

start().catch((err) => {
  console.error('Failed to start LEVEL UP server:', err);
  process.exit(1);
});
