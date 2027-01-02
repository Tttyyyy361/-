const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const archiver = require('archiver');
const { TMP_DIR, UPLOADS_DIR, DB_PATH, UPLOAD_MAX_MB } = require('./config');
const {
  db,
  getSettings,
  setSettings,
  sanitizeUser,
  canViewNotebook,
  canWriteNotebook,
  getAccessibleNotebookIds,
} = require('./db');
const {
  hashPassword,
  verifyPassword,
  signToken,
  setAuthCookie,
  clearAuthCookie,
  requireAuth,
  requireAdmin,
  requireWriter,
} = require('./auth');
const {
  processUploadedPhoto,
  ensureStandardPreview,
  formatPhotoResponse,
  deletePhotoFiles,
  getStorageStats,
} = require('./images');

const router = express.Router();

const upload = multer({
  dest: TMP_DIR,
  limits: {
    fileSize: UPLOAD_MAX_MB * 1024 * 1024,
    files: 20,
  },
  fileFilter: (_req, file, cb) => {
    const okMime =
      file.mimetype && (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/'));
    const okExt = /\.(jpe?g|png|webp|gif|heic|heif|avif|mp4|mov|m4v|webm|3gp)$/i.test(
      file.originalname || ''
    );
    if (okMime || okExt) {
      cb(null, true);
    } else {
      cb(new Error('仅支持常见图片（JPG/PNG/WebP/HEIC）和视频（MP4/MOV）格式'));
    }
  },
});

const AVATAR_COLORS = ['#D96B43', '#4F826B', '#5B7FA6', '#B56576', '#C98A2E', '#6D6875'];

function parseTags(raw) {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((t) => String(t).trim().replace(/^#/, '')).filter(Boolean))].slice(
      0,
      15
    );
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parseTags(parsed);
    } catch (_) {
      return [
        ...new Set(
          raw
            .split(/[,，\s]+/)
            .map((t) => t.trim().replace(/^#/, ''))
            .filter(Boolean)
        ),
      ].slice(0, 15);
    }
  }
  return [];
}

function listAccessibleNotebooks(user) {
  const rows = db
    .prepare(
      `SELECT n.*,
        (SELECT COUNT(*) FROM entries e WHERE e.notebook_id = n.id) AS entry_count,
        (SELECT COUNT(*) FROM photos p JOIN entries e ON p.entry_id = e.id WHERE e.notebook_id = n.id) AS photo_count
      FROM notebooks n
      WHERE n.owner_id = ?
      ORDER BY n.sort_order ASC, n.id ASC`
    )
    .all(user.id);

  return rows.map((n) => ({
    id: n.id,
    name: n.name,
    icon: n.icon,
    description: n.description,
    scope: 'private',
    isBabyBook: Boolean(n.is_baby_book),
    ownerId: n.owner_id,
    entryCount: n.entry_count,
    photoCount: n.photo_count,
    createdAt: n.created_at,
  }));
}

function hydrateEntries(rows) {
  if (!rows || rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');
  const photoRows = db
    .prepare(
      `SELECT * FROM photos WHERE entry_id IN (${placeholders}) ORDER BY sort_order ASC, created_at ASC`
    )
    .all(...ids);

  const photosByEntry = new Map();
  for (const p of photoRows) {
    if (!photosByEntry.has(p.entry_id)) photosByEntry.set(p.entry_id, []);
    photosByEntry.get(p.entry_id).push(formatPhotoResponse(p));
  }

  return rows.map((r) => {
    const entryPhotos = photosByEntry.get(r.id) || [];
    const coverPhoto =
      entryPhotos.find((p) => p.id === r.cover_photo_id) || entryPhotos[0] || null;
    return {
      id: r.id,
      notebookId: r.notebook_id,
      notebookName: r.notebook_name,
      notebookIcon: r.notebook_icon,
      notebookScope: r.notebook_scope,
      isBabyBook: Boolean(r.is_baby_book),
      authorId: r.author_id,
      authorName: r.author_name,
      authorColor: r.author_color,
      title: r.title,
      content: r.content,
      entryDate: r.entry_date,
      endDate: r.end_date || '',
      coverPhotoId: coverPhoto ? coverPhoto.id : null,
      coverPhoto,
      mood: r.mood,
      weather: r.weather,
      location: r.location,
      tags: parseTags(r.tags),
      isPinned: Boolean(r.is_pinned),
      isShared: Boolean(r.is_shared),
      photoCount: entryPhotos.length,
      photos: entryPhotos,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  });
}

// ---------- Public status & first-run family setup ----------

router.get('/status', (_req, res) => {
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const settings = getSettings();
  res.json({
    initialized: userCount > 0,
    siteName: settings.siteName,
  });
});

router.post('/setup', (req, res) => {
  const existing = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (existing > 0) {
    return res.status(400).json({ error: '系统已完成初始化，请直接登录' });
  }

  const { username, displayName, password, siteName, babyName, babyBirthday } = req.body || {};
  const cleanUser = String(username || '').trim();
  const cleanName = String(displayName || '').trim() || cleanUser;
  const cleanPwd = String(password || '');

  if (!/^[a-zA-Z0-9_.-]{2,32}$/.test(cleanUser)) {
    return res.status(400).json({ error: '登录账号请使用 2~32 位字母、数字或下划线' });
  }
  if (cleanPwd.length < 6) {
    return res.status(400).json({ error: '密码长度至少 6 位' });
  }

  const setupTx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO users (username, display_name, password_hash, role, avatar_color)
         VALUES (?, ?, ?, 'admin', ?)`
      )
      .run(cleanUser, cleanName, hashPassword(cleanPwd), AVATAR_COLORS[0]);
    const adminId = info.lastInsertRowid;

    setSettings({
      siteName: siteName || '小家时光',
      babyName: babyName || '小宝贝',
      babyBirthday: babyBirthday || '',
    });

    db.prepare(
      `INSERT INTO notebooks (name, icon, description, scope, is_baby_book, owner_id, sort_order)
       VALUES (?, ?, ?, 'private', 1, ?, 1)`
    ).run('我的时光合集', '📷', '仅自己可见的专属照片与回忆合集', adminId);

    return db.prepare('SELECT * FROM users WHERE id = ?').get(adminId);
  });

  const adminUser = setupTx();
  const token = signToken(adminUser);
  setAuthCookie(req, res, token);

  res.status(201).json({
    user: sanitizeUser(adminUser),
    settings: getSettings(),
    notebooks: listAccessibleNotebooks(adminUser),
  });
});

// ---------- Auth ----------

router.post('/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const cleanUser = String(username || '').trim();
  const cleanPwd = String(password || '');
  if (!cleanUser || !cleanPwd) {
    return res.status(400).json({ error: '请输入账号和密码' });
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(cleanUser);
  if (!user || !verifyPassword(cleanPwd, user.password_hash)) {
    return res.status(401).json({ error: '账号或密码错误' });
  }
  if (!user.is_active) {
    return res.status(403).json({ error: '该账号已被管理员停用' });
  }

  const token = signToken(user);
  setAuthCookie(req, res, token);
  res.json({
    user: sanitizeUser(user),
    settings: getSettings(),
    notebooks: listAccessibleNotebooks(user),
  });
});

router.post('/auth/logout', (req, res) => {
  clearAuthCookie(req, res);
  res.json({ ok: true });
});

router.get('/auth/me', requireAuth, (req, res) => {
  res.json({
    user: sanitizeUser(req.user),
    settings: getSettings(),
    notebooks: listAccessibleNotebooks(req.user),
  });
});

router.put('/auth/password', requireAuth, (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!verifyPassword(String(oldPassword || ''), req.user.password_hash)) {
    return res.status(400).json({ error: '原密码不正确' });
  }
  if (String(newPassword || '').length < 6) {
    return res.status(400).json({ error: '新密码至少 6 位' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    req.user.id
  );
  res.json({ ok: true });
});

router.put('/auth/profile', requireAuth, (req, res) => {
  const { displayName, avatarColor } = req.body || {};
  const cleanName = String(displayName || '').trim();
  if (!cleanName || cleanName.length > 24) {
    return res.status(400).json({ error: '昵称需在 1~24 个字之间' });
  }
  const color = /^#[0-9a-fA-F]{6}$/.test(String(avatarColor || ''))
    ? avatarColor
    : req.user.avatar_color;
  db.prepare('UPDATE users SET display_name = ?, avatar_color = ? WHERE id = ?').run(
    cleanName,
    color,
    req.user.id
  );
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ user: sanitizeUser(updated) });
});

// ---------- Notebooks ----------

router.get('/notebooks', requireAuth, (req, res) => {
  res.json({ notebooks: listAccessibleNotebooks(req.user) });
});

router.post('/notebooks', requireAuth, requireWriter, (req, res) => {
  const { name, icon, description, isBabyBook } = req.body || {};
  const cleanName = String(name || '').trim();
  if (!cleanName || cleanName.length > 30) {
    return res.status(400).json({ error: '分类本名称需为 1~30 个字' });
  }
  const cleanIcon = String(icon || '📖').slice(0, 8);
  const cleanDesc = String(description || '').trim().slice(0, 120);
  const babyFlag = isBabyBook ? 1 : 0;

  const info = db
    .prepare(
      `INSERT INTO notebooks (name, icon, description, scope, is_baby_book, owner_id, sort_order)
       VALUES (?, ?, ?, 'private', ?, ?, 10)`
    )
    .run(cleanName, cleanIcon, cleanDesc, babyFlag, req.user.id);

  const notebooks = listAccessibleNotebooks(req.user);
  res.status(201).json({
    id: info.lastInsertRowid,
    notebooks,
  });
});

router.put('/notebooks/:id', requireAuth, requireWriter, (req, res) => {
  const nb = db.prepare('SELECT * FROM notebooks WHERE id = ?').get(req.params.id);
  if (!nb) return res.status(404).json({ error: '分类本不存在' });
  if (nb.owner_id !== req.user.id) {
    return res.status(403).json({ error: '无权修改该分类本' });
  }
  const { name, icon, description, isBabyBook } = req.body || {};
  const cleanName = String(name || nb.name).trim().slice(0, 30);
  const cleanIcon = String(icon || nb.icon).slice(0, 8);
  const cleanDesc = description !== undefined ? String(description).trim().slice(0, 120) : nb.description;
  const babyFlag = isBabyBook !== undefined ? (isBabyBook ? 1 : 0) : nb.is_baby_book;

  db.prepare(
    'UPDATE notebooks SET name = ?, icon = ?, description = ?, is_baby_book = ? WHERE id = ?'
  ).run(cleanName, cleanIcon, cleanDesc, babyFlag, nb.id);

  res.json({ notebooks: listAccessibleNotebooks(req.user) });
});

router.delete('/notebooks/:id', requireAuth, requireWriter, (req, res) => {
  const nb = db.prepare('SELECT * FROM notebooks WHERE id = ?').get(req.params.id);
  if (!nb) return res.status(404).json({ error: '分类本不存在' });
  if (nb.owner_id !== req.user.id) {
    return res.status(403).json({ error: '无权删除该分类本' });
  }
  const accessible = listAccessibleNotebooks(req.user);
  if (accessible.length <= 1) {
    return res.status(400).json({ error: '至少保留一个笔记本' });
  }

  // Delete all photo files belonging to entries in this notebook
  const photos = db
    .prepare(
      'SELECT p.* FROM photos p JOIN entries e ON p.entry_id = e.id WHERE e.notebook_id = ?'
    )
    .all(nb.id);
  for (const photo of photos) {
    deletePhotoFiles(photo);
  }
  db.prepare('DELETE FROM notebooks WHERE id = ?').run(nb.id);
  res.json({ notebooks: listAccessibleNotebooks(req.user) });
});

// ---------- Photo Upload & Access ----------

router.post(
  '/photos/upload',
  requireAuth,
  requireWriter,
  (req, res, next) => {
    upload.array('photos', 20)(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: err.message || '图片上传失败' });
      }
      next();
    });
  },
  async (req, res) => {
    const files = req.files || [];
    if (files.length === 0) {
      return res.status(400).json({ error: '请选择至少一张图片' });
    }
    const settings = getSettings();
    let keepOriginal = settings.defaultKeepOriginal;
    if (req.body && req.body.keepOriginal !== undefined) {
      keepOriginal = req.body.keepOriginal === 'true' || req.body.keepOriginal === '1';
    }

    const uploaded = [];
    const failed = [];
    for (const file of files) {
      try {
        const photo = await processUploadedPhoto(file, req.user.id, keepOriginal);
        uploaded.push(photo);
      } catch (err) {
        failed.push({ filename: file.originalname, error: err.message });
      }
    }

    if (uploaded.length === 0) {
      return res
        .status(400)
        .json({ error: '图片处理失败，请确认文件为有效图片格式', failed });
    }

    res.status(201).json({ photos: uploaded, failed });
  }
);

router.get('/photos', requireAuth, (req, res) => {
  const { notebook_id, tab = 'mine' } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 48));
  const offset = (page - 1) * limit;

  const where = [];
  const params = [];

  if (tab === 'shared') {
    where.push('e.is_shared = 1');
  } else {
    where.push('n.owner_id = ?');
    params.push(req.user.id);
    if (notebook_id && notebook_id !== 'all') {
      where.push('e.notebook_id = ?');
      params.push(Number(notebook_id));
    }
  }

  const whereSql = where.join(' AND ');
  const total = db
    .prepare(
      `SELECT COUNT(*) AS c
       FROM photos p
       JOIN entries e ON p.entry_id = e.id
       JOIN notebooks n ON e.notebook_id = n.id
       WHERE ${whereSql}`
    )
    .get(...params).c;

  const rows = db
    .prepare(
      `SELECT p.*, e.entry_date, e.title AS entry_title, e.is_shared, n.name AS notebook_name,
              n.is_baby_book, u.display_name AS uploader_name
       FROM photos p
       JOIN entries e ON p.entry_id = e.id
       JOIN notebooks n ON e.notebook_id = n.id
       JOIN users u ON p.uploader_id = u.id
       WHERE ${whereSql}
       ORDER BY e.entry_date DESC, p.created_at DESC, p.sort_order ASC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  res.json({
    total,
    page,
    limit,
    photos: rows.map((p) => ({
      ...formatPhotoResponse(p),
      entryDate: p.entry_date,
      entryTitle: p.entry_title,
      isShared: Boolean(p.is_shared),
      notebookName: p.notebook_name,
      isBabyBook: Boolean(p.is_baby_book),
      uploaderName: p.uploader_name,
    })),
  });
});

router.get('/photos/:id/:variant', requireAuth, async (req, res) => {
  const { id, variant } = req.params;
  if (!['thumb', 'std', 'hd', 'video', 'original'].includes(variant)) {
    return res.status(400).json({ error: '无效的媒体规格' });
  }

  const photo = db.prepare('SELECT * FROM photos WHERE id = ?').get(id);
  if (!photo) return res.status(404).json({ error: '文件不存在' });

  // Authorization check: owner OR collection is explicitly shared
  if (photo.entry_id) {
    const entry = db
      .prepare('SELECT e.is_shared, n.owner_id FROM entries e JOIN notebooks n ON e.notebook_id = n.id WHERE e.id = ?')
      .get(photo.entry_id);
    if (!entry || (entry.owner_id !== req.user.id && !entry.is_shared)) {
      return res.status(403).json({ error: '无权查看此文件' });
    }
  } else if (photo.uploader_id !== req.user.id) {
    return res.status(403).json({ error: '无权查看此文件' });
  }

  let absPath = null;
  let contentType = 'image/webp';

  if (variant === 'std') {
    absPath = await ensureStandardPreview(photo);
  } else if (variant === 'thumb') {
    absPath = path.resolve(UPLOADS_DIR, photo.thumb_path);
  } else if (variant === 'video') {
    if (!photo.video_path) return res.status(404).json({ error: '该条目不是视频' });
    absPath = path.resolve(UPLOADS_DIR, photo.video_path);
    contentType = 'video/mp4';
  } else if (variant === 'original') {
    const rel = photo.original_path || photo.video_path || photo.hd_path;
    absPath = path.resolve(UPLOADS_DIR, rel);
    contentType = photo.original_path
      ? photo.mime_type || 'application/octet-stream'
      : photo.video_path
      ? 'video/mp4'
      : 'image/webp';
  } else {
    absPath = path.resolve(UPLOADS_DIR, photo.hd_path);
  }

  if (!absPath || !absPath.startsWith(UPLOADS_DIR) || !fs.existsSync(absPath)) {
    return res.status(404).json({ error: '媒体文件缺失' });
  }

  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  if (req.query.download === '1') {
    const ext = path.extname(absPath);
    const base = path.basename(
      photo.original_filename || photo.id,
      path.extname(photo.original_filename || '')
    );
    const dlName = `${base}${ext}`;
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(dlName)}`
    );
  }
  // res.sendFile natively handles HTTP 206 Range requests required by iOS & HarmonyOS <video>
  res.sendFile(absPath);
});

router.delete('/photos/:id', requireAuth, requireWriter, (req, res) => {
  const photo = db.prepare('SELECT * FROM photos WHERE id = ?').get(req.params.id);
  if (!photo) return res.status(404).json({ error: '照片不存在' });

  if (photo.uploader_id !== req.user.id) {
    return res.status(403).json({ error: '无权删除此照片' });
  }
  if (photo.entry_id) {
    db.prepare('UPDATE entries SET cover_photo_id = NULL WHERE id = ? AND cover_photo_id = ?').run(
      photo.entry_id,
      photo.id
    );
  }
  deletePhotoFiles(photo);
  db.prepare('DELETE FROM photos WHERE id = ?').run(photo.id);
  res.json({ ok: true });
});

router.patch('/photos/:id/caption', requireAuth, requireWriter, (req, res) => {
  const photo = db.prepare('SELECT * FROM photos WHERE id = ?').get(req.params.id);
  if (!photo) return res.status(404).json({ error: '照片不存在' });

  if (photo.entry_id) {
    const entry = db
      .prepare('SELECT e.*, n.owner_id FROM entries e JOIN notebooks n ON e.notebook_id = n.id WHERE e.id = ?')
      .get(photo.entry_id);
    if (!entry || entry.owner_id !== req.user.id) {
      return res.status(403).json({ error: '无权修改该照片备注' });
    }
  } else if (photo.uploader_id !== req.user.id) {
    return res.status(403).json({ error: '无权修改该照片备注' });
  }

  const caption = String(req.body?.caption ?? '').trim().slice(0, 300);
  db.prepare('UPDATE photos SET caption = ? WHERE id = ?').run(caption, photo.id);
  const updated = db.prepare('SELECT * FROM photos WHERE id = ?').get(photo.id);
  res.json({ photo: formatPhotoResponse(updated) });
});

// ---------- Entries (Diaries) ----------

router.get('/entries', requireAuth, (req, res) => {
  const { notebook_id, tab = 'mine', q, tag, date, month, year } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(60, Math.max(1, Number(req.query.limit) || 24));
  const offset = (page - 1) * limit;

  const where = [];
  const params = [];

  if (tab === 'shared') {
    where.push('e.is_shared = 1');
  } else {
    where.push('n.owner_id = ?');
    params.push(req.user.id);
    if (notebook_id && notebook_id !== 'all') {
      where.push('e.notebook_id = ?');
      params.push(Number(notebook_id));
    }
  }

  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    where.push('e.entry_date = ?');
    params.push(date);
  }
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    where.push("substr(e.entry_date, 1, 7) = ?");
    params.push(month);
  }
  if (year && /^\d{4}$/.test(year)) {
    where.push("substr(e.entry_date, 1, 4) = ?");
    params.push(year);
  }
  if (tag) {
    where.push('e.tags LIKE ?');
    params.push(`%"${String(tag).replace(/"/g, '')}"%`);
  }
  if (q && String(q).trim()) {
    const like = `%${String(q).trim()}%`;
    where.push(
      `(e.title LIKE ? OR e.content LIKE ? OR e.tags LIKE ? OR e.location LIKE ?
        OR EXISTS (SELECT 1 FROM photos p WHERE p.entry_id = e.id AND p.caption LIKE ?))`
    );
    params.push(like, like, like, like, like);
  }

  // Distinct years available under current tab
  const yearWhere = tab === 'shared' ? ['e.is_shared = 1'] : ['n.owner_id = ?'];
  const yearParams = tab === 'shared' ? [] : [req.user.id];
  if (tab !== 'shared' && notebook_id && notebook_id !== 'all') {
    yearWhere.push('e.notebook_id = ?');
    yearParams.push(Number(notebook_id));
  }
  const years = db
    .prepare(
      `SELECT DISTINCT substr(e.entry_date, 1, 4) AS y
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       WHERE ${yearWhere.join(' AND ')}
       ORDER BY y DESC`
    )
    .all(...yearParams)
    .map((r) => r.y)
    .filter(Boolean);

  const sharedCount = db
    .prepare('SELECT COUNT(*) AS c FROM entries WHERE is_shared = 1')
    .get().c;
  const myCount = db
    .prepare(
      'SELECT COUNT(*) AS c FROM entries e JOIN notebooks n ON e.notebook_id = n.id WHERE n.owner_id = ?'
    )
    .get(req.user.id).c;

  const whereSql = where.join(' AND ');
  const total = db
    .prepare(
      `SELECT COUNT(*) AS c
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       WHERE ${whereSql}`
    )
    .get(...params).c;

  const rows = db
    .prepare(
      `SELECT e.*,
              n.name AS notebook_name, n.icon AS notebook_icon,
              n.scope AS notebook_scope, n.is_baby_book,
              u.display_name AS author_name, u.avatar_color AS author_color
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       JOIN users u ON e.author_id = u.id
       WHERE ${whereSql}
       ORDER BY e.is_pinned DESC, e.entry_date DESC, e.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  res.json({
    total,
    page,
    limit,
    years,
    myCount,
    sharedCount,
    entries: hydrateEntries(rows),
  });
});

router.get('/entries/calendar', requireAuth, (req, res) => {
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : defaultMonth;
  const { notebook_id, tab = 'mine' } = req.query;

  const where = ["substr(e.entry_date, 1, 7) = ?"];
  const params = [month];
  if (tab === 'shared') {
    where.push('e.is_shared = 1');
  } else {
    where.push('n.owner_id = ?');
    params.push(req.user.id);
    if (notebook_id && notebook_id !== 'all') {
      where.push('e.notebook_id = ?');
      params.push(Number(notebook_id));
    }
  }

  const rows = db
    .prepare(
      `SELECT e.id, e.entry_date, e.title, e.mood,
              (SELECT p.id FROM photos p WHERE p.entry_id = e.id ORDER BY p.sort_order ASC LIMIT 1) AS cover_photo_id
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       WHERE ${where.join(' AND ')}
       ORDER BY e.entry_date ASC, e.created_at DESC`
    )
    .all(...params);

  const days = {};
  for (const r of rows) {
    if (!days[r.entry_date]) {
      days[r.entry_date] = { count: 0, coverPhotoId: null, moods: [] };
    }
    days[r.entry_date].count += 1;
    if (!days[r.entry_date].coverPhotoId && r.cover_photo_id) {
      days[r.entry_date].coverPhotoId = r.cover_photo_id;
    }
    if (r.mood && !days[r.entry_date].moods.includes(r.mood)) {
      days[r.entry_date].moods.push(r.mood);
    }
  }

  const mmdd = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const thisYear = String(now.getFullYear());
  const otdWhere = tab === 'shared' ? 'e.is_shared = 1' : 'n.owner_id = ?';
  const otdParams = tab === 'shared' ? [mmdd, thisYear] : [req.user.id, mmdd, thisYear];
  const onThisDayRows = db
    .prepare(
      `SELECT e.*,
              n.name AS notebook_name, n.icon AS notebook_icon,
              n.scope AS notebook_scope, n.is_baby_book,
              u.display_name AS author_name, u.avatar_color AS author_color
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       JOIN users u ON e.author_id = u.id
       WHERE ${otdWhere}
         AND substr(e.entry_date, 6, 5) = ?
         AND substr(e.entry_date, 1, 4) < ?
       ORDER BY e.entry_date DESC
       LIMIT 6`
    )
    .all(...otdParams);

  res.json({
    month,
    days,
    onThisDay: hydrateEntries(onThisDayRows),
  });
});

router.get('/entries/tags', requireAuth, (req, res) => {
  const tab = req.query.tab || 'mine';
  const rows =
    tab === 'shared'
      ? db.prepare('SELECT tags FROM entries WHERE is_shared = 1').all()
      : db
          .prepare(
            'SELECT e.tags FROM entries e JOIN notebooks n ON e.notebook_id = n.id WHERE n.owner_id = ?'
          )
          .all(req.user.id);

  const counts = new Map();
  for (const r of rows) {
    for (const tag of parseTags(r.tags)) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  const tags = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 50);

  res.json({ tags });
});

router.get('/entries/:id', requireAuth, (req, res) => {
  const row = db
    .prepare(
      `SELECT e.*,
              n.name AS notebook_name, n.icon AS notebook_icon,
              n.scope AS notebook_scope, n.owner_id AS notebook_owner_id, n.is_baby_book,
              u.display_name AS author_name, u.avatar_color AS author_color
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       JOIN users u ON e.author_id = u.id
       WHERE e.id = ?`
    )
    .get(req.params.id);

  if (!row) return res.status(404).json({ error: '合集不存在' });
  if (row.notebook_owner_id !== req.user.id && !row.is_shared) {
    return res.status(403).json({ error: '无权查看此合集' });
  }
  res.json({ entry: hydrateEntries([row])[0] });
});

router.post('/entries', requireAuth, requireWriter, (req, res) => {
  const {
    notebookId,
    title = '',
    content = '',
    entryDate,
    endDate = '',
    coverPhotoId = null,
    mood = '',
    weather = '',
    location = '',
    tags = [],
    isPinned = false,
    isShared = false,
    photoIds = [],
    photoCaptions = {},
  } = req.body || {};

  const nb = db.prepare('SELECT * FROM notebooks WHERE id = ?').get(notebookId);
  if (!nb) return res.status(400).json({ error: '请选择有效的笔记本' });
  if (!canWriteNotebook(req.user, nb)) {
    return res.status(403).json({ error: '无权向该笔记本写入合集' });
  }

  const cleanTitle = String(title).trim().slice(0, 120);
  const cleanContent = String(content).trim();
  const validPhotoIds = Array.isArray(photoIds) ? photoIds.map(String).filter(Boolean) : [];
  if (!cleanTitle && !cleanContent && validPhotoIds.length === 0) {
    return res.status(400).json({ error: '请填写合集标题、细节内容或至少上传一张照片' });
  }

  const today = new Date();
  const fallbackDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(today.getDate()).padStart(2, '0')}`;
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(entryDate || ''))
    ? String(entryDate)
    : fallbackDate;
  const cleanEndDate =
    /^\d{4}-\d{2}-\d{2}$/.test(String(endDate || '')) && String(endDate) >= cleanDate
      ? String(endDate)
      : '';
  const cleanCoverId =
    coverPhotoId && validPhotoIds.includes(String(coverPhotoId))
      ? String(coverPhotoId)
      : validPhotoIds[0] || null;

  const cleanTags = JSON.stringify(parseTags(tags));

  const createTx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO entries (
          notebook_id, author_id, title, content, entry_date, end_date, cover_photo_id,
          mood, weather, location, tags, is_pinned, is_shared
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        nb.id,
        req.user.id,
        cleanTitle,
        cleanContent,
        cleanDate,
        cleanEndDate,
        cleanCoverId,
        String(mood).slice(0, 20),
        String(weather).slice(0, 20),
        String(location).trim().slice(0, 60),
        cleanTags,
        isPinned ? 1 : 0,
        isShared ? 1 : 0
      );

    const entryId = info.lastInsertRowid;
    const attach = db.prepare(
      'UPDATE photos SET entry_id = ?, sort_order = ?, caption = ? WHERE id = ? AND uploader_id = ? AND entry_id IS NULL'
    );
    validPhotoIds.forEach((pid, idx) => {
      const cap =
        photoCaptions && typeof photoCaptions[pid] === 'string'
          ? photoCaptions[pid].trim().slice(0, 300)
          : '';
      attach.run(entryId, idx, cap, pid, req.user.id);
    });
    return entryId;
  });

  const entryId = createTx();
  const row = db
    .prepare(
      `SELECT e.*,
              n.name AS notebook_name, n.icon AS notebook_icon,
              n.scope AS notebook_scope, n.is_baby_book,
              u.display_name AS author_name, u.avatar_color AS author_color
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       JOIN users u ON e.author_id = u.id
       WHERE e.id = ?`
    )
    .get(entryId);

  res.status(201).json({ entry: hydrateEntries([row])[0] });
});

