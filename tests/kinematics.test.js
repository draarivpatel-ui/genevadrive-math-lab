'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const K = require('../src/kinematics');

for (const n of [4, 6, 8]) {
  test('n=' + n + ' exact center distance, tangent entry, dwell, and index endpoints', () => {
    const kin = K.makeKinematics({ n, centerDistance: 60 });
    assert.equal(kin.centerDistance, 60);
    assert.ok(Math.abs(kin.driveRadius - 60 * Math.sin(Math.PI / n)) < 1e-12);
    assert.ok(Math.abs(kin.centerDistance - kin.driveRadius / Math.sin(Math.PI / n)) < 1e-12);
    assert.equal(kin.dwellRatio, (n + 2) / (2 * n));

    const a0 = Math.PI / 2 - Math.PI / n;
    assert.ok(Math.abs(kin.engagementHalfAngle - a0) < 1e-15);
    assert.ok(Math.abs(kin.beta(a0) - Math.PI / n) < 1e-12);
    assert.ok(Math.abs(kin.beta(-a0) + Math.PI / n) < 1e-12);
    assert.ok(Math.abs(kin.velocityRatio(a0)) < 1e-12, 'exit velocity must be exactly tangent/zero');
    assert.ok(Math.abs(kin.velocityRatio(-a0)) < 1e-12, 'entry velocity must be exactly tangent/zero');

    // At entry/exit the pin position vector from the driven center is perpendicular
    // to the pin position vector from the drive center: (P-Odriven).(P-Odrive)=0.
    const r = kin.driveRadius;
    const C = kin.centerDistance;
    for (const a of [-a0, a0]) {
      const px = C - r * Math.cos(a);
      const py = r * Math.sin(a);
      const dot = px * (-r * Math.cos(a)) + py * (r * Math.sin(a));
      assert.ok(Math.abs(dot) < 1e-10);
    }

    const end = kin.outputAngle(a0);
    const dwell = kin.outputAngle(Math.PI);
    const nextStart = kin.outputAngle(Math.PI * 2 - a0);
    assert.ok(Math.abs(end - Math.PI / n) < 1e-12);
    assert.ok(Math.abs(dwell - Math.PI / n) < 1e-12);
    assert.ok(Math.abs(nextStart - Math.PI / n) < 1e-12, 'dwell must hand continuously into the next index');
  });

  test('n=' + n + ' velocity, acceleration, jerk, and extrema are analytically consistent', () => {
    const kin = K.makeKinematics({ n, centerDistance: 60 });
    const ext = kin.extrema();
    const expectedVelocity = kin.driveRadius / (kin.centerDistance - kin.driveRadius);
    assert.ok(Math.abs(ext.velocity.maximum - expectedVelocity) < 1e-12);
    assert.ok(Math.abs(kin.velocityRatio(0) - expectedVelocity) < 1e-12);

    const h = 1e-5;
    for (const a of [-kin.engagementHalfAngle * 0.65, -0.1, 0.17, kin.engagementHalfAngle * 0.7]) {
      const numericVelocity = (kin.beta(a + h) - kin.beta(a - h)) / (2 * h);
      assert.ok(Math.abs(numericVelocity - kin.velocityRatio(a)) < 2e-6);
      const numericAcceleration = (kin.velocityRatio(a + h) - kin.velocityRatio(a - h)) / (2 * h);
      assert.ok(Math.abs(numericAcceleration - kin.accelerationRatio(a)) < 2e-5);
      const numericJerk = (kin.accelerationRatio(a + h) - kin.accelerationRatio(a - h)) / (2 * h);
      assert.ok(Math.abs(numericJerk - kin.jerkRatio(a)) < 4e-5);
    }

    assert.ok(ext.acceleration.magnitude > 0);
    assert.ok(ext.acceleration.alpha > 0 && ext.acceleration.alpha < kin.engagementHalfAngle);
    assert.ok(ext.jerk.magnitude > 0);
    assert.ok(Number.isFinite(ext.jerk.alpha));
    assert.ok(Math.abs(kin.accelerationRatio(ext.acceleration.alpha)) >= Math.abs(kin.accelerationRatio(0.05)) - 1e-9);
  });
}

test('rejects unsupported slot counts', () => {
  assert.throws(() => K.makeKinematics({ n: 5 }), /4, 6, or 8/);
});
