import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  buildCsp, buildHostPolicy, describeHostPolicy, errorHandler, isLoopbackAddress, parseCspMode, isHostAllowed, normaliseHost, parseHosts, parseTrustProxyHops, securityHeaders,
} from './server-security';

const site = buildHostPolicy(undefined, ['mml.example', 'www.mml.example']);

test('T070-04 the configured host is accepted, with or without a port, in any case', () => {
  assert.equal(isHostAllowed(site, 'mml.example'), true);
  assert.equal(isHostAllowed(site, 'MML.EXAMPLE'), true);
  assert.equal(isHostAllowed(site, 'www.mml.example:443'), true);
});

test('T070-04 a foreign host is refused', () => {
  assert.equal(isHostAllowed(site, 'evil.test'), false);
  assert.equal(isHostAllowed(site, 'mml.example.evil.test'), false);
  assert.equal(isHostAllowed(site, 'evilmml.example'), false);
  assert.equal(isHostAllowed(site, 'sub.mml.example'), false);
});

test('T070-04 a double or injected Host header is refused', () => {
  assert.equal(isHostAllowed(site, 'mml.example, evil.test'), false);
  assert.equal(isHostAllowed(site, ['mml.example', 'evil.test']), false);
  assert.equal(isHostAllowed(site, 'mml.example\r\nX-Injected: 1'), false);
  assert.equal(isHostAllowed(site, 'mml.example/path'), false);
  assert.equal(isHostAllowed(site, 'user@mml.example'), false);
  assert.equal(isHostAllowed(site, 'mml.example:80:81'), false);
  assert.equal(isHostAllowed(site, ''), false);
  assert.equal(isHostAllowed(site, undefined), false);
  assert.equal(isHostAllowed(site, 'a'.repeat(300)), false);
});

test('the machine itself is always reachable', () => {
  assert.equal(isHostAllowed(site, 'localhost:4000'), true);
  assert.equal(isHostAllowed(site, '127.0.0.1:4000'), true);
  assert.equal(isHostAllowed(site, '[::1]:4000'), true);
});

test('SSR_ALLOWED_HOSTS replaces the build defaults', () => {
  const policy = buildHostPolicy('staging.mml.example, ADMIN.mml.example', ['mml.example']);
  assert.equal(isHostAllowed(policy, 'staging.mml.example'), true);
  assert.equal(isHostAllowed(policy, 'admin.mml.example'), true);
  assert.equal(isHostAllowed(policy, 'mml.example'), false);
});

test('garbage in the setting is dropped, and an unusable setting falls back to the defaults', () => {
  assert.deepEqual(parseHosts('mml.example, , bad host, http://x, ok.example'), ['mml.example', 'ok.example']);
  const policy = buildHostPolicy('http://nonsense', ['mml.example']);
  assert.equal(isHostAllowed(policy, 'mml.example'), true);
  assert.equal(isHostAllowed(policy, 'evil.test'), false);
});

test('with no public host known the check only warns, but the header must still be a plain host', () => {
  const open = buildHostPolicy(undefined, []);
  assert.equal(open.enforced, false);
  assert.equal(isHostAllowed(open, 'anything.example'), true);
  assert.equal(isHostAllowed(open, 'a, b'), false);
  assert.match(describeHostPolicy(open), /WARNING/);
  assert.match(describeHostPolicy(site), /mml.example/);
});

test('normaliseHost strips the port and rejects what is not a host', () => {
  assert.equal(normaliseHost('Mml.Example:8443'), 'mml.example');
  assert.equal(normaliseHost('[::1]:4000'), '[::1]');
  assert.equal(normaliseHost('mml.example:99999999'), null);
});

test('trust proxy is only switched on by an explicit hop count', () => {
  assert.equal(parseTrustProxyHops(undefined), null);
  assert.equal(parseTrustProxyHops('true'), null);
  assert.equal(parseTrustProxyHops('0'), null);
  assert.equal(parseTrustProxyHops('1'), 1);
  assert.equal(parseTrustProxyHops(' 2 '), 2);
});