router.put('/entries/:id', requireAuth, requireWriter, (req, res) => {
  const existing = db
    .prepare(
      'SELECT e.*, n.owner_id AS notebook_owner_id FROM entries e JOIN notebooks n ON e.notebook_id = n.id WHERE e.id = ?'
    )
    .get(req.params.id);
  if (!existing) return res.status(404).json({ error: '合集不存在' });
  if (existing.notebook_owner_id !== req.user.id) {
    return res.status(403).json({ error: '无权编辑该合集' });
  }

  const {
    notebookId = existing.notebook_id,
    title = existing.title,
    content = existing.content,
    entryDate = existing.entry_date,
    endDate = existing.end_date,
    coverPhotoId,
    mood = existing.mood,
    weather = existing.weather,
    location = existing.location,
    tags,
    isPinned,
    isShared,
    photoIds,
    photoCaptions,
  } = req.body || {};

  const nb = db.prepare('SELECT * FROM notebooks WHERE id = ?').get(notebookId);
  if (!nb || !canWriteNotebook(req.user, nb)) {
    return res.status(403).json({ error: '无权移动到该笔记本' });
  }

  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(entryDate || ''))
    ? String(entryDate)
    : existing.entry_date;
  const cleanEndDate =
    /^\d{4}-\d{2}-\d{2}$/.test(String(endDate || '')) && String(endDate) >= cleanDate
      ? String(endDate)
      : '';
  const cleanTags = tags !== undefined ? JSON.stringify(parseTags(tags)) : existing.tags;
  const pinnedVal = isPinned !== undefined ? (isPinned ? 1 : 0) : existing.is_pinned;
  const sharedVal = isShared !== undefined ? (isShared ? 1 : 0) : existing.is_shared;

  let nextCoverId =
    coverPhotoId !== undefined ? (coverPhotoId ? String(coverPhotoId) : null) : existing.cover_photo_id;
  if (Array.isArray(photoIds)) {
    const idList = photoIds.map(String);
    if (!nextCoverId || !idList.includes(nextCoverId)) {
      nextCoverId = idList[0] || null;
    }
  }

  const removedPhotos = [];
  const updateTx = db.transaction(() => {
    db.prepare(
      `UPDATE entries
       SET notebook_id = ?, title = ?, content = ?, entry_date = ?, end_date = ?, cover_photo_id = ?,
           mood = ?, weather = ?, location = ?, tags = ?, is_pinned = ?, is_shared = ?,
           updated_at = datetime('now', 'localtime')
       WHERE id = ?`
    ).run(
      nb.id,
      String(title).trim().slice(0, 120),
      String(content).trim(),
      cleanDate,
      cleanEndDate,
      nextCoverId,
      String(mood).slice(0, 20),
      String(weather).slice(0, 20),
      String(location).trim().slice(0, 60),
      cleanTags,
      pinnedVal,
      sharedVal,
      existing.id
    );

    if (Array.isArray(photoIds)) {
      const keepSet = new Set(photoIds.map(String));
      const currentPhotos = db
        .prepare('SELECT * FROM photos WHERE entry_id = ?')
        .all(existing.id);

      for (const p of currentPhotos) {
        if (!keepSet.has(p.id)) {
          removedPhotos.push(p);
          db.prepare('DELETE FROM photos WHERE id = ?').run(p.id);
        }
      }

      const attachOrReorder = db.prepare(
        `UPDATE photos SET entry_id = ?, sort_order = ?
         WHERE id = ? AND (entry_id = ? OR (entry_id IS NULL AND uploader_id = ?))`
      );
      const updateCaption = db.prepare('UPDATE photos SET caption = ? WHERE id = ? AND entry_id = ?');
      photoIds.map(String).forEach((pid, idx) => {
        attachOrReorder.run(existing.id, idx, pid, existing.id, req.user.id);
        if (photoCaptions && typeof photoCaptions[pid] === 'string') {
          updateCaption.run(photoCaptions[pid].trim().slice(0, 300), pid, existing.id);
        }
      });
    }
  });

  updateTx();
  for (const p of removedPhotos) {
    deletePhotoFiles(p);
  }

  const row = db
    .prepare(
      `SELECT e.*,
              n.name AS notebook_name, n.icon AS notebook_icon,
              n.scope AS notebook_scope, n.is_baby_book,
              u.display_name AS author_name, u.avatar_color AS author_color
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       JOIN users u ON e.author_id = u.id
       WHERE e.id = ?`
    )
    .get(existing.id);

  res.json({ entry: hydrateEntries([row])[0] });
});

