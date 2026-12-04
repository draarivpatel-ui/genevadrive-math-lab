#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const HOST = '127.0.0.1';
const port = Number(process.argv[2] || 8080);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.stl': 'model/stl'
};

function requestPathInsideRoot(rootDir, requestUrl) {
  let urlPath;
  try {
    urlPath = decodeURIComponent((requestUrl || '/').split('?')[0]);
  } catch (err) {
    return { error: 400 };
  }
  if (urlPath.includes('\0')) return { error: 400 };
  const rel = urlPath === '/' ? 'web/index.html' : urlPath.replace(/^\/+/, '');
  const file = path.resolve(rootDir, rel);
  if (file !== rootDir && !file.startsWith(rootDir + path.sep)) return { error: 403 };
  return { file };
}

function createServer(options) {
  const opts = options || {};
  const rootDir = path.resolve(opts.rootDir || root);
  const rootReal = fs.realpathSync(rootDir);
  return http.createServer((req, res) => {
    const resolved = requestPathInsideRoot(rootDir, req.url);
    if (resolved.error) {
      res.writeHead(resolved.error);
      res.end(resolved.error === 400 ? 'bad request' : 'forbidden');
      return;
    }
    fs.realpath(resolved.file, (realpathErr, realFile) => {
      if (realpathErr || (realFile !== rootReal && !realFile.startsWith(rootReal + path.sep))) {
        res.writeHead(realpathErr ? 404 : 403);
        res.end(realpathErr ? 'not found' : 'forbidden');
        return;
      }
      fs.readFile(realFile, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('not found');
          return;
        }
        res.writeHead(200, { 'content-type': types[path.extname(realFile)] || 'application/octet-stream' });
        res.end(data);
      });
    });
  });
}

if (require.main === module) {
  createServer().listen(port, HOST, () => {
    console.log('GenevaDriveLab available at http://' + HOST + ':' + port + '/web/index.html');
  });
}

module.exports = { HOST, createServer, requestPathInsideRoot };
