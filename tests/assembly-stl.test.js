'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const geometry = require('../src/geometry');
const kinematics = require('../src/kinematics');
const stl = require('../src/stl');

const root = path.resolve(__dirname, '..');
const PART_FILES = {
  drivenWheel: 'geneva-driven-wheel-n6.stl',
  driveDisc: 'geneva-drive-disc-n6.stl',
  lockingCollar: 'geneva-locking-collar-n6.stl',
  drivePin: 'geneva-drive-pin-n6.stl',
  base: 'geneva-base-n6.stl'
};

function parseBinarySTL(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const count = view.getUint32(80, true);
  assert.equal(buffer.length, 84 + count * 50, 'binary STL byte length must match its triangle count');
  const triangles = [];
  let offset = 84;
  for (let i = 0; i < count; i += 1) {
    offset += 12;
    const tri = [];
    for (let j = 0; j < 3; j += 1) {
      tri.push([view.getFloat32(offset, true), view.getFloat32(offset + 4, true), view.getFloat32(offset + 8, true)]);
      offset += 12;
    }
    offset += 2;
    triangles.push(tri);
  }
  return triangles;
}

function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function keyPoint(p) {
  return p.map((v) => {
    const q = Math.abs(v) < 5e-7 ? 0 : v;
    return q.toFixed(5);
  }).join(',');
}

function topologyReport(triangles) {
  const ids = new Map();
  const indexed = [];
  function id(p) {
    const key = keyPoint(p);
    if (!ids.has(key)) ids.set(key, ids.size);
    return ids.get(key);
  }
  const undirected = new Map();
  const directed = new Map();
  let degenerate = 0;
  for (const tri of triangles) {
    const ii = tri.map(id);
    indexed.push(ii);
    const area2 = cross(sub(tri[1], tri[0]), sub(tri[2], tri[0]));
    if (area2[0] * area2[0] + area2[1] * area2[1] + area2[2] * area2[2] < 1e-12) degenerate += 1;
    for (let k = 0; k < 3; k += 1) {
      const a = ii[k];
      const b = ii[(k + 1) % 3];
      const key = a < b ? a + ':' + b : b + ':' + a;
      undirected.set(key, (undirected.get(key) || 0) + 1);
      directed.set(a + '>' + b, (directed.get(a + '>' + b) || 0) + 1);
    }
  }
  let boundary = 0;
  let nonmanifold = 0;
  let misoriented = 0;
  for (const [key, count] of undirected) {
    if (count === 1) boundary += 1;
    else if (count !== 2) nonmanifold += 1;
    else {
      const parts = key.split(':');
      const ab = directed.get(parts[0] + '>' + parts[1]) || 0;
      const ba = directed.get(parts[1] + '>' + parts[0]) || 0;
      if (ab !== 1 || ba !== 1) misoriented += 1;
    }
  }
  const parent = indexed.map((_, i) => i);
  function find(x) {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  }
  function union(a, b) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  }
  const firstByEdge = new Map();
  for (let f = 0; f < indexed.length; f += 1) {
    for (let k = 0; k < 3; k += 1) {
      const a = indexed[f][k];
      const b = indexed[f][(k + 1) % 3];
      const key = a < b ? a + ':' + b : b + ':' + a;
      if (firstByEdge.has(key)) union(f, firstByEdge.get(key));
      else firstByEdge.set(key, f);
    }
  }
  const shells = new Set(indexed.map((_, i) => find(i)));
  return { boundary, nonmanifold, misoriented, degenerate, shells: shells.size };
}

