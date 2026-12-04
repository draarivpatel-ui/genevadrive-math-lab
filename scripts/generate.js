#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const geometry = require('../src/geometry');
const meshTools = require('../src/mesh');
const stl = require('../src/stl');
const svg = require('../src/svg');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'dist');
fs.mkdirSync(outDir, { recursive: true });

const options = {
  n: Number(process.argv[2] || 6),
  centerDistance: Number(process.argv[3] || 48)
};

const meshes = geometry.buildAllMeshes(options);
for (const [name, mesh] of Object.entries(meshes)) {
  const validation = meshTools.validateMesh(mesh);
  if (!validation.pass) throw new Error(name + ' mesh validation failed: ' + validation.errors.join('; '));
  const buffer = stl.encodeBinarySTL(mesh, 'genevadrive-' + name + '-n' + options.n);
  const file = path.join(outDir, 'geneva-' + name.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase() + '-n' + options.n + '.stl');
  fs.writeFileSync(file, Buffer.from(buffer));
  console.log(file + '  triangles=' + mesh.triangleCount + ' bytes=' + buffer.byteLength);
}

for (const [name, text] of Object.entries({
  'geneva-driven-template.svg': svg.drivenWheelSvg(options),
  'geneva-drive-template.svg': svg.driveWheelSvg(options),
  'geneva-assembly-template.svg': svg.assemblySvg(options)
})) {
  const file = path.join(outDir, name);
  fs.writeFileSync(file, text, 'utf8');
  console.log(file);
}
