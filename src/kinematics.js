(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GenevaKinematics = factory();
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const TWO_PI = Math.PI * 2;

  function assertSlots(n) {
    if (![4, 6, 8].includes(n)) throw new Error('Geneva slot count n must be 4, 6, or 8');
  }

  function exactCenterDistance(driveRadius, n) {
    assertSlots(n);
    return driveRadius / Math.sin(Math.PI / n);
  }

  function exactDriveRadius(centerDistance, n) {
    assertSlots(n);
    return centerDistance * Math.sin(Math.PI / n);
  }

  function dwellRatio(n) {
    assertSlots(n);
    return (n + 2) / (2 * n);
  }

  function makeKinematics(options) {
    const opts = options || {};
    const n = opts.n || 6;
    assertSlots(n);
    let centerDistance = Number(opts.centerDistance);
    let driveRadius = Number(opts.driveRadius);
    if (Number.isFinite(centerDistance) && centerDistance > 0) {
      driveRadius = exactDriveRadius(centerDistance, n);
    } else {
      if (!Number.isFinite(driveRadius) || driveRadius <= 0) driveRadius = 24;
      centerDistance = exactCenterDistance(driveRadius, n);
    }
    if (!(centerDistance > driveRadius)) throw new Error('center distance must exceed drive radius');

    const alpha0 = Math.PI / 2 - Math.PI / n;
    const step = TWO_PI / n;
    const r = driveRadius;
    const C = centerDistance;

    function denominator(alpha) {
      return C * C - 2 * C * r * Math.cos(alpha) + r * r;
    }

    function beta(alpha) {
      return Math.atan2(r * Math.sin(alpha), C - r * Math.cos(alpha));
    }

    function velocityRatio(alpha) {
      return (C * r * Math.cos(alpha) - r * r) / denominator(alpha);
    }

    function accelerationRatio(alpha) {
      const D = denominator(alpha);
      return -C * r * (C * C - r * r) * Math.sin(alpha) / (D * D);
    }

    function jerkRatio(alpha) {
      const D = denominator(alpha);
      const s = Math.sin(alpha);
      const k = C * r * (C * C - r * r);
      return k * (4 * C * r * s * s - D * Math.cos(alpha)) / (D * D * D);
    }

    function wrapPi(x) {
      let v = (x + Math.PI) % TWO_PI;
      if (v < 0) v += TWO_PI;
      return v - Math.PI;
    }

    function outputAngle(alpha) {
      const delta = wrapPi(alpha);
      const revolution = Math.round((alpha - delta) / TWO_PI);
      if (Math.abs(delta) <= alpha0) return revolution * step + beta(delta);
      return revolution * step + (delta > 0 ? Math.PI / n : -Math.PI / n);
    }

    function outputVelocity(alpha) {
      const delta = wrapPi(alpha);
      return Math.abs(delta) <= alpha0 ? velocityRatio(delta) : 0;
    }

    function outputAcceleration(alpha) {
      const delta = wrapPi(alpha);
      return Math.abs(delta) <= alpha0 ? accelerationRatio(delta) : 0;
    }

    function maximizeAbs(fn, lo, hi) {
      const samples = 1024;
      let bestI = 0;
      let bestX = lo;
      let bestY = Math.abs(fn(lo));
      for (let i = 1; i <= samples; i += 1) {
        const x = lo + (hi - lo) * i / samples;
        const y = Math.abs(fn(x));
        if (y > bestY) {
          bestY = y;
          bestX = x;
          bestI = i;
        }
      }
      const width = (hi - lo) / samples;
      let a = Math.max(lo, bestX - width);
      let b = Math.min(hi, bestX + width);
      const gr = (Math.sqrt(5) - 1) / 2;
      let c = b - gr * (b - a);
      let d = a + gr * (b - a);
      let fc = Math.abs(fn(c));
      let fd = Math.abs(fn(d));
      for (let iter = 0; iter < 100; iter += 1) {
        if (fc < fd) {
          a = c;
          c = d;
          fc = fd;
          d = a + gr * (b - a);
          fd = Math.abs(fn(d));
        } else {
          b = d;
          d = c;
          fd = fc;
          c = b - gr * (b - a);
          fc = Math.abs(fn(c));
        }
      }
      const x = (a + b) / 2;
      return { alpha: x, signed: fn(x), magnitude: Math.abs(fn(x)), initialSample: bestI };
    }

    function extrema() {
      const velocityMax = r / (C - r);
      const accel = maximizeAbs(accelerationRatio, 0, alpha0);
      const jerk = maximizeAbs(jerkRatio, 0, alpha0);
      return {
        velocity: { alpha: 0, maximum: velocityMax, minimumAtEntry: 0 },
        acceleration: {
          alpha: accel.alpha,
          magnitude: accel.magnitude,
          positiveAlpha: -accel.alpha,
          negativeAlpha: accel.alpha
        },
        jerk: {
          alpha: jerk.alpha,
          magnitude: jerk.magnitude
        }
      };
    }

    function sample(count) {
      const nSamples = Math.max(8, Math.trunc(count || 720));
      const rows = [];
      for (let i = 0; i <= nSamples; i += 1) {
        const alpha = TWO_PI * i / nSamples;
        rows.push({
          alpha,
          beta: outputAngle(alpha),
          velocity: outputVelocity(alpha),
          acceleration: outputAcceleration(alpha)
        });
      }
      return rows;
    }

    return Object.freeze({
      n,
      driveRadius: r,
      centerDistance: C,
      engagementHalfAngle: alpha0,
      engagementAngle: 2 * alpha0,
      indexingStep: step,
      dwellRatio: dwellRatio(n),
      beta,
      velocityRatio,
      accelerationRatio,
      jerkRatio,
      outputAngle,
      outputVelocity,
      outputAcceleration,
      extrema,
      sample
    });
  }

  return Object.freeze({
    exactCenterDistance,
    exactDriveRadius,
    dwellRatio,
    makeKinematics
  });
});