// Quick-append newly uploaded photos directly into an existing collection
router.post('/entries/:id/photos', requireAuth, requireWriter, (req, res) => {
  const existing = db
    .prepare(
      'SELECT e.*, n.owner_id AS notebook_owner_id FROM entries e JOIN notebooks n ON e.notebook_id = n.id WHERE e.id = ?'
    )
    .get(req.params.id);
  if (!existing) return res.status(404).json({ error: '合集不存在' });
  if (existing.notebook_owner_id !== req.user.id) {
    return res.status(403).json({ error: '无权向该合集追加照片' });
  }

  const photoIds = Array.isArray(req.body?.photoIds)
    ? req.body.photoIds.map(String).filter(Boolean)
    : [];
  if (photoIds.length === 0) return res.status(400).json({ error: '没有可追加的照片' });

  const tx = db.transaction(() => {
    const maxRow = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM photos WHERE entry_id = ?')
      .get(existing.id);
    let nextOrder = (maxRow?.m ?? -1) + 1;

    const attach = db.prepare(
      'UPDATE photos SET entry_id = ?, sort_order = ? WHERE id = ? AND uploader_id = ? AND entry_id IS NULL'
    );
    for (const pid of photoIds) {
      attach.run(existing.id, nextOrder++, pid, req.user.id);
    }
    if (!existing.cover_photo_id && photoIds[0]) {
      db.prepare('UPDATE entries SET cover_photo_id = ? WHERE id = ?').run(
        photoIds[0],
        existing.id
      );
    }
    db.prepare("UPDATE entries SET updated_at = datetime('now', 'localtime') WHERE id = ?").run(
      existing.id
    );
  });
  tx();

  const row = db
    .prepare(
      `SELECT e.*,
              n.name AS notebook_name, n.icon AS notebook_icon,
              n.scope AS notebook_scope, n.is_baby_book,
              u.display_name AS author_name, u.avatar_color AS author_color
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       JOIN users u ON e.author_id = u.id
       WHERE e.id = ?`
    )
    .get(existing.id);
  res.json({ entry: hydrateEntries([row])[0] });
});

