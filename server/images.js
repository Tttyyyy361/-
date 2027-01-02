const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, execFileSync } = require('child_process');
const { promisify } = require('util');
const sharp = require('sharp');
const exifr = require('exifr');
const { DATA_DIR, UPLOADS_DIR, TMP_DIR, DB_PATH } = require('./config');
const { db, getSettings } = require('./db');

const execFileAsync = promisify(execFile);

const SAFE_IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.heic',
  '.heif',
  '.avif',
]);

const SAFE_VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.m4v', '.webm', '.3gp']);

let ffmpegAvailable = null;
function hasFfmpeg() {
  if (ffmpegAvailable !== null) return ffmpegAvailable;
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    ffmpegAvailable = true;
  } catch (_) {
    ffmpegAvailable = false;
  }
  return ffmpegAvailable;
}

function isVideoFile(file) {
  if (file.mimetype && file.mimetype.startsWith('video/')) return true;
  const ext = path.extname(file.originalname || '').toLowerCase();
  return SAFE_VIDEO_EXTENSIONS.has(ext);
}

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

async function probeVideoMeta(filePath) {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'quiet',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { timeout: 15000 }
    );
    const info = JSON.parse(stdout || '{}');
    const vStream = (info.streams || []).find((s) => s.codec_type === 'video') || {};
    const duration = Number(info.format?.duration || vStream.duration || 0) || 0;
    const creationTag = info.format?.tags?.creation_time || vStream.tags?.creation_time || null;
    const takenAt = creationTag ? formatLocalDateTime(new Date(creationTag)) : null;
    return {
      width: Number(vStream.width || 0),
      height: Number(vStream.height || 0),
      duration: Math.round(duration * 10) / 10,
      takenAt,
    };
  } catch (_) {
    return { width: 0, height: 0, duration: 0, takenAt: null };
  }
}

