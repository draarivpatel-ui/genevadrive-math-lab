'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const geometry = require('../src/geometry');
const meshTools = require('../src/mesh');
const stl = require('../src/stl');
const svg = require('../src/svg');

const low = { angularResolution: 144, radialResolution: 32 };

test('all three printable mechanism meshes are watertight, manifold, positive-volume binary STL sources', () => {
  const meshes = geometry.buildAllMeshes({ n: 6, centerDistance: 60, ...low });
  for (const [name, mesh] of Object.entries(meshes)) {
    const validation = meshTools.validateMesh(mesh);
    assert.equal(validation.pass, true, name + ': ' + validation.errors.join('; '));
    assert.equal(validation.stats.boundaryEdges, 0);
    assert.equal(validation.stats.nonmanifoldEdges, 0);
    assert.ok(validation.stats.volume > 0);
    assert.ok(mesh.triangleCount > 100);

    const binary = stl.encodeBinarySTL(mesh, 'test-' + name);
    const inspected = stl.inspectBinarySTL(binary);
    assert.equal(inspected.pass, true, inspected.errors.join('; '));
    assert.equal(binary.byteLength, stl.stlByteLength(mesh));
    assert.equal(inspected.triangles, mesh.triangleCount);
  }
});

test('driven wheel mesh remains watertight for every supported slot count', () => {
  for (const n of [4, 6, 8]) {
    const mesh = geometry.buildDrivenWheelMesh({ n, centerDistance: 60, ...low });
    const validation = meshTools.validateMesh(mesh);
    assert.equal(validation.pass, true, 'n=' + n + ': ' + validation.errors.join('; '));
    assert.equal(validation.stats.connectedComponents, 1, 'driven wheel must be one connected printable body');
    assert.ok(validation.stats.volume > 0);
  }
});

test('binary STL output is byte deterministic', () => {
  const input = { n: 4, centerDistance: 60, ...low };
  const a = stl.encodeBinarySTL(geometry.buildDrivenWheelMesh(input), 'deterministic');
  const b = stl.encodeBinarySTL(geometry.buildDrivenWheelMesh(input), 'deterministic');
  assert.deepEqual(Buffer.from(a), Buffer.from(b));
});

test('SVG exports are deterministic, dimensioned in millimetres, and contain exact mechanism data', () => {
  const input = { n: 6, centerDistance: 60 };
  const drivenA = svg.drivenWheelSvg(input);
  const drivenB = svg.drivenWheelSvg(input);
  const driveA = svg.driveWheelSvg(input);
  const assemblyA = svg.assemblySvg(input);
  assert.equal(drivenA, drivenB);
  assert.match(drivenA, /width="[0-9.]+mm"/);
  assert.match(drivenA, /Geneva driven wheel, 6 slots/);
  assert.match(assemblyA, /C=60\.0000 mm/);
  assert.match(driveA, /Geneva drive wheel, 6 slots/);
  const hash = crypto.createHash('sha256').update(drivenA).digest('hex');
  assert.equal(hash, crypto.createHash('sha256').update(drivenB).digest('hex'));
});
