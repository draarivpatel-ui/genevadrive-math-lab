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

test('GitHub Pages entrypoint uses local assets, exact social metadata, and a valid RGB PNG card', () => {
  const html = read('index.html');
  for (const src of [
    'src/config.js',
    'src/mesh.js',
    'src/planar.js',
    'src/kinematics.js',
    'src/geometry.js',
    'src/stl.js',
    'src/svg.js',
    'web/app.js'
  ]) {
    assert.match(html, new RegExp('src="' + src.replaceAll('.', '\\.') + '"'));
    assert.ok(fs.existsSync(path.join(root, src)), src);
  }
  assert.match(html, /<link rel="stylesheet" href="web\/styles\.css">/);
  assert.doesNotMatch(html, /<base\b/);
  assert.doesNotMatch(html, /src="\.\.\//);
  const baseUrl = 'https' + '://aariv.xyz/genevadrive-math-lab/';
  const imageUrl = baseUrl + 'docs/og-preview.png';
  for (const tag of [
    '<meta property="og:title" content="GenevaDriveLab - Parametric Intermittent-Motion Kit">',
    '<meta property="og:description" content="Zero-dependency parametric Geneva intermittent-motion studio with exact Maltese-cross kinematics, printable geometry, and deterministic STL and SVG exports.">',
    '<meta property="og:url" content="' + baseUrl + '">',
    '<meta property="og:image" content="' + imageUrl + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:image" content="' + imageUrl + '">'
  ]) {
    assert.ok(html.includes(tag), tag);
  }
  const png = fs.readFileSync(path.join(root, 'docs', 'og-preview.png'));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.equal(png[24], 8);
  assert.equal(png[25], 2);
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
  assert.match(scad, /pin_clearance\s*=\s*0\.55/);
  assert.match(scad, /locking_clearance\s*=\s*0\.50/);
  assert.match(scad, /min_wall\s*=\s*2\.40/);
  assert.match(scad, /part\s*=\s*"assembly"/);
});