test('the fixed headers do not allow sniffing or framing', () => {
  assert.equal(securityHeaders['X-Content-Type-Options'], 'nosniff');
  assert.equal(securityHeaders['X-Frame-Options'], 'DENY');
});

// ---------------------------------------------------------------- through a real Express server

import express from 'express';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { securityMiddleware } from './server-security';

function get(port: number, host: string | null, path = '/page'): Promise<{ status: number; headers: Record<string, unknown>; body: string }> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = {};
    if (host !== null) headers['Host'] = host;
    const req = request({ port, path, method: 'GET', headers, setHost: false }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('T070-04 end to end: a foreign Host never reaches the renderer; the right one does and gets the headers', async () => {
  let rendered: string[] = [];
  const server = express();
  server.disable('x-powered-by');
  server.use(securityMiddleware(site));
  server.get('*', (req, res) => { rendered.push(String(req.headers.host)); res.send('page'); });
  const listener = server.listen(0);
  const port = (listener.address() as AddressInfo).port;

  try {
    const ok = await get(port, 'mml.example');
    assert.equal(ok.status, 200);
    assert.equal(ok.headers['x-content-type-options'], 'nosniff');
    assert.equal(ok.headers['x-frame-options'], 'DENY');
    assert.equal(ok.headers['x-powered-by'], undefined);

    const evil = await get(port, 'evil.test');
    assert.equal(evil.status, 400);
    assert.equal(evil.body, 'Bad Request');
    assert.equal(evil.headers['x-content-type-options'], 'nosniff');   // refusals carry the headers too

    assert.equal((await get(port, 'mml.example, evil.test')).status, 400);
    assert.equal((await get(port, 'localhost:4000')).status, 200);
    assert.deepEqual(rendered, ['mml.example', 'localhost:4000']);
  } finally {
    listener.close();
  }
});

// ---------------------------------------------------------------- NEW-006

test('NEW-006 in production the local names are refused unless the TCP peer is loopback', () => {
  const prod = buildHostPolicy('mml.example', [], 'production');
  assert.equal(isHostAllowed(prod, 'mml.example', '203.0.113.9'), true);
  assert.equal(isHostAllowed(prod, 'localhost:4000', '203.0.113.9'), false);
  assert.equal(isHostAllowed(prod, '127.0.0.1', undefined), false);
  assert.equal(isHostAllowed(prod, 'localhost:4000', '127.0.0.1'), true);
  assert.equal(isHostAllowed(prod, '[::1]', '::1'), true);
  assert.equal(isHostAllowed(prod, 'localhost', '::ffff:127.0.0.1'), true);
  assert.equal(isHostAllowed(prod, 'evil.test', '127.0.0.1'), false);
  assert.ok(!prod.allowed.has('localhost'));
});

test('NEW-006 outside production the local names stay accepted', () => {
  const dev = buildHostPolicy('mml.example', [], 'development');
  assert.equal(isHostAllowed(dev, 'localhost:4000', '203.0.113.9'), true);
});

test('NEW-006 loopback detection', () => {
  assert.equal(isLoopbackAddress('127.0.0.1'), true);
  assert.equal(isLoopbackAddress('::1'), true);
  assert.equal(isLoopbackAddress('10.0.0.1'), false);
  assert.equal(isLoopbackAddress('::ffff:10.0.0.1'), false);
  assert.equal(isLoopbackAddress(undefined), false);
});

test('NEW-006 CSP is derived from the environment and has no unsafe-eval', () => {
  const csp = buildCsp({ apiUrl: 'https://mml-backend.example/api/v1', hyperpayUrl: 'https://eu-test.oppwa.com/v1/paymentWidgets.js?checkoutId=' });
  assert.match(csp, /connect-src 'self' https:\/\/mml-backend.example https:\/\/eu-test\.oppwa\.com(;|$)/);
  assert.match(csp, /script-src [^;]*https:\/\/eu-test\.oppwa\.com/);
  assert.match(csp, /frame-src [^;]*https:\/\/eu-test\.oppwa\.com/);
  assert.match(csp, /form-action 'self' https:\/\/eu-test\.oppwa\.com/);
  assert.match(csp, /style-src [^;]*https:\/\/eu-test\.oppwa\.com/);
  assert.match(csp, /img-src 'self' data: blob:/);
  assert.match(csp, /object-src 'none'/);
  assert.doesNotMatch(csp, /unsafe-eval/);
  assert.doesNotMatch(csp, /checkoutId/);   // origins only
});

test('NEW-006 CSP_MODE: report-only by default, enforce only when asked', () => {
  assert.equal(parseCspMode(undefined), 'report-only');
  assert.equal(parseCspMode('nonsense'), 'report-only');
  assert.equal(parseCspMode(' Enforce '), 'enforce');
});

async function withServer(
  setup: (server: express.Express) => void,
  run: (port: number) => Promise<void>,
): Promise<void> {
  const server = express();
  server.disable('x-powered-by');
  setup(server);
  const listener = server.listen(0);
  try { await run((listener.address() as AddressInfo).port); } finally { listener.close(); }
}

function getHeaders(port: number, headers: Record<string, string>): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const req = request({ port, path: '/', headers, setHost: false }, (r) => { r.resume(); r.on('end', () => resolve(r.headers)); });
    req.on('error', reject);
    req.end();
  });
}

