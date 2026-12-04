// GenevaDriveLab — parametric 4/6/8-slot intermittent-motion Maltese-cross mechanism
// Units: millimetres. OpenSCAD 2021.01 or newer recommended.

/* [Mechanism] */
n = 6; // [4, 6, 8]
center_distance = 60; // [34:0.1:64]
part = "assembly"; // [assembly, driven, drive, base]

/* [Print clearances] */
pin_diameter = 4.0;
pin_clearance = 0.40;       // per side; minimum recommended 0.35
locking_clearance = 0.40;   // minimum recommended 0.35
min_wall = 2.40;
axle_diameter = 4.0;
axle_clearance = 0.80;      // diametral clearance, 0.40 mm per side
slot_end_clearance = 0.50;
outer_margin = 0.0;

/* [Heights] */
wheel_thickness = 6;
drive_plate_thickness = 3;
base_thickness = 5;

$fn = 160;
eps = 0.02;

// Exact external-Geneva tangency relation. OpenSCAD trigonometry uses degrees.
drive_radius = center_distance * sin(180 / n);
pin_radius = pin_diameter / 2;
slot_width = pin_diameter + 2 * pin_clearance;
slot_half_width = slot_width / 2;
bore_radius = axle_diameter / 2 + axle_clearance / 2;
qmin = center_distance - drive_radius;
qmax = sqrt(center_distance * center_distance - drive_radius * drive_radius);
slot_inner = qmin - pin_radius - slot_end_clearance - slot_half_width;
slot_end_center = slot_inner + slot_half_width;
nominal_wheel_radius = sqrt(qmax * qmax + slot_half_width * slot_half_width);
outer_radius = nominal_wheel_radius + outer_margin;
drive_disc_radius = drive_radius + pin_radius + min_wall + outer_margin;
lock_outer_radius = drive_radius - pin_radius - locking_clearance;
lock_inner_radius = max(bore_radius + min_wall, lock_outer_radius - 5.2);
scallop_radius = lock_outer_radius + locking_clearance;
scallop_center_radius = center_distance;
scallop_depth = outer_radius - (scallop_center_radius - scallop_radius);
moon_notch_radius = outer_radius + locking_clearance;
alpha0 = 90 - 180 / n;
base_width = center_distance + outer_radius + drive_disc_radius + 14;
base_depth = 2 * max(outer_radius, drive_disc_radius) + 14;
locking_root_radius = scallop_center_radius - scallop_radius;
locking_root_wall = locking_root_radius - bore_radius;
structural_wall = min(slot_inner - bore_radius, locking_root_wall);

echo("Exact Geneva relation: C = Rdrive/sin(pi/n)", center_distance=center_distance, drive_radius=drive_radius);
echo("Constraint report", slot_width=slot_width, structural_wall=structural_wall, locking_clearance=locking_clearance, scallop_depth=scallop_depth, base_width=base_width, base_depth=base_depth);

module annulus_prism(r_outer, r_inner, height) {
  difference() {
    cylinder(r=r_outer, h=height, center=true);
    cylinder(r=r_inner, h=height + 2 * eps, center=true);
  }
}

module rounded_slot_cutter() {
  // Hull of two vertical cylinders: a capsule-ended radial slot open at the rim.
  hull() {
    translate([slot_end_center, 0, -wheel_thickness / 2 - eps]) cylinder(r=slot_half_width, h=wheel_thickness + 2 * eps, center=false);
    translate([outer_radius + slot_half_width + 1, 0, -wheel_thickness / 2 - eps]) cylinder(r=slot_half_width, h=wheel_thickness + 2 * eps, center=false);
  }
}

module scallop_cutter(index) {
  rotate([0, 0, (index + 0.5) * 360 / n])
    translate([scallop_center_radius, 0, -wheel_thickness / 2 - eps])
      cylinder(r=scallop_radius, h=wheel_thickness + 2 * eps, center=false);
}

module driven_wheel() {
  difference() {
    cylinder(r=outer_radius, h=wheel_thickness, center=true);
    cylinder(r=bore_radius, h=wheel_thickness + 2 * eps, center=true);
    for (i = [0:n - 1]) rotate([0, 0, i * 360 / n]) rounded_slot_cutter();
    for (i = [0:n - 1]) scallop_cutter(i);
  }
}