function printOrientationReport(triangles) {
  const zmin = Math.min(...triangles.flat().map((p) => p[2]));
  let bed = 0;
  let over45 = 0;
  let maxDown = 0;
  for (const tri of triangles) {
    const n = cross(sub(tri[1], tri[0]), sub(tri[2], tri[0]));
    const len = Math.hypot(n[0], n[1], n[2]);
    if (!(len > 0)) continue;
    const area = len / 2;
    const nz = n[2] / len;
    if (nz >= 0) continue;
    if (tri.every((p) => Math.abs(p[2] - zmin) <= 1e-5)) {
      bed += area;
    } else {
      const angle = Math.atan2(-nz, Math.hypot(n[0] / len, n[1] / len)) * 180 / Math.PI;
      maxDown = Math.max(maxDown, angle);
      if (angle > 45 + 1e-7) over45 += area;
    }
  }
  return { zmin, bed, over45, maxDown };
}

function crossSection(triangles, z) {
  const segs = [];
  for (const tri of triangles) {
    const pts = [];
    for (let e = 0; e < 3; e += 1) {
      const a = tri[e];
      const b = tri[(e + 1) % 3];
      const da = a[2] - z;
      const db = b[2] - z;
      if (da * db < 0) {
        const t = (z - a[2]) / (b[2] - a[2]);
        pts.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    if (pts.length === 2) segs.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]]);
  }
  return segs;
}

function transformSegments(segs, angle, tx, ty, pre) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return segs.map((e) => {
    let x1 = e[0];
    let y1 = e[1];
    let x2 = e[2];
    let y2 = e[3];
    if (pre) {
      x1 += pre[0]; y1 += pre[1]; x2 += pre[0]; y2 += pre[1];
    }
    return [
      c * x1 - s * y1 + tx,
      s * x1 + c * y1 + ty,
      c * x2 - s * y2 + tx,
      s * x2 + c * y2 + ty
    ];
  });
}

function orient(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
function segmentsIntersect(a, b, c, d) {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  const eps = 1e-10;
  function on(p, q, r) {
    return Math.min(p[0], r[0]) - eps <= q[0] && q[0] <= Math.max(p[0], r[0]) + eps &&
      Math.min(p[1], r[1]) - eps <= q[1] && q[1] <= Math.max(p[1], r[1]) + eps;
  }
  return (Math.abs(o1) < eps && on(a, c, b)) || (Math.abs(o2) < eps && on(a, d, b)) ||
    (Math.abs(o3) < eps && on(c, a, d)) || (Math.abs(o4) < eps && on(c, b, d));
}
function pointSegmentDistance(p, a, b) {
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const wx = p[0] - a[0];
  const wy = p[1] - a[1];
  const den = vx * vx + vy * vy;
  const t = den ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / den)) : 0;
  return Math.hypot(p[0] - (a[0] + t * vx), p[1] - (a[1] + t * vy));
}
function segmentDistance(a, b, c, d) {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d), pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b));
}
function pairMinimum(A, B) {
  let minimum = Infinity;
  let worst = null;
  const margin = 0.5;
  const cellSize = 4;
  const grid = new Map();
  function cellKey(x, y) { return x + ':' + y; }
  for (let bi = 0; bi < B.length; bi += 1) {
    const b = B[bi];
    const x0 = Math.floor((Math.min(b[0], b[2]) - margin) / cellSize);
    const x1 = Math.floor((Math.max(b[0], b[2]) + margin) / cellSize);
    const y0 = Math.floor((Math.min(b[1], b[3]) - margin) / cellSize);
    const y1 = Math.floor((Math.max(b[1], b[3]) + margin) / cellSize);
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) {
        const key = cellKey(x, y);
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(bi);
      }
    }
  }
  for (const a of A) {
    const x0 = Math.floor((Math.min(a[0], a[2]) - margin) / cellSize);
    const x1 = Math.floor((Math.max(a[0], a[2]) + margin) / cellSize);
    const y0 = Math.floor((Math.min(a[1], a[3]) - margin) / cellSize);
    const y1 = Math.floor((Math.max(a[1], a[3]) + margin) / cellSize);
    const candidates = new Set();
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) {
        for (const bi of grid.get(cellKey(x, y)) || []) candidates.add(bi);
      }
    }
    const axlo = Math.min(a[0], a[2]) - margin;
    const axhi = Math.max(a[0], a[2]) + margin;
    const aylo = Math.min(a[1], a[3]) - margin;
    const ayhi = Math.max(a[1], a[3]) + margin;
    for (const bi of candidates) {
      const b = B[bi];
      if (Math.max(b[0], b[2]) < axlo || Math.min(b[0], b[2]) > axhi || Math.max(b[1], b[3]) < aylo || Math.min(b[1], b[3]) > ayhi) continue;
      const d = segmentDistance([a[0], a[1]], [a[2], a[3]], [b[0], b[1]], [b[2], b[3]]);
      if (d < minimum) {
        minimum = d;
        worst = { a, b };
      }
    }
  }
  return { minimum, worst };
}

