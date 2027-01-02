const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pipeline } = require('node:stream');

const ROOT = fs.realpathSync(path.join(__dirname, '..'));
const HOST = '127.0.0.1';
const PORT = 8123;
const CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.webp': 'image/webp',
};

function pathSegments(url) {
  const pathname = url.split('?', 1)[0];
  if (!pathname.startsWith('/')) throw new Error('Expected an absolute request path');
  if (pathname === '/') return ['index.html'];
  const segments = pathname.slice(1).split('/').map(decodeURIComponent);
  // Reject traversal before resolving the path, including Windows aliases and streams.
  if (
    segments.some(
      (segment, index) =>
        (segment === '' && index !== segments.length - 1) ||
        segment.startsWith('.') ||
        segment.endsWith('.') ||
        segment.endsWith(' ') ||
        /[\\/:"<>|?*\u0000-\u001f\u007f]/.test(segment),
    )
  ) {
    throw new Error('Invalid request path');
  }
  return segments;
}

function sendEmptyIndex(response) {
  response.writeHead(200, { 'Content-Type': CONTENT_TYPES['.json'], 'Content-Length': 2 });
  response.end('{}');
}

function createRequestHandler({ preview = false, originals = false } = {}) {
  const site = path.join(ROOT, preview ? 'dist' : 'site');
  const models = path.join(ROOT, 'assets', 'models');

  return async (request, response) => {
    response.setHeader('Cache-Control', 'no-cache');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(request.headers.host || '')) {
      response.writeHead(403).end();
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    let segments;
    try {
      segments = pathSegments(request.url);
    } catch {
      response.writeHead(400).end();
      return;
    }
    const isDevelopmentIndex = !preview && segments.join('/') === 'optimized-models/index.json';
    if (isDevelopmentIndex && originals) {
      sendEmptyIndex(response);
      return;
    }
    const base = !preview && segments[0] === 'models' ? models : site;
    const relative = base === models ? segments.slice(1) : segments;
    if (!relative.at(-1)) {
      response.writeHead(404).end();
      return;
    }

    try {
      const file = await fs.promises.realpath(path.join(base, ...relative));
      // realpath resolves symlinks and junctions before the containment check.
      const withinBase = path.relative(base, file);
      if (
        !withinBase ||
        withinBase.startsWith('..' + path.sep) ||
        withinBase === '..' ||
        path.isAbsolute(withinBase)
      ) {
        response.writeHead(404).end();
        return;
      }
      const stats = await fs.promises.stat(file);
      if (!stats.isFile()) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        'Content-Type':
          CONTENT_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': stats.size,
      });
      if (request.method === 'HEAD') response.end();
      else pipeline(fs.createReadStream(file), response, () => {});
    } catch (error) {
      const missing = error.code === 'ENOENT' || error.code === 'ENOTDIR';
      if (isDevelopmentIndex && missing) {
        sendEmptyIndex(response);
      } else {
        response.writeHead(missing ? 404 : 500).end();
      }
    }
  };
}

module.exports = { createRequestHandler };

if (require.main === module) {
  const preview = process.argv.includes('--preview');
  const originals = process.argv.includes('--originals');
  const server = http.createServer(createRequestHandler({ preview, originals }));
  server.listen(PORT, HOST, () => {
    console.log(`Serving ${preview ? 'dist' : 'site'} at http://${HOST}:${PORT}/`);
  });
}
