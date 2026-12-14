import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { AiService } from './ai.mjs';
import { StudioSession } from './session.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const publicDir = join(root, 'public');
const session = new StudioSession();
const ai = new AiService();

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) throw new Error('Request is too large');
    chunks.push(chunk);
  }
  if (!size) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function command(body) {
  switch (body.cmd) {
    case 'start':
      await session.start({ url: body.url, headed: !!body.headed });
      return session.state();
    case 'stop':
      await session.closeBrowser();
      return session.state();
    case 'navigate':
      await session.navigate(body.url);
      return session.state();
    case 'click':
      await session.click(body.x, body.y);
      return session.state();
    case 'hover':
      await session.hover(body.x, body.y);
      return { ok: true };
    case 'wheel':
      await session.wheel(body.x, body.y, body.dx, body.dy);
      return { ok: true };
    case 'key':
      await session.key(body.key);
      return session.state();
    case 'pick':
      await session.pick(body.x, body.y);
      return session.state();
    case 'record':
      session.setRecording(!!body.on);
      return session.state();
    case 'language':
      session.setLanguage(body.language);
      return session.state();
    case 'testName':
      session.setTestName(body.testName);
      return session.state();
    case 'delete':
      session.deleteAt(body.index);
      return session.state();
    case 'clear':
      session.clearActions();
      return session.state();
    case 'assert':
      session.addAssert(body.kind);
      return session.state();
    case 'replay':
      await session.replay();
      return session.state();
    case 'run':
      await session.runSpec(body.code || session.code(), body.language || session.language, !!body.headed);
      return session.state();
    case 'ai':
      return ai.run(body.agent, body.input || {}, session.pageInfo());
    case 'settings':
      return ai.save(body);
    default:
      throw new Error('Unknown command');
  }
}

async function serveStatic(pathname, res) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/') rel = '/index.html';
  rel = rel.replace(/^[/\\]+/, '');
  if (!rel || rel.includes('..')) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }
  const filePath = normalize(join(publicDir, rel));
  if (!filePath.toLowerCase().startsWith(publicDir.toLowerCase())) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }
  try {
    const body = await readFile(filePath);
    const type = types[extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/api/state') {
      sendJson(res, 200, { ...session.state(), settings: ai.publicSettings() });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/frame') {
      const frame = await session.frame();
      if (!frame) {
        res.writeHead(204);
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' });
      res.end(frame);
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/command') {
      const body = await readJson(req);
      const result = await command(body);
      sendJson(res, 200, result);
      return;
    }
    if (req.method === 'GET') {
      await serveStatic(url.pathname, res);
      return;
    }
    sendJson(res, 405, { error: 'Method not allowed' });
  } catch (error) {
    if (!res.headersSent) sendJson(res, 400, { error: error.message || 'Request failed' });
  }
});

function listen(port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

async function choosePort() {
  const preferred = Number(process.env.PORT) || 4173;
  for (let port = preferred; port < preferred + 10; port += 1) {
    try {
      return await listen(port);
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
    }
  }
  throw new Error(`No open port from ${preferred} to ${preferred + 9}`);
}

function openBrowser(url) {
  if (process.env.STUDIO_NO_OPEN === '1') return;
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
  spawn(command, [url], { detached: true, stdio: 'ignore' }).unref();
}

const port = await choosePort();
const address = `http://127.0.0.1:${port}`;
console.log(`Playwright Studio  ${address}`);
openBrowser(address);
