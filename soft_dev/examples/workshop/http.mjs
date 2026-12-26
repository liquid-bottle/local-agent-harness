import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';

const assets = new Map([
  ['/', ['text/html', 'index.html']],
  ['/style.css', ['text/css', 'style.css']],
  ['/page.js', ['text/javascript', 'page.js']],
].map(([path, [type, name]]) =>
  [path, [type, readFileSync(new URL(`./public/${name}`, import.meta.url), 'utf8')]]));

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function problem(res, status, title, type = 'about:blank') {
  send(res, status, { status, type, title }, 'application/problem+json');
}

function registration(req, res, workshop, member) {
  if (req.method === 'GET') {
    return send(res, 200, workshop.status(member));
  }
  if (req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT');
    return problem(res, 405, 'Method Not Allowed');
  }
  if (req.headers['transfer-encoding'] || Number(req.headers['content-length'] ?? 0) !== 0) {
    req.resume();
    return problem(res, 400, 'Bad Request');
  }

  const { outcome, state } = workshop.register(member);
  if (outcome === 'full') {
    return problem(res, 409, '名额已满', 'urn:example:workshop-full');
  }
  if (outcome === 'created') res.setHeader('Location', '/api/registration');
  send(res, outcome === 'created' ? 201 : 200, state);
}

// Two loopback origins stand in for verified identities. No client-supplied member ID.
export async function listenAs(workshop, member) {
  if (!['A', 'B'].includes(member)) throw new Error('只提供体验账号 A 和 B');
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    const host = `127.0.0.1:${req.socket.localPort}`;
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== `http://${host}`)) {
      return problem(res, 403, 'Forbidden');
    }
    if (req.url === '/api/registration') {
      try {
        return registration(req, res, workshop, member);
      } catch (error) {
        console.error('报名操作异常', error.code ?? error.name);
        return problem(res, 500, 'Internal Server Error');
      }
    }
    if (req.method === 'GET' && assets.has(req.url)) {
      const [type, content] = assets.get(req.url);
      return send(res, 200, content.replace('{{member}}', member), type);
    }
    problem(res, 404, 'Not Found');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}