// One-tap big toggle button: share or unshare a collection with family
router.patch('/entries/:id/share', requireAuth, requireWriter, (req, res) => {
  const existing = db
    .prepare(
      'SELECT e.*, n.owner_id AS notebook_owner_id FROM entries e JOIN notebooks n ON e.notebook_id = n.id WHERE e.id = ?'
    )
    .get(req.params.id);
  if (!existing) return res.status(404).json({ error: '合集不存在' });
  if (existing.notebook_owner_id !== req.user.id) {
    return res.status(403).json({ error: '只有合集创建者可以开关共享' });
  }

  const nextShared = req.body?.isShared ? 1 : 0;
  db.prepare(
    "UPDATE entries SET is_shared = ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
  ).run(nextShared, existing.id);

  const row = db
    .prepare(
      `SELECT e.*,
              n.name AS notebook_name, n.icon AS notebook_icon,
              n.scope AS notebook_scope, n.is_baby_book,
              u.display_name AS author_name, u.avatar_color AS author_color
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       JOIN users u ON e.author_id = u.id
       WHERE e.id = ?`
    )
    .get(existing.id);
  res.json({ entry: hydrateEntries([row])[0] });
});

// Set any photo in a collection as the collection's cover photo
router.patch('/entries/:id/cover', requireAuth, requireWriter, (req, res) => {
  const existing = db
    .prepare(
      'SELECT e.*, n.owner_id AS notebook_owner_id FROM entries e JOIN notebooks n ON e.notebook_id = n.id WHERE e.id = ?'
    )
    .get(req.params.id);
  if (!existing) return res.status(404).json({ error: '合集不存在' });
  if (existing.notebook_owner_id !== req.user.id) {
    return res.status(403).json({ error: '无权修改该合集封面' });
  }

  const photoId = String(req.body?.photoId || '');
  const photo = db
    .prepare('SELECT id FROM photos WHERE id = ? AND entry_id = ?')
    .get(photoId, existing.id);
  if (!photo) return res.status(400).json({ error: '该照片不属于当前合集' });

  db.prepare(
    "UPDATE entries SET cover_photo_id = ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
  ).run(photo.id, existing.id);

  const row = db
    .prepare(
      `SELECT e.*,
              n.name AS notebook_name, n.icon AS notebook_icon,
              n.scope AS notebook_scope, n.is_baby_book,
              u.display_name AS author_name, u.avatar_color AS author_color
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       JOIN users u ON e.author_id = u.id
       WHERE e.id = ?`
    )
    .get(existing.id);
  res.json({ entry: hydrateEntries([row])[0] });
});