test('NEW-006 end to end: CSP header name follows the mode; HSTS only on a secure request', async () => {
  const policy = buildHostPolicy('mml.example', [], 'production');
  const csp = "default-src 'self'";

  await withServer(
    (s) => { s.set('trust proxy', 1); s.use(securityMiddleware(policy, { csp, cspMode: 'report-only' })); s.get('*', (_q, r) => { r.send('page'); }); },
    async (port) => {
      const plain = await getHeaders(port, { Host: 'mml.example' });
      assert.equal(plain['content-security-policy-report-only'], csp);
      assert.equal(plain['content-security-policy'], undefined);
      assert.equal(plain['strict-transport-security'], undefined);   // plain http: no HSTS
    },
  );

  await withServer(
    (s) => { s.set('trust proxy', 1); s.use(securityMiddleware(policy, { csp, cspMode: 'enforce' })); s.get('*', (_q, r) => { r.send('page'); }); },
    async (port) => {
      const h = await getHeaders(port, { Host: 'mml.example', 'X-Forwarded-Proto': 'https' });
      assert.equal(h['content-security-policy'], csp);
      assert.equal(h['content-security-policy-report-only'], undefined);
      assert.match(String(h['strict-transport-security']), /max-age=\d+/);
    },
  );

  // without trust proxy the forwarded protocol is not believed
  await withServer(
    (s) => { s.use(securityMiddleware(policy)); s.get('*', (_q, r) => { r.send('page'); }); },
    async (port) => {
      const h = await getHeaders(port, { Host: 'mml.example', 'X-Forwarded-Proto': 'https' });
      assert.equal(h['strict-transport-security'], undefined);
    },
  );
});

test('NEW-006 end to end: a render error gives a generic 500, no stack, details only to the log', async () => {
  const logged: unknown[] = [];
  await withServer(
    (s) => {
      s.get('*', (_q, _r, next) => { next(new Error('secret internal detail in app.ts')); });
      s.use(errorHandler((_m, e) => logged.push(e)));
    },
    async (port) => {
      const res = await get(port, 'mml.example');
      assert.equal(res.status, 500);
      assert.equal(res.body, 'Internal Server Error');
      assert.doesNotMatch(res.body, /secret|app\.ts/);
      assert.equal(logged.length, 1);
    },
  );
});
