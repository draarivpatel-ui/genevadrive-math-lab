(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./config'), require('./mesh'));
  else root.GenevaGeometry = factory(root.GenevaConfig, root.MeshTools);
})(typeof self !== 'undefined' ? self : globalThis, function (configModule, meshTools) {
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
    const slotWidth = cfg.pinDiameter + 2 * cfg.pinClearance;
    const slotHalfWidth = slotWidth / 2;
    const boreRadius = cfg.axleDiameter / 2 + cfg.axleClearance / 2;
    const qmin = C - driveRadius;
    const qmax = Math.sqrt(C * C - driveRadius * driveRadius);
    const slotInner = qmin - pinRadius - cfg.slotEndClearance - slotHalfWidth;
    const slotEndCenter = slotInner + slotHalfWidth;
    const nominalWheelRadius = Math.sqrt(qmax * qmax + slotHalfWidth * slotHalfWidth);
    const outerRadius = nominalWheelRadius + cfg.outerMargin;
    const driveDiscRadius = driveRadius + pinRadius + cfg.minWall + cfg.outerMargin;
    const lockOuterRadius = driveRadius - pinRadius - cfg.lockingClearance;
    const lockInnerRadius = Math.max(boreRadius + cfg.minWall, lockOuterRadius - 5.2);
    const scallopRadius = lockOuterRadius + cfg.lockingClearance;
    const scallopCenterRadius = C;
    const scallopDepth = outerRadius - (scallopCenterRadius - scallopRadius);
    const moonNotchRadius = outerRadius + cfg.lockingClearance;
    const alpha0 = Math.PI / 2 - Math.PI / n;
    const sweepProbe = { centerDistance: C, moonNotchRadius, alpha0 };
    let largestSweptAngle = 0;
    for (let i = 0; i <= 720; i += 1) {
      const theta = Math.PI * i / 720;
      if (insideHornSweep(sweepProbe, lockOuterRadius, theta, 72)) largestSweptAngle = theta;
    }
    const lockGapHalfAngle = largestSweptAngle + Math.PI / 720;
    const baseWidth = C + outerRadius + driveDiscRadius + 14;
    const baseDepth = 2 * Math.max(outerRadius, driveDiscRadius) + 14;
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
    if (errors.length) throw new Error('Invalid Geneva geometry: ' + errors.join('; '));
    return derived;
  }

  // Builds a closed extrusion of a polar raster region. Cells are complete annular
  // sectors; internal side faces are omitted, yielding a deterministic closed solid.
  function buildPolarSolid(options) {
    const angularSteps = Math.trunc(options.angularSteps);
    const radialSteps = Math.trunc(options.radialSteps);
    const maxRadius = options.maxRadius;
    const thickness = options.thickness;
    const include = options.include;
    const zCenter = options.zCenter || 0;
    if (!Number.isInteger(angularSteps) || angularSteps < 8) throw new Error('angularSteps must be >= 8');
    if (!Number.isInteger(radialSteps) || radialSteps < 2) throw new Error('radialSteps must be >= 2');
    if (!(maxRadius > 0) || !(thickness > 0)) throw new Error('maxRadius and thickness must be positive');

    const radialStep = maxRadius / radialSteps;
    const z0 = zCenter - thickness / 2;
    const z1 = zCenter + thickness / 2;
    const mask = new Array(angularSteps);
    let cellCount = 0;
    for (let i = 0; i < angularSteps; i += 1) {
      mask[i] = new Uint8Array(radialSteps);
      const theta = (i + 0.5) * TWO_PI / angularSteps;
      for (let j = 0; j < radialSteps; j += 1) {
        const rho = (j + 0.5) * radialStep;
        if (include(rho, theta, i, j)) {
          mask[i][j] = 1;
          cellCount += 1;
        }
      }
    }
    if (cellCount === 0) throw new Error('polar solid inclusion mask is empty');

    // Keep only the largest four-connected component. Deep Geneva locking
    // scallops can trim mathematically detached micron-scale horn slivers;
    // those slivers are not printable as part of the wheel and must not be
    // exported as loose islands inside the STL.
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
    let largest = 0;
    for (let i = 1; i < sizes.length; i += 1) if (sizes[i] > sizes[largest]) largest = i;
    cellCount = 0;
    for (let i = 0; i < angularSteps; i += 1) {
      for (let j = 0; j < radialSteps; j += 1) {
        if (mask[i][j] && component[i][j] !== largest) mask[i][j] = 0;
        if (mask[i][j]) cellCount += 1;
      }
    }

    const builder = new meshTools.MeshBuilder();
    function vertex(angleIndex, radiusIndex, z) {
      const theta = (angleIndex % angularSteps) * TWO_PI / angularSteps;
      const rho = radiusIndex * radialStep;
      return builder.addVertex(rho * Math.cos(theta), rho * Math.sin(theta), z);
    }

    for (let i = 0; i < angularSteps; i += 1) {
      const ip = (i + 1) % angularSteps;
      const im = (i + angularSteps - 1) % angularSteps;
      for (let j = 0; j < radialSteps; j += 1) {
        if (!mask[i][j]) continue;
        const v0 = vertex(i, j, z0);
        const v1 = vertex(ip, j, z0);
        const v2 = vertex(ip, j + 1, z0);
        const v3 = vertex(i, j + 1, z0);
        const v4 = vertex(i, j, z1);
        const v5 = vertex(ip, j, z1);
        const v6 = vertex(ip, j + 1, z1);
        const v7 = vertex(i, j + 1, z1);

        builder.addTriangle(v4, v5, v6);
        builder.addTriangle(v4, v6, v7);
        builder.addTriangle(v0, v3, v2);
        builder.addTriangle(v0, v2, v1);

        if (j === 0 || !mask[i][j - 1]) {
          builder.addTriangle(v0, v1, v5);
          builder.addTriangle(v0, v5, v4);
        }
        if (j === radialSteps - 1 || !mask[i][j + 1]) {
          builder.addTriangle(v2, v3, v7);
          builder.addTriangle(v2, v7, v6);
        }
        if (!mask[ip][j]) {
          builder.addTriangle(v1, v2, v6);
          builder.addTriangle(v1, v6, v5);
        }
        if (!mask[im][j]) {
          builder.addTriangle(v3, v0, v4);
          builder.addTriangle(v3, v4, v7);
        }
      }
    }

    const mesh = builder.finish(options.kind || 'polar-solid');
    mesh.cellCount = cellCount;
    return mesh;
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

  function buildDrivenWheelMesh(input) {
    const g = deriveGeometry(input);
    const margin = polarRasterMargin(g.outerRadius, g.cfg.angularResolution, g.cfg.radialResolution);
    return buildPolarSolid({
      kind: 'geneva-driven-wheel-' + g.n,
      angularSteps: g.cfg.angularResolution,
      radialSteps: g.cfg.radialResolution,
      maxRadius: g.outerRadius,
      thickness: g.cfg.wheelThickness,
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
    const bearingRingTop = cfg.baseThickness + 8;
    const shaftZ = cfg.baseThickness;
    const drivePlateBottom = shaftZ + 11;
    const drivePlateTop = drivePlateBottom + cfg.drivePlateThickness;
    const axialClearance = 0.4;
    const drivenBottom = drivePlateTop + axialClearance;
    const drivenTop = drivenBottom + cfg.wheelThickness;
    return Object.freeze({
      bearingRingBottom: cfg.baseThickness,
      bearingRingTop,
      bearingRingInnerRadius: 4.4,
      bearingRingOuterRadius: 7,
      crankJournalRadius: 4,
      crankSquareSide: 5.2,
      crankSquareHoleSide: 6.0,
      shaftZ,
      driveZ: drivePlateBottom,
      drivePlateBottom,
      drivePlateTop,
      drivenZ: drivenBottom,
      drivenBottom,
      drivenTop,
      axlePostRadius: cfg.axleDiameter / 2,
      axleBoreRadius: g.boreRadius,
      axleRadialClearance: g.boreRadius - cfg.axleDiameter / 2,
      drivenSpacerRadius: 6,
      drivenPostTop: drivenTop + 2,
      crankKnobTop: shaftZ + 34,
      axialClearance
    });
  }

  function buildDriveWheelMesh(input) {
    const g = deriveGeometry(input);
    const cfg = g.cfg;
    const plateZ = cfg.drivePlateThickness / 2;
    const featureBottom = cfg.drivePlateThickness - 0.4;
    const featureHeight = cfg.wheelThickness + 1.6;
    const featureZ = featureBottom + featureHeight / 2;

    const plate = buildAnnularCylinder({
      kind: 'drive-plate',
      outerRadius: g.driveDiscRadius,
      innerRadius: 3.0,
      height: cfg.drivePlateThickness,
      segments: 128,
      zCenter: plateZ
    });
    const pin = meshTools.transformMesh(buildAnnularCylinder({
      kind: 'drive-pin',
      outerRadius: g.pinRadius,
      innerRadius: 0,
      height: featureHeight,
      segments: 72,
      zCenter: 0
    }), g.driveRadius, 0, featureZ);

    const margin = polarRasterMargin(g.lockOuterRadius, Math.min(cfg.angularResolution, 720), 36);
    const crescent = meshTools.transformMesh(buildPolarSolid({
      kind: 'locking-crescent',
      angularSteps: Math.min(cfg.angularResolution, 720),
      radialSteps: 36,
      maxRadius: g.lockOuterRadius,
      thickness: featureHeight,
      include: function (rho, theta) {
        if (rho < g.lockInnerRadius + margin || rho > g.lockOuterRadius - margin) return false;
        return !insideHornSweep(g, rho, theta, margin);
      }
    }), 0, 0, featureZ);

    return meshTools.combineMeshes([plate, pin, crescent], 'geneva-drive-wheel-' + g.n);
  }

  function buildCrankShaftMesh(input) {
    deriveGeometry(input);
    const journal = buildAnnularCylinder({
      kind: 'crank-lower-journal',
      outerRadius: 4,
      innerRadius: 0,
      height: 8,
      segments: 72,
      zCenter: 4
    });
    const flange = buildAnnularCylinder({
      kind: 'crank-support-flange',
      outerRadius: 6,
      innerRadius: 0,
      height: 3,
      segments: 72,
      zCenter: 9.5
    });
    const square = meshTools.transformMesh(buildBox(5.2, 5.2, 12, 'crank-square-torque-section'), 0, 0, 17);
    const knob = buildAnnularCylinder({
      kind: 'coaxial-thumb-crank-knob',
      outerRadius: 7,
      innerRadius: 0,
      height: 11,
      segments: 96,
      zCenter: 28.5
    });
    return meshTools.combineMeshes([journal, flange, square, knob], 'geneva-crank-shaft');
  }

  function buildBaseMesh(input) {
    const g = deriveGeometry(input);
    const cfg = g.cfg;
    const layout = assemblyLayout(g);
    const plate = meshTools.transformMesh(buildBox(g.baseWidth, g.baseDepth, cfg.baseThickness, 'dual-axle-base-plate'), 0, 0, cfg.baseThickness / 2);

    const drivenSpacer = meshTools.transformMesh(buildAnnularCylinder({
      kind: 'driven-wheel-support-spacer',
      outerRadius: layout.drivenSpacerRadius,
      innerRadius: 0,
      height: layout.drivenBottom,
      segments: 72,
      zCenter: 0
    }), -g.centerDistance / 2, 0, layout.drivenBottom / 2);
    const drivenPost = meshTools.transformMesh(buildAnnularCylinder({
      kind: 'driven-wheel-axle-post',
      outerRadius: layout.axlePostRadius,
      innerRadius: 0,
      height: layout.drivenPostTop,
      segments: 72,
      zCenter: 0
    }), -g.centerDistance / 2, 0, layout.drivenPostTop / 2);

    const ringHeight = layout.bearingRingTop - layout.bearingRingBottom;
    const driveBearing = meshTools.transformMesh(buildAnnularCylinder({
      kind: 'drive-crank-bearing-ring',
      outerRadius: layout.bearingRingOuterRadius,
      innerRadius: layout.bearingRingInnerRadius,
      height: ringHeight,
      segments: 96,
      zCenter: 0
    }), g.centerDistance / 2, 0, layout.bearingRingBottom + ringHeight / 2);
    return meshTools.combineMeshes([plate, drivenSpacer, drivenPost, driveBearing], 'geneva-dual-axle-base-' + g.n);
  }

  function buildAllMeshes(input) {
    return {
      drivenWheel: buildDrivenWheelMesh(input),
      driveWheel: buildDriveWheelMesh(input),
      crankShaft: buildCrankShaftMesh(input),
      base: buildBaseMesh(input)
    };
  }

  return Object.freeze({
    deriveGeometry,
    buildPolarSolid,
    buildAnnularCylinder,
    buildBox,
    insideSlot,
    insideScallop,
    insideHornSweep,
    buildDrivenWheelMesh,
    buildDriveWheelMesh,
    buildCrankShaftMesh,
    buildBaseMesh,
    buildAllMeshes,
    assemblyLayout,
    polarRasterMargin,
    wrapAngle
  });
});
