# Draft Instructables Guide: GenevaDriveLab — a Parametric Maltese-Cross Math Mechanism

> **Publication honesty notice:** this is a **CAD-render-only draft**. The design **has not been physically printed** or physically assembled. No step below claims a successful physical build, physical measurement, printer test, or hands-on result. Every illustration currently planned for the entry must be labeled as a CAD render, mathematical plot, simulation frame, or generated template. If a physical build is completed before publication, only real build photographs and measured observations should replace this notice.

## Working title

**GenevaDriveLab: Make Intermittent Motion With Exact Trigonometry**

## Summary draft

A Geneva drive turns continuous rotation into indexed rotation with long, precise dwells. It is a compact lesson in trigonometry, calculus, constraint design, and digital fabrication. GenevaDriveLab is a parametric desktop demonstrator with 4, 6, or 8 slots. The project includes an exact mathematical model, an interactive offline simulator, printable STL generation, OpenSCAD source, and SVG construction templates.

The central design equation is:

```text
C = Rdrive / sin(pi / n)
```

where `n` is the slot count, `Rdrive` is the drive-pin radius, and `C` is the center distance. This is not an empirical approximation. It comes from requiring the pin path tangent to align with the radial slot at entry and exit, avoiding a transverse velocity impact in the ideal rigid model.

## Intended learning outcomes

A reader should be able to:

1. explain why a Geneva wheel dwells;
2. derive the tangent-entry condition from a right triangle;
3. compute the center distance from slot count and pin radius;
4. interpret angular velocity and acceleration curves;
5. connect mathematical clearance constraints to printable CAD geometry;
6. distinguish a simulation or CAD render from documented physical fabrication.

## Materials and tools for a future physical build

These are recommendations for a future build, not a claim that this exact build has already occurred:

- PLA or another rigid, dimensionally stable filament;
- an FDM printer with a bed at least 180 × 180 mm;
- calipers;
- deburring tool or fine sandpaper;
- optional dry lubricant suitable for the selected plastic;
- OpenSCAD for the parametric CAD source;
- a modern browser for the offline studio;
- a Node.js runtime for the deterministic test and export tools.

## Step 1 — Derive the zero-impact geometry

Place the driven-wheel center at the origin and the drive-wheel center at distance `C` on the x-axis. At ideal entry, the pin velocity must be along the radial slot. Because the pin velocity is tangent to its circular path, the radial line from the driven center to the pin is perpendicular to the line from the drive center to the pin.

That perpendicularity forms a right triangle. If half the indexing angle is `pi/n`, exact tangency gives:

```text
sin(pi/n) = Rdrive / C
C = Rdrive / sin(pi/n)
```

Equivalently, when center distance is chosen first:

```text
Rdrive = C sin(pi/n)
```

The engagement half-angle is:

```text
alpha0 = pi/2 - pi/n
```

and the driven angle during engagement is:

```text
beta(alpha) = atan2(Rdrive sin(alpha), C - Rdrive cos(alpha))
```

At `alpha = ±alpha0`, the angular velocity ratio is zero in the ideal model. This is the tangent-entry condition tested by the project.

The same triangle gives the pin's radial distance from the driven center at entry:

```text
b = C cos(pi/n)
```

If the slot width is `w`, the nominal outside radius that just reaches the entry-side slot corners is:

```text
Rwheel = sqrt(b^2 + (w/2)^2)
```

The locking system is also circular rather than decorative. The locking-disc radius is limited by the pin root:

```text
Rlock = Rdrive - pinRadius - lockingClearance
```

Each concave seat in the driven wheel has radius `Rlock + lockingClearance` and is centered where the drive axle sits when that seat faces it—distance `C` from the driven axle along the bisector between two slots. The matching moon-shaped clearance in the locking disc is the rotating-frame sweep of the driven-wheel horns. The generator conservatively sweeps a radius `Rwheel + lockingClearance` horn envelope through the engagement interval and subtracts it from the locking annulus.

## Step 2 — Understand dwell as a fraction of one turn

The crank angle occupied by motion is:

```text
2 alpha0 = pi - 2 pi/n = pi(n - 2)/n
```

The remaining crank angle is dwell. Therefore the dwell fraction of one full revolution is:

```text
dwell ratio = (n + 2) / (2n)
```

Examples:

- 4 slots: 6/8 = 0.75;
- 6 slots: 8/12 = 0.666666...;
- 8 slots: 10/16 = 0.625.

The studio plots this motion continuously rather than treating indexing as a purely visual step.

## Step 3 — Explore the offline mechanism studio

Open `web/index.html` locally. No network service is required. The studio provides:

- 4/6/8-slot switching;
- exact center-distance control;
- smooth animation of indexing and dwell;
- live velocity and acceleration plots;
- local binary STL export;
- local deterministic SVG export.

Suggested figure caption for the Instructable:

> CAD/simulation render: instantaneous pin position, driven-wheel index angle, locking crescent, velocity curve, and acceleration curve. This is a mathematical visualization, not a photograph of a physical mechanism.