// One-tap big toggle button: share or unshare a collection with family
router.patch('/entries/:id/share', requireAuth, requireWriter, (req, res) => {
  const existing = db
    .prepare(
      'SELECT e.*, n.owner_id AS notebook_owner_id FROM entries e JOIN notebooks n ON e.notebook_id = n.id WHERE e.id = ?'
    )
    .get(req.params.id);
  if (!existing) return res.status(404).json({ error: '合集不存在' });
  if (existing.notebook_owner_id !== req.user.id) {
    return res.status(403).json({ error: '只有合集创建者可以开关共享' });
  }

  const nextShared = req.body?.isShared ? 1 : 0;
  db.prepare(
    "UPDATE entries SET is_shared = ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
  ).run(nextShared, existing.id);

  const row = db
    .prepare(
      `SELECT e.*,
              n.name AS notebook_name, n.icon AS notebook_icon,
              n.scope AS notebook_scope, n.is_baby_book,
              u.display_name AS author_name, u.avatar_color AS author_color
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       JOIN users u ON e.author_id = u.id
       WHERE e.id = ?`
    )
    .get(existing.id);
  res.json({ entry: hydrateEntries([row])[0] });
});

router.delete('/entries/:id', requireAuth, requireWriter, (req, res) => {
  const existing = db
    .prepare(
      'SELECT e.*, n.owner_id AS notebook_owner_id FROM entries e JOIN notebooks n ON e.notebook_id = n.id WHERE e.id = ?'
    )
    .get(req.params.id);
  if (!existing) return res.status(404).json({ error: '合集不存在' });
  if (existing.notebook_owner_id !== req.user.id) {
    return res.status(403).json({ error: '只能删除自己的合集' });
  }
  const photos = db.prepare('SELECT * FROM photos WHERE entry_id = ?').all(existing.id);
  for (const photo of photos) {
    deletePhotoFiles(photo);
  }
  db.prepare('DELETE FROM entries WHERE id = ?').run(existing.id);
  res.json({ ok: true });
});

