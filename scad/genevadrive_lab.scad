// GenevaDriveLab — parametric 4/6/8-slot intermittent-motion Maltese-cross mechanism
// Units: millimetres. OpenSCAD 2021.01 or newer recommended.

/* [Mechanism] */
n = 6; // [4, 6, 8]
center_distance = 48; // [34:0.1:64]
part = "assembly"; // [assembly, driven, drive, base]

/* [Print clearances] */
pin_diameter = 4.0;
pin_clearance = 0.40;       // per side; minimum recommended 0.35
locking_clearance = 0.40;   // minimum recommended 0.35
min_wall = 2.40;
axle_diameter = 4.0;
axle_clearance = 0.40;      // diametral clearance
slot_end_clearance = 0.50;
outer_margin = 0.50;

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
outer_radius = qmax + pin_radius + min_wall + outer_margin;
drive_disc_radius = drive_radius + pin_radius + min_wall + outer_margin;
lock_outer_radius = drive_disc_radius - 2.0;
lock_inner_radius = max(bore_radius + min_wall, lock_outer_radius - 5.2);
scallop_radius = lock_outer_radius + locking_clearance;
scallop_depth = min(3.0, max(2.2, outer_radius * 0.05));
scallop_center_radius = outer_radius - scallop_depth + scallop_radius;
alpha0 = 90 - 180 / n;
lock_gap_half_angle = alpha0 + 8;
base_width = center_distance + outer_radius + drive_disc_radius + 14;
base_depth = 2 * max(outer_radius, drive_disc_radius) + 14;

echo("Exact Geneva relation: C = Rdrive/sin(pi/n)", center_distance=center_distance, drive_radius=drive_radius);
echo("Constraint report", slot_width=slot_width, hub_wall=slot_inner-bore_radius, outer_wall=outer_radius-(qmax+pin_radius), base_width=base_width, base_depth=base_depth);

module pie_slice(angle, radius, height) {
  pts = concat([[0, 0]], [for (i = [0:32]) [radius * cos(-angle / 2 + angle * i / 32), radius * sin(-angle / 2 + angle * i / 32)]]);
  linear_extrude(height=height) polygon(points=pts);
}

module annulus_prism(r_outer, r_inner, height) {
  difference() {
    cylinder(r=r_outer, h=height, center=true);
    cylinder(r=r_inner, h=height + 2 * eps, center=true);
  }
}

module rounded_slot_cutter() {
  // Hull of two vertical cylinders: a capsule-ended radial slot open at the rim.
  hull() {
    translate([slot_end_center, 0, -eps]) cylinder(r=slot_half_width, h=wheel_thickness + 2 * eps, center=false);
    translate([outer_radius + slot_half_width + 1, 0, -eps]) cylinder(r=slot_half_width, h=wheel_thickness + 2 * eps, center=false);
  }
}

module scallop_cutter(index) {
  rotate([0, 0, (index + 0.5) * 360 / n])
    translate([scallop_center_radius, 0, -eps])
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

module locking_crescent(height) {
  difference() {
    annulus_prism(lock_outer_radius, lock_inner_radius, height);
    translate([0, 0, -height / 2 - eps])
      pie_slice(2 * lock_gap_half_angle, lock_outer_radius + 2, height + 2 * eps);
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
    shaft_h = wheel_thickness + 7;
    translate([0, 0, plate_top + shaft_h / 2 - 0.3]) cylinder(r=max(4.5, axle_diameter / 2 + 2.2), h=shaft_h, center=true);
    arm_len = max(20, drive_radius * 0.9);
    translate([-arm_len / 2 + 4, 0, plate_top + shaft_h - 0.2]) cube([arm_len, 8, 3], center=true);
    translate([-arm_len + 6, 0, plate_top + shaft_h + 4.8]) cylinder(r=4, h=10, center=true);
  }
}

module base_plate() {
  post_h = base_thickness + drive_plate_thickness + wheel_thickness + 9;
  union() {
    translate([0, 0, base_thickness / 2]) cube([base_width, base_depth, base_thickness], center=true);
    translate([-center_distance / 2, 0, post_h / 2]) cylinder(r=axle_diameter / 2, h=post_h, center=true);
    translate([center_distance / 2, 0, post_h / 2]) cylinder(r=axle_diameter / 2, h=post_h, center=true);
  }
}

module assembly() {
  color("#555555") base_plate();
  translate([-center_distance / 2, 0, base_thickness + drive_plate_thickness + wheel_thickness / 2]) color("#e9c46a") driven_wheel();
  translate([center_distance / 2, 0, base_thickness + drive_plate_thickness / 2]) color("#90be6d") drive_wheel();
}

if (part == "driven") driven_wheel();
else if (part == "drive") drive_wheel();
else if (part == "base") base_plate();
else assembly();