function sweepBinaryParts(parts, input, poses) {
  const g = geometry.deriveGeometry(input);
  const kin = kinematics.makeKinematics(input);
  const layout = geometry.assemblyLayout(input);
  const driven = crossSection(parts.drivenWheel, input.wheelThickness ? input.wheelThickness / 2 : 3);
  const collar = crossSection(parts.lockingCollar, (layout.collarFlangeThickness + layout.collarThickness) / 2);
  const pin = crossSection(parts.drivePin, (layout.pinFlangeThickness + layout.pinTotalHeight) / 2);
  assert.ok(driven.length > 20);
  assert.ok(collar.length > 20);
  assert.ok(pin.length > 20);
  let pinMinimum = Infinity;
  let collarMinimum = Infinity;
  let pinWorst = null;
  let collarWorst = null;
  for (let q = 0; q < poses; q += 1) {
    const alpha = 2 * Math.PI * q / poses;
    const driveAngle = Math.PI - alpha;
    const beta = kin.outputAngle(alpha);
    const wheel = transformSegments(driven, beta, 0, 0);
    const movingPin = transformSegments(pin, driveAngle, g.centerDistance, 0, [g.driveRadius, 0]);
    const movingCollar = transformSegments(collar, driveAngle, g.centerDistance, 0);
    const pinResult = pairMinimum(movingPin, wheel);
    if (pinResult.minimum < pinMinimum) {
      pinMinimum = pinResult.minimum;
      pinWorst = { pose: q, alphaDeg: alpha * 180 / Math.PI, result: pinResult.worst };
    }
    const collarResult = pairMinimum(movingCollar, wheel);
    if (collarResult.minimum < collarMinimum) {
      collarMinimum = collarResult.minimum;
      collarWorst = { pose: q, alphaDeg: alpha * 180 / Math.PI, result: collarResult.worst };
    }
  }
  return { pinMinimum, collarMinimum, pinWorst, collarWorst };
}

function binaryPartsFromMeshes(input) {
  const meshes = geometry.buildAllMeshes(input);
  const parts = {};
  for (const [name, mesh] of Object.entries(meshes)) {
    parts[name] = parseBinarySTL(Buffer.from(stl.encodeBinarySTL(mesh, name)));
  }
  return parts;
}

function pointInSegments(p, segs) {
  let inside = false;
  for (const s of segs) {
    if ((s[1] > p[1]) !== (s[3] > p[1])) {
      const x = s[0] + (p[1] - s[1]) * (s[2] - s[0]) / (s[3] - s[1]);
      if (p[0] < x) inside = !inside;
    }
  }
  return inside;
}

