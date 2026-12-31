const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const sharp = require('sharp');
const exifr = require('exifr');
const { DATA_DIR, UPLOADS_DIR, TMP_DIR, DB_PATH } = require('./config');
const { db, getSettings } = require('./db');

const SAFE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.heic',
  '.heif',
  '.avif',
]);

function formatLocalDateTime(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

async function extractExif(filePath) {
  try {
    const data = await exifr.parse(filePath, {
      pick: ['DateTimeOriginal', 'CreateDate', 'Make', 'Model'],
    });
    if (!data) return { takenAt: null, cameraModel: '' };
    const dt = data.DateTimeOriginal || data.CreateDate || null;
    const takenAt = dt ? formatLocalDateTime(new Date(dt)) : null;
    const make = (data.Make || '').trim();
    const model = (data.Model || '').trim();
    let cameraModel = '';
    if (make && model) {
      cameraModel = model.toLowerCase().startsWith(make.toLowerCase())
        ? model
        : `${make} ${model}`;
    } else {
      cameraModel = model || make;
    }
    return { takenAt, cameraModel: cameraModel.slice(0, 80) };
  } catch (_err) {
    return { takenAt: null, cameraModel: '' };
  }
}

async function processUploadedPhoto(file, uploaderId, keepOriginal = false) {
  const settings = getSettings();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  const { takenAt, cameraModel } = await extractExif(file.path);

  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const relDir = path.join(year, month);
  const absDir = path.join(UPLOADS_DIR, relDir);
  fs.mkdirSync(absDir, { recursive: true });

  const thumbRel = path.join(relDir, `${id}_thumb.webp`);
  const hdRel = path.join(relDir, `${id}_hd.webp`);
  const thumbAbs = path.join(UPLOADS_DIR, thumbRel);
  const hdAbs = path.join(UPLOADS_DIR, hdRel);

  let sourcePath = file.path;
  let convertedTmpPath = null;

  try {
    // Generate HD display WebP (auto-rotated by EXIF)
    let hdInfo;
    try {
      hdInfo = await sharp(sourcePath, { failOn: 'none' })
        .rotate()
        .resize({
          width: settings.maxImagePx,
          height: settings.maxImagePx,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: settings.webpQuality, effort: 4 })
        .toFile(hdAbs);
    } catch (sharpErr) {
      // Fallback for iPhone HEIC/HEIF files when libvips lacks HEVC decoder
      const isHeic =
        /\.(heic|heif)$/i.test(file.originalname || '') ||
        /heic|heif/i.test(file.mimetype || '') ||
        /heif/i.test(sharpErr.message || '');
      if (!isHeic) throw sharpErr;

      convertedTmpPath = path.join(TMP_DIR, `${id}_conv.jpg`);
      if (process.platform === 'darwin') {
        execFileSync('sips', ['-s', 'format', 'jpeg', file.path, '--out', convertedTmpPath], {
          stdio: 'ignore',
        });
      } else {
        execFileSync('heif-convert', ['-q', '92', file.path, convertedTmpPath], {
          stdio: 'ignore',
        });
      }
      sourcePath = convertedTmpPath;
      hdInfo = await sharp(sourcePath, { failOn: 'none' })
        .rotate()
        .resize({
          width: settings.maxImagePx,
          height: settings.maxImagePx,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: settings.webpQuality, effort: 4 })
        .toFile(hdAbs);
    }

    // Generate lightweight thumbnail WebP for instant timeline & gallery loading
    const thumbInfo = await sharp(hdAbs)
      .resize({
        width: 480,
        height: 480,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 78, effort: 4 })
      .toFile(thumbAbs);

    let origRel = null;
    let origSize = 0;
    if (keepOriginal) {
      const rawExt = path.extname(file.originalname || '').toLowerCase();
      const safeExt = SAFE_EXTENSIONS.has(rawExt) ? rawExt : '.jpg';
      origRel = path.join(relDir, `${id}_orig${safeExt}`);
      const origAbs = path.join(UPLOADS_DIR, origRel);
      fs.copyFileSync(file.path, origAbs);
      origSize = fs.statSync(origAbs).size;
    }

    const originalFilename = Buffer.from(file.originalname || 'photo.jpg', 'latin1')
      .toString('utf8')
      .replace(/[/\\]/g, '_')
      .slice(0, 120);

    const record = {
      id,
      entry_id: null,
      uploader_id: uploaderId,
      original_filename: originalFilename || 'photo.jpg',
      mime_type: file.mimetype || 'image/jpeg',
      width: hdInfo.width || 0,
      height: hdInfo.height || 0,
      thumb_path: thumbRel.replace(/\\/g, '/'),
      hd_path: hdRel.replace(/\\/g, '/'),
      original_path: origRel ? origRel.replace(/\\/g, '/') : null,
      thumb_size: thumbInfo.size || 0,
      hd_size: hdInfo.size || 0,
      original_size: origSize,
      taken_at: takenAt,
      camera_model: cameraModel,
      sort_order: 0,
    };

    db.prepare(
      `INSERT INTO photos (
        id, entry_id, uploader_id, original_filename, mime_type,
        width, height, thumb_path, hd_path, original_path,
        thumb_size, hd_size, original_size, taken_at, camera_model, sort_order
      ) VALUES (
        @id, @entry_id, @uploader_id, @original_filename, @mime_type,
        @width, @height, @thumb_path, @hd_path, @original_path,
        @thumb_size, @hd_size, @original_size, @taken_at, @camera_model, @sort_order
      )`
    ).run(record);

    return formatPhotoResponse(record);
  } catch (err) {
    // Roll back partially written files if conversion fails
    for (const p of [thumbAbs, hdAbs]) {
      if (fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch (_) {}
      }
    }
    throw err;
  } finally {
    if (convertedTmpPath && fs.existsSync(convertedTmpPath)) {
      try {
        fs.unlinkSync(convertedTmpPath);
      } catch (_) {}
    }
    if (file.path && fs.existsSync(file.path)) {
      try {
        fs.unlinkSync(file.path);
      } catch (_) {}
    }
  }
}

function formatPhotoResponse(p) {
  return {
    id: p.id,
    entryId: p.entry_id,
    originalFilename: p.original_filename,
    width: p.width,
    height: p.height,
    thumbUrl: `/api/photos/${p.id}/thumb`,
    hdUrl: `/api/photos/${p.id}/hd`,
    originalUrl: p.original_path ? `/api/photos/${p.id}/original` : null,
    hasOriginal: Boolean(p.original_path),
    thumbSize: p.thumb_size,
    hdSize: p.hd_size,
    originalSize: p.original_size,
    takenAt: p.taken_at,
    cameraModel: p.camera_model,
    caption: p.caption || '',
    sortOrder: p.sort_order,
    createdAt: p.created_at,
  };
}

function safeUnlinkUpload(relPath) {
  if (!relPath) return;
  const full = path.resolve(UPLOADS_DIR, relPath);
  if (!full.startsWith(UPLOADS_DIR)) return;
  if (fs.existsSync(full)) {
    try {
      fs.unlinkSync(full);
    } catch (_) {}
  }
}

function deletePhotoFiles(photo) {
  if (!photo) return;
  safeUnlinkUpload(photo.thumb_path);
  safeUnlinkUpload(photo.hd_path);
  safeUnlinkUpload(photo.original_path);
}

function cleanupOrphanDraftPhotos() {
  const orphans = db
    .prepare(
      "SELECT * FROM photos WHERE entry_id IS NULL AND created_at < datetime('now', 'localtime', '-24 hours')"
    )
    .all();
  if (orphans.length === 0) return 0;
  const del = db.prepare('DELETE FROM photos WHERE id = ?');
  for (const photo of orphans) {
    deletePhotoFiles(photo);
    del.run(photo.id);
  }
  return orphans.length;
}

function getStorageStats() {
  const photoAgg = db
    .prepare(
      `SELECT
        COUNT(*) AS photo_count,
        COALESCE(SUM(thumb_size), 0) AS thumb_bytes,
        COALESCE(SUM(hd_size), 0) AS hd_bytes,
        COALESCE(SUM(original_size), 0) AS original_bytes,
        SUM(CASE WHEN original_path IS NOT NULL THEN 1 ELSE 0 END) AS original_count
      FROM photos
      WHERE entry_id IS NOT NULL`
    )
    .get();

  const entryCount = db.prepare('SELECT COUNT(*) AS c FROM entries').get().c;
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;

  let dbBytes = 0;
  try {
    dbBytes = fs.statSync(DB_PATH).size;
  } catch (_) {}

  let diskTotal = 0;
  let diskFree = 0;
  try {
    const stat = fs.statfsSync(DATA_DIR);
    diskTotal = stat.blocks * stat.bsize;
    diskFree = stat.bavail * stat.bsize;
  } catch (_) {}

  const usedByApp =
    (photoAgg.thumb_bytes || 0) +
    (photoAgg.hd_bytes || 0) +
    (photoAgg.original_bytes || 0) +
    dbBytes;

  // Estimate remaining photos at ~300KB average (hd + thumb)
  const avgPhotoBytes = 320 * 1024;
  const estimatedRemainingPhotos =
    diskFree > 0 ? Math.floor((diskFree * 0.85) / avgPhotoBytes) : 0;

  return {
    entryCount,
    userCount,
    photoCount: photoAgg.photo_count || 0,
    originalCount: photoAgg.original_count || 0,
    thumbBytes: photoAgg.thumb_bytes || 0,
    hdBytes: photoAgg.hd_bytes || 0,
    originalBytes: photoAgg.original_bytes || 0,
    dbBytes,
    usedByAppBytes: usedByApp,
    diskTotalBytes: diskTotal,
    diskFreeBytes: diskFree,
    estimatedRemainingPhotos,
  };
}

module.exports = {
  processUploadedPhoto,
  formatPhotoResponse,
  deletePhotoFiles,
  cleanupOrphanDraftPhotos,
  getStorageStats,
};
