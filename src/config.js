(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GenevaConfig = factory();
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const DEFAULTS = Object.freeze({
    n: 6,
    centerDistance: 60,
    pinDiameter: 4,
    pinClearance: 0.55,
    lockingClearance: 0.5,
    minWall: 2.4,
    axleDiameter: 4,
    axleClearance: 0.8,
    pinBoreClearance: 0.8,
    wheelThickness: 6,
    drivePlateThickness: 4,
    baseThickness: 5,
    angularResolution: 720,
    radialResolution: 96,
    slotEndClearance: 0.6,
    outerMargin: 1.8
  });

  function numberOrDefault(value, fallback) {
    return Number.isFinite(Number(value)) ? Number(value) : fallback;
  }

  function normalizeConfig(input) {
    const raw = input || {};
    const cfg = {};
    for (const key of Object.keys(DEFAULTS)) cfg[key] = numberOrDefault(raw[key], DEFAULTS[key]);
    cfg.n = Math.trunc(cfg.n);
    cfg.angularResolution = Math.trunc(cfg.angularResolution);
    cfg.radialResolution = Math.trunc(cfg.radialResolution);

    const errors = [];
    if (![4, 6, 8].includes(cfg.n)) errors.push('n must be 4, 6, or 8');
    if (!(cfg.centerDistance >= 55 && cfg.centerDistance <= 90)) errors.push('centerDistance must be within [55,90] mm for the printable vertical assembly');
    if (!(cfg.pinDiameter >= 3 && cfg.pinDiameter <= 8)) errors.push('pinDiameter must be within 3..8 mm');
    if (!(cfg.pinClearance >= 0.35 && cfg.pinClearance <= 1.2)) errors.push('pinClearance must be at least 0.35 mm');
    if (!(cfg.lockingClearance >= 0.35 && cfg.lockingClearance <= 1.2)) errors.push('lockingClearance must be at least 0.35 mm');
    if (!(cfg.minWall >= 2.4)) errors.push('minWall must be at least 2.4 mm');
    if (!(cfg.axleDiameter >= 3 && cfg.axleDiameter <= 8)) errors.push('axleDiameter must be within 3..8 mm');
    if (!(cfg.axleClearance >= 0.2 && cfg.axleClearance <= 1)) errors.push('axleClearance must be within 0.2..1 mm');
    if (!(cfg.pinBoreClearance >= 0.7 && cfg.pinBoreClearance <= 1.2)) errors.push('pinBoreClearance must be within 0.7..1.2 mm diametral');
    if (!(cfg.wheelThickness >= 4 && cfg.wheelThickness <= 10)) errors.push('wheelThickness must be within 4..10 mm');
    if (!(cfg.baseThickness >= 3 && cfg.baseThickness <= 8)) errors.push('baseThickness must be within 3..8 mm');
    if (!(cfg.angularResolution >= 144 && cfg.angularResolution <= 1440)) errors.push('angularResolution must be within 144..1440');
    if (!(cfg.radialResolution >= 32 && cfg.radialResolution <= 160)) errors.push('radialResolution must be within 32..160');
    if (!(cfg.slotEndClearance >= 0.35 && cfg.slotEndClearance <= 2)) errors.push('slotEndClearance must be within 0.35..2 mm');
    if (errors.length) throw new Error('Invalid Geneva configuration: ' + errors.join('; '));
    return Object.freeze(cfg);
  }

  return Object.freeze({ DEFAULTS, normalizeConfig });
});
