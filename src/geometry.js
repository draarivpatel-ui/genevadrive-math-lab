(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./config'), require('./mesh'), require('./planar'));
  else root.GenevaGeometry = factory(root.GenevaConfig, root.MeshTools, root.PlanarTools);
})(typeof self !== 'undefined' ? self : globalThis, function (configModule, meshTools, planar) {
  'use strict';

  const TWO_PI = Math.PI * 2;

  function wrapAngle(delta) {
    let v = (delta + Math.PI) % TWO_PI;
    if (v < 0) v += TWO_PI;
    return v - Math.PI;
  }

  function insideHornSweep(g, rho, theta, dilation) {
    // Exact continuous sweep of a circular outer-horn envelope whose center
    // traverses the driven-axle arc phi in [-alpha0, alpha0] in the rotating
    // drive frame. The nearest arc center is the angular clamp of theta.
    const wrapped = wrapAngle(theta);
    const phi = Math.max(-g.alpha0, Math.min(g.alpha0, wrapped));
    const x = rho * Math.cos(theta);
    const y = rho * Math.sin(theta);
    const cx = g.centerDistance * Math.cos(phi);
    const cy = g.centerDistance * Math.sin(phi);
    const dx = x - cx;
    const dy = y - cy;
    const radius = g.moonNotchRadius + (dilation || 0);
    return dx * dx + dy * dy <= radius * radius;
  }

  function polarRasterMargin(maxRadius, angularSteps, radialSteps) {
    // Half the worst-case center-to-corner distance of one polar raster cell.
    // Subtracting this margin before cell-centre rasterisation keeps exported
    // material inside the nominal solid instead of letting the staircase eat
    // the design clearance.
    const radialStep = maxRadius / radialSteps;
    const angularStep = TWO_PI / angularSteps;
    const outerArc = maxRadius * angularStep;
    return 0.5 * Math.sqrt(radialStep * radialStep + outerArc * outerArc) + 1e-9;
  }

  function deriveGeometry(input) {
    const cfg = configModule.normalizeConfig(input);
    const n = cfg.n;
    const C = cfg.centerDistance;
    const driveRadius = C * Math.sin(Math.PI / n);
    const pinRadius = cfg.pinDiameter / 2;
    const pinBoreRadius = pinRadius + cfg.pinBoreClearance / 2;
    const slotWidth = cfg.pinDiameter + 2 * cfg.pinClearance;
    const slotHalfWidth = slotWidth / 2;
    const boreRadius = cfg.axleDiameter / 2 + cfg.axleClearance / 2;
    const qmin = C - driveRadius;
    const qmax = Math.sqrt(C * C - driveRadius * driveRadius);
    const slotInner = qmin - pinRadius - cfg.slotEndClearance - slotHalfWidth;
    const slotEndCenter = slotInner + slotHalfWidth;
    const nominalWheelRadius = Math.sqrt(qmax * qmax + slotHalfWidth * slotHalfWidth);
    const outerRadius = nominalWheelRadius + cfg.outerMargin;
    const driveDiscRadius = driveRadius + pinBoreRadius + cfg.minWall;
    const lockOuterRadius = driveRadius - pinRadius - cfg.lockingClearance;
    const lockInnerRadius = boreRadius;
    const scallopRadius = lockOuterRadius + cfg.lockingClearance;
    const scallopCenterRadius = C;
    const scallopDepth = outerRadius - (scallopCenterRadius - scallopRadius);
    const moonNotchRadius = outerRadius + cfg.lockingClearance;
    const alpha0 = Math.PI / 2 - Math.PI / n;
    const sweepProbe = { centerDistance: C, moonNotchRadius, alpha0 };
    let largestSweptAngle = 0;
    for (let i = 0; i <= 720; i += 1) {
      const theta = Math.PI * i / 720;
      if (insideHornSweep(sweepProbe, lockOuterRadius, theta, 0)) largestSweptAngle = theta;
    }
    const lockGapHalfAngle = largestSweptAngle + Math.PI / 720;
    const bossRadius = 7;
    const baseWidth = C + 40;
    const baseDepth = 50;
    const wallAtHub = slotInner - boreRadius;
    const lockingRootRadius = scallopCenterRadius - scallopRadius;
    const lockingRootWall = lockingRootRadius - boreRadius;
    const structuralWall = Math.min(wallAtHub, lockingRootWall);
    const radialOuterWall = outerRadius - nominalWheelRadius;
    const derived = Object.freeze({
      n,
      centerDistance: C,
      driveRadius,
      pinRadius,
      pinBoreRadius,
      slotWidth,
      slotHalfWidth,
      boreRadius,
      qmin,
      qmax,
      slotInner,
      slotEndCenter,
      nominalWheelRadius,
      outerRadius,
      driveDiscRadius,
      lockOuterRadius,
      lockInnerRadius,
      scallopRadius,
      scallopDepth,
      scallopCenterRadius,
      moonNotchRadius,
      alpha0,
      lockGapHalfAngle,
      bossRadius,
      baseWidth,
      baseDepth,
      wallAtHub,
      lockingRootRadius,
      lockingRootWall,
      structuralWall,
      radialOuterWall,
      dwellRatio: (n + 2) / (2 * n),
      cfg
    });

    const errors = [];
    if (cfg.pinClearance < 0.35) errors.push('pin-to-slot clearance below 0.35 mm');
    if (cfg.lockingClearance < 0.35) errors.push('locking-arc clearance below 0.35 mm');
    if (!(structuralWall + 1e-9 >= cfg.minWall)) errors.push('structural wall ' + structuralWall.toFixed(3) + ' mm below ' + cfg.minWall + ' mm');
    if (!(lockOuterRadius > boreRadius + cfg.minWall)) errors.push('locking disc radius leaves insufficient hub material');
    if (!(scallopDepth > cfg.minWall)) errors.push('locking scallop depth is insufficient for positive engagement');
    if (!(baseWidth <= 180 && baseDepth <= 180)) errors.push('base ' + baseWidth.toFixed(2) + 'x' + baseDepth.toFixed(2) + ' mm exceeds 180x180 mm bed');
    if (!(qmin > 0)) errors.push('pin closest approach must be positive');
    if (!(driveDiscRadius - (driveRadius + pinBoreRadius) + 1e-9 >= 1.8)) errors.push('pin bore edge wall below 1.8 mm');
    if (errors.length) throw new Error('Invalid Geneva geometry: ' + errors.join('; '));
    return derived;
  }

  function keyOf(i, j, angularSteps) {
    return ((i % angularSteps) + angularSteps) % angularSteps + ':' + j;
  }

  function polarPoint(i, j, maxRadius, angularSteps, radialSteps) {
    const theta = ((i % angularSteps) + angularSteps) % angularSteps * TWO_PI / angularSteps;
    const rho = j * maxRadius / radialSteps;
    return { x: rho * Math.cos(theta), y: rho * Math.sin(theta) };
  }

  function maskComponentIds(mask, angularSteps, radialSteps) {
    const component = new Array(angularSteps);
    for (let i = 0; i < angularSteps; i += 1) component[i] = new Int32Array(radialSteps).fill(-1);
    const sizes = [];
    for (let i = 0; i < angularSteps; i += 1) {
      for (let j = 0; j < radialSteps; j += 1) {
        if (!mask[i][j] || component[i][j] !== -1) continue;
        const id = sizes.length;
        let size = 0;
        const stack = [[i, j]];
        component[i][j] = id;
        while (stack.length) {
          const cell = stack.pop();
          const ci = cell[0];
          const cj = cell[1];
          size += 1;
          const neighbors = [
            [(ci + 1) % angularSteps, cj],
            [(ci + angularSteps - 1) % angularSteps, cj],
            [ci, cj - 1],
            [ci, cj + 1]
          ];
          for (const nb of neighbors) {
            const ni = nb[0];
            const nj = nb[1];
            if (nj < 0 || nj >= radialSteps || !mask[ni][nj] || component[ni][nj] !== -1) continue;
            component[ni][nj] = id;
            stack.push([ni, nj]);
          }
        }
        sizes.push(size);
      }
    }
    return { component, sizes };
  }

  function keepLargestComponent(mask, angularSteps, radialSteps) {
    const labeled = maskComponentIds(mask, angularSteps, radialSteps);
    if (!labeled.sizes.length) throw new Error('polar solid inclusion mask is empty');
    let largest = 0;
    for (let i = 1; i < labeled.sizes.length; i += 1) if (labeled.sizes[i] > labeled.sizes[largest]) largest = i;
    let kept = 0;
    for (let i = 0; i < angularSteps; i += 1) {
      for (let j = 0; j < radialSteps; j += 1) {
        if (mask[i][j] && labeled.component[i][j] !== largest) mask[i][j] = 0;
        if (mask[i][j]) kept += 1;
      }
    }
    return kept;
  }

  function morphologicalOpen(mask, angularSteps, radialSteps, radiusCells) {
    if (!(radiusCells > 0)) return;
    const offsets = [];
    for (let di = -radiusCells; di <= radiusCells; di += 1) {
      for (let dj = -radiusCells; dj <= radiusCells; dj += 1) {
        if (di * di + dj * dj <= radiusCells * radiusCells) offsets.push([di, dj]);
      }
    }
    const eroded = new Array(angularSteps);
    for (let i = 0; i < angularSteps; i += 1) {
      eroded[i] = new Uint8Array(radialSteps);
      for (let j = 0; j < radialSteps; j += 1) {
        if (!mask[i][j]) continue;
        let solid = true;
        for (const off of offsets) {
          const ni = (i + off[0] + angularSteps) % angularSteps;
          const nj = j + off[1];
          if (nj < 0 || nj >= radialSteps || !mask[ni][nj]) {
            solid = false;
            break;
          }
        }
        if (solid) eroded[i][j] = 1;
      }
    }
    const opened = new Array(angularSteps);
    for (let i = 0; i < angularSteps; i += 1) {
      opened[i] = new Uint8Array(radialSteps);
      for (let j = 0; j < radialSteps; j += 1) {
        for (const off of offsets) {
          const ni = (i + off[0] + angularSteps) % angularSteps;
          const nj = j + off[1];
          if (nj >= 0 && nj < radialSteps && eroded[ni][nj]) {
            opened[i][j] = 1;
            break;
          }
        }
      }
    }
    for (let i = 0; i < angularSteps; i += 1) {
      for (let j = 0; j < radialSteps; j += 1) mask[i][j] = opened[i][j];
    }
  }

  function maskBoundaryLoops(mask, angularSteps, radialSteps, maxRadius) {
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

    for (const entry of adjacency.entries()) {
      if (entry[1].length !== 2) throw new Error('polar raster boundary has a pinch point at grid key ' + entry[0]);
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
        if (!candidates.length) throw new Error('polar raster boundary loop did not close');
        const edgeIndex = candidates[0];
        used[edgeIndex] = 1;
        const edge = edges[edgeIndex];
        current = edge.a === current ? edge.b : edge.a;
        keys.push(current);
      }
      keys.pop();
      if (keys.length >= 3) {
        const points = keys.map((key) => {
          const parts = key.split(':');
          return polarPoint(Number(parts[0]), Number(parts[1]), maxRadius, angularSteps, radialSteps);
        });
        if (Math.abs(planar.signedArea(points)) > 1e-9) loops.push(points);
      }
    }
    if (!loops.length) throw new Error('polar raster surface has no boundary loops');
    return loops;
  }

  function maskSurfaceRegions(mask, angularSteps, radialSteps, maxRadius) {
    const labeled = maskComponentIds(mask, angularSteps, radialSteps);
    const regions = [];
    for (let id = 0; id < labeled.sizes.length; id += 1) {
      const submask = new Array(angularSteps);
      for (let i = 0; i < angularSteps; i += 1) {
        submask[i] = new Uint8Array(radialSteps);
        for (let j = 0; j < radialSteps; j += 1) if (labeled.component[i][j] === id) submask[i][j] = 1;
      }
      const loops = maskBoundaryLoops(submask, angularSteps, radialSteps, maxRadius)
        .sort((a, b) => Math.abs(planar.signedArea(b)) - Math.abs(planar.signedArea(a)));
      regions.push({
        outer: planar.normalizeLoop(loops[0], true),
        holes: loops.slice(1).map((loop) => planar.normalizeLoop(loop, false)),
        cellCount: labeled.sizes[id]
      });
    }
    return regions;
  }

  function addCoordinateTriangle(builder, a, b, c, desiredNormal) {
    const normal = meshTools.cross(meshTools.sub(b, a), meshTools.sub(c, a));
    if (meshTools.dot(normal, desiredNormal) < 0) {
      const t = b;
      b = c;
      c = t;
    }
    builder.addTriangle(
      builder.addVertex(a[0], a[1], a[2]),
      builder.addVertex(b[0], b[1], b[2]),
      builder.addVertex(c[0], c[1], c[2])
    );
  }

  function addCoordinateQuad(builder, a, b, c, d, desiredNormal) {
    addCoordinateTriangle(builder, a, b, c, desiredNormal);
    addCoordinateTriangle(builder, a, c, d, desiredNormal);
  }

  function addMaskHorizontalSurface(builder, mask, angularSteps, radialSteps, maxRadius, z, upward) {
    const regions = maskSurfaceRegions(mask, angularSteps, radialSteps, maxRadius);
    const desired = [0, 0, upward ? 1 : -1];
    for (const region of regions) {
      const face = planar.triangulateFaceWithHoles(region.outer, region.holes);
      for (const tri of face.triangles) {
        const pts = tri.map((index) => face.points[index]);
        addCoordinateTriangle(builder, [pts[0].x, pts[0].y, z], [pts[1].x, pts[1].y, z], [pts[2].x, pts[2].y, z], desired);
      }
    }
  }

  function addPolarVerticalQuad(builder, maxRadius, angularSteps, radialSteps, ai, aj, bi, bj, z0, z1, desired) {
    const pa = polarPoint(ai, aj, maxRadius, angularSteps, radialSteps);
    const pb = polarPoint(bi, bj, maxRadius, angularSteps, radialSteps);
    addCoordinateQuad(
      builder,
      [pa.x, pa.y, z0],
      [pb.x, pb.y, z0],
      [pb.x, pb.y, z1],
      [pa.x, pa.y, z1],
      desired
    );
  }


  function addMaskSideWalls(builder, mask, angularSteps, radialSteps, maxRadius, z0, z1) {
    const regions = maskSurfaceRegions(mask, angularSteps, radialSteps, maxRadius);
    for (const region of regions) {
      addSideWall(builder, region.outer, z0, z1);
      for (const hole of region.holes) addSideWall(builder, hole, z0, z1);
    }
  }

  function emptyPolarMask(angularSteps, radialSteps) {
    const mask = new Array(angularSteps);
    for (let i = 0; i < angularSteps; i += 1) mask[i] = new Uint8Array(radialSteps);
    return mask;
  }

  function copyPolarMask(mask, angularSteps, radialSteps) {
    const out = emptyPolarMask(angularSteps, radialSteps);
    for (let i = 0; i < angularSteps; i += 1) {
      for (let j = 0; j < radialSteps; j += 1) out[i][j] = mask[i][j] ? 1 : 0;
    }
    return out;
  }

  function buildPolarZSolid(options) {
    const angularSteps = Math.trunc(options.angularSteps);
    const radialSteps = Math.trunc(options.radialSteps);
    const maxRadius = options.maxRadius;
    const zLevels = options.zLevels;
    const include = options.include;
    if (!Number.isInteger(angularSteps) || angularSteps < 8) throw new Error('angularSteps must be >= 8');
    if (!Number.isInteger(radialSteps) || radialSteps < 2) throw new Error('radialSteps must be >= 2');
    if (!(maxRadius > 0) || !Array.isArray(zLevels) || zLevels.length < 2) throw new Error('invalid polar z solid dimensions');
    for (let i = 1; i < zLevels.length; i += 1) if (!(zLevels[i] > zLevels[i - 1])) throw new Error('zLevels must strictly increase');

    const layerCount = zLevels.length - 1;
    const masks = [];
    let cellCount = 0;
    for (let layer = 0; layer < layerCount; layer += 1) {
      const mask = emptyPolarMask(angularSteps, radialSteps);
      for (let i = 0; i < angularSteps; i += 1) {
        const theta = (i + 0.5) * TWO_PI / angularSteps;
        for (let j = 0; j < radialSteps; j += 1) {
          const rho = (j + 0.5) * maxRadius / radialSteps;
          if (include(rho, theta, layer)) mask[i][j] = 1;
        }
      }
      if (options.openingRadiusCells && (!options.openingLayers || options.openingLayers.includes(layer))) {
        morphologicalOpen(mask, angularSteps, radialSteps, options.openingRadiusCells);
      }
      cellCount += keepLargestComponent(mask, angularSteps, radialSteps);
      masks.push(mask);
    }

    const builder = new meshTools.MeshBuilder();
    const planarCaps = options.planarCaps !== false;
    const horizontal = new Map();
    function horizontalMask(layerBoundary, upward) {
      const key = layerBoundary + ':' + (upward ? 'up' : 'down');
      if (!horizontal.has(key)) horizontal.set(key, emptyPolarMask(angularSteps, radialSteps));
      return horizontal.get(key);
    }
    function point(i, j, z) {
      const p = polarPoint(i, j, maxRadius, angularSteps, radialSteps);
      return [p.x, p.y, z];
    }
    function horizontalQuad(i, j, z, upward) {
      addCoordinateQuad(
        builder,
        point(i, j, z),
        point(i + 1, j, z),
        point(i + 1, j + 1, z),
        point(i, j + 1, z),
        [0, 0, upward ? 1 : -1]
      );
    }
    function verticalQuad(ai, aj, bi, bj, z0, z1, desired) {
      addCoordinateQuad(
        builder,
        point(ai, aj, z0),
        point(bi, bj, z0),
        point(bi, bj, z1),
        point(ai, aj, z1),
        desired
      );
    }

    for (let layer = 0; layer < layerCount; layer += 1) {
      const z0 = zLevels[layer];
      const z1 = zLevels[layer + 1];
      const mask = masks[layer];
      const below = layer > 0 ? masks[layer - 1] : null;
      const above = layer + 1 < layerCount ? masks[layer + 1] : null;
      for (let i = 0; i < angularSteps; i += 1) {
        const ip = (i + 1) % angularSteps;
        const im = (i + angularSteps - 1) % angularSteps;
        const thetaI = i * TWO_PI / angularSteps;
        const thetaIP = (i + 1) * TWO_PI / angularSteps;
        const thetaMid = (thetaI + thetaIP) / 2;
        for (let j = 0; j < radialSteps; j += 1) {
          if (!mask[i][j]) continue;
          if (!below || !below[i][j]) {
            if (planarCaps) horizontalMask(layer, false)[i][j] = 1;
            else horizontalQuad(i, j, z0, false);
          }
          if (!above || !above[i][j]) {
            if (planarCaps) horizontalMask(layer + 1, true)[i][j] = 1;
            else horizontalQuad(i, j, z1, true);
          }

          if (!planarCaps) {
            if (j === 0 || !mask[i][j - 1]) {
              verticalQuad(i, j, i + 1, j, z0, z1, [-Math.cos(thetaMid), -Math.sin(thetaMid), 0]);
            }
            if (j === radialSteps - 1 || !mask[i][j + 1]) {
              verticalQuad(i, j + 1, i + 1, j + 1, z0, z1, [Math.cos(thetaMid), Math.sin(thetaMid), 0]);
            }
            if (!mask[ip][j]) {
              verticalQuad(i + 1, j, i + 1, j + 1, z0, z1, [-Math.sin(thetaIP), Math.cos(thetaIP), 0]);
            }
            if (!mask[im][j]) {
              verticalQuad(i, j, i, j + 1, z0, z1, [Math.sin(thetaI), -Math.cos(thetaI), 0]);
            }
          }
        }
      }
    }

    if (planarCaps) {
      for (let layer = 0; layer < layerCount; layer += 1) {
        addMaskSideWalls(builder, masks[layer], angularSteps, radialSteps, maxRadius, zLevels[layer], zLevels[layer + 1]);
      }
      for (const entry of horizontal.entries()) {
        const parts = entry[0].split(':');
        const boundary = Number(parts[0]);
        const upward = parts[1] === 'up';
        const mask = entry[1];
        let count = 0;
        for (let i = 0; i < angularSteps; i += 1) for (let j = 0; j < radialSteps; j += 1) count += mask[i][j];
        if (count) addMaskHorizontalSurface(builder, mask, angularSteps, radialSteps, maxRadius, zLevels[boundary], upward);
      }
    }

    const mesh = builder.finish(options.kind || 'polar-z-solid');
    mesh.cellCount = cellCount;
    if (planarCaps && !options.cellwiseFallback) {
      const validation = meshTools.validateMesh(mesh);
      if (!validation.pass) {
        const fallback = Object.assign({}, options, { planarCaps: false, cellwiseFallback: true });
        return buildPolarZSolid(fallback);
      }
    }
    return mesh;
  }

  function buildPolarSolid(options) {
    const zCenter = options.zCenter || 0;
    const thickness = options.thickness;
    return buildPolarZSolid({
      kind: options.kind || 'polar-solid',
      angularSteps: options.angularSteps,
      radialSteps: options.radialSteps,
      maxRadius: options.maxRadius,
      zLevels: [zCenter - thickness / 2, zCenter + thickness / 2],
      include: (rho, theta, layer) => layer === 0 && options.include(rho, theta)
    });
  }

  function buildAnnularCylinder(options) {
    const outerRadius = options.outerRadius;
    const innerRadius = options.innerRadius || 0;
    const height = options.height;
    const segments = Math.max(12, Math.trunc(options.segments || 96));
    const z0 = (options.zCenter || 0) - height / 2;
    const z1 = (options.zCenter || 0) + height / 2;
    const builder = new meshTools.MeshBuilder();
    const bo = [];
    const to = [];
    const bi = [];
    const ti = [];
    for (let i = 0; i < segments; i += 1) {
      const a = TWO_PI * i / segments;
      const xo = outerRadius * Math.cos(a);
      const yo = outerRadius * Math.sin(a);
      bo.push(builder.addVertex(xo, yo, z0));
      to.push(builder.addVertex(xo, yo, z1));
      if (innerRadius > 0) {
        const xi = innerRadius * Math.cos(a);
        const yi = innerRadius * Math.sin(a);
        bi.push(builder.addVertex(xi, yi, z0));
        ti.push(builder.addVertex(xi, yi, z1));
      }
    }
    let bc = -1;
    let tc = -1;
    if (!(innerRadius > 0)) {
      bc = builder.addVertex(0, 0, z0);
      tc = builder.addVertex(0, 0, z1);
    }
    for (let i = 0; i < segments; i += 1) {
      const j = (i + 1) % segments;
      builder.addTriangle(bo[i], bo[j], to[j]);
      builder.addTriangle(bo[i], to[j], to[i]);
      if (innerRadius > 0) {
        builder.addTriangle(to[i], to[j], ti[j]);
        builder.addTriangle(to[i], ti[j], ti[i]);
        builder.addTriangle(bo[i], bi[i], bi[j]);
        builder.addTriangle(bo[i], bi[j], bo[j]);
        builder.addTriangle(bi[i], ti[i], ti[j]);
        builder.addTriangle(bi[i], ti[j], bi[j]);
      } else {
        builder.addTriangle(tc, to[i], to[j]);
        builder.addTriangle(bc, bo[j], bo[i]);
      }
    }
    return builder.finish(options.kind || (innerRadius > 0 ? 'annular-cylinder' : 'solid-cylinder'));
  }

  function buildBox(width, depth, height, kind) {
    const x = width / 2;
    const y = depth / 2;
    const z = height / 2;
    const b = new meshTools.MeshBuilder();
    const v = [
      b.addVertex(-x, -y, -z), b.addVertex(x, -y, -z), b.addVertex(x, y, -z), b.addVertex(-x, y, -z),
      b.addVertex(-x, -y, z), b.addVertex(x, -y, z), b.addVertex(x, y, z), b.addVertex(-x, y, z)
    ];
    b.addTriangle(v[0], v[3], v[2]); b.addTriangle(v[0], v[2], v[1]);
    b.addTriangle(v[4], v[5], v[6]); b.addTriangle(v[4], v[6], v[7]);
    b.addTriangle(v[0], v[1], v[5]); b.addTriangle(v[0], v[5], v[4]);
    b.addTriangle(v[1], v[2], v[6]); b.addTriangle(v[1], v[6], v[5]);
    b.addTriangle(v[2], v[3], v[7]); b.addTriangle(v[2], v[7], v[6]);
    b.addTriangle(v[3], v[0], v[4]); b.addTriangle(v[3], v[4], v[7]);
    return b.finish(kind || 'box');
  }

  function insideSlot(g, rho, theta, dilation) {
    const endCenter = g.slotEndCenter - (dilation || 0);
    const halfWidth = g.slotHalfWidth + (dilation || 0);
    for (let k = 0; k < g.n; k += 1) {
      const delta = wrapAngle(theta - k * TWO_PI / g.n);
      const u = rho * Math.cos(delta);
      const v = rho * Math.sin(delta);
      if (u >= endCenter && Math.abs(v) <= halfWidth) return true;
      const du = u - endCenter;
      if (u <= endCenter && du * du + v * v <= halfWidth * halfWidth) return true;
    }
    return false;
  }

  function insideScallop(g, rho, theta, dilation) {
    const d = g.scallopCenterRadius;
    const a = g.scallopRadius + (dilation || 0);
    for (let k = 0; k < g.n; k += 1) {
      const center = (k + 0.5) * TWO_PI / g.n;
      const delta = wrapAngle(theta - center);
      const distanceSquared = rho * rho + d * d - 2 * rho * d * Math.cos(delta);
      if (distanceSquared <= a * a) return true;
    }
    return false;
  }

  function insidePinBore(g, x, y, dilation) {
    const radius = g.pinBoreRadius + (dilation || 0);
    const dx = x - g.driveRadius;
    const dy = y;
    return dx * dx + dy * dy <= radius * radius;
  }

  function openingRadiusCells(maxRadius, angularSteps, radialSteps, radiusMm) {
    const radialStep = maxRadius / radialSteps;
    const outerArc = maxRadius * TWO_PI / angularSteps;
    return Math.max(1, Math.ceil(radiusMm / Math.max(radialStep, outerArc) - 1e-9));
  }

  function buildDrivenWheelMesh(input) {
    const g = deriveGeometry(input);
    const margin = polarRasterMargin(g.outerRadius, g.cfg.angularResolution, g.cfg.radialResolution);
    const openingCells = openingRadiusCells(g.outerRadius, g.cfg.angularResolution, g.cfg.radialResolution, 1.5);
    return buildPolarZSolid({
      kind: 'geneva-driven-wheel-' + g.n,
      angularSteps: g.cfg.angularResolution,
      radialSteps: g.cfg.radialResolution,
      maxRadius: g.outerRadius,
      zLevels: [0, g.cfg.wheelThickness],
      openingRadiusCells: openingCells,
      include: function (rho, theta) {
        if (rho < g.boreRadius + margin || rho > g.outerRadius - margin) return false;
        if (insideSlot(g, rho, theta, margin)) return false;
        if (insideScallop(g, rho, theta, margin)) return false;
        return true;
      }
    });
  }

  function assemblyLayout(input) {
    const g = deriveGeometry(input);
    const cfg = g.cfg;
    const baseTop = cfg.baseThickness;
    const drivePlateBottom = 11;
    const drivePlateTop = drivePlateBottom + cfg.drivePlateThickness;
    const collarBottom = drivePlateTop;
    const collarFlangeThickness = 2;
    const collarFlangeTop = collarBottom + collarFlangeThickness;
    const axialClearance = 0.4;
    const drivenBottom = collarFlangeTop + axialClearance;
    const drivenTop = drivenBottom + cfg.wheelThickness;
    const collarTop = drivenTop;
    const collarThickness = collarTop - collarBottom;
    const pinFlangeThickness = 1.8;
    const pinFlangeBottom = drivePlateBottom - pinFlangeThickness;
    const pinShaftTop = drivenTop;
    const pinTotalHeight = pinShaftTop - pinFlangeBottom;
    const bossPostTop = drivenTop + 2;
    return Object.freeze({
      baseTop,
      driveShoulderTop: drivePlateBottom,
      drivenShoulderTop: drivenBottom,
      drivePlateBottom,
      drivePlateTop,
      collarBottom,
      collarFlangeThickness,
      collarFlangeTop,
      collarTop,
      collarThickness,
      drivenBottom,
      drivenTop,
      pinFlangeThickness,
      pinFlangeBottom,
      pinShaftBottom: drivePlateBottom,
      pinShaftTop,
      pinTotalHeight,
      pinFlangeRadius: 4,
      bossLowerRadius: g.bossRadius,
      bossPostRadius: cfg.axleDiameter / 2,
      bossPostTop,
      bossPostProtrusion: bossPostTop - drivenTop,
      axleBoreRadius: g.boreRadius,
      axleRadialClearance: g.boreRadius - cfg.axleDiameter / 2,
      pinBoreRadius: g.pinBoreRadius,
      pinBoreRadialClearance: g.pinBoreRadius - g.pinRadius,
      axialClearance,
      baseToPinFlangeClearance: pinFlangeBottom - baseTop,
      spindleEngagementLength: drivenTop - drivePlateBottom,
      retentionMode: 'vertical-axis gravity retention on long stepped spindles'
    });
  }

  function buildDriveDiscMesh(input) {
    const g = deriveGeometry(input);
    const margin = polarRasterMargin(g.driveDiscRadius, Math.min(g.cfg.angularResolution, 720), g.cfg.radialResolution);
    return buildPolarZSolid({
      kind: 'geneva-drive-crank-disc-' + g.n,
      angularSteps: Math.min(g.cfg.angularResolution, 720),
      radialSteps: g.cfg.radialResolution,
      maxRadius: g.driveDiscRadius,
      zLevels: [0, g.cfg.drivePlateThickness],
      include: function (rho, theta) {
        if (rho < g.boreRadius + margin || rho > g.driveDiscRadius - margin) return false;
        const x = rho * Math.cos(theta);
        const y = rho * Math.sin(theta);
        if (insidePinBore(g, x, y, margin)) return false;
        return true;
      }
    });
  }

  function buildLockingCollarMesh(input) {
    const g = deriveGeometry(input);
    const layout = assemblyLayout(g);
    const steps = Math.min(g.cfg.angularResolution, 720);
    const margin = polarRasterMargin(g.driveDiscRadius, steps, g.cfg.radialResolution);
    const openingCells = openingRadiusCells(g.driveDiscRadius, steps, g.cfg.radialResolution, 0.9);
    return buildPolarZSolid({
      kind: 'geneva-locking-collar-' + g.n,
      angularSteps: steps,
      radialSteps: g.cfg.radialResolution,
      maxRadius: g.driveDiscRadius,
      zLevels: [0, layout.collarFlangeThickness, layout.collarThickness],
      openingRadiusCells: openingCells,
      openingLayers: [1],
      include: function (rho, theta, layer) {
        const x = rho * Math.cos(theta);
        const y = rho * Math.sin(theta);
        if (rho < g.boreRadius + margin) return false;
        if (layer === 0) {
          if (rho > g.driveDiscRadius - margin) return false;
          if (insidePinBore(g, x, y, margin)) return false;
          return true;
        }
        if (rho > g.lockOuterRadius - margin) return false;
        return !insideHornSweep(g, rho, theta, margin);
      }
    });
  }

  function circleLoop(cx, cy, radius, segments, clockwise) {
    const pts = [];
    for (let i = 0; i < segments; i += 1) {
      const a = TWO_PI * i / segments;
      const x = cx + radius * Math.cos(a);
      const y = cy + radius * Math.sin(a);
      pts.push({ x, y });
    }
    return clockwise ? pts.reverse() : pts;
  }

  function addPlanarCap(builder, outer, holes, z, upward) {
    const face = planar.triangulateFaceWithHoles(outer, holes || []);
    const desired = [0, 0, upward ? 1 : -1];
    for (const tri of face.triangles) {
      const pts = tri.map((index) => face.points[index]);
      addCoordinateTriangle(builder, [pts[0].x, pts[0].y, z], [pts[1].x, pts[1].y, z], [pts[2].x, pts[2].y, z], desired);
    }
  }

  function addSideWall(builder, loop, z0, z1) {
    for (let i = 0; i < loop.length; i += 1) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const desired = [dy, -dx, 0];
      addCoordinateQuad(builder, [a.x, a.y, z0], [b.x, b.y, z0], [b.x, b.y, z1], [a.x, a.y, z1], desired);
    }
  }

  function addDiskCap(builder, cx, cy, radius, z, segments, upward) {
    const desired = [0, 0, upward ? 1 : -1];
    for (let i = 0; i < segments; i += 1) {
      const a0 = TWO_PI * i / segments;
      const a1 = TWO_PI * (i + 1) / segments;
      addCoordinateTriangle(
        builder,
        [cx, cy, z],
        [cx + radius * Math.cos(a0), cy + radius * Math.sin(a0), z],
        [cx + radius * Math.cos(a1), cy + radius * Math.sin(a1), z],
        desired
      );
    }
  }

  function addAnnularCap(builder, cx, cy, outerRadius, innerRadius, z, segments, upward) {
    const desired = [0, 0, upward ? 1 : -1];
    for (let i = 0; i < segments; i += 1) {
      const a0 = TWO_PI * i / segments;
      const a1 = TWO_PI * (i + 1) / segments;
      const o0 = [cx + outerRadius * Math.cos(a0), cy + outerRadius * Math.sin(a0), z];
      const o1 = [cx + outerRadius * Math.cos(a1), cy + outerRadius * Math.sin(a1), z];
      const in1 = [cx + innerRadius * Math.cos(a1), cy + innerRadius * Math.sin(a1), z];
      const in0 = [cx + innerRadius * Math.cos(a0), cy + innerRadius * Math.sin(a0), z];
      addCoordinateQuad(builder, o0, o1, in1, in0, desired);
    }
  }

  function buildDrivePinMesh(input) {
    const g = deriveGeometry(input);
    const layout = assemblyLayout(g);
    const segments = 96;
    const builder = new meshTools.MeshBuilder();
    const flangeRadius = layout.pinFlangeRadius;
    const shaftRadius = g.pinRadius;
    const zFlange = layout.pinFlangeThickness;
    const zTop = layout.pinTotalHeight;
    addDiskCap(builder, 0, 0, flangeRadius, 0, segments, false);
    addSideWall(builder, circleLoop(0, 0, flangeRadius, segments, false), 0, zFlange);
    addAnnularCap(builder, 0, 0, flangeRadius, shaftRadius, zFlange, segments, true);
    addSideWall(builder, circleLoop(0, 0, shaftRadius, segments, false), zFlange, zTop);
    addDiskCap(builder, 0, 0, shaftRadius, zTop, segments, true);
    return builder.finish('geneva-drop-in-drive-pin-' + g.n);
  }

  function buildBaseMesh(input) {
    const g = deriveGeometry(input);
    const cfg = g.cfg;
    const layout = assemblyLayout(g);
    const segments = 96;
    const builder = new meshTools.MeshBuilder();
    const x = g.baseWidth / 2;
    const y = g.baseDepth / 2;
    const outer = [
      { x: -x, y: -y },
      { x, y: -y },
      { x, y },
      { x: -x, y }
    ];
    const centers = [-g.centerDistance / 2, g.centerDistance / 2];
    const holes = centers.map((cx) => circleLoop(cx, 0, layout.bossLowerRadius, segments, true));
    addPlanarCap(builder, outer, [], 0, false);
    addSideWall(builder, outer, 0, cfg.baseThickness);
    addPlanarCap(builder, outer, holes, cfg.baseThickness, true);

    centers.forEach((cx, index) => {
      const shoulderTop = index === 0 ? layout.drivenShoulderTop : layout.driveShoulderTop;
      const postTop = layout.bossPostTop;
      const lower = circleLoop(cx, 0, layout.bossLowerRadius, segments, false);
      const upper = circleLoop(cx, 0, layout.bossPostRadius, segments, false);
      addSideWall(builder, lower, cfg.baseThickness, shoulderTop);
      addAnnularCap(builder, cx, 0, layout.bossLowerRadius, layout.bossPostRadius, shoulderTop, segments, true);
      addSideWall(builder, upper, shoulderTop, postTop);
      addDiskCap(builder, cx, 0, layout.bossPostRadius, postTop, segments, true);
    });
    return builder.finish('geneva-twin-stepped-shaft-base-' + g.n);
  }

  function meshXYBounds(mesh) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      minX = Math.min(minX, mesh.positions[i]);
      maxX = Math.max(maxX, mesh.positions[i]);
      minY = Math.min(minY, mesh.positions[i + 1]);
      maxY = Math.max(maxY, mesh.positions[i + 1]);
    }
    return { minX, maxX, minY, maxY, width: maxX - minX, depth: maxY - minY };
  }

  function packRects(rects, bedWidth, bedDepth, gap) {
    const remaining = rects.slice();
    const placed = [];
    let shelfY = 0;
    while (remaining.length) {
      remaining.sort((a, b) => b.depth - a.depth || b.width - a.width || a.id.localeCompare(b.id));
      const first = remaining.shift();
      const shelf = { y: shelfY, height: first.depth, x: 0, items: [] };
      if (first.depth > bedDepth + 1e-9 || first.width > bedWidth + 1e-9) throw new Error('print plate rectangle ' + first.id + ' does not fit the bed');
      shelf.items.push({ rect: first, x: 0, y: shelfY });
      shelf.x = first.width + gap;
      for (let r = 0; r < remaining.length; r += 1) {
        const candidate = remaining[r];
        if (shelf.x + candidate.width <= bedWidth + 1e-9 && candidate.depth <= shelf.height + 1e-9) {
          shelf.items.push({ rect: candidate, x: shelf.x, y: shelfY });
          shelf.x += candidate.width + gap;
          remaining.splice(r, 1);
          r -= 1;
        }
      }
      for (const item of shelf.items) placed.push(item);
      shelfY += shelf.height + gap;
    }
    if (shelfY - gap > bedDepth + 1e-9) throw new Error('print plate shelf packing exceeds the bed');
    return placed;
  }

  function printPlateLayout(input) {
    const g = deriveGeometry(input);
    const gap = 2;
    const positions = {};
    const small = packRects([
      { id: 'base', width: g.baseWidth, depth: g.baseDepth },
      { id: 'drivePin', width: 8, depth: 8 }
    ], 180, 180, gap);
    for (const item of small) {
      positions[item.rect.id] = {
        plate: 1,
        x: item.x,
        y: item.y,
        width: item.rect.width,
        depth: item.rect.depth
      };
    }
    positions.drivenWheel = { plate: 2, x: 0, y: 0, width: 2 * g.outerRadius, depth: 2 * g.outerRadius };
    positions.driveDisc = { plate: 3, x: 0, y: 0, width: 2 * g.driveDiscRadius, depth: 2 * g.driveDiscRadius };
    positions.lockingCollar = { plate: 4, x: 0, y: 0, width: 2 * g.driveDiscRadius, depth: 2 * g.driveDiscRadius };
    return Object.freeze({ bedWidth: 180, bedDepth: 180, gap, positions: Object.freeze(positions) });
  }

  function buildAllMeshes(input) {
    return {
      drivenWheel: buildDrivenWheelMesh(input),
      driveDisc: buildDriveDiscMesh(input),
      lockingCollar: buildLockingCollarMesh(input),
      drivePin: buildDrivePinMesh(input),
      base: buildBaseMesh(input)
    };
  }

  return Object.freeze({
    deriveGeometry,
    buildPolarSolid,
    buildPolarZSolid,
    buildAnnularCylinder,
    buildBox,
    insideSlot,
    insideScallop,
    insideHornSweep,
    insidePinBore,
    buildDrivenWheelMesh,
    buildDriveDiscMesh,
    buildLockingCollarMesh,
    buildDrivePinMesh,
    buildBaseMesh,
    buildAllMeshes,
    assemblyLayout,
    printPlateLayout,
    meshXYBounds,
    polarRasterMargin,
    openingRadiusCells,
    wrapAngle
  });
});
