#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const geometry = require('../src/geometry');
const meshTools = require('../src/mesh');
const stl = require('../src/stl');
const svg = require('../src/svg');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'dist');
fs.mkdirSync(outDir, { recursive: true });

const options = {
  n: Number(process.argv[2] || 6),
  centerDistance: Number(process.argv[3] || 60)
};

const meshes = geometry.buildAllMeshes(options);

function canonical(value) {
  if (typeof value === 'number') {
    const rounded = Number(value.toFixed(9));
    return Object.is(rounded, -0) ? 0 : rounded;
  }
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
    return out;
  }
  return value;
}

function partFileName(name) {
  return 'geneva-' + name.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase() + '-n' + options.n + '.stl';
}

const partEntries = {};
for (const [name, mesh] of Object.entries(meshes)) {
  const validation = meshTools.validateMesh(mesh);
  if (!validation.pass) throw new Error(name + ' mesh validation failed: ' + validation.errors.join('; '));
  if (validation.stats.connectedComponents !== 1) throw new Error(name + ' must be one connected printable shell');
  const buffer = stl.encodeBinarySTL(mesh, 'genevadrive-' + name + '-n' + options.n);
  const file = path.join(outDir, partFileName(name));
  fs.writeFileSync(file, Buffer.from(buffer));
  partEntries[name] = {
    file: 'dist/' + partFileName(name),
    triangles: mesh.triangleCount,
    bytes: buffer.byteLength,
    sha256: crypto.createHash('sha256').update(Buffer.from(buffer)).digest('hex'),
    connectedShells: validation.stats.connectedComponents,
    signedVolumeMm3: validation.stats.volume
  };
  console.log(file + '  triangles=' + mesh.triangleCount + ' bytes=' + buffer.byteLength);
}

const dimensions = canonical({
  schema: 'genevadrivelab.dimensions.v2',
  units: 'mm',
  canonicalFloatPrecision: '9 decimal places',
  generator: 'scripts/generate.js',
  parameters: { n: options.n, centerDistance: options.centerDistance },
  geometry: geometry.deriveGeometry(options),
  assembly: geometry.assemblyLayout(options),
  printPlate: geometry.printPlateLayout(options),
  parts: partEntries,
  honesty: { physicalPrintClaim: false, physicalMeasurementClaim: false, contestSubmissionClaim: false }
});
fs.writeFileSync(path.join(root, 'dimensions.json'), JSON.stringify(dimensions, null, 2) + '\n');

for (const [name, text] of Object.entries({
  'geneva-driven-template.svg': svg.drivenWheelSvg(options),
  'geneva-drive-template.svg': svg.driveWheelSvg(options),
  'geneva-assembly-template.svg': svg.assemblySvg(options)
})) {
  const file = path.join(outDir, name);
  fs.writeFileSync(file, text, 'utf8');
  console.log(file);
}
