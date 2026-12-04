'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const geometry = require('../src/geometry');
const kinematics = require('../src/kinematics');
const stl = require('../src/stl');

function parseBinarySTL(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const count = view.getUint32(80, true);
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

function verticalBoundaryEdges(triangles, zOffset, zMin, zMax) {
  const edges = [];
  for (const tri of triangles) {
    const u = sub(tri[1], tri[0]);
    const v = sub(tri[2], tri[0]);
    const n = cross(u, v);
    if (Math.abs(n[2]) > 1e-5 * Math.hypot(n[0], n[1], n[2])) continue;
    const zs = tri.map((p) => p[2] + zOffset);
    const lo = Math.min(...zs);
    const hi = Math.max(...zs);
    if (hi < zMin || lo > zMax) continue;
    for (let k = 0; k < 3; k += 1) {
      const a = tri[k];
      const b = tri[(k + 1) % 3];
      if (Math.abs(a[2] - b[2]) < 1e-5 && Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-7) {
        edges.push([a[0], a[1], b[0], b[1]]);
      }
    }
  }
  return edges;
}

function transformEdges(edges, angle, tx, ty) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return edges.map((e) => [
    c * e[0] - s * e[1] + tx,
    s * e[0] + c * e[1] + ty,
    c * e[2] - s * e[3] + tx,
    s * e[2] + c * e[3] + ty
  ]);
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
  const t = den === 0 ? 0 : Math.max(0, Math.min(1, (wx * vx + wy * vy) / den));
  return Math.hypot(p[0] - (a[0] + t * vx), p[1] - (a[1] + t * vy));
}

function segmentDistance(a, b, c, d) {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b)
  );
}

function edgePairDistance(e1, e2) {
  return segmentDistance([e1[0], e1[1]], [e1[2], e1[3]], [e2[0], e2[1]], [e2[2], e2[3]]);
}

function exportedMeshFiles(input, directory) {
  const meshes = geometry.buildAllMeshes(input);
  const files = {};
  for (const [name, mesh] of Object.entries(meshes)) {
    const file = path.join(directory, name + '.stl');
    fs.writeFileSync(file, Buffer.from(stl.encodeBinarySTL(mesh, name)));
    files[name] = file;
  }
  return files;
}

function readParts(input) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'geneva-assembly-stl-'));
  try {
    const files = exportedMeshFiles(input, dir);
    const parts = {};
    for (const [name, file] of Object.entries(files)) parts[name] = parseBinarySTL(fs.readFileSync(file));
    return parts;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function sweepAssembly(input, poses) {
  const g = geometry.deriveGeometry(input);
  const layout = geometry.assemblyLayout(input);
  const kin = kinematics.makeKinematics(input);
  const parts = readParts(input);
  const driveEdges = verticalBoundaryEdges(parts.driveWheel, layout.driveZ, layout.drivenBottom, layout.drivenTop)
    .filter((e) => Math.hypot((e[0] + e[2]) / 2 - g.driveRadius, (e[1] + e[3]) / 2) < 30);
  const drivenEdges = verticalBoundaryEdges(parts.drivenWheel, layout.drivenZ, layout.drivenBottom, layout.drivenTop);
  assert.ok(driveEdges.length > 100, 'drive feature edge extraction is not vacuous');
  assert.ok(drivenEdges.length > 100, 'driven wheel edge extraction is not vacuous');
  let minimum = Infinity;
  let worst = null;
  for (let i = 0; i < poses; i += 1) {
    const alpha = 2 * Math.PI * i / poses;
    const movingDrive = transformEdges(driveEdges, alpha, 0, 0);
    const movingDriven = transformEdges(drivenEdges, Math.PI - kin.outputAngle(alpha), g.centerDistance, 0);
    for (const de of movingDrive) {
      const dbox = [Math.min(de[0], de[2]) - 1.5, Math.max(de[0], de[2]) + 1.5, Math.min(de[1], de[3]) - 1.5, Math.max(de[1], de[3]) + 1.5];
      for (const we of movingDriven) {
        if (Math.max(we[0], we[2]) < dbox[0] || Math.min(we[0], we[2]) > dbox[1] ||
            Math.max(we[1], we[3]) < dbox[2] || Math.min(we[1], we[3]) > dbox[3]) continue;
        const distance = edgePairDistance(de, we);
        if (distance < minimum) {
          minimum = distance;
          worst = { pose: i, alphaDeg: alpha * 180 / Math.PI, driveEdge: de, drivenEdge: we };
        }
      }
    }
  }
  return { minimum, worst, driveEdgeCount: driveEdges.length, drivenEdgeCount: drivenEdges.length, poses };
}

for (const n of [4, 6, 8]) {
  test('exported STL assembly is collision-free and keeps clearance through 360 degrees, n=' + n, () => {
    const input = { n, centerDistance: 60, angularResolution: 216, radialResolution: 48 };
    const result = sweepAssembly(input, 360);
    assert.equal(Number.isFinite(result.minimum), true, 'sweep did not compare any edges');
    assert.ok(result.minimum >= 0.35, 'minimum swept clearance ' + result.minimum + ' mm at ' + JSON.stringify(result.worst));
  });

  test('exported STL slot and locking clearances meet the documented 0.35 mm floor, n=' + n, () => {
    const input = { n, centerDistance: 60 };
    const g = geometry.deriveGeometry(input);
    const parts = readParts(input);
    const driven = parts.drivenWheel.flat();
    let slotWall = Infinity;
    for (const p of driven) {
      if (p[0] > g.slotEndCenter + g.slotHalfWidth + 0.5 && Math.abs(p[1]) < 5) {
        slotWall = Math.min(slotWall, Math.abs(p[1]));
      }
    }
    assert.ok(slotWall - g.pinRadius >= 0.35, 'pin side clearance ' + (slotWall - g.pinRadius));

    const center = Math.PI / n;
    const cx = g.scallopCenterRadius * Math.cos(center);
    const cy = g.scallopCenterRadius * Math.sin(center);
    let scallop = Infinity;
    for (const p of driven) {
      const d = Math.hypot(p[0] - cx, p[1] - cy);
      if (Math.abs(d - g.scallopRadius) < 2) scallop = Math.min(scallop, d);
    }
    let crescent = 0;
    for (const p of parts.driveWheel.flat()) {
      const r = Math.hypot(p[0], p[1]);
      if (p[2] > 2 && p[2] < 11 && r < g.lockOuterRadius + 0.2) crescent = Math.max(crescent, r);
    }
    assert.ok(scallop - crescent >= 0.35, 'locking clearance ' + (scallop - crescent));
  });
}

test('assembly z stack and axle fits are collision-free with at least 0.35 mm clearance', () => {
  const input = { n: 6, centerDistance: 60 };
  const layout = geometry.assemblyLayout(input);
  assert.equal(layout.drivePlateTop + layout.axialClearance, layout.drivenBottom);
  assert.ok(layout.axialClearance >= 0.35);
  assert.ok(layout.axleRadialClearance >= 0.35);
  assert.ok(layout.bearingRingInnerRadius - layout.crankJournalRadius >= 0.35);
  assert.ok((layout.crankSquareHoleSide - layout.crankSquareSide) / 2 >= 0.35);
  assert.ok(layout.crankKnobTop > layout.drivenTop + 0.35);
});
