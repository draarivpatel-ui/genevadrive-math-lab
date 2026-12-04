(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./geometry'));
  else root.GenevaSVG = factory(root.GenevaGeometry);
})(typeof self !== 'undefined' ? self : globalThis, function (geometry) {
  'use strict';

  function fmt(n) {
    return Number(n).toFixed(4);
  }

  function polar(radius, angle) {
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  }

  function circle(cx, cy, r, attrs) {
    return '<circle cx="' + fmt(cx) + '" cy="' + fmt(cy) + '" r="' + fmt(r) + '" ' + attrs + '/>';
  }

  function slotPath(g, index) {
    const angle = 360 * index / g.n;
    const x1 = g.slotEndCenter;
    const x2 = g.outerRadius + g.slotHalfWidth + 1;
    const h = g.slotHalfWidth;
    const d = 'M ' + fmt(x1) + ' ' + fmt(-h) +
      ' L ' + fmt(x2) + ' ' + fmt(-h) +
      ' L ' + fmt(x2) + ' ' + fmt(h) +
      ' L ' + fmt(x1) + ' ' + fmt(h) +
      ' A ' + fmt(h) + ' ' + fmt(h) + ' 0 0 1 ' + fmt(x1) + ' ' + fmt(-h) + ' Z';
    return '<g transform="rotate(' + fmt(angle) + ')"><path d="' + d + '"/></g>';
  }

  function annularSectorPath(rOuter, rInner, start, end) {
    const p0 = polar(rOuter, start);
    const p1 = polar(rOuter, end);
    const p2 = polar(rInner, end);
    const p3 = polar(rInner, start);
    const large = (end - start) > Math.PI ? 1 : 0;
    return 'M ' + fmt(p0[0]) + ' ' + fmt(p0[1]) +
      ' A ' + fmt(rOuter) + ' ' + fmt(rOuter) + ' 0 ' + large + ' 1 ' + fmt(p1[0]) + ' ' + fmt(p1[1]) +
      ' L ' + fmt(p2[0]) + ' ' + fmt(p2[1]) +
      ' A ' + fmt(rInner) + ' ' + fmt(rInner) + ' 0 ' + large + ' 0 ' + fmt(p3[0]) + ' ' + fmt(p3[1]) + ' Z';
  }

  function svgDocument(title, size, body) {
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + fmt(size) + 'mm" height="' + fmt(size) + 'mm" viewBox="' + fmt(-size / 2) + ' ' + fmt(-size / 2) + ' ' + fmt(size) + ' ' + fmt(size) + '">\n' +
      '  <title>' + title + '</title>\n' +
      '  <desc>Deterministic parametric Geneva-drive CAD template. Units are millimetres.</desc>\n' +
      body +
      '</svg>\n';
  }

  function drivenWheelSvg(input) {
    const g = geometry.deriveGeometry(input);
    const margin = 6;
    const size = 2 * (g.outerRadius + margin);
    const slots = [];
    const scallops = [];
    for (let i = 0; i < g.n; i += 1) {
      slots.push('    ' + slotPath(g, i));
      const a = (i + 0.5) * 2 * Math.PI / g.n;
      const p = polar(g.scallopCenterRadius, a);
      scallops.push('    ' + circle(p[0], p[1], g.scallopRadius, 'fill="none" stroke="#0077aa" stroke-width="0.18" stroke-dasharray="1.5 1"'));
    }
    const body =
      '  <g fill="none" stroke="#111111" stroke-width="0.25" vector-effect="non-scaling-stroke">\n' +
      '    ' + circle(0, 0, g.outerRadius, 'fill="none" stroke="#111111" stroke-width="0.25"') + '\n' +
      '    ' + circle(0, 0, g.boreRadius, 'fill="none" stroke="#aa2222" stroke-width="0.2"') + '\n' +
      slots.join('\n') + '\n' +
      '  </g>\n' +
      '  <g fill="none" stroke="#0077aa" stroke-width="0.18" vector-effect="non-scaling-stroke">\n' +
      scallops.join('\n') + '\n' +
      '  </g>\n';
    return svgDocument('Geneva driven wheel, ' + g.n + ' slots', size, body);
  }

  function driveWheelSvg(input) {
    const g = geometry.deriveGeometry(input);
    const margin = 6;
    const size = 2 * (g.driveDiscRadius + margin);
    const start = g.lockGapHalfAngle;
    const end = 2 * Math.PI - g.lockGapHalfAngle;
    const body =
      '  <g fill="none" stroke="#111111" stroke-width="0.25" vector-effect="non-scaling-stroke">\n' +
      '    ' + circle(0, 0, g.driveDiscRadius, 'fill="none" stroke="#111111" stroke-width="0.25"') + '\n' +
      '    ' + circle(0, 0, g.boreRadius, 'fill="none" stroke="#aa2222" stroke-width="0.2"') + '\n' +
      '    ' + circle(g.driveRadius, 0, g.pinRadius, 'fill="none" stroke="#aa2222" stroke-width="0.2"') + '\n' +
      '    <path d="' + annularSectorPath(g.lockOuterRadius, g.lockInnerRadius, start, end) + '"/>\n' +
      '    <line x1="' + fmt(-g.driveDiscRadius) + '" y1="0" x2="' + fmt(g.driveDiscRadius) + '" y2="0" stroke="#888888" stroke-width="0.12" stroke-dasharray="2 1"/>\n' +
      '  </g>\n';
    return svgDocument('Geneva drive wheel, ' + g.n + ' slots', size, body);
  }

  function assemblySvg(input) {
    const g = geometry.deriveGeometry(input);
    const size = 180;
    const xDriven = -g.centerDistance / 2;
    const xDrive = g.centerDistance / 2;
    const body =
      '  <rect x="' + fmt(-g.baseWidth / 2) + '" y="' + fmt(-g.baseDepth / 2) + '" width="' + fmt(g.baseWidth) + '" height="' + fmt(g.baseDepth) + '" fill="none" stroke="#555555" stroke-width="0.25"/>\n' +
      '  <g fill="none" stroke="#111111" stroke-width="0.22" vector-effect="non-scaling-stroke">\n' +
      '    <g transform="translate(' + fmt(xDriven) + ' 0)">\n' +
      '      ' + circle(0, 0, g.outerRadius, 'fill="none" stroke="#111111" stroke-width="0.22"') + '\n' +
      '      ' + circle(0, 0, g.boreRadius, 'fill="none" stroke="#aa2222" stroke-width="0.18"') + '\n' +
      '    </g>\n' +
      '    <g transform="translate(' + fmt(xDrive) + ' 0)">\n' +
      '      ' + circle(0, 0, g.driveDiscRadius, 'fill="none" stroke="#005500" stroke-width="0.22"') + '\n' +
      '      ' + circle(0, 0, g.boreRadius, 'fill="none" stroke="#aa2222" stroke-width="0.18"') + '\n' +
      '      ' + circle(g.driveRadius, 0, g.pinRadius, 'fill="none" stroke="#aa2222" stroke-width="0.18"') + '\n' +
      '    </g>\n' +
      '    <line x1="' + fmt(xDriven) + '" y1="0" x2="' + fmt(xDrive) + '" y2="0" stroke="#0055aa" stroke-width="0.18" stroke-dasharray="2 1"/>\n' +
      '  </g>\n' +
      '  <text x="0" y="' + fmt(size / 2 - 5) + '" text-anchor="middle" font-family="monospace" font-size="4">C=' + fmt(g.centerDistance) + ' mm, n=' + g.n + ', dwell=' + fmt(g.dwellRatio) + '</text>\n';
    return svgDocument('Geneva mechanism assembly construction template', size, body);
  }

  return Object.freeze({ fmt, drivenWheelSvg, driveWheelSvg, assemblySvg });
});
