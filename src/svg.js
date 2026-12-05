(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./geometry'));
  else root.GenevaSVG = factory(root.GenevaGeometry);
})(typeof self !== 'undefined' ? self : globalThis, function (geometry) {
  'use strict';

  const TWO_PI = Math.PI * 2;

  function fmt(n) {
    return Number(n).toFixed(4);
  }

  function polar(radius, angle) {
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  }

  function circle(cx, cy, r, attrs) {
    return '<circle cx="' + fmt(cx) + '" cy="' + fmt(cy) + '" r="' + fmt(r) + '" ' + attrs + '/>';
  }

  function keyOf(i, j, angularSteps) {
    return ((i % angularSteps) + angularSteps) % angularSteps + ':' + j;
  }

  function parseKey(key) {
    const parts = key.split(':');
    return [Number(parts[0]), Number(parts[1])];
  }

  function gridPoint(key, maxRadius, angularSteps, radialSteps) {
    const ij = parseKey(key);
    const theta = ij[0] * TWO_PI / angularSteps;
    const rho = ij[1] * maxRadius / radialSteps;
    return { x: rho * Math.cos(theta), y: rho * Math.sin(theta) };
  }

  function loopArea(points) {
    let area = 0;
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      area += a.x * b.y - b.x * a.y;
    }
    return Math.abs(area) / 2;
  }

  function simplifyLoop(points) {
    if (points.length > 1) {
      const a = points[0];
      const b = points[points.length - 1];
      if (Math.abs(a.x - b.x) < 1e-10 && Math.abs(a.y - b.y) < 1e-10) points.pop();
    }
    const out = [];
    for (let i = 0; i < points.length; i += 1) {
      const prev = points[(i + points.length - 1) % points.length];
      const cur = points[i];
      const next = points[(i + 1) % points.length];
      const ux = cur.x - prev.x;
      const uy = cur.y - prev.y;
      const vx = next.x - cur.x;
      const vy = next.y - cur.y;
      const cross = ux * vy - uy * vx;
      const scale = Math.max(1e-12, Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy)));
      if (Math.abs(cross) / scale > 1e-9) out.push(cur);
    }
    return out.length >= 3 ? out : points;
  }

  // Extracts the deterministic boundary loops of the same polar raster footprint
  // used by the STL generator. Arc boundaries are chordal polylines; radial
  // boundaries are exact straight segments. The loops therefore represent the
  // exported STL silhouette rather than a disconnected set of construction circles.
  function polarFootprintLoops(maxRadius, angularSteps, radialSteps, include) {
    const mask = new Array(angularSteps);
    for (let i = 0; i < angularSteps; i += 1) {
      mask[i] = new Uint8Array(radialSteps);
      const theta = (i + 0.5) * TWO_PI / angularSteps;
      for (let j = 0; j < radialSteps; j += 1) {
        const rho = (j + 0.5) * maxRadius / radialSteps;
        if (include(rho, theta)) mask[i][j] = 1;
      }
    }

    const edges = [];
    const adjacency = new Map();
    function addEdge(ai, aj, bi, bj) {
      const a = keyOf(ai, aj, angularSteps);
      const b = keyOf(bi, bj, angularSteps);
      if (a === b) return;
      const index = edges.length;
      edges.push({ a, b });
      if (!adjacency.has(a)) adjacency.set(a, []);
      if (!adjacency.has(b)) adjacency.set(b, []);
      adjacency.get(a).push(index);
      adjacency.get(b).push(index);
    }

    for (let i = 0; i < angularSteps; i += 1) {
      const ip = (i + 1) % angularSteps;
      const im = (i + angularSteps - 1) % angularSteps;
      for (let j = 0; j < radialSteps; j += 1) {
        if (!mask[i][j]) continue;
        if (j === 0 || !mask[i][j - 1]) addEdge(i, j, i + 1, j);
        if (j === radialSteps - 1 || !mask[i][j + 1]) addEdge(i, j + 1, i + 1, j + 1);
        if (!mask[im][j]) addEdge(i, j, i, j + 1);
        if (!mask[ip][j]) addEdge(i + 1, j, i + 1, j + 1);
      }
    }

    const used = new Uint8Array(edges.length);
    const loops = [];
    for (let first = 0; first < edges.length; first += 1) {
      if (used[first]) continue;
      const start = edges[first].a;
      let current = edges[first].b;
      used[first] = 1;
      const keys = [start, current];
      while (current !== start) {
        const candidates = (adjacency.get(current) || []).filter((index) => !used[index]);
        if (!candidates.length) break;
        const edgeIndex = candidates[0];
        used[edgeIndex] = 1;
        const edge = edges[edgeIndex];
        current = edge.a === current ? edge.b : edge.a;
        keys.push(current);
      }
      if (current === start && keys.length >= 4) {
        const points = keys.map((key) => gridPoint(key, maxRadius, angularSteps, radialSteps));
        const simplified = simplifyLoop(points);
        if (simplified.length >= 3 && loopArea(simplified) > 2.0) loops.push(simplified);
      }
    }
    loops.sort((a, b) => loopArea(b) - loopArea(a));
    return loops;
  }

  function loopsToPaths(loops, indent) {
    return loops.map((points) => {
      let d = 'M ' + fmt(points[0].x) + ' ' + fmt(points[0].y);
      for (let i = 1; i < points.length; i += 1) d += ' L ' + fmt(points[i].x) + ' ' + fmt(points[i].y);
      d += ' Z';
      return indent + '<path d="' + d + '"/>';
    }).join('\n');
  }

  function svgDocument(title, size, body) {
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + fmt(size) + 'mm" height="' + fmt(size) + 'mm" viewBox="' + fmt(-size / 2) + ' ' + fmt(-size / 2) + ' ' + fmt(size) + ' ' + fmt(size) + '">\n' +
      '  <title>' + title + '</title>\n' +
      '  <desc>Deterministic parametric Geneva-drive cutting template. Units are millimetres; paths are the STL footprint boundary at export resolution.</desc>\n' +
      body +
      '</svg>\n';
  }

  function drivenWheelSvg(input) {
    const g = geometry.deriveGeometry(input);
    const margin = 6;
    const size = 2 * (g.outerRadius + margin);
    const loops = polarFootprintLoops(g.outerRadius, 720, 120, (rho, theta) => {
      if (rho < g.boreRadius || rho > g.outerRadius) return false;
      if (geometry.insideSlot(g, rho, theta)) return false;
      if (geometry.insideScallop(g, rho, theta)) return false;
      return true;
    });
    const body =
      '  <g fill="none" stroke="#111111" stroke-width="0.22" vector-effect="non-scaling-stroke">\n' +
      loopsToPaths(loops, '    ') + '\n' +
      '  </g>\n' +
      '  <g fill="none" stroke="#0077aa" stroke-width="0.14" vector-effect="non-scaling-stroke">\n' +
      '    <line x1="' + fmt(-g.outerRadius) + '" y1="0" x2="' + fmt(g.outerRadius) + '" y2="0" stroke-dasharray="2 1"/>\n' +
      '    <line x1="0" y1="' + fmt(-g.outerRadius) + '" x2="0" y2="' + fmt(g.outerRadius) + '" stroke-dasharray="2 1"/>\n' +
      '  </g>\n';
    return svgDocument('Geneva driven wheel, ' + g.n + ' slots', size, body);
  }

  function driveWheelSvg(input) {
    const g = geometry.deriveGeometry(input);
    const margin = 6;
    const size = 2 * (g.driveDiscRadius + margin);
    const loops = polarFootprintLoops(g.lockOuterRadius, 720, 96, (rho, theta) => {
      if (rho < g.lockInnerRadius || rho > g.lockOuterRadius) return false;
      return !geometry.insideHornSweep(g, rho, theta, 96);
    });
    const body =
      '  <g fill="none" stroke="#111111" stroke-width="0.22" vector-effect="non-scaling-stroke">\n' +
      '    ' + circle(0, 0, g.driveDiscRadius, 'fill="none" stroke="#111111" stroke-width="0.22"') + '\n' +
      '    ' + circle(0, 0, g.boreRadius, 'fill="none" stroke="#aa2222" stroke-width="0.18"') + '\n' +
      '    ' + circle(g.driveRadius, 0, g.pinRadius, 'fill="none" stroke="#aa2222" stroke-width="0.18"') + '\n' +
      loopsToPaths(loops, '    ') + '\n' +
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
      '      ' + circle(-g.driveRadius, 0, g.pinRadius, 'fill="none" stroke="#aa2222" stroke-width="0.18"') + '\n' +
      '    </g>\n' +
      '    <line x1="' + fmt(xDriven) + '" y1="0" x2="' + fmt(xDrive) + '" y2="0" stroke="#0055aa" stroke-width="0.18" stroke-dasharray="2 1"/>\n' +
      '  </g>\n' +
      '  <text x="0" y="' + fmt(size / 2 - 5) + '" text-anchor="middle" font-family="monospace" font-size="4">C=' + fmt(g.centerDistance) + ' mm, n=' + g.n + ', dwell=' + fmt(g.dwellRatio) + '</text>\n';
    return svgDocument('Geneva mechanism assembly construction template', size, body);
  }

  return Object.freeze({ fmt, polarFootprintLoops, drivenWheelSvg, driveWheelSvg, assemblySvg });
});
