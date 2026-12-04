(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./mesh'));
  else root.BinarySTL = factory(root.MeshTools);
})(typeof self !== 'undefined' ? self : globalThis, function (meshTools) {
  'use strict';

  function writeAsciiHeader(view, text) {
    for (let i = 0; i < 80; i += 1) view.setUint8(i, 32);
    const clean = String(text || 'genevadrive-math-lab').replace(/[^\x20-\x7e]/g, ' ').slice(0, 79);
    for (let i = 0; i < clean.length; i += 1) view.setUint8(i, clean.charCodeAt(i));
  }

  function vertex(mesh, index) {
    const o = index * 3;
    return [mesh.positions[o], mesh.positions[o + 1], mesh.positions[o + 2]];
  }

  function normalFor(a, b, c) {
    const n = meshTools.cross(meshTools.sub(b, a), meshTools.sub(c, a));
    const len = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
    if (!(len > 0)) return [0, 0, 0];
    return [n[0] / len, n[1] / len, n[2] / len];
  }

  function encodeBinarySTL(mesh, solidName) {
    const triangles = Math.floor(mesh.faces.length / 3);
    const byteLength = 84 + triangles * 50;
    const buffer = new ArrayBuffer(byteLength);
    const view = new DataView(buffer);
    writeAsciiHeader(view, solidName || mesh.kind || 'genevadrive-math-lab');
    view.setUint32(80, triangles, true);
    let offset = 84;
    for (let f = 0; f < triangles; f += 1) {
      const a = vertex(mesh, mesh.faces[f * 3]);
      const b = vertex(mesh, mesh.faces[f * 3 + 1]);
      const c = vertex(mesh, mesh.faces[f * 3 + 2]);
      const n = normalFor(a, b, c);
      for (const v of [n, a, b, c]) {
        view.setFloat32(offset, v[0], true); offset += 4;
        view.setFloat32(offset, v[1], true); offset += 4;
        view.setFloat32(offset, v[2], true); offset += 4;
      }
      view.setUint16(offset, 0, true);
      offset += 2;
    }
    return buffer;
  }

  function inspectBinarySTL(buffer) {
    const view = new DataView(buffer);
    if (buffer.byteLength < 84) return { pass: false, errors: ['file shorter than binary STL header'] };
    const triangles = view.getUint32(80, true);
    const expected = 84 + triangles * 50;
    const errors = [];
    if (buffer.byteLength !== expected) errors.push('byte length ' + buffer.byteLength + ' does not match triangle count length ' + expected);
    for (let i = 0; i < triangles; i += 1) {
      const base = 84 + i * 50;
      for (let j = 0; j < 12; j += 1) {
        if (!Number.isFinite(view.getFloat32(base + j * 4, true))) {
          errors.push('non-finite float in triangle ' + i);
          break;
        }
      }
      if (view.getUint16(base + 48, true) !== 0) errors.push('nonzero attribute byte count in triangle ' + i);
      if (errors.length > 8) break;
    }
    return { pass: errors.length === 0, errors, triangles, byteLength: buffer.byteLength };
  }

  function stlByteLength(mesh) {
    return 84 + Math.floor(mesh.faces.length / 3) * 50;
  }

  return { encodeBinarySTL, inspectBinarySTL, stlByteLength };
});
