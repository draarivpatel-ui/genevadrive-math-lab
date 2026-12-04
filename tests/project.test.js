'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

test('required project files exist and are non-empty', () => {
  for (const rel of [
    'README.md',
    'INSTRUCTABLES_GUIDE.md',
    'scad/genevadrive_lab.scad',
    'web/index.html',
    'web/app.js',
    'web/styles.css',
    'src/kinematics.js',
    'src/geometry.js',
    'src/stl.js',
    'src/svg.js'
  ]) {
    const file = path.join(root, rel);
    assert.equal(fs.existsSync(file), true, rel + ' missing');
    assert.ok(fs.statSync(file).size > 500, rel + ' unexpectedly small');
  }
});

test('offline studio uses no CDN, remote script, stylesheet, image, or network runtime dependency', () => {
  for (const rel of ['web/index.html', 'web/app.js', 'web/styles.css']) {
    const text = read(rel);
    assert.equal(/https?:\/\//i.test(text), false, rel + ' contains a remote URL');
    assert.equal(/cdn\./i.test(text), false, rel + ' references a CDN');
  }
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});

test('documentation is CAD-render-only honest and contains no local paths or fabricated print claims', () => {
  const docs = read('README.md') + '\n' + read('INSTRUCTABLES_GUIDE.md');
  assert.match(docs, /CAD-render-only/i);
  assert.match(docs, /not been physically printed/i);
  assert.equal(/C:\\/i.test(docs), false, 'hardcoded Windows path found');
  assert.equal(/\/Users\//i.test(docs), false, 'hardcoded user home path found');
  assert.equal(/I printed|we printed|tested on my printer|proven print|successful print|print-tested/i.test(docs), false, 'fabricated physical print claim found');
  assert.equal(/@[A-Za-z0-9_]+/.test(docs.replace(/node:assert\/strict/g, '')), false, 'possible social handle/PII found');
});

test('mobile controls keep WCAG AA text contrast and explicit keyboard focus styling', () => {
  const css = read('web/styles.css');
  assert.match(css, /background: #087386;/);
  assert.match(css, /button:hover { background: #076a7a; }/);
  assert.match(css, /button:focus-visible, select:focus-visible, input:focus-visible/);
  assert.match(css, /outline: 3px solid #b45309;/);
  assert.match(css, /min-height: 24px;/);
});

test('OpenSCAD source encodes exact Geneva relation and print constraints', () => {
  const scad = read('scad/genevadrive_lab.scad');
  assert.match(scad, /drive_radius\s*=\s*center_distance\s*\*\s*sin\(180\s*\/\s*n\)/);
  assert.match(scad, /pin_clearance\s*=\s*0\.40/);
  assert.match(scad, /locking_clearance\s*=\s*0\.40/);
  assert.match(scad, /min_wall\s*=\s*2\.40/);
  assert.match(scad, /part\s*=\s*"assembly"/);
});
