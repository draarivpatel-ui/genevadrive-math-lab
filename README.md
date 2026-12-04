# GenevaDriveLab

**GenevaDriveLab** is a zero-dependency, offline parametric laboratory for a printable desktop **4/6/8-slot Geneva intermittent-motion mechanism** (also called a Maltese-cross drive). It combines exact closed-form Geneva kinematics, a parametric OpenSCAD model, a pure-JavaScript mesh/binary-STL writer, deterministic SVG construction templates, and an offline HTML5 canvas studio.

This repository is prepared as a draft entry for the Instructables **Made with Math** contest deadline of **January 25, 2027**. Nothing in the repository performs registration, deployment, submission, network access, or telemetry.

## Honesty and fabrication status

The project is **CAD-render-only** at this stage. The mechanism **has not been physically printed** or physically assembled by the authors of this repository. All visual material generated here is mathematical drawing, browser canvas rendering, or CAD/model geometry. Print dimensions, clearances, and settings are engineering design constraints and recommendations, not claims of a completed physical print.

## What is included

- Exact external-Geneva center-distance relation:
  \[
  C=\frac{R_{\text{drive}}}{\sin(\pi/n)}
  \]
  for `n = 4, 6, 8` slots.
- Closed-form driven angle during engagement:
  \[
  \beta(\alpha)=\operatorname{atan2}(R\sin\alpha,\;C-R\cos\alpha)
  \]
  over the engagement interval `|α| ≤ π/2 − π/n`.
- Closed-form angular velocity, acceleration, and smooth jerk ratios for constant input speed.
- Exact dwell ratio `(n + 2)/(2n)`.
- Geometry derived from the same right triangle: wheel entry radius `b = C cos(π/n)`, nominal wheel radius `sqrt(b² + (slotWidth/2)²)`, locking-disc radius `Rdrive − pinRadius − lockingClearance`, and wheel locking-seat radius `lockingDiscRadius + lockingClearance` centered at distance `C` on each locked bisector.
- Parametric driven wheel with radial rounded-end slots, concave locking scallops, center bore, minimum wall enforcement, and printable bed-size enforcement.
- Parametric drive wheel with drive pin, raised locking crescent, crank shaft, crank arm, and hand knob geometry.
- Tabletop base plate with a fixed driven-wheel axle post and a drive-side bearing ring, plus a separate coaxial crank shaft.
- Watertight manifold binary STL export implemented with no external libraries.
- Deterministic SVG construction templates for plotting, laser-layout planning, or further CAD cleanup.
- Offline HTML5/canvas interactive studio; no CDN, web font, analytics, npm runtime package, or network dependency.

## Quick start

Requires a local Node.js runtime recent enough for `node --test` (Node 18+ recommended). No install step is needed because there are no dependencies.

```sh
node --test
node scripts/generate.js 6 60
node scripts/serve.js 8080
```

Then open the printed local address, or simply open `web/index.html` directly in a browser. The optional server is only a convenience; the studio is file-based and local-only.

Generate a different supported slot count and exact center distance, for example:

```sh
node scripts/generate.js 8 60
```

The drive radius is never independent after `n` and `C` are chosen: it is recomputed as `R = C sin(π/n)` so the zero-impact tangent-entry geometry remains exact.

## Repository layout

```text
src/kinematics.js       exact Geneva motion, velocity, acceleration, jerk, dwell
src/config.js           parametric defaults and validation bounds
src/geometry.js         printable dimensions, raster-solid mesh construction
src/mesh.js             indexed mesh utilities and manifold validation
src/stl.js              binary STL encoder and byte-format inspector
src/svg.js              deterministic SVG construction-template writer
scad/                   parametric OpenSCAD implementation
web/                    offline HTML5/canvas mechanism studio
scripts/generate.js     local STL/SVG/dimensions batch generator
scripts/serve.js        optional zero-dependency static file server
tests/                  deterministic node:test verification suite
INSTRUCTABLES_GUIDE.md  honest CAD-render-only contest draft
```

## Print-design constraints enforced in code

For the default printable parameterization, the derived model checks:

- pin-to-slot clearance at least **0.35 mm per side** in the exported raster STL, not merely in the nominal pre-raster profile;
- locking-arc clearance at least **0.35 mm** in the exported raster STL;
- structural wall at the hub and locking-scallop roots at least **2.4 mm** (the kinematic horn tips themselves taper naturally);
- positive mesh volume;
- no boundary or non-manifold mesh edges;
- base envelope no larger than **180 × 180 mm**;
- exact center distance `C = R_drive / sin(pi/n)`.

The JavaScript STL meshes are deterministic conservative polar-raster solids. Curved cutouts are dilated and outer material boundaries eroded by the polar cell margin before rasterisation, so the exported staircase boundary preserves at least the stated 0.35 mm clearance instead of consuming it. The OpenSCAD model is the smoother parametric CAD reference. SVG output is a construction/template layer set, not a claimed production-proven laser toolpath.

## Verification

The test suite checks:

- exact center-distance geometry for all supported slot counts;
- tangent-entry/zero-velocity boundary conditions;
- driven-angle endpoints and continuous dwell handoff;
- exact dwell ratio `(n + 2)/(2n)`;
- numerical agreement between analytic velocity, acceleration, jerk, and finite differences;
- velocity and acceleration extrema;
- clearance, wall, and bed constraints;
- watertight manifold topology and positive mesh volume;
- binary STL length, triangle count, finite floats, and determinism;
- deterministic SVG export;
- offline-studio and documentation-honesty constraints.

## Local-only conduct

This repository intentionally does **not** include contest submission automation, account registration, analytics, package downloads, or remote assets. It is a public GitHub/GitHub Pages project and the local studio itself remains offline. Do not commit generated files containing personal information. The contest guide draft is written so CAD renders can be replaced later only with clearly labeled, genuinely produced physical-build evidence.
