/**
 * Automated end-to-end verification for 小家时光 (Xiaojia Diary).
 * Runs against an isolated temporary DATA_DIR and PORT, then cleans up completely.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { spawn } = require('child_process');
const sharp = require('sharp');

const TEST_PORT = 34567;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const TMP_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'xiaojia-e2e-'));

class Client {
  constructor(name) {
    this.name = name;
    this.cookie = '';
  }

  async req(urlPath, { method = 'GET', body, headers = {} } = {}) {
    const isForm = body instanceof FormData;
    const reqHeaders = { ...headers };
    if (this.cookie) reqHeaders.Cookie = this.cookie;
    if (!isForm && body !== undefined) reqHeaders['Content-Type'] = 'application/json';

    const res = await fetch(`${BASE_URL}${urlPath}`, {
      method,
      headers: reqHeaders,
      body: isForm || body === undefined ? body : JSON.stringify(body),
    });

    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      this.cookie = setCookie.split(';')[0];
    }

    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json')
      ? await res.json()
      : Buffer.from(await res.arrayBuffer());
    return { status: res.status, headers: res.headers, data };
  }
}

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${BASE_URL}/healthz`);
      if (res.ok) return;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server failed to start within timeout');
}

async function main() {
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(TEST_PORT),
      HOST: '127.0.0.1',
      DATA_DIR: TMP_DATA_DIR,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderr = '';
  proc.stderr.on('data', (d) => (stderr += d.toString()));

  try {
    await waitForServer();
    console.log('✓ Server booted cleanly on isolated test port');

    const anon = new Client('anon');
    const st0 = await anon.req('/api/status');
    assert.strictEqual(st0.status, 200);
    assert.strictEqual(st0.data.initialized, false);

    // 1. Setup family admin (爸爸)
    const baba = new Client('baba');
    const setupRes = await baba.req('/api/setup', {
      method: 'POST',
      body: {
        username: 'baba',
        displayName: '爸爸',
        password: 'password123',
        siteName: '测试小家',
        babyName: '团子',
        babyBirthday: '2024-06-01',
      },
    });
    assert.strictEqual(setupRes.status, 201, JSON.stringify(setupRes.data));
    assert.strictEqual(setupRes.data.user.role, 'admin');
    assert.strictEqual(setupRes.data.notebooks.length, 2);
    const babyNb = setupRes.data.notebooks.find((n) => n.scope === 'shared');
    const babaPrivateNb = setupRes.data.notebooks.find((n) => n.scope === 'private');
    console.log('✓ Family setup & default notebooks verified');

    // 2. Admin creates 妈妈 (member) and 奶奶 (viewer)
    const createMama = await baba.req('/api/admin/users', {
      method: 'POST',
      body: { username: 'mama', displayName: '妈妈', password: 'password123', role: 'member' },
    });
    assert.strictEqual(createMama.status, 201);

    const createNainai = await baba.req('/api/admin/users', {
      method: 'POST',
      body: { username: 'nainai', displayName: '奶奶', password: 'password123', role: 'viewer' },
    });
    assert.strictEqual(createNainai.status, 201);
    console.log('✓ Multi-account creation (member + read-only viewer) verified');

    // 3. Generate a synthetic high-res 2800x2100 JPEG & upload (space-saver + keepOriginal)
    const sampleJpg = await sharp({
      create: { width: 2800, height: 2100, channels: 3, background: { r: 217, g: 107, b: 67 } },
    })
      .jpeg({ quality: 92 })
      .toBuffer();

    const fd1 = new FormData();
    fd1.append('keepOriginal', 'false');
    fd1.append('photos', new Blob([sampleJpg], { type: 'image/jpeg' }), '宝宝公园照.jpg');
    const up1 = await baba.req('/api/photos/upload', { method: 'POST', body: fd1 });
    assert.strictEqual(up1.status, 201, JSON.stringify(up1.data));
    const p1 = up1.data.photos[0];
    assert.strictEqual(p1.width, 2048);
    assert.strictEqual(p1.hasOriginal, false);

    const fd2 = new FormData();
    fd2.append('keepOriginal', 'true');
    fd2.append('photos', new Blob([sampleJpg], { type: 'image/jpeg' }), '私密原图.jpg');
    const up2 = await baba.req('/api/photos/upload', { method: 'POST', body: fd2 });
    assert.strictEqual(up2.status, 201);
    const p2 = up2.data.photos[0];
    assert.strictEqual(p2.hasOriginal, true);
    console.log('✓ Photo HD WebP optimization (2800px → 2048px) & optional original verified');

    // 4. Create 1 shared baby collection (with multi-day range + photo caption) + 1 private collection
    const sharedEntry = await baba.req('/api/entries', {
      method: 'POST',
      body: {
        notebookId: babyNb.id,
        title: '团子深圳湾周末合集',
        content: '开心得一直咯咯笑！',
        entryDate: '2026-12-30',
        endDate: '2026-12-31',
        coverPhotoId: p1.id,
        mood: '开心',
        weather: '☀️ 晴',
        location: '深圳湾公园',
        tags: ['公园', '里程碑'],
        photoIds: [p1.id],
        photoCaptions: { [p1.id]: '第一次喂海鸥笑出声' },
      },
    });
    assert.strictEqual(sharedEntry.status, 201);
    assert.strictEqual(sharedEntry.data.entry.endDate, '2026-12-31');
    assert.strictEqual(sharedEntry.data.entry.photos[0].caption, '第一次喂海鸥笑出声');

    const privateEntry = await baba.req('/api/entries', {
      method: 'POST',
      body: {
        notebookId: babaPrivateNb.id,
        title: '爸爸的私密合集',
        content: '给老婆准备的秘密礼物清单',
        entryDate: '2026-12-31',
        photoIds: [p2.id],
      },
    });
    assert.strictEqual(privateEntry.status, 201);
    console.log('✓ Shared & private collection creation (with date range & photo captions) verified');

    // 5. Verify strict multi-account isolation AND shared collaboration (append photo, caption, cover)!
    const mama = new Client('mama');
    const mamaLogin = await mama.req('/api/auth/login', {
      method: 'POST',
      body: { username: 'mama', password: 'password123' },
    });
    assert.strictEqual(mamaLogin.status, 200);

    const mamaEntries = await mama.req('/api/entries');
    assert.strictEqual(mamaEntries.data.total, 1); // Only sees shared collection!
    assert.strictEqual(mamaEntries.data.entries[0].title, '团子深圳湾周末合集');
    assert.deepStrictEqual(mamaEntries.data.years, ['2026']);

    const mamaStealPhoto = await mama.req(`/api/photos/${p2.id}/hd`);
    assert.strictEqual(mamaStealPhoto.status, 403); // Cannot view baba's private photo!

    const mamaSeeSharedPhoto = await mama.req(`/api/photos/${p1.id}/thumb`);
    assert.strictEqual(mamaSeeSharedPhoto.status, 200);

    // Mama appends a new photo to the shared baby collection and sets it as cover + writes a caption
    const fd3 = new FormData();
    fd3.append('keepOriginal', 'false');
    fd3.append('photos', new Blob([sampleJpg], { type: 'image/jpeg' }), '妈妈补拍.jpg');
    const up3 = await mama.req('/api/photos/upload', { method: 'POST', body: fd3 });
    assert.strictEqual(up3.status, 201);
    const p3 = up3.data.photos[0];

    const appendRes = await mama.req(`/api/entries/${sharedEntry.data.entry.id}/photos`, {
      method: 'POST',
      body: { photoIds: [p3.id] },
    });
    assert.strictEqual(appendRes.status, 200);
    assert.strictEqual(appendRes.data.entry.photoCount, 2);

    const capRes = await mama.req(`/api/photos/${p3.id}/caption`, {
      method: 'PATCH',
      body: { caption: '妈妈抓拍到的打哈欠瞬间' },
    });
    assert.strictEqual(capRes.status, 200);
    assert.strictEqual(capRes.data.photo.caption, '妈妈抓拍到的打哈欠瞬间');

    const coverRes = await mama.req(`/api/entries/${sharedEntry.data.entry.id}/cover`, {
      method: 'PATCH',
      body: { photoId: p3.id },
    });
    assert.strictEqual(coverRes.status, 200);
    assert.strictEqual(coverRes.data.entry.coverPhotoId, p3.id);

    // Verify viewer (奶奶) is strictly read-only
    const nainai = new Client('nainai');
    await nainai.req('/api/auth/login', {
      method: 'POST',
      body: { username: 'nainai', password: 'password123' },
    });
    const nainaiEntries = await nainai.req('/api/entries');
    assert.strictEqual(nainaiEntries.data.total, 1);
    const nainaiWriteAttempt = await nainai.req('/api/entries', {
      method: 'POST',
      body: { notebookId: babyNb.id, content: '尝试写入' },
    });
    assert.strictEqual(nainaiWriteAttempt.status, 403);
    console.log('✓ Multi-account privacy isolation, shared append/cover/caption & viewer lock verified');

    // 6. Search (including photo caption search!), year filter, calendar, gallery, storage, and full zip backup
    const searchByCaption = await baba.req('/api/entries?q=打哈欠&year=2026');
    assert.strictEqual(searchByCaption.data.total, 1);

    const calRes = await baba.req('/api/entries/calendar?month=2026-12');
    assert.strictEqual(calRes.data.days['2026-12-30'].count, 1);
    assert.strictEqual(calRes.data.days['2026-12-31'].count, 1);

    const galRes = await baba.req('/api/photos');
    assert.strictEqual(galRes.data.total, 3);

    const storageRes = await baba.req('/api/admin/storage');
    assert.strictEqual(storageRes.data.storage.entryCount, 2);
    assert.strictEqual(storageRes.data.storage.photoCount, 3);

    const backupRes = await baba.req('/api/admin/backup');
    assert.strictEqual(backupRes.status, 200);
    assert.ok(backupRes.data.length > 500, 'Backup zip should be non-empty');
    assert.strictEqual(backupRes.data[0], 0x50); // 'P'
    assert.strictEqual(backupRes.data[1], 0x4b); // 'K' (ZIP magic header)
    console.log(`✓ Search, Calendar, Gallery, Storage & ZIP Backup (${backupRes.data.length} bytes) verified`);

    // 7. Frontend static asset check
    const htmlRes = await fetch(`${BASE_URL}/`);
    assert.strictEqual(htmlRes.status, 200);
    const htmlText = await htmlRes.text();
    assert.ok(htmlText.includes('小家时光'));
    console.log('✓ Built PWA frontend served cleanly on /');

    console.log('\n🎉 ALL END-TO-END CHECKS PASSED!');
  } catch (err) {
    console.error('❌ Verification failed:', err);
    if (stderr) console.error('Server stderr:\n', stderr);
    process.exitCode = 1;
  } finally {
    proc.kill('SIGTERM');
    fs.rmSync(TMP_DATA_DIR, { recursive: true, force: true });
  }
}

main();