module pie_slice(angle, radius, height) {
  pts = concat([[0, 0]], [for (i = [0:40]) [radius * cos(-angle / 2 + angle * i / 40), radius * sin(-angle / 2 + angle * i / 40)]]);
  translate([0, 0, -height / 2]) linear_extrude(height=height) polygon(points=pts);
}

module horn_sweep_cutout(height) {
  // Exact conservative sweep of the circular outer-horn envelope as the driven
  // axle traverses its engagement arc in the rotating drive frame: one annular
  // sector plus the two circular end caps. OpenSCAD angles are degrees.
  cut_h = height + 2 * eps;
  sweep_inner = max(eps, center_distance - moon_notch_radius);
  sweep_outer = center_distance + moon_notch_radius;
  union() {
    intersection() {
      annulus_prism(sweep_outer, sweep_inner, cut_h);
      pie_slice(2 * alpha0, sweep_outer + 1, cut_h);
    }
    translate([center_distance * cos(alpha0), center_distance * sin(alpha0), 0])
      cylinder(r=moon_notch_radius, h=cut_h, center=true, $fn=96);
    translate([center_distance * cos(alpha0), -center_distance * sin(alpha0), 0])
      cylinder(r=moon_notch_radius, h=cut_h, center=true, $fn=96);
  }
}

module locking_crescent(height) {
  difference() {
    annulus_prism(lock_outer_radius, lock_inner_radius, height);
    horn_sweep_cutout(height);
  }
}

module drive_wheel() {
  plate_top = drive_plate_thickness / 2;
  feature_z = plate_top + wheel_thickness / 2 - 0.25;
  union() {
    difference() {
      cylinder(r=drive_disc_radius, h=drive_plate_thickness, center=true);
      cylinder(r=bore_radius, h=drive_plate_thickness + 2 * eps, center=true);
    }
    translate([drive_radius, 0, feature_z]) cylinder(r=pin_radius, h=wheel_thickness, center=true);
    translate([0, 0, feature_z]) locking_crescent(wheel_thickness);
    // The plate is driven by a separate square torque shaft, not a solid
    // coaxial plug.  The 6.0 mm square hole leaves 0.4 mm per side around
    // the 5.2 mm shaft in the manufactured assembly.
    translate([0, 0, feature_z]) cube([6.0, 6.0, wheel_thickness + 1.0], center=true);
  }
}

module base_plate() {
  driven_bottom = 19.4;
  driven_top = driven_bottom + wheel_thickness;
  union() {
    translate([0, 0, base_thickness / 2]) cube([base_width, base_depth, base_thickness], center=true);
    translate([-center_distance / 2, 0, driven_bottom / 2]) cylinder(r=6, h=driven_bottom, center=true);
    translate([-center_distance / 2, 0, (driven_top + 2) / 2]) cylinder(r=axle_diameter / 2, h=driven_top + 2, center=true);
    translate([center_distance / 2, 0, base_thickness + 4])
      difference() {
        cylinder(r=7, h=8, center=true);
        cylinder(r=4.4, h=8.2, center=true);
      }
  }
}

module crank_shaft() {
  union() {
    cylinder(r=4, h=8, center=false);
    translate([0, 0, 8]) cylinder(r=6, h=3, center=false);
    translate([0, 0, 17]) cube([5.2, 5.2, 12], center=true);
    translate([0, 0, 28.5]) cylinder(r=7, h=11, center=true);
  }
}

module assembly() {
  color("#555555") base_plate();
  translate([-center_distance / 2, 0, 19.4 + wheel_thickness / 2]) color("#e9c46a") driven_wheel();
  translate([center_distance / 2, 0, 16 + drive_plate_thickness / 2]) color("#90be6d") drive_wheel();
  translate([center_distance / 2, 0, base_thickness]) color("#f4a261") crank_shaft();
}

if (part == "driven") driven_wheel();
else if (part == "drive") drive_wheel();
else if (part == "base") base_plate();
else assembly();
