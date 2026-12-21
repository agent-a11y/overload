// Serves dist/ from a subpath, the way GitHub Pages does: http://localhost:4173/overload/
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const port = Number(process.env.PORT ?? 4173);
const root = process.env.DIST ?? 'dist';
const base = '/overload/';
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/') return res.writeHead(302, { location: base }).end();
  const file = join(root, normalize(path.startsWith(base) ? path.slice(base.length) || 'index.html' : 'missing'));
  if (!path.startsWith(base) || !file.startsWith(normalize(root)) || !existsSync(file) || !statSync(file).isFile()) {
    return res.writeHead(404).end('Not found');
  }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Overload is at http://localhost:${port}${base}`));
