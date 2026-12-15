(function (global) {
  'use strict';

  var NS = global.SnowedIn = global.SnowedIn || {};

  function lerp(a, b, t) { return a + (b - a) * t; }

  function lerpColor(c1, c2, t) {
    t = Math.max(0, Math.min(1, t));
    var r = Math.round(lerp(c1[0], c2[0], t));
    var g = Math.round(lerp(c1[1], c2[1], t));
    var b = Math.round(lerp(c1[2], c2[2], t));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
  }

  function drawStarShape(ctx, cx, cy, outerR, innerR, points) {
    ctx.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var r = i % 2 === 0 ? outerR : innerR;
      var a = (i * Math.PI) / points - Math.PI / 2;
      var x = cx + Math.cos(a) * r;
      var y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawHeartShape(ctx, cx, cy, size) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + size * 0.45);
    ctx.bezierCurveTo(cx - size * 1.15, cy - size * 0.2, cx - size * 0.65, cy - size * 1.05, cx, cy - size * 0.35);
    ctx.bezierCurveTo(cx + size * 0.65, cy - size * 1.05, cx + size * 1.15, cy - size * 0.2, cx, cy + size * 0.45);
    ctx.closePath();
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }
  }

  function createRenderer(canvas) {
    var ctx = canvas.getContext('2d');
    var W = NS.WORLD.W;
    var H = NS.WORLD.H;
    var START = NS.WORLD.START;
    var SHELTER = NS.WORLD.SHELTER;

    var view = {
      width: W,
      height: H,
      dpr: 1,
      scale: 1,
      offsetX: 0,
      offsetY: 0
    };

    // Deterministic winter forest scenery: clearing pines + lush outer perimeter forest
    var rng = makeRng(20261215);
    var clearingTrees = [];
    var borderTrees = [];

    function farEnough(x, y, pts, minDist) {
      for (var i = 0; i < pts.length; i++) {
        var dx = pts[i].x - x;
        var dy = pts[i].y - y;
        if (dx * dx + dy * dy < minDist * minDist) return false;
      }
      return true;
    }

    // Keep start clearing, cabin yard, and main tutorial corridor clear of trees
    var keepClear = [
      { x: START.x, y: START.y, r: 100 },
      { x: SHELTER.x, y: SHELTER.y, r: 112 },
      { x: 280, y: 400, r: 78 },
      { x: 480, y: 285, r: 85 },
      { x: 680, y: 190, r: 82 }
    ];

    function inKeepClear(x, y) {
      for (var i = 0; i < keepClear.length; i++) {
        var dx = keepClear[i].x - x;
        var dy = keepClear[i].y - y;
        if (dx * dx + dy * dy < keepClear[i].r * keepClear[i].r) return true;
      }
      return false;
    }

    for (var attempt = 0; attempt < 260 && clearingTrees.length < 34; attempt++) {
      var tx = 28 + rng() * (W - 56);
      var ty = 46 + rng() * (H - 72);
      if (inKeepClear(tx, ty)) continue;
      if (!farEnough(tx, ty, clearingTrees, 68)) continue;
      clearingTrees.push({
        x: tx,
        y: ty,
        s: 0.72 + rng() * 0.56,
        tone: rng(),
        phase: rng() * 6.28
      });
    }
    clearingTrees.sort(function (a, b) { return a.y - b.y; });

    // Outer forest frame extending cleanly outside [0..W, 0..H] for ultrawide / tall viewports
    for (var bi = 0; bi < 88; bi++) {
      var side = bi % 4;
      var bx, by;
      if (side === 0) { // left
        bx = -340 + rng() * 320;
        by = -180 + rng() * (H + 360);
      } else if (side === 1) { // right
        bx = W + 20 + rng() * 320;
        by = -180 + rng() * (H + 360);
      } else if (side === 2) { // top
        bx = -260 + rng() * (W + 520);
        by = -220 + rng() * 205;
      } else { // bottom
        bx = -260 + rng() * (W + 520);
        by = H + 28 + rng() * 210;
      }
      borderTrees.push({
        x: bx,
        y: by,
        s: 0.85 + rng() * 0.72,
        tone: rng(),
        phase: rng() * 6.28
      });
    }
    borderTrees.sort(function (a, b) { return a.y - b.y; });

    // Starfield in normalized viewport space
    var stars = [];
    for (var si = 0; si < 72; si++) {
      stars.push({
        u: rng(),
        v: rng() * 0.44,
        r: 0.7 + rng() * 1.4,
        p: rng() * 6.28,
        sp: 0.018 + rng() * 0.032
      });
    }

    // Parallax snowfall in normalized viewport space
    var flakes = [];
    for (var fi = 0; fi < 240; fi++) {
      var layer = fi < 95 ? 0 : fi < 185 ? 1 : 2;
      flakes.push({
        u: rng(),
        v: rng(),
        layer: layer,
        r: layer === 0 ? 0.9 + rng() * 0.9 : layer === 1 ? 1.4 + rng() * 1.3 : 2.1 + rng() * 1.5,
        vy: layer === 0 ? 0.0007 + rng() * 0.0005 : layer === 1 ? 0.0012 + rng() * 0.0008 : 0.0019 + rng() * 0.0011,
        p: rng() * 6.28
      });
    }

    // Soft glowing snowdrifts inside the clearing
    var drifts = [];
    for (var di = 0; di < 14; di++) {
      drifts.push({
        x: 60 + rng() * (W - 120),
        y: 80 + rng() * (H - 130),
        rx: 52 + rng() * 88,
        ry: 14 + rng() * 22
      });
    }

    // Ambient warm fireflies/snow-sparks
    var motes = [];
    for (var mi = 0; mi < 26; mi++) {
      motes.push({
        x: rng() * W,
        y: rng() * H,
        p: rng() * 6.28,
        s: 0.25 + rng() * 0.55
      });
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      var vw = Math.max(320, Math.round(rect.width || global.innerWidth || W));
      var vh = Math.max(240, Math.round(rect.height || global.innerHeight || H));
      var dpr = Math.min(2, global.devicePixelRatio || 1);

      if (canvas.width !== Math.round(vw * dpr) || canvas.height !== Math.round(vh * dpr)) {
        canvas.width = Math.round(vw * dpr);
        canvas.height = Math.round(vh * dpr);
      }

      var padTop = vh < 520 ? 44 : 58;
      var padBottom = vh < 520 ? 48 : 66;
      var padSide = vw < 520 ? 8 : 20;
      var availW = Math.max(200, vw - padSide * 2);
      var availH = Math.max(160, vh - padTop - padBottom);
      var scale = Math.min(availW / W, availH / H);

      view.width = vw;
      view.height = vh;
      view.dpr = dpr;
      view.scale = scale;
      view.offsetX = (vw - W * scale) * 0.5;
      view.offsetY = padTop + (availH - H * scale) * 0.5;
    }

    function screenToWorld(clientX, clientY) {
      var rect = canvas.getBoundingClientRect();
      var sx = clientX - rect.left;
      var sy = clientY - rect.top;
      return {
        x: Math.max(0, Math.min(W, (sx - view.offsetX) / view.scale)),
        y: Math.max(0, Math.min(H, (sy - view.offsetY) / view.scale))
      };
    }

    function drawPineTree(x, y, s, tone, phase, storm, tick, reducedMotion) {
      var sway = reducedMotion ? 0 : Math.sin(tick * 0.025 + phase) * (0.9 + storm * 3.2);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);

      // Soft snow ground shadow
      ctx.fillStyle = 'rgba(4, 12, 18, 0.34)';
      ctx.beginPath();
      ctx.ellipse(3, 3, 21, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Trunk
      ctx.fillStyle = '#2d1e17';
      ctx.fillRect(-3.2, -13, 6.4, 15);
      ctx.fillStyle = 'rgba(130, 98, 76, 0.25)';
      ctx.fillRect(-3.2, -13, 2, 15);

      var darkLeaf = tone < 0.5 ? '#0e282b' : '#123133';
      var litLeaf = tone < 0.5 ? '#193d41' : '#1f494a';

      // Bottom tier
      ctx.fillStyle = darkLeaf;
      ctx.beginPath();
      ctx.moveTo(sway * 0.25, -26);
      ctx.lineTo(22, 1);
      ctx.quadraticCurveTo(0, 5, -22, 1);
      ctx.closePath();
      ctx.fill();

      // Left moonlit bough highlight
      ctx.fillStyle = litLeaf;
      ctx.beginPath();
      ctx.moveTo(sway * 0.25, -26);
      ctx.lineTo(2, 2);
      ctx.lineTo(-22, 1);
      ctx.closePath();
      ctx.fill();

      // Middle tier
      ctx.fillStyle = darkLeaf;
      ctx.beginPath();
      ctx.moveTo(sway * 0.6, -42);
      ctx.lineTo(18, -14);
      ctx.quadraticCurveTo(0, -10, -18, -14);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = litLeaf;
      ctx.beginPath();
      ctx.moveTo(sway * 0.6, -42);
      ctx.lineTo(1, -13);
      ctx.lineTo(-18, -14);
      ctx.closePath();
      ctx.fill();

      // Top tier
      ctx.fillStyle = darkLeaf;
      ctx.beginPath();
      ctx.moveTo(sway, -57);
      ctx.lineTo(12.5, -31);
      ctx.quadraticCurveTo(0, -28, -12.5, -31);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = litLeaf;
      ctx.beginPath();
      ctx.moveTo(sway, -57);
      ctx.lineTo(0, -30);
      ctx.lineTo(-12.5, -31);
      ctx.closePath();
      ctx.fill();

      // Sculpted snow caps on each bough tier
      ctx.fillStyle = 'rgba(225, 240, 250, 0.88)';
      ctx.beginPath();
      ctx.moveTo(sway, -57);
      ctx.lineTo(sway * 0.6 + 7.5, -42);
      ctx.quadraticCurveTo(sway * 0.5, -45, sway * 0.6 - 7.5, -42);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(210, 232, 245, 0.78)';
      ctx.beginPath();
      ctx.moveTo(sway * 0.6 - 11, -26);
      ctx.quadraticCurveTo(-5, -22, 0, -25);
      ctx.quadraticCurveTo(6, -22, sway * 0.6 + 11, -26);
      ctx.lineTo(sway * 0.6 + 14.5, -18.5);
      ctx.quadraticCurveTo(5, -20.5, 0, -17.5);
      ctx.quadraticCurveTo(-6, -20.5, sway * 0.6 - 14.5, -18.5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(200, 224, 240, 0.72)';
      ctx.beginPath();
      ctx.moveTo(-15, -7);
      ctx.quadraticCurveTo(-6, -3, 0, -6);
      ctx.quadraticCurveTo(7, -3, 15, -7);
      ctx.lineTo(18.5, -1.5);
      ctx.quadraticCurveTo(6, -3.5, 0, -0.5);
      ctx.quadraticCurveTo(-7, -3.5, -18.5, -1.5);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    function drawShelter(g) {
      var x = SHELTER.x;
      var y = SHELTER.y;
      var tick = g.tick;
      var active = g.shelterActive;
      var finished = g.state === 'finished';

      ctx.save();

      // Snow glow halo around cabin
      var pulse = 1 + Math.sin(tick * 0.06) * 0.05;
      var haloR = finished ? 150 : active ? 105 * pulse : 66;
      var halo = ctx.createRadialGradient(x, y + 12, 8, x, y + 12, haloR);
      halo.addColorStop(0, finished ? 'rgba(255, 210, 110, 0.65)' : active ? 'rgba(255, 206, 98, 0.52)' : 'rgba(255, 196, 92, 0.24)');
      halo.addColorStop(0.55, active || finished ? 'rgba(255, 180, 74, 0.16)' : 'rgba(255, 180, 74, 0.05)');
      halo.addColorStop(1, 'rgba(255, 180, 74, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(x, y + 12, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Active invitation ring
      if (active && !finished) {
        ctx.strokeStyle = 'rgba(255, 217, 112, ' + (0.48 + 0.3 * Math.sin(tick * 0.08)).toFixed(2) + ')';
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(x, y + 10, 48 + Math.sin(tick * 0.07) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Ground snow shadow
      ctx.fillStyle = 'rgba(5, 12, 18, 0.42)';
      ctx.beginPath();
      ctx.ellipse(x, y + 33, 46, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Curling chimney smoke
      for (var sm = 0; sm < 4; sm++) {
        var ph = ((tick * 0.0065) + sm / 4) % 1;
        var sx = x + 22 + Math.sin(ph * 4 + sm) * 4 + ph * (12 + g.displayStorm * 16);
        var sy = y - 40 - ph * 28;
        ctx.fillStyle = 'rgba(220, 232, 240, ' + (0.3 * (1 - ph)).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(sx, sy, 3.8 + ph * 7.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Stone chimney
      ctx.fillStyle = '#4f5a64';
      ctx.fillRect(x + 15, y - 39, 11, 20);
      ctx.fillStyle = '#38414a';
      ctx.fillRect(x + 21, y - 39, 5, 20);
      ctx.fillStyle = '#6c7985';
      ctx.fillRect(x + 13.5, y - 41, 14, 3.5);
      // Chimney snow cap
      ctx.fillStyle = '#ddebf4';
      ctx.fillRect(x + 14, y - 42.5, 13, 2.2);

      // Horizontal log walls
      ctx.fillStyle = '#6c472d';
      ctx.fillRect(x - 34, y - 9, 68, 41);
      // Subtle log ridges + notched ends
      for (var row = 0; row < 6; row++) {
        var ly = y - 8 + row * 6.8;
        ctx.fillStyle = row % 2 === 0 ? '#785033' : '#644128';
        ctx.fillRect(x - 35.5, ly, 71, 5.4);
        ctx.fillStyle = 'rgba(32, 18, 10, 0.35)';
        ctx.fillRect(x - 35.5, ly + 5.2, 71, 1.4);
      }
      // Roof shadow under eaves
      ctx.fillStyle = 'rgba(22, 12, 6, 0.45)';
      ctx.fillRect(x - 34, y - 9, 68, 6);

      // Doorway warm light spill on snow when active
      if (active || finished) {
        var spill = ctx.createLinearGradient(x, y + 29, x, y + 58);
        spill.addColorStop(0, 'rgba(255, 212, 110, 0.45)');
        spill.addColorStop(1, 'rgba(255, 212, 110, 0)');
        ctx.fillStyle = spill;
        ctx.beginPath();
        ctx.moveTo(x - 9, y + 31);
        ctx.lineTo(x + 9, y + 31);
        ctx.lineTo(x + 22, y + 56);
        ctx.lineTo(x - 22, y + 56);
        ctx.closePath();
        ctx.fill();
      }

      // Cabin door
      ctx.fillStyle = active || finished ? '#b87628' : '#4a2e1a';
      drawRoundedRect(ctx, x - 8, y + 4, 16, 28, 2);
      ctx.fill();
      ctx.strokeStyle = '#331f12';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Door planks & handle
      ctx.strokeStyle = 'rgba(42, 24, 12, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 2.5, y + 5);
      ctx.lineTo(x - 2.5, y + 31);
      ctx.moveTo(x + 2.5, y + 5);
      ctx.lineTo(x + 2.5, y + 31);
      ctx.stroke();
      ctx.fillStyle = '#ffe082';
      ctx.beginPath();
      ctx.arc(x + 4.5, y + 18.5, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Porch lantern beside door
      var porchGlow = active || finished ? 0.9 : 0.45;
      ctx.fillStyle = 'rgba(255, 215, 110, ' + (porchGlow * 0.45).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(x + 11.5, y + 9, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd970';
      ctx.fillRect(x + 10.2, y + 7.2, 2.6, 3.6);

      // Mullioned glowing windows
      var winFlicker = 0.88 + Math.sin(tick * 0.14) * 0.07;
      var winColor = active || finished
        ? 'rgba(255, 216, 108, ' + winFlicker.toFixed(2) + ')'
        : 'rgba(245, 186, 78, 0.58)';
      [x - 27, x + 14].forEach(function (wx) {
        // Window light glow
        var wg = ctx.createRadialGradient(wx + 6.5, y + 9, 2, wx + 6.5, y + 9, 20);
        wg.addColorStop(0, active || finished ? 'rgba(255, 212, 102, 0.4)' : 'rgba(255, 196, 86, 0.18)');
        wg.addColorStop(1, 'rgba(255, 196, 86, 0)');
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.arc(wx + 6.5, y + 9, 20, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = winColor;
        ctx.fillRect(wx, y + 3, 13, 12);
        ctx.strokeStyle = '#382214';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(wx, y + 3, 13, 12);
        // Crossbars
        ctx.beginPath();
        ctx.moveTo(wx + 6.5, y + 3);
        ctx.lineTo(wx + 6.5, y + 15);
        ctx.moveTo(wx, y + 9);
        ctx.lineTo(wx + 13, y + 9);
        ctx.stroke();
        // Snow sill
        ctx.fillStyle = '#dfedf7';
        ctx.fillRect(wx - 1.5, y + 14.5, 16, 2.4);
      });

      // Pitched timber roof
      ctx.fillStyle = '#3b281c';
      ctx.beginPath();
      ctx.moveTo(x - 42, y - 8);
      ctx.lineTo(x, y - 37);
      ctx.lineTo(x + 42, y - 8);
      ctx.closePath();
      ctx.fill();

      // Thick sculpted snow blanket on roof
      ctx.fillStyle = '#e7f2f9';
      ctx.beginPath();
      ctx.moveTo(x - 44, y - 7);
      ctx.lineTo(x, y - 39);
      ctx.lineTo(x + 44, y - 7);
      ctx.quadraticCurveTo(x + 38, y - 3, x + 31, y - 7);
      ctx.lineTo(x, y - 28.5);
      ctx.lineTo(x - 31, y - 7);
      ctx.quadraticCurveTo(x - 38, y - 3, x - 44, y - 7);
      ctx.closePath();
      ctx.fill();

      // Roof snow shadow tint
      ctx.fillStyle = 'rgba(130, 175, 205, 0.35)';
      ctx.beginPath();
      ctx.moveTo(x, y - 39);
      ctx.lineTo(x + 44, y - 7);
      ctx.lineTo(x + 31, y - 7);
      ctx.lineTo(x, y - 28.5);
      ctx.closePath();
      ctx.fill();

      // Delicate icicles under eaves
      ctx.fillStyle = 'rgba(205, 236, 252, 0.72)';
      [-34, -24, -15, 16, 25, 34].forEach(function (ix, idx) {
        var ilen = 4.5 + (idx % 3) * 2.2;
        ctx.beginPath();
        ctx.moveTo(x + ix - 1.4, y - 6.5);
        ctx.lineTo(x + ix + 1.4, y - 6.5);
        ctx.lineTo(x + ix, y - 6.5 + ilen);
        ctx.closePath();
        ctx.fill();
      });

      // Snowbank along base
      ctx.fillStyle = '#d7e8f3';
      ctx.beginPath();
      ctx.ellipse(x - 24, y + 32, 16, 4.2, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 24, y + 32, 16, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ending cozy silhouettes inside windows
      if (finished) {
        // Maya in left window
        ctx.fillStyle = '#3b2416';
        ctx.beginPath();
        ctx.arc(x - 20.5, y + 10, 3.6, 0, Math.PI * 2);
        ctx.arc(x - 23.4, y + 7.2, 1.8, 0, Math.PI * 2);
        ctx.arc(x - 17.6, y + 7.2, 1.8, 0, Math.PI * 2);
        ctx.fill();
        // Rosa in right window
        ctx.fillStyle = '#4e2618';
        ctx.beginPath();
        ctx.arc(x + 20.5, y + 10.2, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b93126';
        ctx.beginPath();
        ctx.arc(x + 20.5, y + 7.6, 3.8, Math.PI, Math.PI * 2);
        ctx.fill();
        // Warm vector heart above doorway
        ctx.fillStyle = '#ff8a96';
        drawHeartShape(ctx, x, y - 16 + Math.sin(tick * 0.08) * 1.5, 5.5);
        ctx.fill();
      }

      // Crisp clean label badge above shelter
      var label = active ? 'SHELTER OPEN' : 'SHELTER';
      ctx.font = '700 10px system-ui, -apple-system, sans-serif';
      var tw = ctx.measureText(label).width + 14;
      drawRoundedRect(ctx, x - tw / 2, y - 59, tw, 17, 3);
      ctx.fillStyle = active ? 'rgba(240, 180, 41, 0.94)' : 'rgba(13, 27, 38, 0.8)';
      ctx.fill();
      ctx.strokeStyle = active ? 'rgba(255, 240, 185, 0.9)' : 'rgba(195, 220, 235, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = active ? '#1c1406' : '#d8e4ec';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y - 50.5);

      ctx.restore();
    }

    function drawLantern(L, tick, warmth, hintTime, isFocus) {
      var x = L.x;
      var y = L.y;
      var pulse = (1 + Math.sin(tick * 0.065 + L.p) * 0.09) * (warmth < 30 ? 1.24 : 1) * (hintTime > 0 ? 1.16 : 1);

      ctx.save();
      ctx.translate(x, y);

      // Warm volumetric glow on snow
      var haloR = (isFocus ? 52 : 38) * pulse;
      var lg = ctx.createRadialGradient(0, -2, 2, 0, -2, haloR);
      lg.addColorStop(0, 'rgba(255, 232, 148, 0.92)');
      lg.addColorStop(0.32, 'rgba(248, 188, 62, 0.42)');
      lg.addColorStop(1, 'rgba(248, 188, 62, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(0, -2, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Ground snow shadow + little wooden post stump
      ctx.fillStyle = 'rgba(8, 16, 22, 0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 14, 11, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4a301e';
      ctx.fillRect(-2.5, 4, 5, 10);

      // Brass lantern base
      ctx.fillStyle = '#6e4914';
      ctx.fillRect(-7.5, 4, 15, 2.8);

      // Lantern glass body
      var glassGrad = ctx.createRadialGradient(0, -2.5, 1, 0, -2.5, 9);
      glassGrad.addColorStop(0, '#fffce6');
      glassGrad.addColorStop(0.55, '#ffd76b');
      glassGrad.addColorStop(1, '#e89b1e');
      ctx.fillStyle = glassGrad;
      ctx.beginPath();
      ctx.moveTo(-6, -8.5);
      ctx.lineTo(6, -8.5);
      ctx.lineTo(7, 4);
      ctx.lineTo(-7, 4);
      ctx.closePath();
      ctx.fill();

      // Inner flame teardrop
      var fSway = Math.sin(tick * 0.18 + L.p) * 0.7;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(fSway, -6.4);
      ctx.quadraticCurveTo(3.2, -2, 0, 1.5);
      ctx.quadraticCurveTo(-3.2, -2, fSway, -6.4);
      ctx.fill();

      // Brass frame bars + cap + hanging ring
      ctx.strokeStyle = '#4c300b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-6, -8.5);
      ctx.lineTo(-7, 4);
      ctx.moveTo(6, -8.5);
      ctx.lineTo(7, 4);
      ctx.moveTo(0, -8.5);
      ctx.lineTo(0, 4);
      ctx.stroke();

      ctx.fillStyle = '#6e4914';
      ctx.beginPath();
      ctx.moveTo(-8, -8.5);
      ctx.lineTo(0, -13.5);
      ctx.lineTo(8, -8.5);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#a87424';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -15.5, 2.8, Math.PI, Math.PI * 2);
      ctx.stroke();

      // Rising warm ember sparks
      for (var ei = 0; ei < 2; ei++) {
        var ep = ((tick * 0.018) + L.p + ei * 0.5) % 1;
        ctx.fillStyle = 'rgba(255, 224, 128, ' + ((1 - ep) * 0.8).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(Math.sin(ep * 6 + ei) * 5, -12 - ep * 18, 1.5 * (1 - ep * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }

      // First / Tutorial highlight ring
      if (isFocus) {
        ctx.strokeStyle = 'rgba(255, 226, 130, ' + (0.48 + 0.32 * Math.sin(tick * 0.09)).toFixed(2) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -2, 23 + Math.sin(tick * 0.09) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    function drawBonus(bonus, bonusTimer, tick) {
      var bp = 1 + Math.sin(tick * 0.14) * 0.1;
      ctx.save();
      ctx.translate(bonus.x, bonus.y);

      var bg = ctx.createRadialGradient(0, 0, 2, 0, 0, 40 * bp);
      bg.addColorStop(0, 'rgba(255, 244, 180, 0.95)');
      bg.addColorStop(0.42, 'rgba(245, 185, 38, 0.52)');
      bg.addColorStop(1, 'rgba(245, 185, 38, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(0, 0, 40 * bp, 0, Math.PI * 2);
      ctx.fill();

      // Radial timer arc
      var frac = Math.max(0, Math.min(1, bonusTimer / 7));
      ctx.strokeStyle = 'rgba(255, 235, 160, 0.3)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffd970';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 21, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();

      // Rotating faceted 8-point starlight
      ctx.save();
      ctx.rotate(tick * 0.03);
      drawStarShape(ctx, 0, 0, 12.5 * bp, 5.2 * bp, 4);
      ctx.fillStyle = '#fff5cc';
      ctx.fill();
      ctx.strokeStyle = '#b07410';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    }

    function drawShadow(s, tick) {
      ctx.save();

      // Fair, readable patrol track
      if (!s.chaser) {
        ctx.strokeStyle = 'rgba(155, 205, 238, 0.24)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 7]);
        ctx.beginPath();
        if (s.horiz) {
          ctx.moveTo(s.min, s.y);
          ctx.lineTo(s.max, s.y);
        } else {
          ctx.moveTo(s.x, s.min);
          ctx.lineTo(s.x, s.max);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Endpoints
        ctx.fillStyle = 'rgba(155, 205, 238, 0.36)';
        if (s.horiz) {
          ctx.beginPath();
          ctx.arc(s.min, s.y, 2.8, 0, Math.PI * 2);
          ctx.arc(s.max, s.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(s.x, s.min, 2.8, 0, Math.PI * 2);
          ctx.arc(s.x, s.max, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      var wob = Math.sin(tick * 0.08 + s.x * 0.05) * 2.4;
      ctx.translate(s.x, s.y);

      // Swirling frost aura on ground
      var aura = ctx.createRadialGradient(0, 6, 4, 0, 6, s.r + 14);
      aura.addColorStop(0, s.chaser ? 'rgba(128, 30, 64, 0.45)' : 'rgba(26, 48, 78, 0.42)');
      aura.addColorStop(1, 'rgba(18, 30, 50, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 6, s.r + 14, 0, Math.PI * 2);
      ctx.fill();

      // Ground shadow
      ctx.fillStyle = 'rgba(4, 10, 16, 0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 20, s.r * 0.82, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Chaser danger ring
      if (s.chaser) {
        ctx.strokeStyle = 'rgba(235, 104, 86, ' + (0.4 + 0.25 * Math.sin(tick * 0.1)).toFixed(2) + ')';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, wob * 0.3, s.r + 5 + Math.sin(tick * 0.1) * 1.8, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Swirling misty cloak body
      var bodyGrad = ctx.createRadialGradient(-4, -6 + wob * 0.3, 3, 0, wob * 0.3, s.r + 4);
      if (s.chaser) {
        bodyGrad.addColorStop(0, '#4c1836');
        bodyGrad.addColorStop(0.7, '#290d22');
        bodyGrad.addColorStop(1, '#180716');
      } else {
        bodyGrad.addColorStop(0, '#233554');
        bodyGrad.addColorStop(0.7, '#131d33');
        bodyGrad.addColorStop(1, '#0b1120');
      }
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(0, wob * 0.3 - 2, s.r * 0.92, Math.PI, Math.PI * 2);
      ctx.lineTo(s.r * 0.92, 11 + wob * 0.3);
      ctx.quadraticCurveTo(s.r * 0.5, 18 - wob * 0.4, s.r * 0.2, 13 + wob * 0.3);
      ctx.quadraticCurveTo(0, 20 + wob * 0.4, -s.r * 0.22, 13 - wob * 0.2);
      ctx.quadraticCurveTo(-s.r * 0.55, 18 + wob * 0.4, -s.r * 0.92, 11 + wob * 0.3);
      ctx.closePath();
      ctx.fill();

      // Subtle icy rim highlight
      ctx.strokeStyle = s.chaser ? 'rgba(255, 138, 118, 0.42)' : 'rgba(148, 212, 248, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Expressive glowing frost eyes
      var eyeColor = s.chaser ? '#ff9d7e' : '#b8e8ff';
      ctx.fillStyle = eyeColor;
      ctx.shadowColor = eyeColor;
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.ellipse(-6.5, -3 + wob * 0.3, 3.2, 2.3, s.chaser ? 0.22 : -0.1, 0, Math.PI * 2);
      ctx.ellipse(6.5, -3 + wob * 0.3, 3.2, 2.3, s.chaser ? -0.22 : 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Subtle directional chevron for patrol wisps
      if (!s.chaser) {
        var dirAng = s.horiz ? (s.dir > 0 ? 0 : Math.PI) : (s.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
        var cx = Math.cos(dirAng) * (s.r + 7);
        var cy = Math.sin(dirAng) * (s.r + 7);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(dirAng);
        ctx.strokeStyle = 'rgba(170, 218, 245, 0.65)';
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-3, -3.5);
        ctx.lineTo(2, 0);
        ctx.lineTo(-3, 3.5);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }

    function drawFace(cx, cy, skin, cheek) {
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.arc(cx, cy - 13, 10.6, 0, Math.PI * 2);
      ctx.fill();

      // Rosy winter cheeks
      ctx.fillStyle = cheek;
      ctx.globalAlpha = 0.52;
      ctx.beginPath();
      ctx.ellipse(cx - 6.2, cy - 9.4, 2.9, 1.9, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 6.2, cy - 9.4, 2.9, 1.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Expressive storybook eyes
      [-4.1, 4.1].forEach(function (ex) {
        ctx.fillStyle = '#fffdf7';
        ctx.beginPath();
        ctx.ellipse(cx + ex, cy - 13.4, 2.9, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4e2b13';
        ctx.beginPath();
        ctx.arc(cx + ex, cy - 13, 2.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#190d04';
        ctx.beginPath();
        ctx.arc(cx + ex, cy - 12.9, 1.05, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx + ex - 0.75, cy - 14.2, 0.85, 0, Math.PI * 2);
        ctx.fill();
      });

      // Soft eyebrows + gentle smile
      ctx.strokeStyle = 'rgba(42, 22, 10, 0.82)';
      ctx.lineWidth = 1.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx - 4.1, cy - 18.2, 2.5, 3.55, 5.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + 4.1, cy - 18.2, 2.5, 3.55, 5.85);
      ctx.stroke();

      ctx.strokeStyle = '#5a2612';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(cx, cy - 10.1, 3.1, 0.35, 2.79);
      ctx.stroke();
    }

    function drawCoatBody(cx, cy, coat, coatDark, coatLight, scarfMode, stride) {
      var lOff = Math.sin(stride) * 2.2;
      var rOff = -lOff;

      // Boots & legs
      ctx.strokeStyle = '#2d2018';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 3.8, cy + 14);
      ctx.lineTo(cx - 4.2, cy + 20 + lOff * 0.5);
      ctx.moveTo(cx + 3.8, cy + 14);
      ctx.lineTo(cx + 4.2, cy + 20 + rOff * 0.5);
      ctx.stroke();

      ctx.fillStyle = '#473021';
      ctx.beginPath();
      ctx.ellipse(cx - 4.5, cy + 21.5 + lOff * 0.5, 3.6, 1.9, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 4.5, cy + 21.5 + rOff * 0.5, 3.6, 1.9, 0, 0, Math.PI * 2);
      ctx.fill();

      // Quilted puffer coat silhouette
      ctx.fillStyle = coat;
      ctx.beginPath();
      ctx.moveTo(cx - 6.8, cy - 3.5);
      ctx.lineTo(cx + 6.8, cy - 3.5);
      ctx.quadraticCurveTo(cx + 11.5, cy + 6, cx + 10.2, cy + 16.5);
      ctx.quadraticCurveTo(cx, cy + 18.5, cx - 10.2, cy + 16.5);
      ctx.quadraticCurveTo(cx - 11.5, cy + 6, cx - 6.8, cy - 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = coatDark;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Puffer quilt lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 8.5, cy + 4);
      ctx.lineTo(cx + 8.5, cy + 4);
      ctx.moveTo(cx - 9.5, cy + 10.5);
      ctx.lineTo(cx + 9.5, cy + 10.5);
      ctx.stroke();

      // Center placket + warm buttons
      ctx.fillStyle = coatLight;
      ctx.fillRect(cx - 1, cy - 2.5, 2, 18.5);
      ctx.fillStyle = '#ffefbf';
      ctx.beginPath();
      ctx.arc(cx, cy + 2.5, 1.25, 0, Math.PI * 2);
      ctx.arc(cx, cy + 8.5, 1.25, 0, Math.PI * 2);
      ctx.fill();

      // Warm knit gold scarf
      if (scarfMode !== 0) {
        ctx.fillStyle = '#f2b824';
        drawRoundedRect(ctx, cx - 7.8, cy - 5.5, 15.6, 4.2, 2);
        ctx.fill();
        ctx.strokeStyle = '#a86e0c';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        // Hanging tail
        ctx.fillStyle = '#e5a319';
        drawRoundedRect(ctx, cx + 2.4, cy - 2, 3.8, scarfMode === 2 ? 10 : 7.5, 1.2);
        ctx.fill();
        if (scarfMode === 2) {
          // Double wrap when Rosa wears both scarves!
          ctx.fillStyle = '#ffd55e';
          drawRoundedRect(ctx, cx - 7.8, cy - 1.8, 15.6, 3.4, 1.5);
          ctx.fill();
        }
      }
    }

    function drawMaya(cx, cy, scarfGiven, stride) {
      drawCoatBody(cx, cy, '#3574d4', '#1f4b96', 'rgba(130, 185, 255, 0.35)', scarfGiven ? 0 : 1, stride);

      // Curly hair puffs behind face
      ctx.fillStyle = '#241309';
      [
        [cx - 9.2, cy - 21.5, 6.2],
        [cx + 9.2, cy - 21.5, 6.2],
        [cx, cy - 24, 6.8],
        [cx - 11.2, cy - 16.5, 4.5],
        [cx + 11.2, cy - 16.5, 4.5],
        [cx - 5, cy - 24.8, 5.2],
        [cx + 5, cy - 24.8, 5.2]
      ].forEach(function (p) {
        ctx.beginPath();
        ctx.arc(p[0], p[1], p[2], 0, Math.PI * 2);
        ctx.fill();
      });

      drawFace(cx, cy, '#9e6742', '#ff7b61');

      // Fuzzy sky-blue earmuffs (matching cover art!)
      ctx.strokeStyle = '#6ba6e8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(cx, cy - 15.5, 11.6, 3.42, 6.08);
      ctx.stroke();
      ctx.fillStyle = '#80b8f2';
      ctx.beginPath();
      ctx.arc(cx - 11.4, cy - 12.2, 3.8, 0, Math.PI * 2);
      ctx.arc(cx + 11.4, cy - 12.2, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3b6ea8';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // Tiny golden vector star hair clip (zero unicode!)
      ctx.fillStyle = '#ffd966';
      drawStarShape(ctx, cx + 8.6, cy - 22.8, 3.6, 1.5, 5);
      ctx.fill();
    }

    function drawRosa(cx, cy, scarfGiven, stride) {
      // Side braid behind shoulder
      ctx.fillStyle = '#8b3e1e';
      ctx.beginPath();
      ctx.ellipse(cx - 9.8, cy - 6.5, 3.3, 8.5, 0.14, 0, Math.PI * 2);
      ctx.fill();

      drawCoatBody(cx, cy, '#d94538', '#92221a', 'rgba(255, 155, 138, 0.35)', scarfGiven ? 2 : 1, stride + Math.PI);

      // Woven side braid segments
      ctx.fillStyle = '#924220';
      [[cx + 9.2, cy + 1, 3.4], [cx + 10.6, cy + 6.2, 3.0], [cx + 9.5, cy + 11, 2.7]].forEach(function (p) {
        ctx.beginPath();
        ctx.arc(p[0], p[1], p[2], 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = '#f2b824';
      ctx.beginPath();
      ctx.arc(cx + 9, cy + 14.5, 2.0, 0, Math.PI * 2);
      ctx.fill();

      drawFace(cx, cy, '#fcd6b1', '#ff6d6a');

      // Hair fringe
      ctx.fillStyle = '#8b3e1e';
      ctx.beginPath();
      ctx.arc(cx, cy - 22, 10.2, Math.PI, Math.PI * 2);
      ctx.fill();

      // Chunky red knit beanie + cream cuff + pom-pom
      ctx.fillStyle = '#d94538';
      ctx.beginPath();
      ctx.arc(cx, cy - 21.2, 10.8, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b93126';
      ctx.fillRect(cx - 11.2, cy - 22.2, 22.4, 3.5);
      ctx.fillStyle = '#f7ebd4';
      drawRoundedRect(ctx, cx - 11.4, cy - 19.8, 22.8, 3.2, 1.5);
      ctx.fill();
      ctx.fillStyle = '#f7ebd4';
      ctx.beginPath();
      ctx.arc(cx, cy - 32, 3.9, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawPlayer(g) {
      var x = g.player.x;
      var y = g.player.y;
      var tick = g.tick;
      var bob = g.moving ? Math.abs(Math.sin(g.stride)) * 2.2 : Math.sin(tick * 0.05) * 0.6;
      var shiver = (g.scarfGiven || g.warmth < 30) && !g.settings.reducedMotion ? Math.sin(tick * 0.85) * 1.1 : 0;

      // Dash afterimages
      for (var gi = 0; gi < g.ghosts.length; gi++) {
        var gh = g.ghosts[gi];
        ctx.save();
        ctx.globalAlpha = gh.life * 0.34;
        var gg = ctx.createRadialGradient(gh.x, gh.y, 4, gh.x, gh.y, 26);
        gg.addColorStop(0, '#ffe38f');
        gg.addColorStop(1, 'rgba(255, 227, 143, 0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(gh.x, gh.y, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Dynamic warm lantern light pool on snow
      var lightRatio = g.totalLights > 0 ? g.collected / g.totalLights : 0;
      var glowR = 64 + lightRatio * 48 + Math.sin(tick * 0.08) * 3.5 + (g.combo >= 3 ? 22 : 0) + (g.holding ? 26 : 0);
      var glow = ctx.createRadialGradient(x, y + 6, 4, x, y + 6, glowR);
      glow.addColorStop(0, g.holding ? 'rgba(255, 212, 130, 0.66)' : 'rgba(255, 214, 118, 0.5)');
      glow.addColorStop(0.5, 'rgba(245, 178, 66, 0.16)');
      glow.addColorStop(1, 'rgba(245, 178, 66, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y + 6, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Holding hands warm hearth rings
      if (g.holding) {
        var hr = 36 + ((tick * 0.45) % 24);
        var ha = Math.max(0, 1 - (hr - 36) / 24);
        ctx.strokeStyle = 'rgba(255, 198, 122, ' + (ha * 0.65).toFixed(2) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, hr, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Shield frost-ward ring
      if (g.hasShield) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(tick * 0.02);
        ctx.strokeStyle = 'rgba(72, 214, 196, 0.88)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 41 + Math.sin(tick * 0.08) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#9af4e6';
        for (var si = 0; si < 4; si++) {
          var a = (si * Math.PI) / 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 41, Math.sin(a) * 41, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Ground drop shadow
      ctx.fillStyle = 'rgba(4, 10, 16, 0.36)';
      ctx.beginPath();
      ctx.ellipse(x, y + 23.5, 30, 5.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Draw Maya (left) and Rosa (right)
      drawMaya(x - 14 + shiver, y - bob, g.scarfGiven, g.stride);
      drawRosa(x + 14, y - bob * 0.85, g.scarfGiven, g.stride);

      // Clasped inner arms + mittens
      ctx.strokeStyle = '#3574d4';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 6, y + 2 - bob);
      ctx.lineTo(x - 1, y + 6 - bob);
      ctx.stroke();

      ctx.strokeStyle = '#d94538';
      ctx.beginPath();
      ctx.moveTo(x + 6, y + 2 - bob);
      ctx.lineTo(x + 1, y + 6 - bob);
      ctx.stroke();

      // Shared swinging miniature brass lantern held between them
      var sway = Math.sin(g.stride) * (g.moving ? 0.16 : 0.04);
      ctx.save();
      ctx.translate(x, y + 6.5 - bob);
      ctx.rotate(sway);
      ctx.fillStyle = '#ffe594';
      ctx.beginPath();
      ctx.arc(0, 5.5, 8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 224, 128, 0.45)';
      ctx.fill();
      ctx.fillStyle = '#ffd966';
      ctx.fillRect(-2.6, 2.5, 5.2, 6);
      ctx.strokeStyle = '#633e0d';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(-2.6, 2.5, 5.2, 6);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 5.5, 1.5, 0, Math.PI * 2);
      ctx.fill();
      // Clasped golden mittens above handle
      ctx.fillStyle = '#f2b824';
      ctx.beginPath();
      ctx.arc(0, 0.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7d4f0a';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.restore();

      // Holding hands warm floating vector heart
      if (g.holding) {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 134, 146, ' + (0.72 + 0.25 * Math.sin(tick * 0.12)).toFixed(2) + ')';
        drawHeartShape(ctx, x, y - 48 + Math.sin(tick * 0.09) * 2.5, 6.2);
        ctx.fill();
        ctx.restore();
      }

      // Gentle breathe circle after bump / chill
      if (g.breathe > 0) {
        var bph = (2.4 - g.breathe) / 2.4;
        ctx.strokeStyle = 'rgba(130, 224, 210, 0.78)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(x, y, 36 + Math.sin(Math.max(0, bph) * Math.PI) * 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(235, 250, 245, 0.95)';
        ctx.font = '600 11px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Breathe in... and out...', x, y - 47);
      }

      // Crisp short speech bubble
      if (g.bubble && g.bubble.life > 0) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, g.bubble.life * 1.4));
        ctx.font = '600 12px system-ui, -apple-system, sans-serif';
        var bw = ctx.measureText(g.bubble.text).width + 18;
        var bh = 24;
        var bx = Math.max(10, Math.min(W - bw - 10, x - bw / 2));
        var by = Math.max(10, y - 74);
        drawRoundedRect(ctx, bx, by, bw, bh, 4);
        ctx.fillStyle = 'rgba(248, 242, 224, 0.95)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(166, 111, 20, 0.8)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        // Little pointer tick
        var px = Math.max(bx + 8, Math.min(bx + bw - 8, x));
        ctx.beginPath();
        ctx.moveTo(px - 4, by + bh);
        ctx.lineTo(px, by + bh + 5);
        ctx.lineTo(px + 4, by + bh);
        ctx.closePath();
        ctx.fillStyle = 'rgba(248, 242, 224, 0.95)';
        ctx.fill();
        ctx.fillStyle = '#241a08';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(g.bubble.text, bx + bw / 2, by + bh / 2 + 0.5);
        ctx.restore();
      }

      // Directional brass compass chevron toward nearest objective
      if (g.state === 'playing' && g.nearestTarget) {
        var ang = Math.atan2(g.nearestTarget.y - y, g.nearestTarget.x - x);
        var ax = x + Math.cos(ang) * 40;
        var ay = y + Math.sin(ang) * 40;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.fillStyle = '#ffd970';
        ctx.strokeStyle = '#5e3c06';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(-5, -5.2);
        ctx.lineTo(-2.2, 0);
        ctx.lineTo(-5, 5.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawScarfMomentOverlay(g) {
      var sa = Math.min(1, g.scarfBeat);
      ctx.save();
      ctx.fillStyle = 'rgba(18, 12, 4, ' + (0.34 * sa).toFixed(2) + ')';
      ctx.fillRect(0, 0, W, H);

      ctx.globalAlpha = sa;
      var bw = 420;
      var bh = 94;
      var bx = (W - bw) / 2;
      var by = H * 0.68;

      drawRoundedRect(ctx, bx, by, bw, bh, 5);
      ctx.fillStyle = 'rgba(15, 29, 40, 0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(240, 180, 41, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Vector scarf emblem (no emoji!)
      ctx.save();
      ctx.translate(W / 2 - 102, by + 27);
      ctx.fillStyle = '#f2b824';
      drawRoundedRect(ctx, -10, -3.5, 20, 6.5, 2);
      ctx.fill();
      drawRoundedRect(ctx, 2, 2, 5.5, 10, 1.5);
      ctx.fill();
      ctx.restore();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd970';
      ctx.font = '700 16px "Iowan Old Style", Georgia, serif';
      ctx.fillText('THE SCARF MOMENT', W / 2 + 10, by + 28);

      ctx.fillStyle = '#f5eedc';
      ctx.font = '500 13px system-ui, -apple-system, sans-serif';
      ctx.fillText('"You need it more."   "Then we help each other."', W / 2, by + 60);

      ctx.restore();
    }

    function render(g) {
      resize();
      var vw = view.width;
      var vh = view.height;
      var dpr = view.dpr;
      var tick = g.tick;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Compute dawn warmth progression
      var ratio = g.totalLights > 0 ? g.collected / g.totalLights : 0;
      var bright = Math.min(1, ratio * 0.58 + (g.state === 'finished' ? 0.42 : 0) + g.winGlow);

      // 1. Full-viewport twilight-to-dawn sky gradient (ZERO letterbox bars!)
      var skyTop = lerpColor([9, 20, 34], [58, 52, 82], bright);
      var skyMid = lerpColor([16, 36, 52], [134, 88, 96], bright);
      var skyLow = lerpColor([22, 46, 58], [214, 158, 102], bright);
      var skyGrad = ctx.createLinearGradient(0, 0, 0, vh);
      skyGrad.addColorStop(0, skyTop);
      skyGrad.addColorStop(0.45, skyMid);
      skyGrad.addColorStop(1, skyLow);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, vw, vh);

      // 2. Starfield in upper sky
      if (bright < 0.78) {
        var starAlphaBase = Math.max(0, 1 - bright * 1.25);
        for (var si = 0; si < stars.length; si++) {
          var st = stars[si];
          var tw = 0.35 + 0.65 * Math.abs(Math.sin(tick * st.sp + st.p));
          ctx.fillStyle = 'rgba(232, 244, 255, ' + (tw * starAlphaBase * 0.85).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(st.u * vw, st.v * vh, st.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3. Subtle northern aurora shimmer ribbon
      if (bright < 0.6) {
        ctx.save();
        var aurAlpha = (0.12 * (1 - bright * 1.5)).toFixed(3);
        var ag = ctx.createLinearGradient(vw * 0.15, vh * 0.05, vw * 0.75, vh * 0.25);
        ag.addColorStop(0, 'rgba(56, 184, 168, 0)');
        ag.addColorStop(0.5, 'rgba(72, 206, 178, ' + aurAlpha + ')');
        ag.addColorStop(1, 'rgba(130, 178, 245, 0)');
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.moveTo(0, vh * 0.14);
        ctx.bezierCurveTo(
          vw * 0.3, vh * (0.04 + Math.sin(tick * 0.008) * 0.02),
          vw * 0.65, vh * (0.2 + Math.cos(tick * 0.007) * 0.02),
          vw, vh * 0.1
        );
        ctx.lineTo(vw, vh * 0.28);
        ctx.bezierCurveTo(
          vw * 0.65, vh * 0.32,
          vw * 0.3, vh * 0.18,
          0, vh * 0.26
        );
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 4. Crisp storybook crescent moon (above horizon on all aspect ratios) or rising dawn sun
      var horizonY = Math.min(vh * 0.28, Math.max(92, view.offsetY + 26));
      if (bright < 0.62) {
        var mx = vw * 0.14;
        var my = Math.max(36, horizonY - 44);
        var ma = Math.max(0, 0.94 - bright * 1.38);
        var mh = ctx.createRadialGradient(mx, my, 4, mx, my, 64);
        mh.addColorStop(0, 'rgba(225, 240, 255, ' + (ma * 0.34).toFixed(2) + ')');
        mh.addColorStop(1, 'rgba(225, 240, 255, 0)');
        ctx.fillStyle = mh;
        ctx.beginPath();
        ctx.arc(mx, my, 64, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(-0.32);
        ctx.fillStyle = 'rgba(248, 249, 232, ' + ma.toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0.55, Math.PI * 2 - 0.55, false);
        ctx.arc(6.5, 0, 12.2, Math.PI * 2 - 0.72, 0.72, true);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      if (bright > 0.28) {
        var sunA = Math.min(1, (bright - 0.28) / 0.55);
        var sx = vw * 0.82;
        var sy = Math.max(46, horizonY - 22 - sunA * 18);
        var sg = ctx.createRadialGradient(sx, sy, 6, sx, sy, 118);
        sg.addColorStop(0, 'rgba(255, 234, 158, ' + (0.85 * sunA).toFixed(2) + ')');
        sg.addColorStop(0.45, 'rgba(245, 180, 95, ' + (0.35 * sunA).toFixed(2) + ')');
        sg.addColorStop(1, 'rgba(245, 180, 95, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sx, sy, 118, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Layered snowy mountain ridges melting seamlessly into the winter forest floor
      ctx.fillStyle = lerpColor([14, 30, 44], [62, 56, 76], bright);
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 12);
      ctx.lineTo(vw * 0.16, horizonY - 48);
      ctx.lineTo(vw * 0.34, horizonY - 12);
      ctx.lineTo(vw * 0.56, horizonY - 62);
      ctx.lineTo(vw * 0.78, horizonY - 16);
      ctx.lineTo(vw * 0.94, horizonY - 46);
      ctx.lineTo(vw, horizonY - 24);
      ctx.lineTo(vw, vh);
      ctx.lineTo(0, vh);
      ctx.closePath();
      ctx.fill();

      // Secondary closer pine-hill silhouette with soft rolling curve
      var floorGrad = ctx.createLinearGradient(0, horizonY - 18, 0, vh);
      floorGrad.addColorStop(0, lerpColor([18, 38, 50], [64, 72, 78], bright));
      floorGrad.addColorStop(0.22, lerpColor([20, 42, 54], [66, 76, 80], bright));
      floorGrad.addColorStop(1, lerpColor([11, 24, 34], [44, 56, 62], bright));
      ctx.fillStyle = floorGrad;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 4);
      ctx.bezierCurveTo(vw * 0.28, horizonY - 24, vw * 0.68, horizonY + 18, vw, horizonY - 10);
      ctx.lineTo(vw, vh);
      ctx.lineTo(0, vh);
      ctx.closePath();
      ctx.fill();

      // Soft horizon atmospheric mist veil
      var mist = ctx.createLinearGradient(0, horizonY - 34, 0, horizonY + 54);
      mist.addColorStop(0, 'rgba(180, 214, 236, 0)');
      mist.addColorStop(0.5, bright > 0.4 ? 'rgba(244, 198, 146, 0.08)' : 'rgba(155, 204, 232, 0.07)');
      mist.addColorStop(1, 'rgba(180, 214, 236, 0)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, horizonY - 34, vw, 88);

      // 6. Enter Playable World Space (with optional screen shake)
      ctx.save();
      var shakeX = 0;
      var shakeY = 0;
      if (g.shake > 0 && !g.settings.reducedMotion) {
        shakeX = (Math.random() - 0.5) * g.shake * 0.6;
        shakeY = (Math.random() - 0.5) * g.shake * 0.6;
      }
      ctx.translate(view.offsetX + shakeX, view.offsetY + shakeY);
      ctx.scale(view.scale, view.scale);

      // Subtle snow clearing floor tone + snowdrifts
      var clearGrad = ctx.createRadialGradient(W * 0.5, H * 0.5, 40, W * 0.5, H * 0.5, W * 0.64);
      clearGrad.addColorStop(0, lerpColor([30, 56, 70], [82, 92, 94], bright));
      clearGrad.addColorStop(1, 'rgba(18, 36, 48, 0)');
      ctx.fillStyle = clearGrad;
      ctx.fillRect(-200, -160, W + 400, H + 320);

      // Soft feathered snowdrift pillows (radial gradients, no hard ellipse borders)
      for (var di = 0; di < drifts.length; di++) {
        var dr = drifts[di];
        ctx.save();
        ctx.translate(dr.x, dr.y);
        ctx.scale(1, dr.ry / dr.rx);
        var dg = ctx.createRadialGradient(0, 0, 4, 0, 0, dr.rx);
        dg.addColorStop(0, 'rgba(208, 232, 248, 0.08)');
        dg.addColorStop(0.6, 'rgba(208, 232, 248, 0.03)');
        dg.addColorStop(1, 'rgba(208, 232, 248, 0)');
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(0, 0, dr.rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Soft curved trodden snow path from START clearing toward SHELTER
      ctx.save();
      ctx.strokeStyle = 'rgba(218, 236, 248, 0.08)';
      ctx.lineWidth = 44;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(START.x, START.y);
      ctx.bezierCurveTo(W * 0.34, H * 0.78, W * 0.56, H * 0.28, SHELTER.x, SHELTER.y + 24);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(248, 230, 185, 0.05)';
      ctx.lineWidth = 22;
      ctx.stroke();
      ctx.restore();

      // Player snow footprints trail
      for (var fp = 0; fp < g.footprints.length; fp++) {
        var f = g.footprints[fp];
        ctx.fillStyle = 'rgba(8, 20, 30, ' + (f.life * 0.36).toFixed(2) + ')';
        ctx.beginPath();
        ctx.ellipse(f.x, f.y, 3.2, 2.0, f.ang, 0, Math.PI * 2);
        ctx.fill();
      }

      // Outer border forest trees (behind and around clearing)
      for (var bi = 0; bi < borderTrees.length; bi++) {
        var bt = borderTrees[bi];
        drawPineTree(bt.x, bt.y, bt.s, bt.tone, bt.phase, g.displayStorm, tick, g.settings.reducedMotion);
      }

      // Clearing pine trees
      for (var ti = 0; ti < clearingTrees.length; ti++) {
        var ct = clearingTrees[ti];
        drawPineTree(ct.x, ct.y, ct.s, ct.tone, ct.phase, g.displayStorm, tick, g.settings.reducedMotion);
      }

      // Soft golden guiding stepping-stones to next objective
      if (g.state === 'playing' && g.nearestTarget) {
        var tl = g.nearestTarget;
        var fdx = tl.x - g.player.x;
        var fdy = tl.y - g.player.y;
        var fdist = Math.sqrt(fdx * fdx + fdy * fdy);
        var fsteps = Math.floor(fdist / 28);
        var brightGuide = g.hintTime > 0 || g.isTutorial;
        for (var fi2 = 1; fi2 < fsteps; fi2++) {
          var frac2 = fi2 / fsteps;
          var gx = g.player.x + fdx * frac2;
          var gy = g.player.y + fdy * frac2;
          var wave = 0.28 + 0.42 * Math.sin(tick * 0.12 - fi2 * 0.8);
          var alpha = brightGuide ? Math.max(0.28, wave * 0.95) : Math.max(0.1, wave * 0.55);
          ctx.fillStyle = 'rgba(255, 214, 102, ' + alpha.toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(gx, gy, (brightGuide ? 4.2 : 2.8) * (0.75 + 0.25 * Math.sin(tick * 0.12 - fi2 * 0.8)), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Ambient drifting warm forest motes
      for (var mi = 0; mi < motes.length; mi++) {
        var m = motes[mi];
        var ma2 = 0.2 + 0.5 * Math.abs(Math.sin(tick * 0.02 * m.s + m.p));
        ctx.fillStyle = 'rgba(255, 224, 138, ' + ma2.toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(m.x + Math.sin(tick * 0.012 + m.p) * 7, m.y + Math.cos(tick * 0.014 + m.p) * 5, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Collectible lanterns
      for (var li = 0; li < g.lights.length; li++) {
        var L = g.lights[li];
        if (!L.taken) {
          drawLantern(L, tick, g.warmth, g.hintTime, Boolean(L.first || g.isTutorial));
        }
      }

      // Golden bonus starlight
      if (g.bonus && g.state === 'playing') {
        drawBonus(g.bonus, g.bonusTimer, tick);
      }

      // Cozy log cabin shelter
      drawShelter(g);

      // Frost-wisp shadows
      for (var shi = 0; shi < g.shadows.length; shi++) {
        drawShadow(g.shadows[shi], tick);
      }

      // Maya & Rosa (inside cabin on Epilogue finish)
      if (g.state !== 'finished') {
        drawPlayer(g);
      }

      // Warm ember particles
      for (var pi = 0; pi < g.particles.length; pi++) {
        var p = g.particles[pi];
        ctx.fillStyle = p.color || ('rgba(255, 222, 120, ' + Math.max(0, p.life).toFixed(2) + ')');
        if (!p.color) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.8 * p.life + 0.6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.6 * p.life + 0.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Celebration confetti ribbons
      for (var ci = 0; ci < g.confetti.length; ci++) {
        var c = g.confetti[ci];
        ctx.fillStyle = c.c;
        ctx.fillRect(c.x, c.y, c.r, c.r * 0.55);
      }

      // Crisp world floaters (zero emojis!)
      for (var fli = 0; fli < g.floaters.length; fli++) {
        var fl = g.floaters[fli];
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, fl.life * 1.25));
        ctx.font = '700 13px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(10, 20, 28, 0.72)';
        ctx.fillText(fl.text, fl.x + 1, fl.y + 1);
        ctx.fillStyle = fl.color || '#ffd970';
        ctx.fillText(fl.text, fl.x, fl.y);
        ctx.restore();
      }

      // Scarf Moment cinematic overlay inside world coordinates
      if (g.scarfBeat > 0) {
        drawScarfMomentOverlay(g);
      }

      ctx.restore(); // Exit World Space

      // 7. Full-viewport parallax snowfall & storm wind streaks
      var snowCount = Math.floor(50 + g.displayStorm * 185);
      var speedMult = g.settings.reducedMotion ? 0.35 : (0.55 + g.displayStorm * 1.7);
      var windDrift = g.settings.reducedMotion ? 0.0002 : (0.00035 + g.displayStorm * 0.0019);

      for (var sfi = 0; sfi < snowCount && sfi < flakes.length; sfi++) {
        var flk = flakes[sfi];
        flk.v += flk.vy * speedMult;
        flk.u += Math.sin(tick * 0.015 + flk.p) * 0.00022 - windDrift * (0.6 + flk.layer * 0.35);
        if (flk.v > 1.02) { flk.v = -0.02; flk.u = Math.random(); }
        if (flk.u < -0.02) flk.u = 1.02;
        if (flk.u > 1.02) flk.u = -0.02;

        var alphaF = flk.layer === 0 ? 0.35 : flk.layer === 1 ? 0.58 : 0.82;
        ctx.fillStyle = 'rgba(236, 246, 255, ' + (alphaF * (0.7 + g.displayStorm * 0.3)).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(flk.u * vw, flk.v * vh, flk.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (g.displayStorm > 0.52 && !g.settings.reducedMotion) {
        ctx.strokeStyle = 'rgba(220, 240, 255, ' + ((g.displayStorm - 0.52) * 0.35).toFixed(2) + ')';
        ctx.lineWidth = 1.3;
        for (var ws = 0; ws < 8; ws++) {
          var wy = ((ws * 97 + tick * 2.4) % (vh + 40)) - 20;
          var wx = vw - (((ws * 193 + tick * 7.2) % (vw + 140)) - 60);
          ctx.beginPath();
          ctx.moveTo(wx, wy);
          ctx.lineTo(wx - 44, wy + 7);
          ctx.stroke();
        }
      }

      // 8. Atmospheric vignette + fever glow + cold frost edges + warm collect flash
      if (g.combo >= 3) {
        var fevG = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.34, vw / 2, vh / 2, Math.max(vw, vh) * 0.72);
        fevG.addColorStop(0, 'rgba(240, 130, 40, 0)');
        fevG.addColorStop(1, 'rgba(235, 110, 35, 0.16)');
        ctx.fillStyle = fevG;
        ctx.fillRect(0, 0, vw, vh);
      }

      var darkVig = Math.max(0.08, 0.42 - bright * 0.28 + g.displayStorm * 0.08);
      var vig = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.32, vw / 2, vh / 2, Math.max(vw, vh) * 0.78);
      vig.addColorStop(0, 'rgba(4, 12, 18, 0)');
      vig.addColorStop(1, 'rgba(4, 12, 18, ' + Math.min(0.62, darkVig).toFixed(2) + ')');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, vw, vh);

      if (g.state === 'playing' && g.warmth < 35) {
        var frostAlpha = ((35 - g.warmth) / 35) * 0.42;
        var frostG = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.28, vw / 2, vh / 2, Math.max(vw, vh) * 0.72);
        frostG.addColorStop(0, 'rgba(145, 205, 248, 0)');
        frostG.addColorStop(1, 'rgba(145, 205, 248, ' + frostAlpha.toFixed(2) + ')');
        ctx.fillStyle = frostG;
        ctx.fillRect(0, 0, vw, vh);
      }

      if (g.collectFlash > 0 && !g.settings.reducedMotion) {
        ctx.fillStyle = 'rgba(255, 204, 86, ' + (Math.max(0, g.collectFlash) * 0.14).toFixed(3) + ')';
        ctx.fillRect(0, 0, vw, vh);
      }

      ctx.restore();
    }

    return {
      resize: resize,
      render: render,
      screenToWorld: screenToWorld,
      getView: function () { return view; },
      getClearingTrees: function () { return clearingTrees; }
    };
  }

  NS.createRenderer = createRenderer;
})(window);
