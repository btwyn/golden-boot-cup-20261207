// Golden Boot Cup local server (Node 22, standard library only).
//
// `node serve.ts` serves game/ at http://localhost:8080 so the entry
// can be played in desktop Chrome exactly as the grader's static
// hosting would serve it. Development convenience only: any path that
// resolves outside game/ is refused, and no-store keeps edits fresh.
import { createReadStream, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME_ROOT = resolve(fileURLToPath(new URL('./game', import.meta.url)));
const DEFAULT_PORT = 8080;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function requestedPort(argv: string[]): number {
  const flagAt = argv.indexOf('--port');
  const wanted = flagAt === -1 ? DEFAULT_PORT : Number(argv[flagAt + 1]);
  const usable = Number.isInteger(wanted) && wanted > 0 && wanted < 65536;
  return usable ? wanted : DEFAULT_PORT;
}

/** URL pathname for a request, or null when it cannot be decoded. */
function decodePathname(request: IncomingMessage): string | null {
  try {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    const decoded = decodeURIComponent(pathname);
    return decoded.endsWith('/') ? decoded + 'index.html' : decoded;
  } catch {
    return null;
  }
}

/** Absolute file for a pathname, or null when it escapes game/. */
function resolveInsideGame(pathname: string): string | null {
  const file = resolve(join(GAME_ROOT, normalize(pathname)));
  const inside = file === GAME_ROOT || file.startsWith(GAME_ROOT + sep);
  return inside ? file : null;
}

function refuse(response: ServerResponse, status: number, message: string): void {
  response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  response.end(message);
}

function serveFile(
  request: IncomingMessage,
  response: ServerResponse,
  file: string,
): void {
  let size: number;
  try {
    const stats = statSync(file);
    if (!stats.isFile()) throw new Error('not a file');
    size = stats.size;
  } catch {
    refuse(response, 404, 'not found');
    return;
  }
  response.writeHead(200, {
    'content-type': CONTENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': size,
    'cache-control': 'no-store',
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  createReadStream(file).pipe(response);
}

const port = requestedPort(process.argv);
const server = createServer((request, response) => {
  const pathname = decodePathname(request);
  if (pathname === null) {
    refuse(response, 400, 'bad request');
    return;
  }
  const file = resolveInsideGame(pathname);
  if (file === null) {
    refuse(response, 403, 'forbidden');
    return;
  }
  serveFile(request, response, file);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Golden Boot Cup is on http://localhost:${port}`);
});
