const fs = require('fs');
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const { PORT, HOST, DIST_DIR } = require('./config');
const apiRoutes = require('./routes');
const { cleanupOrphanDraftPhotos } = require('./images');

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    hsts: false,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));

// API routes
app.use('/api', apiRoutes);

// Health check
app.get('/healthz', (_req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()) });
});

// Serve built frontend in production
if (fs.existsSync(DIST_DIR)) {
  app.use(
    express.static(DIST_DIR, {
      maxAge: '7d',
      index: false,
    })
  );
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API 路由不存在' });
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('[server error]', err);
  res.status(500).json({ error: err.message || '服务器内部错误' });
});

// Periodically clean up orphaned draft uploads older than 24h
cleanupOrphanDraftPhotos();
setInterval(() => {
  try {
    cleanupOrphanDraftPhotos();
  } catch (_) {}
}, 6 * 60 * 60 * 1000).unref();

app.listen(PORT, HOST, () => {
  console.log(`小家时光服务已启动: http://${HOST}:${PORT}`);
});