// ---------- Admin: Family Members, Settings, Storage, Full Backup ----------

router.get('/admin/users', requireAuth, requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT u.*,
              (SELECT COUNT(*) FROM entries e WHERE e.author_id = u.id) AS entry_count,
              (SELECT COUNT(*) FROM photos p WHERE p.uploader_id = u.id AND p.entry_id IS NOT NULL) AS photo_count
       FROM users u
       ORDER BY u.id ASC`
    )
    .all();

  res.json({
    users: rows.map((u) => ({
      ...sanitizeUser(u),
      entryCount: u.entry_count,
      photoCount: u.photo_count,
    })),
  });
});

router.post('/admin/users', requireAuth, requireAdmin, (req, res) => {
  const { username, displayName, password, role = 'member', avatarColor } = req.body || {};
  const cleanUser = String(username || '').trim();
  const cleanName = String(displayName || '').trim() || cleanUser;
  const cleanPwd = String(password || '');
  const validRole = role === 'admin' ? 'admin' : 'member';

  if (!/^[a-zA-Z0-9_.-]{2,32}$/.test(cleanUser)) {
    return res.status(400).json({ error: '账号请使用 2~32 位字母、数字或下划线' });
  }
  if (cleanPwd.length < 6) {
    return res.status(400).json({ error: '初始密码至少 6 位' });
  }
  const dup = db.prepare('SELECT id FROM users WHERE username = ?').get(cleanUser);
  if (dup) {
    return res.status(409).json({ error: '该登录账号已存在' });
  }

  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const color = /^#[0-9a-fA-F]{6}$/.test(String(avatarColor || ''))
    ? avatarColor
    : AVATAR_COLORS[userCount % AVATAR_COLORS.length];

  const createTx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO users (username, display_name, password_hash, role, avatar_color)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(cleanUser, cleanName, hashPassword(cleanPwd), validRole, color);
    const uid = info.lastInsertRowid;

    db.prepare(
      `INSERT INTO notebooks (name, icon, description, scope, is_baby_book, owner_id, sort_order)
       VALUES (?, ?, ?, 'private', 1, ?, 1)`
    ).run('我的时光合集', '📷', '仅自己可见的专属照片与回忆合集', uid);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
  });

  const user = createTx();
  res.status(201).json({ user: sanitizeUser(user) });
});

router.put('/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: '成员不存在' });

  const { displayName, role, isActive, newPassword } = req.body || {};
  if (target.id === req.user.id && isActive === false) {
    return res.status(400).json({ error: '不能停用自己的管理员账号' });
  }
  if (target.id === req.user.id && role && role !== 'admin') {
    return res.status(400).json({ error: '不能降级当前登录的管理员账号' });
  }

  const nextName = displayName ? String(displayName).trim().slice(0, 24) : target.display_name;
  const nextRole = ['admin', 'member', 'viewer'].includes(role) ? role : target.role;
  const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : target.is_active;

  db.prepare('UPDATE users SET display_name = ?, role = ?, is_active = ? WHERE id = ?').run(
    nextName,
    nextRole,
    nextActive,
    target.id
  );

  if (newPassword && String(newPassword).length >= 6) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(newPassword),
      target.id
    );
  }

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(target.id);
  res.json({ user: sanitizeUser(updated) });
});

router.delete('/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: '成员不存在' });
  if (target.id === req.user.id) {
    return res.status(400).json({ error: '不能删除当前登录的管理员账号' });
  }
  // Delete photo files uploaded by this user OR residing in notebooks/entries owned by this user
  const photos = db
    .prepare(
      `SELECT DISTINCT p.* FROM photos p
       LEFT JOIN entries e ON p.entry_id = e.id
       LEFT JOIN notebooks n ON e.notebook_id = n.id
       WHERE p.uploader_id = ? OR e.author_id = ? OR n.owner_id = ?`
    )
    .all(target.id, target.id, target.id);
  for (const p of photos) {
    deletePhotoFiles(p);
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(target.id);
  res.json({ ok: true });
});

router.get('/admin/settings', requireAuth, requireAdmin, (_req, res) => {
  res.json({ settings: getSettings() });
});

router.put('/admin/settings', requireAuth, requireAdmin, (req, res) => {
  const settings = setSettings(req.body || {});
  res.json({ settings });
});

router.get('/admin/storage', requireAuth, (_req, res) => {
  res.json({ storage: getStorageStats() });
});

// Export ONLY the currently logged-in user's own collections + photos as a portable .zip
router.get('/backup/mine', requireAuth, async (req, res) => {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  const safeUser = String(req.user.username || 'user').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `xiaojia-${safeUser}-${stamp}.zip`;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`
  );

  const archive = archiver('zip', { zlib: { level: 5 } });
  archive.on('error', () => {
    if (!res.headersSent) res.status(500).end();
  });
  archive.pipe(res);

  const myEntries = db
    .prepare(
      `SELECT e.*, n.name AS notebook_name
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       WHERE n.owner_id = ?
       ORDER BY e.entry_date DESC, e.id DESC`
    )
    .all(req.user.id);

  const photoStmt = db.prepare(
    'SELECT * FROM photos WHERE entry_id = ? ORDER BY sort_order ASC, created_at ASC'
  );
  const safeFolder = (s) => String(s || '未分类').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);

  archive.append(
    `小家时光 个人合集备份 (${req.user.display_name} · ${stamp})\n\n目录说明：\n- markdown/ : 你的全部合集文字记录\n- photos/   : 你的全部高清及原图照片\n`,
    { name: 'README.txt' }
  );

  const addedPhotoPaths = new Set();
  for (const e of myEntries) {
    const photos = photoStmt.all(e.id);
    const nbDir = safeFolder(e.notebook_name);
    const titlePart = safeFolder(e.title || `合集_${e.id}`);
    const tags = parseTags(e.tags);
    const dateLine = e.end_date ? `${e.entry_date} ~ ${e.end_date}` : e.entry_date;
    const lines = [`# ${e.title || e.entry_date}`, '', `- **日期**：${dateLine}`];
    if (e.location) lines.push(`- **地点**：${e.location}`);
    if (e.mood) lines.push(`- **心情**：${e.mood}`);
    if (e.weather) lines.push(`- **天气**：${e.weather}`);
    if (tags.length) lines.push(`- **标签**：${tags.map((t) => `#${t}`).join(' ')}`);
    lines.push('', e.content || '', '');

    if (photos.length > 0) {
      lines.push('## 照片', '');
      for (const p of photos) {
        const bestRel = p.original_path || p.video_path || p.hd_path;
        lines.push(`![${p.original_filename || p.id}](../../photos/${bestRel})`);
        for (const rel of [p.hd_path, p.video_path, p.original_path]) {
          if (!rel || addedPhotoPaths.has(rel)) continue;
          const abs = path.resolve(UPLOADS_DIR, rel);
          if (fs.existsSync(abs)) {
            addedPhotoPaths.add(rel);
            archive.file(abs, { name: `photos/${rel}` });
          }
        }
      }
      lines.push('');
    }
    archive.append(lines.join('\n'), {
      name: `markdown/${nbDir}/${e.entry_date}_${e.id}_${titlePart}.md`,
    });
  }

  await archive.finalize();
});

