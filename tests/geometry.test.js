'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const geometry = require('../src/geometry');

for (const n of [4, 6, 8]) {
  test('n=' + n + ' parametric clearances, walls, exact center relation, and bed fit', () => {
    const g = geometry.deriveGeometry({ n, centerDistance: 60, angularResolution: 144, radialResolution: 32 });
    assert.equal(g.centerDistance, 60);
    assert.ok(Math.abs(g.driveRadius - 60 * Math.sin(Math.PI / n)) < 1e-12);
    assert.ok(Math.abs(g.centerDistance - g.driveRadius / Math.sin(Math.PI / n)) < 1e-12);
    assert.ok(g.cfg.pinClearance >= 0.35);
    assert.ok(g.cfg.lockingClearance >= 0.35);
    assert.ok(Math.abs(g.slotWidth - (g.cfg.pinDiameter + 2 * g.cfg.pinClearance)) < 1e-12);
    assert.ok(g.wallAtHub >= 2.4, 'wall at hub: ' + g.wallAtHub);
    assert.ok(g.lockingRootWall >= 2.4, 'locking-root wall: ' + g.lockingRootWall);
    assert.ok(g.structuralWall >= 2.4, 'minimum structural wall: ' + g.structuralWall);
    assert.ok(g.baseWidth <= 180);
    assert.ok(g.baseDepth <= 180);
    assert.ok(g.qmin > 0);
    assert.ok(g.slotEndCenter < g.qmin, 'slot end must remain inside the pin closest approach');
    assert.ok(g.scallopRadius - g.lockOuterRadius >= 0.35);
    assert.ok(Math.abs(g.qmax - 60 * Math.cos(Math.PI / n)) < 1e-12);
    assert.ok(Math.abs(g.nominalWheelRadius - Math.sqrt(g.qmax * g.qmax + g.slotHalfWidth * g.slotHalfWidth)) < 1e-12);
    assert.ok(Math.abs(g.lockOuterRadius + g.pinRadius + g.cfg.lockingClearance - g.driveRadius) < 1e-12);
    assert.equal(g.scallopCenterRadius, g.centerDistance);
    assert.ok(Math.abs(g.scallopRadius - (g.lockOuterRadius + g.cfg.lockingClearance)) < 1e-12);
    assert.ok(Math.abs(g.moonNotchRadius - (g.outerRadius + g.cfg.lockingClearance)) < 1e-12);
    assert.equal(g.dwellRatio, (n + 2) / (2 * n));
  });
}

test('slot occupancy is radial and deterministic at the rounded end', () => {
  const g = geometry.deriveGeometry({ n: 6, centerDistance: 60, angularResolution: 144, radialResolution: 32 });
  assert.equal(geometry.insideSlot(g, g.slotEndCenter, 0), true);
  assert.equal(geometry.insideSlot(g, g.slotEndCenter + g.slotHalfWidth + 0.1, 0), true);
  assert.equal(geometry.insideSlot(g, Math.max(g.boreRadius + 0.2, g.slotInner - 0.4), 0), false);
  const justOutsideSide = Math.asin(Math.min(0.99, (g.slotHalfWidth + 0.1) / (g.outerRadius * 0.8)));
  assert.equal(geometry.insideSlot(g, g.outerRadius * 0.8, justOutsideSide), false);
});

test('invalid geometry fails closed rather than relaxing print constraints', () => {
  assert.throws(() => geometry.deriveGeometry({ n: 6, centerDistance: 60, pinClearance: 0.2 }), /pinClearance/);
  assert.throws(() => geometry.deriveGeometry({ n: 8, centerDistance: 91 }), /centerDistance/);
});