async function createPlaceholderPoster(destAbs, width = 720, height = 480) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="#2C2623"/>
    <circle cx="${width / 2}" cy="${height / 2}" r="54" fill="#D96B43"/>
    <polygon points="${width / 2 - 16},${height / 2 - 24} ${width / 2 - 16},${height / 2 + 24} ${width / 2 + 26},${height / 2}" fill="#FFFFFF"/>
  </svg>`;
  return sharp(Buffer.from(svg)).webp({ quality: 80 }).toFile(destAbs);
}

async function processUploadedVideo(file, uploaderId, keepOriginal = false) {
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  const now = new Date();
  const relDir = path.join(String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'));
  const absDir = path.join(UPLOADS_DIR, relDir);
  fs.mkdirSync(absDir, { recursive: true });

  const thumbRel = path.join(relDir, `${id}_thumb.webp`);
  const hdRel = path.join(relDir, `${id}_poster.webp`);
  const videoRel = path.join(relDir, `${id}_video.mp4`);
  const thumbAbs = path.join(UPLOADS_DIR, thumbRel);
  const hdAbs = path.join(UPLOADS_DIR, hdRel);
  const videoAbs = path.join(UPLOADS_DIR, videoRel);
  const rawFrameTmp = path.join(TMP_DIR, `${id}_frame.jpg`);

  try {
    let meta = { width: 0, height: 0, duration: 0, takenAt: null };
    let thumbInfo = { size: 0 };
    let hdInfo = { width: 0, height: 0, size: 0 };

    if (hasFfmpeg()) {
      meta = await probeVideoMeta(file.path);

      // 1. Transcode to crisp 720p H.264 MP4 with faststart so 3M bandwidth streams instantly with zero buffering
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          file.path,
          '-vf',
          "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2",
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '26',
          '-maxrate',
          '2200k',
          '-bufsize',
          '4400k',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '96k',
          '-movflags',
          '+faststart',
          videoAbs,
        ],
        { timeout: 10 * 60 * 1000, maxBuffer: 10 * 1024 * 1024 }
      );

      // 2. Extract poster frame at 0.3s (fallback 0s for very short clips)
      try {
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-ss',
            meta.duration > 1 ? '0.5' : '0',
            '-i',
            videoAbs,
            '-frames:v',
            '1',
            '-q:v',
            '3',
            rawFrameTmp,
          ],
          { timeout: 20000 }
        );
      } catch (_) {}

      if (fs.existsSync(rawFrameTmp)) {
        hdInfo = await sharp(rawFrameTmp)
          .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toFile(hdAbs);
        thumbInfo = await sharp(hdAbs)
          .resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 76 })
          .toFile(thumbAbs);
      } else {
        hdInfo = await createPlaceholderPoster(hdAbs);
        thumbInfo = await sharp(hdAbs).resize(480).webp({ quality: 76 }).toFile(thumbAbs);
      }
    } else {
      // Fallback when ffmpeg is unavailable (e.g. local dev without ffmpeg)
      fs.copyFileSync(file.path, videoAbs);
      hdInfo = await createPlaceholderPoster(hdAbs);
      thumbInfo = await sharp(hdAbs).resize(480).webp({ quality: 76 }).toFile(thumbAbs);
    }

    const videoSize = fs.statSync(videoAbs).size;

    let origRel = null;
    let origSize = 0;
    if (keepOriginal) {
      const rawExt = path.extname(file.originalname || '').toLowerCase();
      const safeExt = SAFE_VIDEO_EXTENSIONS.has(rawExt) ? rawExt : '.mp4';
      origRel = path.join(relDir, `${id}_orig${safeExt}`);
      const origAbs = path.join(UPLOADS_DIR, origRel);
      fs.copyFileSync(file.path, origAbs);
      origSize = fs.statSync(origAbs).size;
    }

    const originalFilename = Buffer.from(file.originalname || 'video.mp4', 'latin1')
      .toString('utf8')
      .replace(/[/\\]/g, '_')
      .slice(0, 120);

    const record = {
      id,
      entry_id: null,
      uploader_id: uploaderId,
      original_filename: originalFilename || 'video.mp4',
      mime_type: 'video/mp4',
      media_type: 'video',
      width: hdInfo.width || meta.width || 0,
      height: hdInfo.height || meta.height || 0,
      thumb_path: thumbRel.replace(/\\/g, '/'),
      std_path: hdRel.replace(/\\/g, '/'),
      hd_path: hdRel.replace(/\\/g, '/'),
      video_path: videoRel.replace(/\\/g, '/'),
      original_path: origRel ? origRel.replace(/\\/g, '/') : null,
      thumb_size: thumbInfo.size || 0,
      std_size: hdInfo.size || 0,
      hd_size: hdInfo.size || 0,
      video_size: videoSize,
      original_size: origSize,
      duration: meta.duration || 0,
      taken_at: meta.takenAt,
      camera_model: '',
      sort_order: 0,
    };

    db.prepare(
      `INSERT INTO photos (
        id, entry_id, uploader_id, original_filename, mime_type, media_type,
        width, height, thumb_path, std_path, hd_path, video_path, original_path,
        thumb_size, std_size, hd_size, video_size, original_size, duration,
        taken_at, camera_model, sort_order
      ) VALUES (
        @id, @entry_id, @uploader_id, @original_filename, @mime_type, @media_type,
        @width, @height, @thumb_path, @std_path, @hd_path, @video_path, @original_path,
        @thumb_size, @std_size, @hd_size, @video_size, @original_size, @duration,
        @taken_at, @camera_model, @sort_order
      )`
    ).run(record);

    return formatPhotoResponse(record);
  } catch (err) {
    for (const p of [thumbAbs, hdAbs, videoAbs]) {
      if (fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch (_) {}
      }
    }
    throw err;
  } finally {
    for (const p of [rawFrameTmp, file.path]) {
      if (p && fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch (_) {}
      }
    }
  }
}

async function processUploadedPhoto(file, uploaderId, keepOriginal = false) {
  if (isVideoFile(file)) {
    return processUploadedVideo(file, uploaderId, keepOriginal);
  }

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
  const stdRel = path.join(relDir, `${id}_std.webp`);
  const hdRel = path.join(relDir, `${id}_hd.webp`);
  const thumbAbs = path.join(UPLOADS_DIR, thumbRel);
  const stdAbs = path.join(UPLOADS_DIR, stdRel);
  const hdAbs = path.join(UPLOADS_DIR, hdRel);

  let sourcePath = file.path;
  let convertedTmpPath = null;

  try {
    // 1. Generate HD display WebP (auto-rotated by EXIF, up to 2048px ~250KB)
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

    // 2. Generate fast-loading Standard WebP (960px ~65KB -> instant scrolling over 3M bandwidth!)
    const stdInfo = await sharp(hdAbs)
      .resize({
        width: 960,
        height: 960,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 76, effort: 4 })
      .toFile(stdAbs);

    // 3. Generate lightweight thumbnail WebP (480px ~35KB for covers & grids)
    const thumbInfo = await sharp(stdAbs)
      .resize({
        width: 480,
        height: 480,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 75, effort: 4 })
      .toFile(thumbAbs);

    let origRel = null;
    let origSize = 0;
    if (keepOriginal) {
      const rawExt = path.extname(file.originalname || '').toLowerCase();
      const safeExt = SAFE_IMAGE_EXTENSIONS.has(rawExt) ? rawExt : '.jpg';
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
      media_type: 'image',
      width: hdInfo.width || 0,
      height: hdInfo.height || 0,
      thumb_path: thumbRel.replace(/\\/g, '/'),
      std_path: stdRel.replace(/\\/g, '/'),
      hd_path: hdRel.replace(/\\/g, '/'),
      video_path: null,
      original_path: origRel ? origRel.replace(/\\/g, '/') : null,
      thumb_size: thumbInfo.size || 0,
      std_size: stdInfo.size || 0,
      hd_size: hdInfo.size || 0,
      video_size: 0,
      original_size: origSize,
      duration: 0,
      taken_at: takenAt,
      camera_model: cameraModel,
      sort_order: 0,
    };

    db.prepare(
      `INSERT INTO photos (
        id, entry_id, uploader_id, original_filename, mime_type, media_type,
        width, height, thumb_path, std_path, hd_path, video_path, original_path,
        thumb_size, std_size, hd_size, video_size, original_size, duration,
        taken_at, camera_model, sort_order
      ) VALUES (
        @id, @entry_id, @uploader_id, @original_filename, @mime_type, @media_type,
        @width, @height, @thumb_path, @std_path, @hd_path, @video_path, @original_path,
        @thumb_size, @std_size, @hd_size, @video_size, @original_size, @duration,
        @taken_at, @camera_model, @sort_order
      )`
    ).run(record);

    return formatPhotoResponse(record);
  } catch (err) {
    for (const p of [thumbAbs, stdAbs, hdAbs]) {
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

/**
 * Lazily generates a fast 960px standard preview for legacy photos uploaded before std_path existed.
 */
async function ensureStandardPreview(photo) {
  if (photo.std_path) {
    const abs = path.resolve(UPLOADS_DIR, photo.std_path);
    if (abs.startsWith(UPLOADS_DIR) && fs.existsSync(abs)) {
      return abs;
    }
  }
  const hdAbs = path.resolve(UPLOADS_DIR, photo.hd_path);
  if (!hdAbs.startsWith(UPLOADS_DIR) || !fs.existsSync(hdAbs)) return null;

  const stdRel = photo.hd_path.replace(/_hd\.webp$/i, '_std.webp');
  const finalStdRel = stdRel === photo.hd_path ? `${photo.id}_std.webp` : stdRel;
  const stdAbs = path.resolve(UPLOADS_DIR, finalStdRel);
  if (!stdAbs.startsWith(UPLOADS_DIR)) return hdAbs;

  try {
    const info = await sharp(hdAbs)
      .resize({ width: 960, height: 960, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 76, effort: 4 })
      .toFile(stdAbs);
    db.prepare('UPDATE photos SET std_path = ?, std_size = ? WHERE id = ?').run(
      finalStdRel.replace(/\\/g, '/'),
      info.size || 0,
      photo.id
    );
    return stdAbs;
  } catch (_) {
    return hdAbs;
  }
}

function formatPhotoResponse(p) {
  const isVideo = p.media_type === 'video' || Boolean(p.video_path);
  return {
    id: p.id,
    entryId: p.entry_id,
    mediaType: isVideo ? 'video' : 'image',
    originalFilename: p.original_filename,
    width: p.width,
    height: p.height,
    duration: p.duration || 0,
    thumbUrl: `/api/photos/${p.id}/thumb`,
    stdUrl: `/api/photos/${p.id}/std`,
    hdUrl: `/api/photos/${p.id}/hd`,
    videoUrl: isVideo ? `/api/photos/${p.id}/video` : null,
    originalUrl: p.original_path ? `/api/photos/${p.id}/original` : null,
    hasOriginal: Boolean(p.original_path),
    thumbSize: p.thumb_size || 0,
    stdSize: p.std_size || 0,
    hdSize: p.hd_size || 0,
    videoSize: p.video_size || 0,
    originalSize: p.original_size || 0,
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
  safeUnlinkUpload(photo.std_path);
  safeUnlinkUpload(photo.hd_path);
  safeUnlinkUpload(photo.video_path);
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
        SUM(CASE WHEN media_type = 'video' THEN 1 ELSE 0 END) AS video_count,
        COALESCE(SUM(thumb_size), 0) AS thumb_bytes,
        COALESCE(SUM(std_size), 0) AS std_bytes,
        COALESCE(SUM(hd_size), 0) AS hd_bytes,
        COALESCE(SUM(video_size), 0) AS video_bytes,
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
    (photoAgg.std_bytes || 0) +
    (photoAgg.hd_bytes || 0) +
    (photoAgg.video_bytes || 0) +
    (photoAgg.original_bytes || 0) +
    dbBytes;

  const avgPhotoBytes = 350 * 1024;
  const estimatedRemainingPhotos =
    diskFree > 0 ? Math.floor((diskFree * 0.85) / avgPhotoBytes) : 0;

  return {
    entryCount,
    userCount,
    photoCount: photoAgg.photo_count || 0,
    videoCount: photoAgg.video_count || 0,
    originalCount: photoAgg.original_count || 0,
    thumbBytes: photoAgg.thumb_bytes || 0,
    stdBytes: photoAgg.std_bytes || 0,
    hdBytes: photoAgg.hd_bytes || 0,
    videoBytes: photoAgg.video_bytes || 0,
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
  ensureStandardPreview,
  formatPhotoResponse,
  deletePhotoFiles,
  cleanupOrphanDraftPhotos,
  getStorageStats,
};
