(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const slotsEl = $('slots');
  const centerEl = $('centerDistance');
  const speedEl = $('speed');
  const mechanismCanvas = $('mechanism');
  const plotsCanvas = $('plots');
  const statusEl = $('status');

  let alpha = 0;
  let running = true;
  let lastTime = performance.now();
  let model = null;

  function currentInput() {
    return {
      n: Number(slotsEl.value),
      centerDistance: Number(centerEl.value)
    };
  }

  function meshInput() {
    const input = currentInput();
    input.angularResolution = 720;
    input.radialResolution = 96;
    return input;
  }

  function rebuild() {
    const input = currentInput();
    const kin = GenevaKinematics.makeKinematics(input);
    const geom = GenevaGeometry.deriveGeometry(input);
    const ext = kin.extrema();
    model = { input, kin, geom, ext };
    $('centerOut').textContent = input.centerDistance.toFixed(1) + ' mm';
    $('speedOut').textContent = Number(speedEl.value).toFixed(2) + ' rev/s';
    $('driveRadius').textContent = kin.driveRadius.toFixed(3) + ' mm';
    $('dwell').textContent = kin.dwellRatio.toFixed(5) + ' (' + (kin.dwellRatio * 100).toFixed(1) + '%)';
    $('peakVelocity').textContent = ext.velocity.maximum.toFixed(4);
    $('peakAcceleration').textContent = ext.acceleration.magnitude.toFixed(4) + ' at α=' + ext.acceleration.alpha.toFixed(3);
    $('peakJerk').textContent = ext.jerk.magnitude.toFixed(4);
    $('baseEnvelope').textContent = geom.baseWidth.toFixed(1) + ' × ' + geom.baseDepth.toFixed(1) + ' mm';
    statusEl.textContent = 'Exact relation enforced: C = Rdrive / sin(π/n).';
  }

  function mmToCanvasSetup(ctx, geom) {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    const scale = Math.min((w - 50) / geom.baseWidth, (h - 70) / geom.baseDepth);
    return {
      scale,
      x: (x) => w / 2 + x * scale,
      y: (y) => h / 2 - y * scale
    };
  }

  function circle(ctx, p, x, y, r, fill, stroke, width) {
    ctx.beginPath();
    ctx.arc(p.x(x), p.y(y), r * p.scale, 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width || 1.5;
      ctx.stroke();
    }
  }

  function drawDriven(ctx, p, geom, x0, y0, angle) {
    ctx.save();
    ctx.translate(p.x(x0), p.y(y0));
    ctx.rotate(-angle);
    ctx.beginPath();
    ctx.arc(0, 0, geom.outerRadius * p.scale, 0, Math.PI * 2);
    ctx.fillStyle = '#e9c46a';
    ctx.fill();
    ctx.strokeStyle = '#5f4b08';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.lineCap = 'round';
    ctx.strokeStyle = '#fbfaf7';
    ctx.lineWidth = Math.max(2, geom.slotWidth * p.scale);
    for (let k = 0; k < geom.n; k += 1) {
      ctx.save();
      ctx.rotate(-k * Math.PI * 2 / geom.n);
      ctx.beginPath();
      ctx.moveTo(geom.slotEndCenter * p.scale, 0);
      ctx.lineTo((geom.outerRadius + 1) * p.scale, 0);
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = '#8a6308';
    ctx.lineWidth = 1.2;
    for (let k = 0; k < geom.n; k += 1) {
      const a = (k + 0.5) * Math.PI * 2 / geom.n;
      const rr = geom.outerRadius - geom.scallopDepth * 0.5;
      ctx.beginPath();
      ctx.arc(0, 0, rr * p.scale, -a - Math.PI / geom.n * 0.32, -a + Math.PI / geom.n * 0.32);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(0, 0, geom.boreRadius * p.scale, 0, Math.PI * 2);
    ctx.fillStyle = '#fbfaf7';
    ctx.fill();
    ctx.strokeStyle = '#333';
    ctx.stroke();
    ctx.restore();
  }

  function drawDrive(ctx, p, geom, x0, y0, alphaValue) {
    const pinAngle = Math.PI - alphaValue;
    ctx.save();
    ctx.translate(p.x(x0), p.y(y0));
    ctx.beginPath();
    ctx.arc(0, 0, geom.driveDiscRadius * p.scale, 0, Math.PI * 2);
    ctx.fillStyle = '#90be6d';
    ctx.fill();
    ctx.strokeStyle = '#2d5a27';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = '#577590';
    ctx.lineWidth = Math.max(3, (geom.lockOuterRadius - geom.lockInnerRadius) * p.scale);
    const gap = geom.lockGapHalfAngle;
    ctx.beginPath();
    ctx.arc(0, 0, (geom.lockOuterRadius + geom.lockInnerRadius) * 0.5 * p.scale, -pinAngle + gap, -pinAngle - gap + Math.PI * 2);
    ctx.stroke();

    const px = geom.driveRadius * Math.cos(pinAngle);
    const py = geom.driveRadius * Math.sin(pinAngle);
    ctx.beginPath();
    ctx.arc(px * p.scale, -py * p.scale, geom.pinRadius * p.scale, 0, Math.PI * 2);
    ctx.fillStyle = '#d62828';
    ctx.fill();
    ctx.strokeStyle = '#671111';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, geom.boreRadius * p.scale, 0, Math.PI * 2);
    ctx.fillStyle = '#fbfaf7';
    ctx.fill();
    ctx.strokeStyle = '#333';
    ctx.stroke();
    ctx.restore();
  }

  function drawMechanism() {
    if (!model) return;
    const ctx = mechanismCanvas.getContext('2d');
    const geom = model.geom;
    const kin = model.kin;
    const p = mmToCanvasSetup(ctx, geom);
    ctx.clearRect(0, 0, mechanismCanvas.width, mechanismCanvas.height);

    ctx.fillStyle = '#fbfaf7';
    ctx.fillRect(0, 0, mechanismCanvas.width, mechanismCanvas.height);
    ctx.strokeStyle = '#8d99ae';
    ctx.lineWidth = 2;
    ctx.strokeRect(p.x(-geom.baseWidth / 2), p.y(geom.baseDepth / 2), geom.baseWidth * p.scale, geom.baseDepth * p.scale);

    const xDriven = -geom.centerDistance / 2;
    const xDrive = geom.centerDistance / 2;
    circle(ctx, p, xDriven, 0, geom.cfg.axleDiameter / 2, '#6c757d', '#222', 1);
    circle(ctx, p, xDrive, 0, geom.cfg.axleDiameter / 2, '#6c757d', '#222', 1);

    const out = kin.outputAngle(alpha);
    drawDriven(ctx, p, geom, xDriven, 0, out);
    drawDrive(ctx, p, geom, xDrive, 0, alpha);

    ctx.strokeStyle = '#006d77';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(p.x(xDriven), p.y(0));
    ctx.lineTo(p.x(xDrive), p.y(0));
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#17202a';
    ctx.font = '15px monospace';
    ctx.fillText('crank α = ' + alpha.toFixed(3) + ' rad', 18, 26);
    ctx.fillText('driven β = ' + out.toFixed(3) + ' rad', 18, 47);
    ctx.fillText('C = ' + geom.centerDistance.toFixed(3) + ' mm exactly', 18, 68);
  }

  function plotCurve(ctx, rows, key, box, color, maxAbs, currentAlpha) {
    const x0 = box.x;
    const y0 = box.y;
    const w = box.w;
    const h = box.h;
    ctx.strokeStyle = '#cbd5dc';
    ctx.lineWidth = 1;
    ctx.strokeRect(x0, y0, w, h);
    ctx.beginPath();
    ctx.moveTo(x0, y0 + h / 2);
    ctx.lineTo(x0 + w, y0 + h / 2);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < rows.length; i += 1) {
      const x = x0 + w * (rows[i].alpha / (Math.PI * 2));
      const y = y0 + h / 2 - (rows[i][key] / maxAbs) * h * 0.45;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    const wrapped = ((currentAlpha % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const mx = x0 + w * wrapped / (Math.PI * 2);
    ctx.strokeStyle = '#d62828';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mx, y0);
    ctx.lineTo(mx, y0 + h);
    ctx.stroke();
  }

  function drawPlots() {
    if (!model) return;
    const ctx = plotsCanvas.getContext('2d');
    const rows = model.kin.sample(720);
    const ext = model.ext;
    ctx.clearRect(0, 0, plotsCanvas.width, plotsCanvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, plotsCanvas.width, plotsCanvas.height);
    const left = { x: 58, y: 35, w: plotsCanvas.width - 88, h: 125 };
    const right = { x: 58, y: 215, w: plotsCanvas.width - 88, h: 125 };
    plotCurve(ctx, rows, 'velocity', left, '#006d77', Math.max(0.01, ext.velocity.maximum * 1.08), alpha);
    plotCurve(ctx, rows, 'acceleration', right, '#b45309', Math.max(0.01, ext.acceleration.magnitude * 1.15), alpha);
    ctx.fillStyle = '#17202a';
    ctx.font = '14px monospace';
    ctx.fillText('ω₂/ω₁', 12, 45);
    ctx.fillText('α-acc ratio', 12, 225);
    ctx.fillText('crank angle α: 0 … 2π', plotsCanvas.width - 220, plotsCanvas.height - 18);
  }

  function frame(now) {
    const dt = Math.min(0.08, (now - lastTime) / 1000);
    lastTime = now;
    if (running) alpha += Number(speedEl.value) * Math.PI * 2 * dt;
    drawMechanism();
    drawPlots();
    requestAnimationFrame(frame);
  }

  function download(filename, content, type) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: type || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportMesh(which) {
    try {
      statusEl.textContent = 'Generating watertight binary STL locally…';
      const input = meshInput();
      const meshes = GenevaGeometry.buildAllMeshes(input);
      const mesh = meshes[which];
      const validation = MeshTools.validateMesh(mesh);
      if (!validation.pass) throw new Error(validation.errors.join('; '));
      const buffer = BinarySTL.encodeBinarySTL(mesh, 'genevadrive-' + which + '-n' + model.geom.n);
      download('geneva-' + which + '-n' + model.geom.n + '-c' + model.geom.centerDistance.toFixed(1) + '.stl', buffer, 'model/stl');
      statusEl.textContent = which + ' STL exported: ' + mesh.triangleCount + ' triangles, manifold checks passed.';
    } catch (err) {
      statusEl.textContent = 'STL export failed: ' + err.message;
    }
  }

  function exportSvg(which) {
    const input = currentInput();
    let svg;
    let name;
    if (which === 'drive') {
      svg = GenevaSVG.driveWheelSvg(input);
      name = 'geneva-drive-template';
    } else if (which === 'driven') {
      svg = GenevaSVG.drivenWheelSvg(input);
      name = 'geneva-driven-template';
    } else {
      svg = GenevaSVG.assemblySvg(input);
      name = 'geneva-assembly-template';
    }
    download(name + '-n' + model.geom.n + '.svg', svg, 'image/svg+xml');
    statusEl.textContent = 'Deterministic SVG template exported locally.';
  }

  slotsEl.addEventListener('change', rebuild);
  centerEl.addEventListener('input', rebuild);
  speedEl.addEventListener('input', rebuild);
  $('play').addEventListener('click', () => {
    running = !running;
    $('play').textContent = running ? 'Pause' : 'Play';
  });
  $('reset').addEventListener('click', () => { alpha = 0; });
  $('exportDrive').addEventListener('click', () => exportMesh('driveDisc'));
  $('exportDriven').addEventListener('click', () => exportMesh('drivenWheel'));
  $('exportBase').addEventListener('click', () => exportMesh('base'));
  $('exportCollar').addEventListener('click', () => exportMesh('lockingCollar'));
  $('exportPin').addEventListener('click', () => exportMesh('drivePin'));
  $('exportDriveSvg').addEventListener('click', () => exportSvg('drive'));
  $('exportDrivenSvg').addEventListener('click', () => exportSvg('driven'));
  $('exportAssemblySvg').addEventListener('click', () => exportSvg('assembly'));

  rebuild();
  requestAnimationFrame(frame);
})();