## Step 4 — Inspect the printable constraint set

The generated design uses conservative FDM-oriented constraints:

- pin-to-slot clearance: at least 0.35 mm per side;
- locking-arc clearance: at least 0.35 mm;
- structural wall: at least 2.4 mm;
- base envelope: no more than 180 × 180 mm;
- manifold mesh topology with positive volume.

These constraints are checked by automated geometry and mesh tests. Passing a digital constraint test is not the same as proving a physical print; the guide should preserve that distinction.

## Step 5 — Generate local STL and SVG files

From the repository root, examples are:

```sh
node --test
node scripts/generate.js 6 60
node scripts/generate.js 4 60
node scripts/generate.js 8 60
```

The generator writes local binary STL files and deterministic SVG templates into the project output folder. The exact filenames depend on the selected slot count. The browser studio can generate the same families of files without uploading geometry anywhere.

## Step 6 — Examine the OpenSCAD parametric reference

The OpenSCAD source exposes the same key parameters:

- slot count;
- center distance;
- pin diameter and clearance;
- locking clearance;
- wall thickness;
- axle size;
- wheel and base thickness.

The drive radius is derived, not independently entered. This prevents a user from accidentally breaking the exact tangent-entry relationship when changing center distance.

## Step 7 — Future physical-print plan, clearly labeled as a plan

If a builder chooses to fabricate the design, a cautious first-article plan would be:

1. print the driven wheel, drive disc, locking collar, drive pin, and base at modest speed;
2. use a documented calibration process appropriate to the printer and material;
3. measure the pin and slot before assembly;
4. remove only loose burrs, preserving as much clearance as possible;
5. rotate the mechanism slowly by hand before powered use;
6. record actual dimensions and any binding honestly;
7. revise clearance from measured evidence rather than assuming nominal dimensions.

None of those actions have been performed for this draft. They are presented solely as a future fabrication plan.

## Step 8 — Assembly concept for a future build

The intended tabletop layout now has an explicitly defined axial stack rather than an interpenetrating CAD arrangement. The base plate is 5 mm thick. Its two stepped bosses rise as 7 mm-radius lower spindles and finish in 2 mm-radius posts that protrude to z=25.4 mm. On the drive side, the post shoulder is at z=11 mm; on the driven side it is at z=17.4 mm.

Assembly order for a future first article is:

1. place the base flat on the table;
2. lower the drive disc over the drive post until it seats at z=11 mm, occupying z=11–15 mm;
3. lower the crescent locking collar over the same post until it seats on the disc at z=15 mm, occupying z=15–23.4 mm;
4. drop the separate flanged drive pin into the disc bore; its flange occupies z=9.2–11 mm beneath the disc and its shaft extends through the collar layer to z=23.4 mm;
5. lower the driven wheel over the driven post until it seats at z=17.4 mm, occupying z=17.4–23.4 mm.

The disc/collar and wheel/collar interfaces each keep a nominal 0.4 mm axial air gap in the rotating overlap planes. Axle and pin bores use 0.4 mm radial clearance. The pin has at least 0.35 mm radial sweep clearance in the exported binary STL, verified at 360 crank poses; the locking crescent/scallop pair meets the same 0.35 mm exported-mesh floor. Gravity retains the parts on the stepped spindles for the desktop concept; no glued or solvent-bonded rotating interface is assumed. During motion the pin engages a radial slot. During dwell the convex locking collar faces a concave scallop and constrains the driven wheel in the ideal design.

Because overlapping printed plastic, surface roughness, axle perpendicularity, and clearance all affect the real mechanism, final physical instructions should be written only after a genuine build is documented.

## Step 9 — Mathematical variations to show readers

Useful comparison figures include:

- 4, 6, and 8 slots at the same center distance;
- dwell ratio falling as slot count rises;
- peak velocity ratio falling as slot count rises;
- acceleration curves changing sign around the midpoint of engagement;
- the effect of center-distance scaling on printable envelope size.

All plotted curves should be labeled as ideal rigid-body kinematics. Real backlash, friction, compliance, and manufacturing error are not represented by the basic equations.

## Media plan without fabrication claims

Acceptable current media:

- OpenSCAD viewport captures labeled “CAD render”;
- browser canvas captures labeled “simulation frame”;
- velocity/acceleration plots labeled “ideal mathematical model”;
- SVG construction-template screenshots labeled “generated template”;
- mesh-wireframe captures labeled “generated STL topology”.

Do not use visual framing that makes a render look like a desk photograph. Do not caption a render as “the finished print,” “working prototype,” or similar. Do not imply a physical mechanism was printed, measured, timed, or operated.

## Draft conclusion

The Geneva drive is a satisfying intersection of geometry and mechanism design: one trigonometric constraint determines the center distance, while calculus reveals the smooth acceleration and the long dwell that make the mechanism useful. GenevaDriveLab turns that algebra into an explorable simulator and a constrained parametric CAD model. In its present state it is a verified mathematical and digital-fabrication design study, not a documented physical build.