// Stream a complete self-contained backup (.zip) with readable Markdown + all photos + SQLite DB
router.get('/admin/backup', requireAuth, requireAdmin, async (_req, res) => {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  const filename = `xiaojia-backup-${stamp}.zip`;

  const snapshotPath = path.join(TMP_DIR, `backup-${stamp}.db`);
  try {
    await db.backup(snapshotPath);
  } catch (err) {
    return res.status(500).json({ error: `创建数据库快照失败: ${err.message}` });
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`
  );

  const archive = archiver('zip', { zlib: { level: 5 } });
  archive.on('error', () => {
    if (!res.headersSent) res.status(500).end();
  });
  res.on('close', () => {
    if (fs.existsSync(snapshotPath)) {
      try {
        fs.unlinkSync(snapshotPath);
      } catch (_) {}
    }
  });

  archive.pipe(res);

  // 1. README
  archive.append(
    `小家时光 完整数据备份 (${stamp})\n\n目录说明：\n- markdown/ : 所有日记已导出为纯文本 Markdown 文件，永久可读\n- photos/   : 所有高清照片及已保留的原图\n- database/ : SQLite 完整数据库文件 (diary.db)，可用于迁移恢复到新服务器\n`,
    { name: 'README.txt' }
  );

  // 2. Database snapshot
  archive.file(snapshotPath, { name: 'database/diary.db' });

  // 3. Human-readable Markdown + photos
  const allEntries = db
    .prepare(
      `SELECT e.*, n.name AS notebook_name, u.display_name AS author_name
       FROM entries e
       JOIN notebooks n ON e.notebook_id = n.id
       JOIN users u ON e.author_id = u.id
       ORDER BY e.entry_date DESC, e.id DESC`
    )
    .all();

  const photoStmt = db.prepare(
    'SELECT * FROM photos WHERE entry_id = ? ORDER BY sort_order ASC, created_at ASC'
  );

  const safeFolder = (s) => String(s || '未分类').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);

  for (const e of allEntries) {
    const photos = photoStmt.all(e.id);
    const nbDir = safeFolder(e.notebook_name);
    const titlePart = safeFolder(e.title || `日记_${e.id}`);
    const tags = parseTags(e.tags);
    const dateLine = e.end_date ? `${e.entry_date} ~ ${e.end_date}` : e.entry_date;
    const lines = [
      `# ${e.title || e.entry_date}`,
      '',
      `- **日期**：${dateLine}`,
      `- **记录人**：${e.author_name}`,
      `- **笔记本**：${e.notebook_name}`,
    ];
    if (e.mood) lines.push(`- **心情**：${e.mood}`);
    if (e.weather) lines.push(`- **天气**：${e.weather}`);
    if (e.location) lines.push(`- **地点**：${e.location}`);
    if (tags.length) lines.push(`- **标签**：${tags.map((t) => `#${t}`).join(' ')}`);
    lines.push('', e.content || '', '');

    if (photos.length > 0) {
      lines.push('## 合集照片', '');
      for (const p of photos) {
        const bestRel = p.original_path || p.hd_path;
        lines.push(`![${p.original_filename || p.id}](../../photos/${bestRel})`);
        if (p.caption) lines.push(`> ${p.caption}`);
        lines.push('');
      }
    }

    archive.append(lines.join('\n'), {
      name: `markdown/${nbDir}/${e.entry_date}_${e.id}_${titlePart}.md`,
    });
  }

  // 4. All media files (HD + video + original)
  const allPhotos = db.prepare('SELECT * FROM photos WHERE entry_id IS NOT NULL').all();
  for (const p of allPhotos) {
    for (const rel of [p.hd_path, p.video_path, p.original_path]) {
      if (!rel) continue;
      const abs = path.resolve(UPLOADS_DIR, rel);
      if (fs.existsSync(abs)) {
        archive.file(abs, { name: `photos/${rel}` });
      }
    }
  }

  await archive.finalize();
});

module.exports = router;
