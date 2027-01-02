// Tests browser cache reads, invalidation, eviction, and fallback without IndexedDB. The suite starts its own server.
const { chromium } = require('playwright'),
  http = require('http'),
  fs = require('fs'),
  path = require('path');
let failures = 0;
const ok = (n, v, x = '') => {
  if (!v) failures++;
  console.log(v ? 'ok ' : 'FAIL', n, x);
};
const SITE_ROOT = path.join(__dirname, process.env.SITE_DIR === 'dist' ? '../dist' : '../site');
(async () => {
  let browser, server;
  try {
    const s = (server = http.createServer((q, r) => {
      const u = q.url.split('?')[0];
      if (u === '/') {
        r.writeHead(200, { 'content-type': 'text/html' });
        return r.end('<!doctype html><title>cache</title>');
      }
      fs.readFile(path.join(SITE_ROOT, u), (e, d) => {
        r.writeHead(e ? 404 : 200, { 'content-type': 'text/javascript' });
        r.end(e ? '' : d);
      });
    }));
    await new Promise((f) => s.listen(0, '127.0.0.1', f));
    const b = (browser = await chromium.launch()),
      x = await b.newContext(),
      URL = `http://127.0.0.1:${s.address().port}/`,
      openPage = async (initScript) => {
        const p = await x.newPage();
        p.on('pageerror', (e) => ok('No page script errors', false, e.stack));
        if (initScript) await p.addInitScript(initScript);
        await p.goto(URL);
        return p;
      };
    // Count computations in the browser and verify the returned value.
    const readCache = (p, version, sizeLimit) =>
      p.evaluate(
        async ([v, sizeLimit]) => {
          const { chaveDe, guardado } = await import('./src/rendering/effects/cache.js');
          let n = 0;
          const compute = () => {
            n++;
            return { v, lista: [1, 2, 3], m: new Float32Array(1000).map((_, i) => i * v) };
          };
          const r = await guardado(
            chaveDe('teste', ['conta ' + v], 'QUADRA', 2),
            compute,
            sizeLimit ? { teto: sizeLimit } : {},
          );
          await new Promise((f) => setTimeout(f, 200));
          return {
            n,
            matches:
              r.v === v &&
              r.m instanceof Float32Array &&
              r.m[999] === 999 * v &&
              r.lista.join() === '1,2,3',
          };
        },
        [version, sizeLimit],
      );
    const readKeys = (p) =>
      p.evaluate(
        () =>
          new Promise((f) => {
            const q = indexedDB.open('editor-efeitos');
            q.onsuccess = () => {
              const d = q.result,
                r = d.transaction('dados').objectStore('dados').getAllKeys();
              r.onsuccess = () => {
                d.close();
                f(r.result);
              };
            };
          }),
      );
    let p = await openPage(),
      r = await readCache(p, 1);
    ok('Computes on first access', r.n === 1 && r.matches);
    r = await readCache(p, 1);
    ok('Reads from cache on second access', r.n === 0 && r.matches);
    await p.close();
    p = await openPage();
    r = await readCache(p, 1);
    ok('Reads from cache on the next visit', r.n === 0 && r.matches);
    const previousEntry = (await readKeys(p))[0];
    r = await readCache(p, 2);
    const l = await readKeys(p);
    ok(
      'A new version recomputes and removes the old entry',
      r.n === 1 && r.matches && l.length === 1 && l[0] !== previousEntry,
      l.join(),
    );
    await p.evaluate(
      () =>
        new Promise((f) => {
          const q = indexedDB.open('editor-efeitos');
          q.onsuccess = () => {
            const d = q.result,
              t = d.transaction('dados', 'readwrite'),
              o = t.objectStore('dados');
            o.openCursor().onsuccess = (e) => {
              const c = e.target.result;
              if (c) {
                c.value.m[5] = -1;
                c.update(c.value);
              }
            };
            t.oncomplete = () => {
              d.close();
              f();
            };
          };
        }),
    );
    r = await readCache(p, 2);
    ok('A corrupt entry triggers recomputation', r.n === 1 && r.matches);
    r = await readCache(p, 2);
    ok('Caches the recomputed result', r.n === 0 && r.matches);
    r = await p.evaluate(async () => {
      const { chaveDe, guardado } = await import('./src/rendering/effects/cache.js'),
        compute = () => new Uint8Array(4000);
      for (const k of ['a', 'b', 'c']) {
        await guardado(chaveDe('n' + k, [], 0), compute, { teto: 9000 });
        await new Promise((f) => setTimeout(f, 60));
      }
      return 1;
    });
    const s3 = await readKeys(p);
    ok(
      'Exceeding the limit evicts the oldest entry',
      s3.length === 2 && s3.every((k) => /^n[bc]\//.test(k)),
      s3.join(),
    );
    const readLodCount = (height) =>
      p.evaluate(async (h) => {
        const w = new Worker('./src/workers/lod-worker.js', { type: 'module' });
        try {
          const item = {
            k: 'mesa',
            P: Float32Array.of(0, 0, 0, 1, 0, 0, 0, h, 0),
            N: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1),
            U: new Float32Array(6),
            I: Uint16Array.of(0, 1, 2),
          };
          const response = new Promise((ok, reject) => {
            w.onmessage = (e) => ok(e.data);
            w.onerror = reject;
          });
          w.postMessage({ vez: 1, malhas: [item] });
          const { r } = await response;
          // The worker replies before the write completes. Read from the same store to wait for the transaction before terminating the worker.
          await new Promise((ok, reject) => {
            const q = indexedDB.open('editor-efeitos');
            q.onerror = reject;
            q.onsuccess = () => {
              const t = q.result.transaction('dados');
              t.objectStore('dados').count();
              t.oncomplete = ok;
              t.onabort = reject;
              q.result.close();
            };
          });
          return r[0]?.n.length;
        } finally {
          w.terminate();
        }
      }, height);
    const lod = async () => (await readKeys(p)).filter((c) => c.startsWith('lod/')).length;
    ok(
      'Simplified meshes persist across workers',
      (await readLodCount(1)) === 4 && (await readLodCount(1)) === 4 && (await lod()) === 1,
    );
    ok(
      'Changed vertices invalidate the batch for the same ID',
      (await readLodCount(2)) === 4 && (await lod()) === 2,
    );
    const indicesReused = await p.evaluate(async () => {
      const w = new Worker('./src/workers/lod-worker.js', { type: 'module' });
      try {
        const originalIndices = Uint16Array.of(1, 2, 0),
          block = {
            velha: originalIndices,
            partes: [[{ k: null, i0: 0, v0: 0, n: 3 }]],
            ini: Uint32Array.of(0),
            qtd: Uint32Array.of(3),
          };
        const reply = new Promise((ok, reject) => {
          w.onmessage = (e) => ok(e.data.resultado);
          w.onerror = reject;
        });
        w.postMessage({ vez: 2, bloco: block });
        const r = await reply;
        return (
          originalIndices.length === 3 &&
          r.niveis === 5 &&
          !r.I &&
          r.ini.every((i) => !i) &&
          r.qtd.every((n) => n === 3)
        );
      } finally {
        w.terminate();
      }
    });
    ok('The worker reuses unchanged indices at all five levels', indicesReused);
    await p.close();
    p = await openPage(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException('Access denied', 'SecurityError');
      };
    });
    r = await readCache(p, 3);
    ok('Computes without IndexedDB', r.n === 1 && r.matches);
    await p.close();
    p = await openPage(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
      };
    });
    r = await readCache(p, 4);
    ok('Keeps working when the storage quota is exceeded', r.n === 1 && r.matches);
    r = await p.evaluate(async () => {
      const { guardado } = await import('./src/rendering/effects/cache.js');
      return guardado('teste/0/erro', () => {
        throw Error('da conta');
      }).then(
        () => '',
        (e) => e.message,
      );
    });
    ok('Computation errors propagate to the caller', r === 'da conta');
    s.close();
    s.closeAllConnections();
    console.log(failures ? failures + ' failures' : 'All checks passed');
    process.exitCode = failures ? 1 : 0;
  } finally {
    if (browser)
      await browser.close().catch((error) => {
        console.error('Browser cleanup failed:', error);
        process.exitCode = 1;
      });
    if (server) {
      server.close();
      server.closeAllConnections();
    }
  }
})();
