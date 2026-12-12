/* 货号收货统计工具 离线缓存 + 分享导入 —— 版本随 APP_VERSION 一起升 */
const CACHE = 'huohao-1.7.8';
const ASSETS = [
  '.',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

/* ===== 分享来的备份文件临时存放（IndexedDB，SW 和页面共用） ===== */
const DB_NAME = 'hh_share_db';
const STORE = 'kv';
function idbOpen() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idbSet(key, value) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
async function idbGet(key) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const r = db.transaction(STORE).objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idbDel(key) {
  const db = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).catch(() => {}));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k.indexOf('huohao-vault') !== 0   /* 试用锚点缓存在这里，升级时不能删 */
                && k.indexOf('kc-vault') !== 0        /* 库存统计工具的锚点，同域名时也别删 */).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;

  /* 分享进来的备份文件：先存进 IndexedDB，再跳回主页由页面读取 */
  if (req.method === 'POST') {
    e.respondWith((async () => {
      try {
        const fd = await req.formData();
        const file = fd.get('backup') || fd.get(Object.keys(fd)[0]);
        if (file && typeof file.text === 'function') {
          const text = await file.text();
          await idbSet('sharedBackup', text);
        }
      } catch (_) { /* 忽略解析失败，照常打开主页 */ }
      return Response.redirect(new URL('./index.html?shared=1', self.location.href).toString(), 303);
    })());
    return;
  }

  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    // 页面导航：网络优先，保证客户拿到最新版；断网时才退回本地缓存
    e.respondWith(
      fetch(req)
        .then(res => {
          const cp = res.clone();
          caches.open(CACHE).then(c => c.put('./index.html', cp));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }
  // 图标、配置等静态资源：缓存优先，加载更快
  e.respondWith(
    caches.match(req).then(r => r || fetch(req).then(res => {
      const cp = res.clone();
      caches.open(CACHE).then(c => c.put(req, cp));
      return res;
    }).catch(() => r))
  );
});