function rayHit(p, d, segs, skip) {
  let best = Infinity;
  for (let k = 0; k < segs.length; k += 1) {
    if (k === skip) continue;
    const s = segs[k];
    const rx = s[2] - s[0];
    const ry = s[3] - s[1];
    const den = d[0] * ry - d[1] * rx;
    if (Math.abs(den) < 1e-12) continue;
    const qx = s[0] - p[0];
    const qy = s[1] - p[1];
    const t = (qx * ry - qy * rx) / den;
    const u = (qx * d[1] - qy * d[0]) / den;
    if (t > 1e-5 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
  }
  return best;
}

function thicknessDiagnostic(triangles, z, sampleLimit) {
  const segs = crossSection(triangles, z);
  const values = [];
  const step = Math.max(1, Math.floor(segs.length / sampleLimit));
  for (let k = 0; k < segs.length; k += step) {
    const s = segs[k];
    const mx = (s[0] + s[2]) / 2;
    const my = (s[1] + s[3]) / 2;
    const dx = s[2] - s[0];
    const dy = s[3] - s[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-8) continue;
    const nx = -dy / len;
    const ny = dx / len;
    const eps = Math.min(0.03, len / 4);
    const plus = [mx + nx * eps, my + ny * eps];
    const minus = [mx - nx * eps, my - ny * eps];
    let direction = null;
    if (pointInSegments(plus, segs) && !pointInSegments(minus, segs)) direction = [nx, ny];
    else if (pointInSegments(minus, segs) && !pointInSegments(plus, segs)) direction = [-nx, -ny];
    if (!direction) continue;
    const hit = rayHit([mx + direction[0] * 1e-5, my + direction[1] * 1e-5], direction, segs, k);
    if (Number.isFinite(hit)) values.push(hit);
  }
  values.sort((a, b) => a - b);
  return { count: values.length, minimum: values[0] || Infinity, percentile5: values[Math.floor(values.length * 0.05)] || Infinity, samples: values.length };
}

function committedParts() {
  const parts = {};
  for (const [name, file] of Object.entries(PART_FILES)) {
    const full = path.join(root, 'dist', file);
    assert.equal(fs.existsSync(full), true, file + ' is missing; run node scripts/generate.js 6 60');
    parts[name] = parseBinarySTL(fs.readFileSync(full));
  }
  return parts;
}

test('committed binary STLs are one watertight shell with zmin zero, real bed contact, and zero over-45 area', () => {
  const parts = committedParts();
  for (const [name, triangles] of Object.entries(parts)) {
    const topology = topologyReport(triangles);
    const orientation = printOrientationReport(triangles);
    assert.equal(topology.shells, 1, name + ' shell count');
    assert.equal(topology.boundary, 0, name + ' boundary edges');
    assert.equal(topology.nonmanifold, 0, name + ' non-manifold edges');
    assert.equal(topology.misoriented, 0, name + ' winding mismatches');
    assert.equal(topology.degenerate, 0, name + ' degenerate triangles');
    assert.equal(Math.abs(orientation.zmin), 0, name + ' z minimum');
    assert.ok(orientation.bed > 1, name + ' planar bed contact ' + orientation.bed);
    assert.equal(orientation.over45, 0, name + ' over-45 downward area');
    assert.ok(orientation.maxDown <= 45 + 1e-7, name + ' maximum downward angle ' + orientation.maxDown);
  }
});

test('binary STL artifacts regenerate byte deterministically from the parametric source', () => {
  const input = { n: 6, centerDistance: 60 };
  const meshesA = geometry.buildAllMeshes(input);
  const meshesB = geometry.buildAllMeshes(input);
  for (const [name, file] of Object.entries(PART_FILES)) {
    const a = Buffer.from(stl.encodeBinarySTL(meshesA[name], 'genevadrive-' + name + '-n6'));
    const b = Buffer.from(stl.encodeBinarySTL(meshesB[name], 'genevadrive-' + name + '-n6'));
    assert.deepEqual(a, b, name + ' is not byte deterministic');
    const committed = fs.readFileSync(path.join(root, 'dist', file));
    assert.deepEqual(committed, a, name + ' committed STL is stale');
  }
});

test('direct binary STL pin and locking-collar sweep keeps at least 0.35 mm clearance across 360 crank poses', () => {
  const input = { n: 6, centerDistance: 60, angularResolution: 216, radialResolution: 48 };
  const result = sweepBinaryParts(binaryPartsFromMeshes(input), input, 360);
  assert.ok(result.pinMinimum >= 0.35, 'pin minimum ' + result.pinMinimum + ' at ' + JSON.stringify(result.pinWorst));
  assert.ok(result.collarMinimum >= 0.35, 'locking collar minimum ' + result.collarMinimum + ' at ' + JSON.stringify(result.collarWorst));
});

for (const n of [4, 6, 8]) {
  test('encoded binary STL sweep remains collision-free for slot count n=' + n, () => {
    const input = { n, centerDistance: 60, angularResolution: 216, radialResolution: 48 };
    const result = sweepBinaryParts(binaryPartsFromMeshes(input), input, 360);
    assert.ok(result.pinMinimum >= 0.35, 'pin minimum ' + result.pinMinimum + ' at ' + JSON.stringify(result.pinWorst));
    assert.ok(result.collarMinimum >= 0.35, 'locking collar minimum ' + result.collarMinimum + ' at ' + JSON.stringify(result.collarWorst));
  });
}

test('axial assembly stack has exact datums, radial fits, vertical clearance, and positive pin engagement', () => {
  const layout = geometry.assemblyLayout({ n: 6, centerDistance: 60 });
  assert.equal(layout.drivePlateBottom, layout.driveShoulderTop);
  assert.equal(layout.collarBottom, layout.drivePlateTop);
  assert.equal(layout.drivenBottom, layout.collarFlangeTop + layout.axialClearance);
  assert.ok(layout.axialClearance >= 0.35);
  assert.ok(layout.axleRadialClearance >= 0.35);
  assert.ok(layout.pinBoreRadialClearance >= 0.35);
  assert.ok(layout.baseToPinFlangeClearance >= 0.35);
  assert.ok(layout.collarTop - layout.drivenBottom >= 4);
  assert.ok(layout.pinShaftTop >= layout.drivenTop);
  assert.ok(layout.bossPostProtrusion >= 1.8);
  assert.ok(Math.abs(layout.pinFlangeBottom + layout.pinFlangeThickness - layout.drivePlateBottom) < 1e-9);
});

test('thin functional cross-sections retain at least 1.8 mm local wall thickness in the committed binary STLs', () => {
  const parts = committedParts();
  const layout = geometry.assemblyLayout({ n: 6, centerDistance: 60 });
  const driven = thicknessDiagnostic(parts.drivenWheel, 3, 120);
  const collar = thicknessDiagnostic(parts.lockingCollar, (layout.collarFlangeThickness + layout.collarThickness) / 2, 120);
  const disc = thicknessDiagnostic(parts.driveDisc, 2, 120);
  assert.ok(driven.minimum >= 1.8, 'driven wheel local wall ' + driven.minimum);
  assert.ok(collar.minimum >= 1.8, 'locking collar local wall ' + collar.minimum);
  assert.ok(disc.minimum >= 1.8, 'drive disc local wall ' + disc.minimum);
});

test('print plate layout fits 180 mm beds with no overlapping bounds on any plate', () => {
  const input = { n: 6, centerDistance: 60 };
  const layout = geometry.printPlateLayout(input);
  const byPlate = new Map();
  for (const entry of Object.values(layout.positions)) {
    assert.ok(entry.x >= 0 && entry.y >= 0 && entry.x + entry.width <= layout.bedWidth + 1e-9 && entry.y + entry.depth <= layout.bedDepth + 1e-9);
    if (!byPlate.has(entry.plate)) byPlate.set(entry.plate, []);
    byPlate.get(entry.plate).push(entry);
  }
  for (const entries of byPlate.values()) {
    for (let i = 0; i < entries.length; i += 1) {
      for (let j = i + 1; j < entries.length; j += 1) {
        const a = entries[i];
        const b = entries[j];
        const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.depth, b.y + b.depth) - Math.max(a.y, b.y);
        assert.ok(overlapX <= 1e-9 || overlapY <= 1e-9, 'overlapping print bounds ' + JSON.stringify([a, b]));
      }
    }
  }
});
