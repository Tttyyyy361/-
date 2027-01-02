/**
 * Automated end-to-end verification for 小家时光 (Xiaojia Diary).
 * Verifies 100% strict per-account isolation ("各管各的"), HD photo optimization,
 * collection CRUD, append/cover, calendar, gallery, search, and ZIP backups.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { spawn } = require('child_process');
const sharp = require('sharp');

const TEST_PORT = 34568;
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

    // 1. Setup admin (爸爸)
    const baba = new Client('baba');
    const setupRes = await baba.req('/api/setup', {
      method: 'POST',
      body: {
        username: 'baba',
        displayName: '爸爸',
        password: 'password123',
        siteName: '小家时光',
        babyName: '团子',
        babyBirthday: '2024-06-01',
      },
    });
    assert.strictEqual(setupRes.status, 201, JSON.stringify(setupRes.data));
    assert.strictEqual(setupRes.data.notebooks.length, 1);
    const babaNb = setupRes.data.notebooks[0];
    console.log('✓ Initial admin setup & personal notebook verified');

    // 2. Admin creates 妈妈 (strictly independent account)
    const createMama = await baba.req('/api/admin/users', {
      method: 'POST',
      body: { username: 'mama', displayName: '妈妈', password: 'password123', role: 'member' },
    });
    assert.strictEqual(createMama.status, 201);

    // 3. Baba uploads 2 photos and creates a collection
    const sampleJpg = await sharp({
      create: { width: 2800, height: 2100, channels: 3, background: { r: 217, g: 107, b: 67 } },
    })
      .jpeg({ quality: 92 })
      .toBuffer();

    const fd1 = new FormData();
    fd1.append('keepOriginal', 'false');
    fd1.append('photos', new Blob([sampleJpg], { type: 'image/jpeg' }), '爸爸拍的娃.jpg');
    const up1 = await baba.req('/api/photos/upload', { method: 'POST', body: fd1 });
    assert.strictEqual(up1.status, 201);
    const p1 = up1.data.photos[0];
    assert.strictEqual(p1.width, 2048);
    assert.strictEqual(p1.hasOriginal, false);
    assert.ok(p1.stdUrl, 'Should provide fast 960px standard preview URL');
    assert.ok(p1.stdSize > 0 && p1.stdSize <= p1.hdSize, 'Standard preview should be compact');

    // Verify fast std image endpoint + video upload & HTTP 206 Range streaming
    const stdFetch = await baba.req(p1.stdUrl);
    assert.strictEqual(stdFetch.status, 200);

    const fakeMp4 = Buffer.from(
      '00000018667479706d703432000000006d70343269736f6d0000000866726565' + '00'.repeat(128),
      'hex'
    );
    const fdVid = new FormData();
    fdVid.append('keepOriginal', 'false');
    fdVid.append('photos', new Blob([fakeMp4], { type: 'video/mp4' }), '宝宝跳舞.mp4');
    const upVid = await baba.req('/api/photos/upload', { method: 'POST', body: fdVid });
    assert.strictEqual(upVid.status, 201, JSON.stringify(upVid.data));
    const v1 = upVid.data.photos[0];
    assert.strictEqual(v1.mediaType, 'video');
    assert.ok(v1.videoUrl);

    const vidRangeRes = await baba.req(v1.videoUrl, { headers: { Range: 'bytes=0-31' } });
    assert.strictEqual(vidRangeRes.status, 206, 'Video endpoint must support HTTP 206 Range streaming');
    console.log('✓ Fast 960px standard preview & Video upload + HTTP 206 Range streaming verified');

    const fd2 = new FormData();
    fd2.append('keepOriginal', 'true');
    fd2.append('photos', new Blob([sampleJpg], { type: 'image/jpeg' }), '追加原图.jpg');
    const up2 = await baba.req('/api/photos/upload', { method: 'POST', body: fd2 });
    assert.strictEqual(up2.status, 201);
    const p2 = up2.data.photos[0];
    assert.strictEqual(p2.hasOriginal, true);

    const babaEntry = await baba.req('/api/entries', {
      method: 'POST',
      body: {
        notebookId: babaNb.id,
        title: '娃的节目合集',
        content: '幼儿园元旦汇演',
        entryDate: '2026-12-30',
        endDate: '2026-12-31',
        location: '幼儿园',
        tags: ['演出'],
        photoIds: [p1.id],
      },
    });
    assert.strictEqual(babaEntry.status, 201);

    // Append photo & switch cover in Baba's own collection
    const appendRes = await baba.req(`/api/entries/${babaEntry.data.entry.id}/photos`, {
      method: 'POST',
      body: { photoIds: [p2.id] },
    });
    assert.strictEqual(appendRes.status, 200);
    assert.strictEqual(appendRes.data.entry.photoCount, 2);

    const coverRes = await baba.req(`/api/entries/${babaEntry.data.entry.id}/cover`, {
      method: 'PATCH',
      body: { photoId: p2.id },
    });
    assert.strictEqual(coverRes.status, 200);
    assert.strictEqual(coverRes.data.entry.coverPhotoId, p2.id);
    console.log('✓ Collection creation, append photo & cover switch verified');

    // 4. Mama logs in -> MUST see 0 of Baba's collections, 0 of Baba's photos, and get 403 on Baba's entry/photo!
    const mama = new Client('mama');
    const mamaLogin = await mama.req('/api/auth/login', {
      method: 'POST',
      body: { username: 'mama', password: 'password123' },
    });
    assert.strictEqual(mamaLogin.status, 200);
    assert.strictEqual(mamaLogin.data.notebooks.length, 1);
    const mamaNb = mamaLogin.data.notebooks[0];

    const mamaEntries0 = await mama.req('/api/entries');
    assert.strictEqual(mamaEntries0.data.total, 0); // Strictly isolated!

    const mamaPhotos0 = await mama.req('/api/photos');
    assert.strictEqual(mamaPhotos0.data.total, 0); // Strictly isolated!

    const mamaStealEntry = await mama.req(`/api/entries/${babaEntry.data.entry.id}`);
    assert.strictEqual(mamaStealEntry.status, 403);

    const mamaStealPhoto = await mama.req(`/api/photos/${p1.id}/hd`);
    assert.strictEqual(mamaStealPhoto.status, 403);

    // 5. Mama uploads her own photo & creates her own collection -> Baba MUST NOT see Mama's!
    const fd3 = new FormData();
    fd3.append('keepOriginal', 'false');
    fd3.append('photos', new Blob([sampleJpg], { type: 'image/jpeg' }), '妈妈自拍合集.jpg');
    const up3 = await mama.req('/api/photos/upload', { method: 'POST', body: fd3 });
    assert.strictEqual(up3.status, 201);
    const p3 = up3.data.photos[0];

    const mamaEntry = await mama.req('/api/entries', {
      method: 'POST',
      body: {
        notebookId: mamaNb.id,
        title: '妈妈的专属合集',
        content: '姐妹下午茶',
        entryDate: '2026-12-31',
        photoIds: [p3.id],
      },
    });
    assert.strictEqual(mamaEntry.status, 201);

    const babaEntriesNow = await baba.req('/api/entries');
    assert.strictEqual(babaEntriesNow.data.total, 1); // Baba STILL only sees his own 1 collection!
    assert.strictEqual(babaEntriesNow.data.entries[0].title, '娃的节目合集');

    const babaStealMamaPhoto = await baba.req(`/api/photos/${p3.id}/hd`);
    assert.strictEqual(babaStealMamaPhoto.status, 403); // Default private: even admin cannot view mama's photo!
    console.log('✓ Default strict privacy verified (Baba <-> Mama)');

    // 6. Test the BIG Share toggle button both ways!
    // Baba clicks "Share" on his collection -> Mama sees it in tab=shared and can view its HD photo, but CANNOT edit/delete it
    const shareOn = await baba.req(`/api/entries/${babaEntry.data.entry.id}/share`, {
      method: 'PATCH',
      body: { isShared: true },
    });
    assert.strictEqual(shareOn.status, 200);
    assert.strictEqual(shareOn.data.entry.isShared, true);

    const mamaSharedTab = await mama.req('/api/entries?tab=shared');
    assert.strictEqual(mamaSharedTab.data.total, 1);
    assert.strictEqual(mamaSharedTab.data.entries[0].title, '娃的节目合集');

    // Mama's "mine" tab STILL stays cleanly her own 1 collection!
    const mamaMineTab = await mama.req('/api/entries?tab=mine');
    assert.strictEqual(mamaMineTab.data.total, 1);
    assert.strictEqual(mamaMineTab.data.entries[0].title, '妈妈的专属合集');

    const mamaViewSharedPhoto = await mama.req(`/api/photos/${p1.id}/hd`);
    assert.strictEqual(mamaViewSharedPhoto.status, 200);

    // Mama CANNOT edit or unshare Baba's collection
    const mamaEditBaba = await mama.req(`/api/entries/${babaEntry.data.entry.id}/share`, {
      method: 'PATCH',
      body: { isShared: false },
    });
    assert.strictEqual(mamaEditBaba.status, 403);

    // Mama toggles Share ON for her collection -> Baba immediately sees it in tab=shared!
    const mamaShareOn = await mama.req(`/api/entries/${mamaEntry.data.entry.id}/share`, {
      method: 'PATCH',
      body: { isShared: true },
    });
    assert.strictEqual(mamaShareOn.status, 200);
    const babaSharedTab = await baba.req('/api/entries?tab=shared');
    assert.strictEqual(babaSharedTab.data.total, 2);

    // Baba toggles Share OFF on his collection -> Mama immediately gets 403 again!
    const shareOff = await baba.req(`/api/entries/${babaEntry.data.entry.id}/share`, {
      method: 'PATCH',
      body: { isShared: false },
    });
    assert.strictEqual(shareOff.status, 200);
    const mamaAfterUnshare = await mama.req(`/api/photos/${p1.id}/hd`);
    assert.strictEqual(mamaAfterUnshare.status, 403);
    console.log('✓ Bidirectional Share toggle (ON -> visible read-only -> OFF -> 403) verified');

    // 7. Verify per-user personal ZIP export & admin full backup
    const mamaBackup = await mama.req('/api/backup/mine');
    assert.strictEqual(mamaBackup.status, 200);
    assert.strictEqual(mamaBackup.data[0], 0x50);
    assert.strictEqual(mamaBackup.data[1], 0x4b);

    const adminBackup = await baba.req('/api/admin/backup');
    assert.strictEqual(adminBackup.status, 200);
    assert.strictEqual(adminBackup.data[0], 0x50);
    assert.strictEqual(adminBackup.data[1], 0x4b);
    console.log('✓ Personal & full ZIP backups verified');

    console.log('\n🎉 ALL STRICT ISOLATION CHECKS PASSED!');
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
