const Database = require('better-sqlite3');
const { DB_PATH } = require('./config');

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'member', 'viewer')) DEFAULT 'member',
    avatar_color TEXT NOT NULL DEFAULT '#D96B43',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notebooks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '📖',
    description TEXT NOT NULL DEFAULT '',
    scope TEXT NOT NULL CHECK(scope IN ('private', 'shared')) DEFAULT 'private',
    is_baby_book INTEGER NOT NULL DEFAULT 0,
    owner_id INTEGER NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    notebook_id INTEGER NOT NULL,
    author_id INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    entry_date TEXT NOT NULL,
    mood TEXT NOT NULL DEFAULT '',
    weather TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]',
    is_pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (notebook_id) REFERENCES notebooks(id) ON DELETE CASCADE,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS photos (
    id TEXT PRIMARY KEY,
    entry_id INTEGER,
    uploader_id INTEGER NOT NULL,
    original_filename TEXT NOT NULL DEFAULT '',
    mime_type TEXT NOT NULL DEFAULT 'image/webp',
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    thumb_path TEXT NOT NULL,
    hd_path TEXT NOT NULL,
    original_path TEXT,
    thumb_size INTEGER NOT NULL DEFAULT 0,
    hd_size INTEGER NOT NULL DEFAULT 0,
    original_size INTEGER NOT NULL DEFAULT 0,
    taken_at TEXT,
    camera_model TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (entry_id) REFERENCES entries(id) ON DELETE CASCADE,
    FOREIGN KEY (uploader_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_entries_nb_date ON entries(notebook_id, entry_date DESC, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_entries_date ON entries(entry_date DESC, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_entries_author ON entries(author_id);
  CREATE INDEX IF NOT EXISTS idx_photos_entry ON photos(entry_id, sort_order ASC);
  CREATE INDEX IF NOT EXISTS idx_photos_created ON photos(created_at DESC);
`);

// Idempotent V2 migrations for Collection mode (safe on existing databases)
function ensureColumn(table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('entries', 'end_date', "TEXT NOT NULL DEFAULT ''");
ensureColumn('entries', 'cover_photo_id', 'TEXT');
ensureColumn('entries', 'is_shared', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('photos', 'caption', "TEXT NOT NULL DEFAULT ''");
ensureColumn('photos', 'std_path', 'TEXT');
ensureColumn('photos', 'std_size', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('photos', 'media_type', "TEXT NOT NULL DEFAULT 'image'");
ensureColumn('photos', 'video_path', 'TEXT');
ensureColumn('photos', 'video_size', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('photos', 'duration', 'REAL NOT NULL DEFAULT 0');

// V3: Strictly independent per-account spaces (convert any legacy shared notebooks to owner's private space)
db.exec("UPDATE notebooks SET scope = 'private' WHERE scope = 'shared'");
// Ensure every existing user has at least one personal notebook
const usersWithoutNb = db
  .prepare(
    'SELECT id FROM users WHERE id NOT IN (SELECT DISTINCT owner_id FROM notebooks)'
  )
  .all();
for (const u of usersWithoutNb) {
  db.prepare(
    `INSERT INTO notebooks (name, icon, description, scope, is_baby_book, owner_id, sort_order)
     VALUES ('我的时光合集', '📷', '仅自己可见的专属照片与回忆合集', 'private', 1, ?, 1)`
  ).run(u.id);
}

const DEFAULT_SETTINGS = {
  site_name: '小家时光',
  baby_name: '小宝贝',
  baby_birthday: '',
  default_keep_original: 'false',
  max_image_px: '2048',
  webp_quality: '84',
};

function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return {
    siteName: map.site_name,
    babyName: map.baby_name,
    babyBirthday: map.baby_birthday,
    defaultKeepOriginal: map.default_keep_original === 'true',
    maxImagePx: Math.max(1024, Math.min(4096, Number(map.max_image_px) || 2048)),
    webpQuality: Math.max(60, Math.min(95, Number(map.webp_quality) || 84)),
  };
}

function setSettings(updates) {
  const upsert = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  const tx = db.transaction((items) => {
    for (const [k, v] of items) {
      upsert.run(k, String(v));
    }
  });
  const pairs = [];
  if (updates.siteName !== undefined) pairs.push(['site_name', String(updates.siteName).trim() || '小家时光']);
  if (updates.babyName !== undefined) pairs.push(['baby_name', String(updates.babyName).trim()]);
  if (updates.babyBirthday !== undefined) pairs.push(['baby_birthday', String(updates.babyBirthday).trim()]);
  if (updates.defaultKeepOriginal !== undefined) {
    pairs.push(['default_keep_original', updates.defaultKeepOriginal ? 'true' : 'false']);
  }
  if (updates.maxImagePx !== undefined) {
    const n = Math.max(1024, Math.min(4096, Number(updates.maxImagePx) || 2048));
    pairs.push(['max_image_px', String(n)]);
  }
  if (updates.webpQuality !== undefined) {
    const q = Math.max(60, Math.min(95, Number(updates.webpQuality) || 84));
    pairs.push(['webp_quality', String(q)]);
  }
  if (pairs.length > 0) tx(pairs);
  return getSettings();
}

function sanitizeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    role: u.role,
    avatarColor: u.avatar_color,
    isActive: Boolean(u.is_active),
    createdAt: u.created_at,
  };
}

function canViewNotebook(user, nb) {
  if (!user || !nb) return false;
  return nb.owner_id === user.id;
}

function canWriteNotebook(user, nb) {
  if (!user || !nb) return false;
  if (user.role === 'viewer') return false;
  return nb.owner_id === user.id;
}

function getAccessibleNotebookIds(user) {
  if (!user) return [];
  return db
    .prepare('SELECT id FROM notebooks WHERE owner_id = ?')
    .all(user.id)
    .map((r) => r.id);
}

module.exports = {
  db,
  getSettings,
  setSettings,
  sanitizeUser,
  canViewNotebook,
  canWriteNotebook,
  getAccessibleNotebookIds,
};
