(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PlanarTools = factory();
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  function signedArea(points) {
    let total = 0;
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      total += a.x * b.y - b.x * a.y;
    }
    return total / 2;
  }

  function pointInPolygon(point, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
      const a = polygon[i];
      const b = polygon[j];
      if ((a.y > point.y) !== (b.y > point.y) &&
          point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }

  class TriNode {
    constructor(index, x, y) {
      this.index = index;
      this.x = x;
      this.y = y;
      this.prev = null;
      this.next = null;
      this.steiner = false;
    }
  }

  function insertNode(index, x, y, last) {
    const node = new TriNode(index, x, y);
    if (!last) {
      node.prev = node;
      node.next = node;
    } else {
      node.next = last.next;
      node.prev = last;
      last.next.prev = node;
      last.next = node;
    }
    return node;
  }

  function removeNode(node) {
    node.next.prev = node.prev;
    node.prev.next = node.next;
  }

  function sameNodePoint(a, b) {
    return a.x === b.x && a.y === b.y;
  }

  function earArea(p, q, r) {
    return (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
  }

  function linkedRing(points, start, end) {
    if (end - start < 3) return null;
    let last = null;
    for (let index = start; index < end; index += 1) {
      last = insertNode(index, points[index].x, points[index].y, last);
    }
    if (last && sameNodePoint(last, last.next)) {
      removeNode(last);
      last = last.next;
    }
    return last;
  }

  function filterPoints(start, end) {
    if (!start) return start;
    if (!end) end = start;
    let node = start;
    let again = true;
    while (again || node !== end) {
      again = false;
      if (!node.steiner && (sameNodePoint(node, node.next) || earArea(node.prev, node, node.next) === 0)) {
        removeNode(node);
        node = end = node.prev;
        if (node === node.next) return null;
        again = true;
      } else {
        node = node.next;
      }
    }
    return end;
  }

  function pointInEarTriangle(ax, ay, bx, by, cx, cy, px, py) {
    return (cx - px) * (ay - py) - (ax - px) * (cy - py) >= 0 &&
      (ax - px) * (by - py) - (bx - px) * (ay - py) >= 0 &&
      (bx - px) * (cy - py) - (cx - px) * (by - py) >= 0;
  }

  function isEar(node) {
    const a = node.prev;
    const b = node;
    const c = node.next;
    if (earArea(a, b, c) >= 0) return false;
    let scan = node.next.next;
    while (scan !== node.prev) {
      if (pointInEarTriangle(a.x, a.y, b.x, b.y, c.x, c.y, scan.x, scan.y) &&
          earArea(scan.prev, scan, scan.next) >= 0) return false;
      scan = scan.next;
    }
    return true;
  }

  function earcutLinked(start, triangles, pass) {
    if (!start) return;
    let ear = start;
    let stop = ear;
    while (ear.prev !== ear.next) {
      const previous = ear.prev;
      const following = ear.next;
      if (isEar(ear)) {
        triangles.push([previous.index, ear.index, following.index]);
        removeNode(ear);
        ear = following.next;
        stop = following.next;
        continue;
      }
      ear = following;
      if (ear === stop) {
        if (!pass) {
          earcutLinked(filterPoints(ear), triangles, 1);
        } else if (pass === 1) {
          ear = cureLocalIntersections(ear, triangles);
          earcutLinked(ear, triangles, 2);
        } else if (pass === 2) {
          splitEarcut(ear, triangles);
        }
        break;
      }
    }
  }

  function segmentsIntersect(p1, q1, p2, q2) {
    if ((sameNodePoint(p1, q1) && sameNodePoint(p2, q2)) ||
        (sameNodePoint(p1, q2) && sameNodePoint(p2, q1))) return true;
    return (earArea(p1, q1, p2) > 0) !== (earArea(p1, q1, q2) > 0) &&
      (earArea(p2, q2, p1) > 0) !== (earArea(p2, q2, q1) > 0);
  }

  function locallyInside(a, b) {
    if (earArea(a.prev, a, a.next) < 0) {
      return earArea(a, b, a.next) >= 0 && earArea(a, a.prev, b) >= 0;
    }
    return earArea(a, b, a.prev) < 0 || earArea(a, a.next, b) < 0;
  }

  function cureLocalIntersections(start, triangles) {
    let node = start;
    let first = true;
    while (first || node !== start) {
      first = false;
      const a = node.prev;
      const b = node.next.next;
      if (a !== b && segmentsIntersect(a, node, node.next, b) && locallyInside(a, b) && locallyInside(b, a)) {
        triangles.push([a.index, node.index, b.index]);
        removeNode(node);
        removeNode(node.next);
        node = start = b;
      }
      node = node.next;
    }
    return node;
  }

  function intersectsPolygon(a, b) {
    let node = a;
    let first = true;
    while (first || node !== a) {
      first = false;
      if (node.index !== a.index && node.next.index !== a.index &&
          node.index !== b.index && node.next.index !== b.index &&
          segmentsIntersect(node, node.next, a, b)) return true;
      node = node.next;
    }
    return false;
  }

  function middleInside(a, b) {
    let node = a;
    let inside = false;
    const px = (a.x + b.x) / 2;
    const py = (a.y + b.y) / 2;
    let first = true;
    while (first || node !== a) {
      first = false;
      if ((node.y > py) !== (node.next.y > py) &&
          px < (node.next.x - node.x) * (py - node.y) / (node.next.y - node.y) + node.x) inside = !inside;
      node = node.next;
    }
    return inside;
  }

  function validDiagonal(a, b) {
    return a.next.index !== b.index && a.prev.index !== b.index &&
      !intersectsPolygon(a, b) && locallyInside(a, b) && locallyInside(b, a) && middleInside(a, b);
  }

  function splitPolygon(a, b) {
    const a2 = new TriNode(a.index, a.x, a.y);
    const b2 = new TriNode(b.index, b.x, b.y);
    const an = a.next;
    const bp = b.prev;
    a.next = b;
    b.prev = a;
    a2.next = an;
    an.prev = a2;
    b2.next = a2;
    a2.prev = b2;
    bp.next = b2;
    b2.prev = bp;
    return b2;
  }

  function splitEarcut(start, triangles) {
    let a = start;
    let firstA = true;
    while (firstA || a !== start) {
      firstA = false;
      let b = a.next.next;
      while (b !== a.prev) {
        if (a.index !== b.index && validDiagonal(a, b)) {
          const c = splitPolygon(a, b);
          a = filterPoints(a, a.next);
          const cc = filterPoints(c, c.next);
          earcutLinked(a, triangles);
          earcutLinked(cc, triangles);
          return;
        }
        b = b.next;
      }
      a = a.next;
    }
  }

  function leftmostNode(start) {
    let node = start;
    let leftmost = start;
    let first = true;
    while (first || node !== start) {
      first = false;
      if (node.x < leftmost.x) leftmost = node;
      node = node.next;
    }
    return leftmost;
  }

  function findHoleBridge(hole, outerNode) {
    let node = outerNode;
    let first = true;
    const hx = hole.x;
    const hy = hole.y;
    let qx = -Infinity;
    let bridge = null;
    while (first || node !== outerNode) {
      first = false;
      if (hy <= node.y && hy >= node.next.y && node.next.y - node.y !== 0) {
        const x = node.x + (hy - node.y) * (node.next.x - node.x) / (node.next.y - node.y);
        if (x <= hx && x > qx) {
          qx = x;
          if (x === hx) {
            if (hy === node.y) return node;
            if (hy === node.next.y) return node.next;
          }
          bridge = node.x < node.next.x ? node : node.next;
        }
      }
      node = node.next;
    }
    if (!bridge) return null;
    if (hx === qx) return bridge.prev;

    const stop = bridge;
    const mx = bridge.x;
    const my = bridge.y;
    let tangentMin = Infinity;
    node = bridge.next;
    while (node !== stop) {
      const hxOrQx = hy < my ? hx : qx;
      const qxOrHx = hy < my ? qx : hx;
      if (hx >= node.x && node.x >= mx &&
          pointInEarTriangle(hxOrQx, hy, mx, my, qxOrHx, hy, node.x, node.y)) {
        const tangent = Math.abs(hy - node.y) / (hx - node.x);
        if ((tangent < tangentMin || (tangent === tangentMin && node.x > bridge.x)) && locallyInside(node, hole)) {
          bridge = node;
          tangentMin = tangent;
        }
      }
      node = node.next;
    }
    return bridge;
  }

  function eliminateHole(hole, outerNode) {
    const bridge = findHoleBridge(hole, outerNode);
    if (bridge) {
      const linked = splitPolygon(bridge, hole);
      filterPoints(linked, linked.next);
    }
  }

  function eliminateHoles(points, holeIndices, outerNode) {
    const queue = [];
    for (let position = 0; position < holeIndices.length; position += 1) {
      const start = holeIndices[position];
      const end = position + 1 < holeIndices.length ? holeIndices[position + 1] : points.length;
      const holeRing = linkedRing(points, start, end);
      if (holeRing === holeRing.next) holeRing.steiner = true;
      queue.push(leftmostNode(holeRing));
    }
    queue.sort((a, b) => a.x - b.x);
    let outer = outerNode;
    for (const hole of queue) {
      eliminateHole(hole, outer);
      outer = filterPoints(outer, outer.next);
    }
    return outer;
  }

  function removeCollinear(loop) {
    const pts = loop.slice();
    if (pts.length > 1) {
      const a = pts[0];
      const b = pts[pts.length - 1];
      if (Math.abs(a.x - b.x) < 1e-12 && Math.abs(a.y - b.y) < 1e-12) pts.pop();
    }
    let out = pts.slice();
    let changed = true;
    while (changed && out.length > 3) {
      changed = false;
      const nextOut = [];
      for (let i = 0; i < out.length; i += 1) {
        const prev = out[(i + out.length - 1) % out.length];
        const cur = out[i];
        const next = out[(i + 1) % out.length];
        const ux = cur.x - prev.x;
        const uy = cur.y - prev.y;
        const vx = next.x - cur.x;
        const vy = next.y - cur.y;
        const cross = ux * vy - uy * vx;
        const scale = Math.max(1e-24, (ux * ux + uy * uy) * (vx * vx + vy * vy));
        if (Math.abs(cross * cross) > 1e-12 * scale) nextOut.push(cur);
        else changed = true;
      }
      out = nextOut;
    }
    return out.length >= 3 ? out : pts;
  }

  function normalizeLoop(loop, positive) {
    const simplified = removeCollinear(loop);
    const area = signedArea(simplified);
    if ((positive && area < 0) || (!positive && area > 0)) return simplified.slice().reverse();
    return simplified;
  }

  function triangulateFaceWithHoles(outerInput, holesInput) {
    const outer = normalizeLoop(outerInput, true);
    const holes = (holesInput || []).map((hole) => normalizeLoop(hole, false));
    if (outer.length < 3) throw new Error('outer planar loop has fewer than three vertices');
    const points = outer.map((p) => ({ x: p.x, y: p.y }));
    const holeIndices = [];
    for (const hole of holes) {
      if (hole.length < 3) throw new Error('planar hole has fewer than three vertices');
      holeIndices.push(points.length);
      for (const p of hole) points.push({ x: p.x, y: p.y });
    }
    let outerNode = linkedRing(points, 0, outer.length);
    if (!outerNode) throw new Error('outer loop cannot be linked for triangulation');
    if (holeIndices.length) outerNode = eliminateHoles(points, holeIndices, outerNode);
    const raw = [];
    earcutLinked(outerNode, raw, 0);
    const expectedCount = points.length + 2 * holeIndices.length - 2;
    const expectedArea = signedArea(outer) + holes.reduce((sum, hole) => sum + signedArea(hole), 0);
    let triangleArea = 0;
    const triangles = [];
    for (const tri of raw) {
      let a = tri[0];
      let b = tri[1];
      let c = tri[2];
      const pts = [points[a], points[b], points[c]];
      let area = signedArea(pts);
      if (area < 0) {
        const tmp = b;
        b = c;
        c = tmp;
        area = -area;
      }
      if (!(area > 1e-10)) continue;
      triangleArea += area;
      triangles.push([a, b, c]);
    }
    if (Math.abs(triangleArea - expectedArea) > Math.max(1e-7, Math.abs(expectedArea) * 1e-9)) {
      throw new Error('planar triangulation area mismatch: expected ' + expectedArea + ' got ' + triangleArea);
    }
    return { points, triangles, area: expectedArea };
  }

  return Object.freeze({
    signedArea,
    pointInPolygon,
    removeCollinear,
    normalizeLoop,
    triangulateFaceWithHoles
  });
});
