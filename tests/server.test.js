'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { HOST, createServer, requestPathInsideRoot } = require('../scripts/serve');

const root = path.resolve(__dirname, '..');

function request(server, requestPath) {
  return new Promise((resolve, reject) => {
    const address = server.address();
    const req = http.request({
      host: '127.0.0.1',
      port: address.port,
      path: requestPath,
      method: 'GET'
    }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ statusCode: res.statusCode, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, HOST, () => resolve(server.address()));
  });
}

test('local server default host is loopback only', () => {
  assert.equal(HOST, '127.0.0.1');
  const serveSource = fs.readFileSync(path.join(root, 'scripts/serve.js'), 'utf8');
  assert.match(serveSource, /\.listen\(port, HOST/);
});

test('request path resolution rejects traversal, encoded traversal, and NUL bytes', () => {
  assert.equal(requestPathInsideRoot(root, '/../../etc/passwd').error, 403);
  assert.equal(requestPathInsideRoot(root, '/%2e%2e/%2e%2e/etc/passwd').error, 403);
  assert.equal(requestPathInsideRoot(root, '/%00').error, 400);
  assert.equal(requestPathInsideRoot(root, '/').file, path.join(root, 'web/index.html'));
});

test('local server serves the studio and rejects traversal without crashing', async (t) => {
  const server = createServer({ rootDir: root });
  await listen(server);
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const page = await request(server, '/');
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /GenevaDriveLab/);

  const traversal = await request(server, '/%2e%2e/%2e%2e/etc/passwd');
  assert.equal(traversal.statusCode, 403);
  assert.doesNotMatch(traversal.body, /root:/);

  const nul = await request(server, '/%00');
  assert.equal(nul.statusCode, 400);

  const stillAlive = await request(server, '/web/index.html');
  assert.equal(stillAlive.statusCode, 200);
});

test('local server does not follow a symlink outside the served root', async (t) => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'geneva-server-root-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'geneva-server-outside-'));
  t.after(() => {
    fs.rmSync(fixture, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  });
  fs.mkdirSync(path.join(fixture, 'web'));
  fs.writeFileSync(path.join(fixture, 'web', 'index.html'), 'fixture');
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'do-not-serve');
  fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(fixture, 'linked-secret.txt'));

  const server = createServer({ rootDir: fixture });
  await listen(server);
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await request(server, '/linked-secret.txt');
  assert.equal(response.statusCode, 403);
  assert.doesNotMatch(response.body, /do-not-serve/);
});
