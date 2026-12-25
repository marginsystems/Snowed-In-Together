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

  function hexToRgb(hex) {
    var m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '#0a1624');
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [10, 22, 36];
  }

  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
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

  function createRenderer(canvas, playArea) {
    var ctx = canvas.getContext('2d');
    var W = NS.WORLD.W;
    var H = NS.WORLD.H;
    var START = NS.WORLD.START;
    var SHELTER = NS.WORLD.SHELTER;
    var BL_SCALE = 0.05; // 960x540 px -> 48m x 27m for bounce-light

    var view = {
      width: W,
      height: H,
      dpr: 1,
      scale: 1,
      offsetX: 0,
      offsetY: 0
    };

    // Preload offline Blender 4.4.3 Cycles biome lightmaps
    var lightmapImages = {};
    (NS.BIOMES || []).forEach(function (b) {
      var img = new Image();
      img.decoding = 'async';
      img.src = b.lightmap;
      lightmapImages[b.id] = img;
    });

    // Offscreen quarter-res additive bloom buffer (240x135) for warm lantern/brazier/hearth halation
    var BLOOM_W = 240;
    var BLOOM_H = 135;
    var bloomCanvas = document.createElement('canvas');
    bloomCanvas.width = BLOOM_W;
    bloomCanvas.height = BLOOM_H;
    var bloomCtx = bloomCanvas.getContext('2d');
    var supportsFilter = Boolean(bloomCtx && 'filter' in bloomCtx);

    var FOG_PALETTES = [
      [112, 168, 214], // 0: Midnight Pines (cool moonlit mist)
      [116, 206, 232], // 1: Frozen Brook (icy brook mist)
      [142, 158, 224], // 2: Howling Ridge (slate-violet ridge haze)
      [102, 212, 206], // 3: Shattered Lake (frosty turquoise lake vapor)
      [226, 174, 186]  // 4: Alpine Dawn (rose-lavender morning valley mist)
    ];

    // Offscreen bounce-light irradiance field (120x68 smoothly upscaled over Cycles terrain)
    var BL_W = 120;
    var BL_H = 68;
    var bounceCanvas = document.createElement('canvas');
    bounceCanvas.width = BL_W;
    bounceCanvas.height = BL_H;
    var bounceCtx = bounceCanvas.getContext('2d');
    var bounceImgData = bounceCtx.createImageData(BL_W, BL_H);
    var bounceVolume = null;
    var lastBakeStats = null;

    function rebakeBounceField(g) {
      var bl = NS.bounceLight;
      if (!bl || typeof bl.bakeBounceLight !== 'function') {
        g.bounceDirty = false;
        return;
      }
      var biome = g.biome || NS.BIOMES[0];
      var lights = [];

      // Cabin hearth bounce light (warmer & stronger when shelter opens!)
      var hearthPower = g.state === 'finished' ? 74 : g.shelterActive ? 54 : 26;
      lights.push({
        kind: 'point',
        position: [SHELTER.x * BL_SCALE, 1.35, (SHELTER.y + 24) * BL_SCALE],
        color: [1.0, 0.72, 0.34],
        power: hearthPower,
        reach: g.shelterActive ? 17 : 12
      });

      // Uncollected warm forest lanterns
      for (var li = 0; li < g.lights.length; li++) {
        var L = g.lights[li];
        if (L.taken) continue;
        lights.push({
          kind: 'point',
          position: [L.x * BL_SCALE, 0.9, L.y * BL_SCALE],
          color: [1.0, 0.76, 0.36],
          power: 16,
          reach: 9.5
        });
      }

      // Ignited Ancient Stone Braziers (strong multi-bounce golden sanctuaries!)
      for (var bi = 0; bi < g.braziers.length; bi++) {
        var bz = g.braziers[bi];
        if (!bz.lit) continue;
        lights.push({
          kind: 'point',
          position: [bz.x * BL_SCALE, 1.25, bz.y * BL_SCALE],
          color: [1.0, 0.62, 0.24],
          power: 58,
          reach: 17.5
        });
      }

      // Optional Golden Starlight
      if (g.bonus) {
        lights.push({
          kind: 'point',
          position: [g.bonus.x * BL_SCALE, 1.0, g.bonus.y * BL_SCALE],
          color: [0.55, 1.0, 0.88],
          power: 22,
          reach: 10
        });
      }

      // 3D blockers for trees & stone windbreaks so bounce-light casts real occluded GI shadows!
      var blockers = [];
      var trees = biome.trees || [];
      for (var ti = 0; ti < trees.length; ti++) {
        var t = trees[ti];
        var tr = 11 * t.s * BL_SCALE;
        blockers.push({
          minX: t.x * BL_SCALE - tr,
          maxX: t.x * BL_SCALE + tr,
          minY: 0,
          maxY: 3.4 * t.s,
          minZ: t.y * BL_SCALE - tr,
          maxZ: t.y * BL_SCALE + tr
        });
      }
      for (var wi = 0; wi < g.windbreaks.length; wi++) {
        var wb = g.windbreaks[wi];
        var rx = wb.rx * 0.85 * BL_SCALE;
        var ry = wb.ry * 0.85 * BL_SCALE;
        blockers.push({
          minX: wb.x * BL_SCALE - rx,
          maxX: wb.x * BL_SCALE + rx,
          minY: 0,
          maxY: 2.3,
          minZ: wb.y * BL_SCALE - ry,
          maxZ: wb.y * BL_SCALE + ry
        });
      }

      bounceVolume = bl.bakeBounceLight({
        lights: lights,
        blockers: blockers,
        settings: {
          bounds: { minX: 0, maxX: W * BL_SCALE, minZ: 0, maxZ: H * BL_SCALE },
          pageMetres: 12,
          innerCells: 8,
          dirInnerCells: 4,
          heights: [0.5, 1.6, 3.2, 5.4],
          includeAutoBounce: true,
          autoBounce: { floorAlbedo: 0.56, wallAlbedo: 0.44 }
        }
      });
      lastBakeStats = bounceVolume ? bounceVolume.stats : null;

      // Sample ground-plane bounce irradiance into 120x68 texture
      var data = bounceImgData.data;
      var idx = 0;
      for (var y = 0; y < BL_H; y++) {
        var wz = ((y + 0.5) / BL_H) * H * BL_SCALE;
        for (var x = 0; x < BL_W; x++) {
          var wx = ((x + 0.5) / BL_W) * W * BL_SCALE;
          var s = bl.sampleBounceVolume(bounceVolume, wx, 0.55, wz, 0, 1, 0);
          var diff = s && Array.isArray(s.diffuse) && s.diffuse.length >= 3 ? s.diffuse : null;
          var irr = s && Array.isArray(s.irradiance) && s.irradiance.length >= 3 ? s.irradiance : null;
          var r = (diff ? (diff[0] || 0) : 0) * 0.96 + (irr ? (irr[0] || 0) : 0) * 0.12;
          var gr = (diff ? (diff[1] || 0) : 0) * 0.88 + (irr ? (irr[1] || 0) : 0) * 0.1;
          var b = (diff ? (diff[2] || 0) : 0) * 0.78 + (irr ? (irr[2] || 0) : 0) * 0.08;
          // Filmic knee keeps rich warm golden-amber hue without blowing out to white
          r = Number.isFinite(r) && r > 0 ? r / (1 + r * 0.98) : 0;
          gr = Number.isFinite(gr) && gr > 0 ? gr / (1 + gr * 1.05) : 0;
          b = Number.isFinite(b) && b > 0 ? b / (1 + b * 1.12) : 0;
          data[idx] = Math.min(255, Math.round(r * 255));
          data[idx + 1] = Math.min(255, Math.round(gr * 255));
          data[idx + 2] = Math.min(255, Math.round(b * 255));
          // Ease the additive light into the perimeter snow at the field edge.
          var edge = Math.min(x, y, BL_W - 1 - x, BL_H - 1 - y);
          data[idx + 3] = 255 * Math.min(1, edge / 6);
          idx += 4;
        }
      }
      bounceCtx.putImageData(bounceImgData, 0, 0);
      g.bounceDirty = false;
    }

    function sampleWarmRim(wx, wy, px, py, flareFlash) {
      var r = 0;
      var gr = 0;
      var b = 0;
      var dirX = 0;
      var dirY = 0;
      if (bounceVolume && NS.bounceLight && typeof NS.bounceLight.sampleBounceVolume === 'function') {
        var s = NS.bounceLight.sampleBounceVolume(bounceVolume, wx * BL_SCALE, 1.0, wy * BL_SCALE, 0, 0.85, 0.5);
        var irr = s && Array.isArray(s.irradiance) && s.irradiance.length >= 3 ? s.irradiance : null;
        var dir = s && Array.isArray(s.direction) && s.direction.length >= 3 ? s.direction : null;
        if (irr) {
          r += (Number.isFinite(irr[0]) ? irr[0] : 0) * 0.32;
          gr += (Number.isFinite(irr[1]) ? irr[1] : 0) * 0.28;
          b += (Number.isFinite(irr[2]) ? irr[2] : 0) * 0.22;
        }
        if (dir) {
          dirX += Number.isFinite(dir[0]) ? dir[0] : 0;
          dirY += Number.isFinite(dir[2]) ? dir[2] : 0;
        }
      }
      // Contribution from Maya & Rosa's moving lantern
      var ldx = px - wx;
      var ldy = py - wy;
      var ld = Math.hypot(ldx, ldy);
      var range = 195 + flareFlash * 160;
      if (ld < range && ld > 1) {
        var falloff = Math.pow(1 - ld / range, 1.8) * (0.95 + flareFlash * 0.9);
        r += falloff * 1.0;
        gr += falloff * 0.72;
        b += falloff * 0.34;
        dirX += (ldx / ld) * falloff;
        dirY += (ldy / ld) * falloff;
      }
      var strength = Math.min(1, Math.max(r, gr, b));
      return { r: Math.min(1, r), g: Math.min(1, gr), b: Math.min(1, b), strength: strength, dirX: dirX, dirY: dirY };
    }

    // Deterministic perimeter trees, stars, snowfall & ambient fireflies
    var rng = makeRng(20261215);
    var borderTrees = [];
    for (var bi = 0; bi < 88; bi++) {
      var side = bi % 4;
      var bx, by;
      if (side === 0) {
        bx = -340 + rng() * 316;
        by = -180 + rng() * (H + 360);
      } else if (side === 1) {
        bx = W + 24 + rng() * 316;
        by = -180 + rng() * (H + 360);
      } else if (side === 2) {
        bx = -260 + rng() * (W + 520);
        by = -220 + rng() * 200;
      } else {
        bx = -260 + rng() * (W + 520);
        by = H + 28 + rng() * 200;
      }
      borderTrees.push({
        x: bx,
        y: by,
        s: 0.86 + rng() * 0.7,
        tone: rng(),
        phase: rng() * 6.28
      });
    }
    borderTrees.sort(function (a, b) { return a.y - b.y; });

    var stars = [];
    for (var si = 0; si < 76; si++) {
      stars.push({
        u: rng(),
        v: rng() * 0.42,
        r: 0.7 + rng() * 1.35,
        p: rng() * 6.28,
        sp: 0.018 + rng() * 0.03
      });
    }

    var flakes = [];
    for (var fi = 0; fi < 260; fi++) {
      var layer = fi < 100 ? 0 : fi < 195 ? 1 : 2;
      flakes.push({
        u: rng(),
        v: rng(),
        layer: layer,
        r: layer === 0 ? 0.9 + rng() * 0.9 : layer === 1 ? 1.4 + rng() * 1.3 : 2.1 + rng() * 1.5,
        vy: layer === 0 ? 0.0007 + rng() * 0.0005 : layer === 1 ? 0.0012 + rng() * 0.0008 : 0.0019 + rng() * 0.0011,
        p: rng() * 6.28
      });
    }

    var motes = [];
    for (var mi = 0; mi < 32; mi++) {
      motes.push({
        x: rng() * W,
        y: rng() * H,
        p: rng() * 6.28,
        s: 0.25 + rng() * 0.55
      });
    }

    // Drifting multi-layer atmospheric valley mist banks (back ground-hugging + subtle foreground wisps)
    var fogBanks = [];
    for (var fgi = 0; fgi < 20; fgi++) {
      fogBanks.push({
        x: rng() * (W + 320) - 160,
        y: 35 + rng() * (H - 55),
        rx: 130 + rng() * 175,
        ry: 38 + rng() * 54,
        speed: 0.14 + rng() * 0.24,
        alpha: fgi < 14 ? (0.065 + rng() * 0.055) : (0.045 + rng() * 0.04),
        phase: rng() * 6.28,
        fg: fgi >= 14
      });
    }

    // Diamond-dust snow crystal glints catching moonlight and warm lanterns across the snowfield
    var diamondDust = [];
    for (var ddi = 0; ddi < 58; ddi++) {
      diamondDust.push({
        x: 24 + rng() * (W - 48),
        y: 28 + rng() * (H - 56),
        p: rng() * 6.28,
        sp: 0.035 + rng() * 0.065
      });
    }

    function drawAtmosphericFog(g, isForeground) {
      var biome = g.biome || NS.BIOMES[0];
      var col = FOG_PALETTES[biome.id] || FOG_PALETTES[0];
      var tick = g.tick;
      var moveMult = g.settings.reducedMotion ? 0.12 : (1 + g.displayStorm * 0.9 + (g.windPhase === 'gust' ? g.windStrength * 2.2 : 0));
      var dirSign = g.windCfg && g.windDirX < 0 ? -1 : 1;
      var fogBoost = 0.85 + g.displayStorm * 0.45;

      ctx.save();
      for (var i = 0; i < fogBanks.length; i++) {
        var fb = fogBanks[i];
        if (fb.fg !== isForeground) continue;
        var span = W + fb.rx * 2 + 120;
        var rawX = fb.x + dirSign * tick * fb.speed * moveMult;
        var fx = (((rawX + fb.rx + 60) % span) + span) % span - fb.rx - 60;
        var fy = fb.y + Math.sin(tick * 0.008 + fb.phase) * 8;
        var a = Math.min(0.18, fb.alpha * fogBoost * (0.82 + 0.18 * Math.sin(tick * 0.012 + fb.phase)));

        ctx.save();
        ctx.translate(fx, fy);
        ctx.scale(1, fb.ry / fb.rx);
        var fg = ctx.createRadialGradient(0, 0, fb.rx * 0.08, 0, 0, fb.rx);
        fg.addColorStop(0, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + a.toFixed(3) + ')');
        fg.addColorStop(0.55, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (a * 0.44).toFixed(3) + ')');
        fg.addColorStop(1, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(0, 0, fb.rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    function drawDiamondDust(g) {
      var tick = g.tick;
      ctx.save();
      for (var i = 0; i < diamondDust.length; i++) {
        var dd = diamondDust[i];
        var glint = Math.pow(Math.max(0, Math.sin(tick * dd.sp + dd.p)), 6);
        if (glint < 0.08) continue;
        var dPlayer = Math.hypot(dd.x - g.player.x, dd.y - g.player.y);
        var warmBias = dPlayer < 175 ? (1 - dPlayer / 175) : 0;
        var alpha = glint * (0.28 + warmBias * 0.55);
        ctx.fillStyle = warmBias > 0.35
          ? 'rgba(255, 236, 178, ' + alpha.toFixed(2) + ')'
          : 'rgba(218, 240, 255, ' + alpha.toFixed(2) + ')';
        var sz = 1.0 + glint * 1.4;
        ctx.fillRect(dd.x - sz * 0.5, dd.y - sz * 0.5, sz, sz);
      }
      ctx.restore();
    }

    function renderWorldBloom(g) {
      if (!bloomCtx) return;
      var sx = BLOOM_W / W;
      var sy = BLOOM_H / H;
      var tick = g.tick;

      bloomCtx.save();
      bloomCtx.globalCompositeOperation = 'source-over';
      bloomCtx.clearRect(0, 0, BLOOM_W, BLOOM_H);
      bloomCtx.globalCompositeOperation = 'lighter';

      function spot(wx, wy, rad, r, gr, b, alpha) {
        var bx = wx * sx;
        var by = wy * sy;
        var br = Math.max(4, rad * sx);
        var grad = bloomCtx.createRadialGradient(bx, by, br * 0.06, bx, by, br);
        grad.addColorStop(0, 'rgba(' + r + ',' + gr + ',' + b + ',' + alpha.toFixed(3) + ')');
        grad.addColorStop(0.45, 'rgba(' + r + ',' + gr + ',' + b + ',' + (alpha * 0.42).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(' + r + ',' + gr + ',' + b + ',0)');
        bloomCtx.fillStyle = grad;
        bloomCtx.beginPath();
        bloomCtx.arc(bx, by, br, 0, Math.PI * 2);
        bloomCtx.fill();
      }

      // Cabin hearth & windows bloom
      var cabPulse = 1 + Math.sin(tick * 0.08) * 0.06;
      spot(SHELTER.x, SHELTER.y + 12, (g.shelterActive || g.state === 'finished' ? 148 : 96) * cabPulse, 255, 188, 84, g.shelterActive || g.state === 'finished' ? 0.58 : 0.32);

      // Lit ancient stone braziers bloom
      for (var bi = 0; bi < g.braziers.length; bi++) {
        var bz = g.braziers[bi];
        if (!bz.lit) continue;
        var bp = 1 + Math.sin(tick * 0.14 + bi * 2.1) * 0.07;
        spot(bz.x, bz.y - 4, (132 + bz.litFlash * 60) * bp, 255, 162, 64, 0.54 + bz.litFlash * 0.25);
      }

      // Collectible forest lanterns bloom
      for (var li = 0; li < g.lights.length; li++) {
        var L = g.lights[li];
        if (L.taken) continue;
        var lp = 1 + Math.sin(tick * 0.09 + L.p) * 0.08;
        spot(L.x, L.y - 2, 66 * lp, 255, 206, 98, 0.42);
      }

      // Maya & Rosa's swinging lantern bloom
      if (g.state !== 'finished') {
        var pRad = 96 + (g.holding ? 28 : 0) + (g.combo >= 3 ? 26 : 0) + g.flareFlash * 125;
        spot(g.player.x, g.player.y + 2, pRad, 255, 208, 108, 0.44 + g.flareFlash * 0.32);
      }

      // Golden starlight bonus bloom
      if (g.bonus && g.state === 'playing') {
        spot(g.bonus.x, g.bonus.y, 76, 152, 246, 224, 0.5);
      }

      // Lantern Flare expanding shockwave bloom
      if (g.flareWave) {
        spot(g.flareWave.x, g.flareWave.y, g.flareWave.r * 1.12, 255, 218, 118, g.flareWave.life * 0.52);
      }

      // Subtle eerie bloom around shadow & stalker wisps
      for (var si = 0; si < g.shadows.length; si++) {
        var sh = g.shadows[si];
        if (sh.banished > 0) continue;
        if (sh.stalker) spot(sh.x, sh.y - 2, 54, 186, 108, 255, sh.alert > 0 ? 0.44 : 0.24);
        else if (sh.chaser) spot(sh.x, sh.y - 2, 48, 244, 102, 112, 0.3);
        else spot(sh.x, sh.y - 2, 34, 122, 206, 255, 0.16);
      }

      bloomCtx.restore();

      // Composite soft blurred bloom over the scene
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.imageSmoothingEnabled = true;
      if (supportsFilter && !g.settings.reducedMotion) {
        ctx.filter = 'blur(7px)';
        ctx.globalAlpha = 0.68;
        ctx.drawImage(bloomCanvas, 0, 0, W, H);
        ctx.filter = 'none';
      } else {
        ctx.globalAlpha = 0.52;
        ctx.drawImage(bloomCanvas, 0, 0, W, H);
      }
      ctx.restore();
    }

    function drawEdgeBloom(g, vw, vh, bright) {
      var biome = g.biome || NS.BIOMES[0];
      var aur = biome.aurora || [82, 212, 198];
      var moon = biome.moonTint || [130, 186, 244];
      var litBraziers = 0;
      for (var i = 0; i < g.braziers.length; i++) {
        if (g.braziers[i].lit) litBraziers++;
      }
      var warmStrength = Math.min(
        0.22,
        0.065 + (g.nearBrazier ? 0.055 : 0) + litBraziers * 0.015 + (g.holding ? 0.04 : 0) + (g.combo >= 3 ? 0.045 : 0) + (g.shelterActive ? 0.035 : 0) + g.flareFlash * 0.1
      );
      var coolStrength = Math.min(0.16, 0.085 + g.displayStorm * 0.05);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // Cool moonlight & aurora halation blooming softly along top screen corners & horizon edges
      var topLeft = ctx.createRadialGradient(0, 0, 12, 0, 0, Math.max(vw, vh) * 0.52);
      topLeft.addColorStop(0, 'rgba(' + moon[0] + ',' + moon[1] + ',' + moon[2] + ',' + coolStrength.toFixed(3) + ')');
      topLeft.addColorStop(0.5, 'rgba(' + aur[0] + ',' + aur[1] + ',' + aur[2] + ',' + (coolStrength * 0.36).toFixed(3) + ')');
      topLeft.addColorStop(1, 'rgba(' + aur[0] + ',' + aur[1] + ',' + aur[2] + ',0)');
      ctx.fillStyle = topLeft;
      ctx.fillRect(0, 0, vw, vh);

      // Warm golden cabin-hearth edge bloom radiating softly from the upper-right corner
      var topRight = ctx.createRadialGradient(vw, 0, 10, vw, 0, Math.max(vw, vh) * 0.48);
      topRight.addColorStop(0, 'rgba(255, 196, 98, ' + (warmStrength * (0.85 + bright * 0.45)).toFixed(3) + ')');
      topRight.addColorStop(0.52, 'rgba(246, 152, 64, ' + (warmStrength * 0.28).toFixed(3) + ')');
      topRight.addColorStop(1, 'rgba(246, 152, 64, 0)');
      ctx.fillStyle = topRight;
      ctx.fillRect(0, 0, vw, vh);

      // Subtle warm lantern rim bloom hugging the bottom corners (amplified by braziers / Fever / Flare)
      var botGlow = ctx.createRadialGradient(vw * 0.5, vh * 1.12, vw * 0.12, vw * 0.5, vh * 1.12, Math.max(vw, vh) * 0.68);
      botGlow.addColorStop(0, 'rgba(255, 188, 86, ' + (warmStrength * 0.62).toFixed(3) + ')');
      botGlow.addColorStop(0.55, 'rgba(240, 146, 58, ' + (warmStrength * 0.2).toFixed(3) + ')');
      botGlow.addColorStop(1, 'rgba(240, 146, 58, 0)');
      ctx.fillStyle = botGlow;
      ctx.fillRect(0, 0, vw, vh);

      // Crisp ultra-soft inner edge rim bloom along left and right borders
      var edgeW = Math.max(46, vw * 0.08);
      var leftEdge = ctx.createLinearGradient(0, 0, edgeW, 0);
      leftEdge.addColorStop(0, 'rgba(' + moon[0] + ',' + moon[1] + ',' + moon[2] + ',' + (coolStrength * 0.65).toFixed(3) + ')');
      leftEdge.addColorStop(1, 'rgba(' + moon[0] + ',' + moon[1] + ',' + moon[2] + ',0)');
      ctx.fillStyle = leftEdge;
      ctx.fillRect(0, 0, edgeW, vh);

      var rightEdge = ctx.createLinearGradient(vw, 0, vw - edgeW, 0);
      rightEdge.addColorStop(0, 'rgba(255, 194, 108, ' + (warmStrength * 0.55).toFixed(3) + ')');
      rightEdge.addColorStop(1, 'rgba(255, 194, 108, 0)');
      ctx.fillStyle = rightEdge;
      ctx.fillRect(vw - edgeW, 0, edgeW, vh);

      ctx.restore();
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

      // Keep the full-screen background. Fit the walkable field between the controls.
      var area = playArea && playArea.getBoundingClientRect();
      if (!area || !area.width || !area.height) {
        area = { left: 12, top: 48, width: vw - 24, height: vh - 100 };
      }
      var availW = area.width;
      var availH = area.height;
      var scale = Math.min(availW / W, availH / H);

      view.width = vw;
      view.height = vh;
      view.dpr = dpr;
      view.scale = scale;
      view.offsetX = area.left + (availW - W * scale) * 0.5;
      view.offsetY = area.top + (availH - H * scale) * 0.5;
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

    // Casts a dynamic soft shadow wedge behind an obstacle away from a live light source
    function drawDynamicShadowWedge(ox, oy, radius, lightX, lightY, maxRange, intensity) {
      var dx = ox - lightX;
      var dy = oy - lightY;
      var dist = Math.hypot(dx, dy);
      if (dist < 14 || dist > maxRange) return;
      var fade = (1 - dist / maxRange);
      var alpha = Math.min(0.46, fade * fade * intensity);
      if (alpha < 0.025) return;

      var ang = Math.atan2(dy, dx);
      var len = Math.min(148, 36 + (1 - dist / maxRange) * 95);
      var perpX = -Math.sin(ang);
      var perpY = Math.cos(ang);
      var ex = ox + Math.cos(ang) * len;
      var ey = oy + Math.sin(ang) * len;
      var farR = radius * 1.95;

      var grad = ctx.createLinearGradient(ox, oy, ex, ey);
      grad.addColorStop(0, 'rgba(3, 8, 18, ' + alpha.toFixed(3) + ')');
      grad.addColorStop(0.65, 'rgba(4, 10, 22, ' + (alpha * 0.42).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(4, 10, 22, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(ox + perpX * radius, oy + perpY * radius);
      ctx.lineTo(ex + perpX * farR, ey + perpY * farR);
      ctx.lineTo(ex - perpX * farR, ey - perpY * farR);
      ctx.lineTo(ox - perpX * radius, oy - perpY * radius);
      ctx.closePath();
      ctx.fill();
    }

    function drawSnowDrifts(g) {
      for (var i = 0; i < g.drifts.length; i++) {
        var d = g.drifts[i];
        ctx.save();
        ctx.translate(d.x, d.y);

        // Soft pillow mound shadow & snowy rim
        ctx.scale(1, d.ry / d.rx);
        var grad = ctx.createRadialGradient(-d.rx * 0.16, -d.rx * 0.18, d.rx * 0.08, 0, 0, d.rx);
        grad.addColorStop(0, 'rgba(224, 240, 255, 0.24)');
        grad.addColorStop(0.55, 'rgba(182, 214, 242, 0.14)');
        grad.addColorStop(0.88, 'rgba(130, 174, 214, 0.06)');
        grad.addColorStop(1, 'rgba(130, 174, 214, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, d.rx, 0, Math.PI * 2);
        ctx.fill();

        // Crisp sastrugi wind-carved crest lines
        ctx.strokeStyle = 'rgba(232, 246, 255, 0.28)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, d.rx * 0.62, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(190, 224, 248, 0.18)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, d.rx * 0.16, d.rx * 0.42, Math.PI * 1.18, Math.PI * 1.82);
        ctx.stroke();

        ctx.restore();
      }
    }

    function drawIceZones(g) {
      var tick = g.tick;
      for (var i = 0; i < g.iceZones.length; i++) {
        var iz = g.iceZones[i];
        ctx.save();
        ctx.translate(iz.x, iz.y);

        if (iz.broken > 0) {
          // Dark frigid water hole with floating shattered ice shards + refreeze edge
          ctx.beginPath();
          ctx.ellipse(0, 0, iz.rx * 0.94, iz.ry * 0.94, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(4, 16, 30, 0.88)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(164, 224, 252, 0.65)';
          ctx.lineWidth = 2;
          ctx.setLineDash([7, 5]);
          ctx.stroke();
          ctx.setLineDash([]);

          // Floating ice chunks
          ctx.fillStyle = 'rgba(182, 232, 255, 0.55)';
          for (var sh = 0; sh < 5; sh++) {
            var sa = sh * 1.25 + tick * 0.008;
            var sx = Math.cos(sa) * iz.rx * 0.45;
            var sy = Math.sin(sa) * iz.ry * 0.45;
            ctx.beginPath();
            ctx.moveTo(sx - 8, sy - 3);
            ctx.lineTo(sx + 6, sy - 6);
            ctx.lineTo(sx + 9, sy + 4);
            ctx.lineTo(sx - 5, sy + 5);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          continue;
        }

        // Specular moonlight & lantern reflection sheen inside frozen ice basin
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(0, 0, iz.rx * 0.96, iz.ry * 0.96, 0, 0, Math.PI * 2);
        ctx.clip();

        // Subtle reflective ice sheen moving with player lantern
        var gx = Math.max(-iz.rx * 0.7, Math.min(iz.rx * 0.7, (g.player.x - iz.x) * 0.42));
        var gy = Math.max(-iz.ry * 0.7, Math.min(iz.ry * 0.7, (g.player.y - iz.y) * 0.42));
        var glint = ctx.createRadialGradient(gx, gy, 4, gx, gy, Math.max(iz.rx, iz.ry) * 0.95);
        glint.addColorStop(0, 'rgba(255, 228, 152, 0.24)');
        glint.addColorStop(0.45, iz.thin ? 'rgba(116, 222, 255, 0.16)' : 'rgba(90, 186, 240, 0.12)');
        glint.addColorStop(1, 'rgba(30, 80, 128, 0)');
        ctx.fillStyle = glint;
        ctx.fillRect(-iz.rx, -iz.ry, iz.rx * 2, iz.ry * 2);

        // Diagonal icy specular highlight bands
        ctx.strokeStyle = iz.thin ? 'rgba(184, 240, 255, 0.24)' : 'rgba(170, 224, 255, 0.18)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-iz.rx * 0.65, -iz.ry * 0.35);
        ctx.lineTo(-iz.rx * 0.15, iz.ry * 0.45);
        ctx.moveTo(iz.rx * 0.05, -iz.ry * 0.55);
        ctx.lineTo(iz.rx * 0.52, iz.ry * 0.25);
        ctx.stroke();

        // Thin-ice warning crystalline cracks (grow dramatically as player lingers!)
        if (iz.thin) {
          var crackFrac = Math.min(1, iz.crack / 1.15);
          var baseAlpha = 0.26 + crackFrac * 0.72;
          ctx.strokeStyle = crackFrac > 0.45
            ? 'rgba(220, 248, 255, ' + baseAlpha.toFixed(2) + ')'
            : 'rgba(148, 224, 255, ' + baseAlpha.toFixed(2) + ')';
          ctx.lineWidth = 1.1 + crackFrac * 1.6;
          var branches = crackFrac > 0.5 ? 7 : 4;
          for (var cb = 0; cb < branches; cb++) {
            var ca = cb * (Math.PI * 2 / branches) + 0.4;
            var clen = (0.34 + crackFrac * 0.56);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(ca) * iz.rx * clen * 0.52, Math.sin(ca) * iz.ry * clen * 0.52);
            ctx.lineTo(Math.cos(ca + 0.22) * iz.rx * clen, Math.sin(ca + 0.22) * iz.ry * clen);
            ctx.stroke();
          }
          if (crackFrac > 0.25) {
            ctx.fillStyle = 'rgba(196, 244, 255, ' + (crackFrac * 0.22 * (0.7 + 0.3 * Math.sin(tick * 0.35))).toFixed(2) + ')';
            ctx.fillRect(-iz.rx, -iz.ry, iz.rx * 2, iz.ry * 2);
          }
        }
        ctx.restore();

        // Crisp frosted shoreline edge
        ctx.strokeStyle = iz.thin ? 'rgba(154, 232, 255, 0.5)' : 'rgba(164, 214, 248, 0.34)';
        ctx.lineWidth = iz.thin ? 1.6 : 1.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, iz.rx * 0.96, iz.ry * 0.96, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.restore();
      }
    }

    function drawWindbreakRock(wb, g) {
      var x = wb.x;
      var y = wb.y;
      var rx = wb.rx;
      var ry = wb.ry;
      var rim = sampleWarmRim(x, y, g.player.x, g.player.y, g.flareFlash);

      ctx.save();
      ctx.translate(x, y);

      // Wind lee-shelter indicator arc during warning / active gust!
      if (g.windPhase === 'warn' || g.windPhase === 'gust') {
        var wang = Math.atan2(g.windDirY, g.windDirX);
        var shelterAlpha = g.windPhase === 'gust' ? 0.58 : 0.32;
        var sx = Math.cos(wang) * (rx + 18);
        var sy = Math.sin(wang) * (ry + 16);
        var sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 42);
        sg.addColorStop(0, 'rgba(72, 218, 198, ' + (shelterAlpha * 0.38).toFixed(2) + ')');
        sg.addColorStop(1, 'rgba(72, 218, 198, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sx, sy, 42, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(104, 236, 216, ' + shelterAlpha.toFixed(2) + ')';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(rx, ry) + 12, wang - 0.85, wang + 0.85);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Ground contact shadow
      ctx.fillStyle = 'rgba(3, 9, 18, 0.44)';
      ctx.beginPath();
      ctx.ellipse(2, ry * 0.36, rx * 1.06, ry * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      // Faceted Nordic slate granite boulder body
      ctx.beginPath();
      ctx.moveTo(-rx, ry * 0.25);
      ctx.lineTo(-rx * 0.78, -ry * 0.82);
      ctx.lineTo(-rx * 0.14, -ry * 1.18);
      ctx.lineTo(rx * 0.56, -ry * 0.88);
      ctx.lineTo(rx, ry * 0.18);
      ctx.lineTo(rx * 0.54, ry * 0.65);
      ctx.lineTo(-rx * 0.56, ry * 0.68);
      ctx.closePath();

      var rockGrad = ctx.createLinearGradient(-rx, -ry, rx, ry);
      rockGrad.addColorStop(0, '#46586e');
      rockGrad.addColorStop(0.5, '#2b394c');
      rockGrad.addColorStop(1, '#182230');
      ctx.fillStyle = rockGrad;
      ctx.fill();

      // Chiseled dark right bevel
      ctx.fillStyle = 'rgba(10, 16, 26, 0.44)';
      ctx.beginPath();
      ctx.moveTo(-rx * 0.14, -ry * 1.18);
      ctx.lineTo(rx * 0.56, -ry * 0.88);
      ctx.lineTo(rx, ry * 0.18);
      ctx.lineTo(rx * 0.54, ry * 0.65);
      ctx.lineTo(0, ry * 0.18);
      ctx.closePath();
      ctx.fill();

      // Thick wind-swept snow cap on crown
      ctx.fillStyle = 'rgba(224, 240, 252, 0.88)';
      ctx.beginPath();
      ctx.moveTo(-rx * 0.78, -ry * 0.82);
      ctx.lineTo(-rx * 0.14, -ry * 1.18);
      ctx.lineTo(rx * 0.56, -ry * 0.88);
      ctx.quadraticCurveTo(rx * 0.22, -ry * 0.44, -rx * 0.16, -ry * 0.58);
      ctx.quadraticCurveTo(-rx * 0.52, -ry * 0.42, -rx * 0.78, -ry * 0.82);
      ctx.closePath();
      ctx.fill();

      // Physically sampled warm bounce-light / lantern directional rim glow!
      if (rim.strength > 0.06) {
        var rimAlpha = Math.min(0.85, rim.strength * 0.82);
        ctx.strokeStyle = 'rgba(255, 206, 118, ' + rimAlpha.toFixed(2) + ')';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        var rAng = Math.atan2(rim.dirY, rim.dirX);
        ctx.ellipse(0, -ry * 0.15, rx * 0.92, ry * 0.84, 0, rAng - 1.1, rAng + 1.1);
        ctx.stroke();
      }

      ctx.restore();
    }

    function drawBrazier(bz, g) {
      var x = bz.x;
      var y = bz.y;
      var tick = g.tick;

      ctx.save();
      ctx.translate(x, y);

      if (bz.lit) {
        // Warm hearth sanctuary radius ring (shows safe zone where shadows cannot enter!)
        var pulse = 1 + Math.sin(tick * 0.08 + x) * 0.03;
        var aura = ctx.createRadialGradient(0, 0, 12, 0, 0, 114 * pulse);
        aura.addColorStop(0, 'rgba(255, 198, 92, 0.42)');
        aura.addColorStop(0.52, 'rgba(255, 146, 52, 0.14)');
        aura.addColorStop(1, 'rgba(255, 146, 52, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, 114 * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 202, 102, 0.24)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, 106, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        if (bz.litFlash > 0) {
          ctx.strokeStyle = 'rgba(255, 232, 152, ' + (bz.litFlash * 0.85).toFixed(2) + ')';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, 24 + (1 - bz.litFlash) * 96, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        // Unlit brazier faint inviting cold ring
        ctx.strokeStyle = 'rgba(255, 214, 126, ' + (0.2 + 0.12 * Math.sin(tick * 0.07)).toFixed(2) + ')';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.arc(0, 2, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Ground shadow
      ctx.fillStyle = 'rgba(4, 10, 18, 0.46)';
      ctx.beginPath();
      ctx.ellipse(0, 14, 18, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Iron tripod legs & carved stone fire basin
      ctx.strokeStyle = '#2c333c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-9, 6);
      ctx.lineTo(-13, 14);
      ctx.moveTo(9, 6);
      ctx.lineTo(13, 14);
      ctx.moveTo(0, 7);
      ctx.lineTo(0, 15);
      ctx.stroke();

      ctx.fillStyle = '#36404d';
      ctx.beginPath();
      ctx.moveTo(-15, -2);
      ctx.lineTo(15, -2);
      ctx.lineTo(11, 8);
      ctx.lineTo(-11, 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = bz.lit ? '#f2b844' : '#617184';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // Charred logs inside basin
      ctx.fillStyle = '#251a12';
      ctx.fillRect(-10, -4, 20, 4);

      if (bz.lit) {
        // Animated layered roaring hearth flame + rising sparks
        var sway = Math.sin(tick * 0.22 + x) * 2.2;
        ctx.fillStyle = '#ff7b24';
        ctx.beginPath();
        ctx.moveTo(-10, -3);
        ctx.quadraticCurveTo(-8, -16, sway, -27 - Math.sin(tick * 0.3) * 3);
        ctx.quadraticCurveTo(9, -15, 10, -3);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffd862';
        ctx.beginPath();
        ctx.moveTo(-6, -3);
        ctx.quadraticCurveTo(-4, -12, sway * 0.6, -19);
        ctx.quadraticCurveTo(5, -12, 6, -3);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#fff9df';
        ctx.beginPath();
        ctx.arc(0, -6.5, 3.6, 0, Math.PI * 2);
        ctx.fill();

        for (var e = 0; e < 3; e++) {
          var ep = ((tick * 0.024) + e * 0.33 + x * 0.01) % 1;
          ctx.fillStyle = 'rgba(255, 220, 120, ' + ((1 - ep) * 0.88).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(Math.sin(ep * 7 + e) * 7, -14 - ep * 28, 1.8 * (1 - ep * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Tiny glowing coal ember hint
        ctx.fillStyle = 'rgba(255, 152, 62, ' + (0.45 + 0.3 * Math.sin(tick * 0.1)).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(0, -3, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    function drawPineTree(x, y, s, tone, phase, storm, tick, reducedMotion, g) {
      var gustLean = (g && g.windPhase === 'gust') ? g.windDirX * g.windStrength * 5.2 : 0;
      var sway = reducedMotion ? 0 : (Math.sin(tick * 0.025 + phase) * (0.9 + storm * 3.0) + gustLean);
      var rim = g ? sampleWarmRim(x, y, g.player.x, g.player.y, g.flareFlash) : null;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);

      // Subtle trunk base AO (Cycles already paints the long blue shadow!)
      ctx.fillStyle = 'rgba(4, 11, 20, 0.34)';
      ctx.beginPath();
      ctx.ellipse(2, 3, 18, 4.8, 0, 0, Math.PI * 2);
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

      // Sculpted snow caps with crisp icy highlight rim
      ctx.fillStyle = 'rgba(228, 242, 252, 0.9)';
      ctx.beginPath();
      ctx.moveTo(sway, -57);
      ctx.lineTo(sway * 0.6 + 7.5, -42);
      ctx.quadraticCurveTo(sway * 0.5, -45, sway * 0.6 - 7.5, -42);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(214, 234, 248, 0.8)';
      ctx.beginPath();
      ctx.moveTo(sway * 0.6 - 11, -26);
      ctx.quadraticCurveTo(-5, -22, 0, -25);
      ctx.quadraticCurveTo(6, -22, sway * 0.6 + 11, -26);
      ctx.lineTo(sway * 0.6 + 14.5, -18.5);
      ctx.quadraticCurveTo(5, -20.5, 0, -17.5);
      ctx.quadraticCurveTo(-6, -20.5, sway * 0.6 - 14.5, -18.5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(204, 228, 244, 0.75)';
      ctx.beginPath();
      ctx.moveTo(-15, -7);
      ctx.quadraticCurveTo(-6, -3, 0, -6);
      ctx.quadraticCurveTo(7, -3, 15, -7);
      ctx.lineTo(18.5, -1.5);
      ctx.quadraticCurveTo(6, -3.5, 0, -0.5);
      ctx.quadraticCurveTo(-7, -3.5, -18.5, -1.5);
      ctx.closePath();
      ctx.fill();

      // Cool moonlight specular highlight tracing left snow ridge
      ctx.strokeStyle = 'rgba(232, 246, 255, 0.36)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(sway, -57);
      ctx.lineTo(sway * 0.6 - 7.5, -42);
      ctx.moveTo(sway * 0.6 - 11, -26);
      ctx.lineTo(sway * 0.6 - 14.5, -18.5);
      ctx.stroke();

      // Warm directional bounce-light rim highlight on pine boughs facing braziers/lanterns!
      if (rim && rim.strength > 0.08) {
        var sideSign = rim.dirX >= 0 ? 1 : -1;
        var a = Math.min(0.62, rim.strength * 0.65);
        ctx.strokeStyle = 'rgba(255, 206, 114, ' + a.toFixed(2) + ')';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(sway, -57);
        ctx.lineTo(sideSign * 12.5, -31);
        ctx.moveTo(sway * 0.6, -42);
        ctx.lineTo(sideSign * 18, -14);
        ctx.moveTo(sway * 0.25, -26);
        ctx.lineTo(sideSign * 22, 1);
        ctx.stroke();
      }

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
      var haloR = finished ? 156 : active ? 112 * pulse : 68;
      var halo = ctx.createRadialGradient(x, y + 12, 8, x, y + 12, haloR);
      halo.addColorStop(0, finished ? 'rgba(255, 210, 110, 0.66)' : active ? 'rgba(255, 206, 98, 0.54)' : 'rgba(255, 196, 92, 0.24)');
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
      ctx.fillStyle = '#ddebf4';
      ctx.fillRect(x + 14, y - 42.5, 13, 2.2);

      // Horizontal log walls
      ctx.fillStyle = '#6c472d';
      ctx.fillRect(x - 34, y - 9, 68, 41);
      for (var row = 0; row < 6; row++) {
        var ly = y - 8 + row * 6.8;
        ctx.fillStyle = row % 2 === 0 ? '#785033' : '#644128';
        ctx.fillRect(x - 35.5, ly, 71, 5.4);
        ctx.fillStyle = 'rgba(32, 18, 10, 0.35)';
        ctx.fillRect(x - 35.5, ly + 5.2, 71, 1.4);
      }
      ctx.fillStyle = 'rgba(22, 12, 6, 0.45)';
      ctx.fillRect(x - 34, y - 9, 68, 6);

      // Doorway warm light spill
      if (active || finished) {
        var spill = ctx.createLinearGradient(x, y + 29, x, y + 58);
        spill.addColorStop(0, 'rgba(255, 212, 110, 0.48)');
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
      drawRoundedRect(ctx, x - 8, y + 4, 16, 28, 1);
      ctx.fill();
      ctx.strokeStyle = '#331f12';
      ctx.lineWidth = 1.4;
      ctx.stroke();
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

      // Swaying porch lantern
      var porchGlow = active || finished ? 0.94 : 0.5;
      var porchSway = Math.sin(tick * 0.07) * (0.6 + g.displayStorm * 1.4);
      ctx.fillStyle = 'rgba(255, 215, 110, ' + (porchGlow * 0.52).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(x + 11.5 + porchSway, y + 9.2, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#382214';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 11.5, y + 4.5);
      ctx.lineTo(x + 11.5 + porchSway, y + 7.2);
      ctx.stroke();
      ctx.fillStyle = '#ffe284';
      ctx.fillRect(x + 10.1 + porchSway, y + 7.2, 2.8, 3.8);

      // Mullioned glowing windows
      var winFlicker = 0.88 + Math.sin(tick * 0.14) * 0.07;
      var winColor = active || finished
        ? 'rgba(255, 216, 108, ' + winFlicker.toFixed(2) + ')'
        : 'rgba(245, 186, 78, 0.58)';
      [x - 27, x + 14].forEach(function (wx) {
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
        ctx.beginPath();
        ctx.moveTo(wx + 6.5, y + 3);
        ctx.lineTo(wx + 6.5, y + 15);
        ctx.moveTo(wx, y + 9);
        ctx.lineTo(wx + 13, y + 9);
        ctx.stroke();
        ctx.fillStyle = '#dfedf7';
        ctx.fillRect(wx - 1.5, y + 14.5, 16, 2.4);
      });

      // Pitched timber roof + snow blanket
      ctx.fillStyle = '#3b281c';
      ctx.beginPath();
      ctx.moveTo(x - 42, y - 8);
      ctx.lineTo(x, y - 37);
      ctx.lineTo(x + 42, y - 8);
      ctx.closePath();
      ctx.fill();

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

      ctx.fillStyle = 'rgba(130, 175, 205, 0.35)';
      ctx.beginPath();
      ctx.moveTo(x, y - 39);
      ctx.lineTo(x + 44, y - 7);
      ctx.lineTo(x + 31, y - 7);
      ctx.lineTo(x, y - 28.5);
      ctx.closePath();
      ctx.fill();

      // Icicles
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

      // Snowbank along base with warm flickering hearth reflection
      ctx.fillStyle = '#d7e8f3';
      ctx.beginPath();
      ctx.ellipse(x - 24, y + 32, 16, 4.2, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 24, y + 32, 16, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 206, 108, ' + ((active || finished ? 0.34 : 0.16) * (0.9 + Math.sin(tick * 0.16) * 0.1)).toFixed(2) + ')';
      ctx.beginPath();
      ctx.ellipse(x - 19, y + 31.5, 11, 2.5, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 19, y + 31.5, 11, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ending silhouettes inside windows
      if (finished) {
        ctx.fillStyle = '#3b2416';
        ctx.beginPath();
        ctx.arc(x - 20.5, y + 10, 3.6, 0, Math.PI * 2);
        ctx.arc(x - 23.4, y + 7.2, 1.8, 0, Math.PI * 2);
        ctx.arc(x - 17.6, y + 7.2, 1.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4e2618';
        ctx.beginPath();
        ctx.arc(x + 20.5, y + 10.2, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b93126';
        ctx.beginPath();
        ctx.arc(x + 20.5, y + 7.6, 3.8, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff8a96';
        drawHeartShape(ctx, x, y - 16 + Math.sin(tick * 0.08) * 1.5, 5.5);
        ctx.fill();
      }

      // Sharp architectural shelter tag
      var label = active ? 'SHELTER OPEN' : 'SHELTER';
      ctx.font = '700 11px "Barlow Condensed", sans-serif';
      var tw = ctx.measureText(label).width + 14;
      drawRoundedRect(ctx, x - tw / 2, y - 59, tw, 17, 1.5);
      ctx.fillStyle = active ? 'rgba(240, 178, 46, 0.96)' : 'rgba(8, 17, 28, 0.84)';
      ctx.fill();
      ctx.strokeStyle = active ? 'rgba(255, 240, 185, 0.9)' : 'rgba(195, 220, 235, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = active ? '#181004' : '#d8e4ec';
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

      var haloR = (isFocus ? 56 : 42) * pulse;
      var lg = ctx.createRadialGradient(0, -2, 2, 0, -2, haloR);
      lg.addColorStop(0, 'rgba(255, 234, 152, 0.94)');
      lg.addColorStop(0.35, 'rgba(248, 188, 62, 0.44)');
      lg.addColorStop(1, 'rgba(248, 188, 62, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(0, -2, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(8, 16, 22, 0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 14, 11, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4a301e';
      ctx.fillRect(-2.5, 4, 5, 10);

      ctx.fillStyle = '#6e4914';
      ctx.fillRect(-7.5, 4, 15, 2.8);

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

      var fSway = Math.sin(tick * 0.18 + L.p) * 0.7;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(fSway, -6.4);
      ctx.quadraticCurveTo(3.2, -2, 0, 1.5);
      ctx.quadraticCurveTo(-3.2, -2, fSway, -6.4);
      ctx.fill();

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

      for (var ei = 0; ei < 2; ei++) {
        var ep = ((tick * 0.018) + L.p + ei * 0.5) % 1;
        ctx.fillStyle = 'rgba(255, 224, 128, ' + ((1 - ep) * 0.8).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(Math.sin(ep * 6 + ei) * 5, -12 - ep * 18, 1.5 * (1 - ep * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }

      if (isFocus) {
        ctx.strokeStyle = 'rgba(255, 226, 130, ' + (0.48 + 0.32 * Math.sin(tick * 0.09)).toFixed(2) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -2, 23 + Math.sin(tick * 0.09) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    function drawWalkTarget(g) {
      var target = g.pointerTarget;
      if (!target || g.state !== 'playing') return;
      // A frost-white ring stays distinct from the gold objective trail.
      var glint = g.settings.reducedMotion ? 0 : Math.sin(g.elapsedInLevel * 5);
      var size = Math.max(1, 0.72 / view.scale);
      ctx.save();
      ctx.translate(target.x, target.y);
      ctx.scale(size, size);
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 9, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(7, 29, 48, 0.88)';
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.strokeStyle = '#b8f5ff';
      ctx.lineWidth = 2;
      ctx.stroke();
      drawStarShape(ctx, 13, -5, 5.5 + glint, 1.9, 4);
      ctx.strokeStyle = '#12334a';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.fillStyle = '#f4ffff';
      ctx.fill();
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

      var frac = Math.max(0, Math.min(1, bonusTimer / 7.5));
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
      var isBanished = s.banished > 0;
      if (isBanished) {
        ctx.globalAlpha = 0.28 + 0.12 * Math.sin(tick * 0.3);
      }

      // Stalker directional sight cone (purple-cyan scanning beam, crimson when locked!)
      if (s.stalker && !isBanished) {
        var coneR = 166;
        var halfA = 0.78;
        var alert = s.alert > 0;
        var cg = ctx.createRadialGradient(s.x, s.y, 12, s.x, s.y, coneR);
        cg.addColorStop(0, alert ? 'rgba(232, 88, 152, 0.34)' : 'rgba(156, 118, 255, 0.22)');
        cg.addColorStop(1, 'rgba(156, 118, 255, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.arc(s.x, s.y, coneR, s.angle - halfA, s.angle + halfA);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = alert ? 'rgba(255, 118, 170, 0.45)' : 'rgba(176, 146, 255, 0.26)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + Math.cos(s.angle - halfA) * coneR, s.y + Math.sin(s.angle - halfA) * coneR);
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + Math.cos(s.angle + halfA) * coneR, s.y + Math.sin(s.angle + halfA) * coneR);
        ctx.stroke();
      }

      // Patrol track
      if (!s.chaser && !s.stalker) {
        ctx.strokeStyle = 'rgba(155, 205, 238, 0.24)';
        ctx.lineWidth = 2.0;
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

      var aura = ctx.createRadialGradient(0, 6, 4, 0, 6, s.r + 14);
      aura.addColorStop(0, s.stalker ? 'rgba(116, 46, 168, 0.48)' : s.chaser ? 'rgba(128, 30, 64, 0.45)' : 'rgba(26, 48, 78, 0.42)');
      aura.addColorStop(1, 'rgba(18, 30, 50, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 6, s.r + 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(4, 10, 16, 0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 20, s.r * 0.82, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      if (s.chaser || (s.stalker && s.alert > 0)) {
        ctx.strokeStyle = s.stalker
          ? 'rgba(210, 126, 255, ' + (0.45 + 0.25 * Math.sin(tick * 0.14)).toFixed(2) + ')'
          : 'rgba(235, 104, 86, ' + (0.4 + 0.25 * Math.sin(tick * 0.1)).toFixed(2) + ')';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, wob * 0.3, s.r + 5 + Math.sin(tick * 0.1) * 1.8, 0, Math.PI * 2);
        ctx.stroke();
      }

      var bodyGrad = ctx.createRadialGradient(-4, -6 + wob * 0.3, 3, 0, wob * 0.3, s.r + 4);
      if (s.stalker) {
        bodyGrad.addColorStop(0, '#49226e');
        bodyGrad.addColorStop(0.7, '#22103c');
        bodyGrad.addColorStop(1, '#120722');
      } else if (s.chaser) {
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

      // Stalker crown horns
      if (s.stalker) {
        ctx.fillStyle = '#391b58';
        ctx.beginPath();
        ctx.moveTo(-12, -16 + wob * 0.3);
        ctx.lineTo(-17, -27 + wob * 0.3);
        ctx.lineTo(-5, -20 + wob * 0.3);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(12, -16 + wob * 0.3);
        ctx.lineTo(17, -27 + wob * 0.3);
        ctx.lineTo(5, -20 + wob * 0.3);
        ctx.closePath();
        ctx.fill();
      }

      ctx.strokeStyle = s.stalker ? 'rgba(202, 152, 255, 0.48)' : s.chaser ? 'rgba(255, 138, 118, 0.42)' : 'rgba(148, 212, 248, 0.34)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      var eyeColor = isBanished ? '#ffe69a' : s.stalker ? '#e4a6ff' : s.chaser ? '#ff9d7e' : '#b8e8ff';
      ctx.fillStyle = eyeColor;
      ctx.shadowColor = eyeColor;
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.ellipse(-6.5, -3 + wob * 0.3, 3.2, 2.3, s.chaser || s.stalker ? 0.22 : -0.1, 0, Math.PI * 2);
      ctx.ellipse(6.5, -3 + wob * 0.3, 3.2, 2.3, s.chaser || s.stalker ? -0.22 : 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Orbiting frost motes around live shadows & stalkers
      if (!isBanished) {
        var moteRgb = s.stalker ? '208, 152, 255' : s.chaser ? '255, 148, 128' : '156, 218, 255';
        for (var om = 0; om < 3; om++) {
          var oa = tick * (s.stalker ? 0.055 : 0.036) + om * 2.094 + s.x * 0.01;
          var orx = Math.cos(oa) * (s.r + 7);
          var ory = Math.sin(oa) * (s.r * 0.56) + 2;
          ctx.fillStyle = 'rgba(' + moteRgb + ', ' + (0.34 + 0.25 * Math.sin(oa * 2)).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(orx, ory, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!s.chaser && !s.stalker && !isBanished) {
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

      ctx.fillStyle = cheek;
      ctx.globalAlpha = 0.52;
      ctx.beginPath();
      ctx.ellipse(cx - 6.2, cy - 9.4, 2.9, 1.9, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 6.2, cy - 9.4, 2.9, 1.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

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

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 8.5, cy + 4);
      ctx.lineTo(cx + 8.5, cy + 4);
      ctx.moveTo(cx - 9.5, cy + 10.5);
      ctx.lineTo(cx + 9.5, cy + 10.5);
      ctx.stroke();

      ctx.fillStyle = coatLight;
      ctx.fillRect(cx - 1, cy - 2.5, 2, 18.5);
      ctx.fillStyle = '#ffefbf';
      ctx.beginPath();
      ctx.arc(cx, cy + 2.5, 1.25, 0, Math.PI * 2);
      ctx.arc(cx, cy + 8.5, 1.25, 0, Math.PI * 2);
      ctx.fill();

      if (scarfMode !== 0) {
        var flutter = Math.sin(stride * 1.15) * 1.4;
        ctx.fillStyle = '#f2b824';
        drawRoundedRect(ctx, cx - 7.8, cy - 5.5, 15.6, 4.2, 2);
        ctx.fill();
        ctx.strokeStyle = '#a86e0c';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        // Gently fluttering knitted scarf tail
        ctx.save();
        ctx.translate(cx + 4.3, cy - 2);
        ctx.rotate(flutter * 0.08);
        ctx.fillStyle = '#e5a319';
        drawRoundedRect(ctx, -1.9, 0, 3.8, scarfMode === 2 ? 10.5 : 8.0, 1.2);
        ctx.fill();
        ctx.restore();
        if (scarfMode === 2) {
          ctx.fillStyle = '#ffd55e';
          drawRoundedRect(ctx, cx - 7.8, cy - 1.8, 15.6, 3.4, 1.5);
          ctx.fill();
        }
      }
    }

    function drawMaya(cx, cy, scarfGiven, stride) {
      drawCoatBody(cx, cy, '#3574d4', '#1f4b96', 'rgba(130, 185, 255, 0.35)', scarfGiven ? 0 : 1, stride);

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

      ctx.fillStyle = '#ffd966';
      drawStarShape(ctx, cx + 8.6, cy - 22.8, 3.6, 1.5, 5);
      ctx.fill();
    }

    function drawRosa(cx, cy, scarfGiven, stride) {
      ctx.fillStyle = '#8b3e1e';
      ctx.beginPath();
      ctx.ellipse(cx - 9.8, cy - 6.5, 3.3, 8.5, 0.14, 0, Math.PI * 2);
      ctx.fill();

      drawCoatBody(cx, cy, '#d94538', '#92221a', 'rgba(255, 155, 138, 0.35)', scarfGiven ? 2 : 1, stride + Math.PI);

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

      ctx.fillStyle = '#8b3e1e';
      ctx.beginPath();
      ctx.arc(cx, cy - 22, 10.2, Math.PI, Math.PI * 2);
      ctx.fill();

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

      // Dynamic warm lantern light pool on snow (amplified by flare flash & braziers!)
      var lightRatio = g.totalLights > 0 ? g.collected / g.totalLights : 0;
      var glowR = 76 + lightRatio * 52 + Math.sin(tick * 0.08) * 3.5 + (g.combo >= 3 ? 24 : 0) + (g.holding ? 28 : 0) + g.flareFlash * 110;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      var glow = ctx.createRadialGradient(x, y + 6, 4, x, y + 6, glowR);
      glow.addColorStop(0, g.holding ? 'rgba(255, 212, 130, 0.72)' : 'rgba(255, 214, 118, 0.56)');
      glow.addColorStop(0.5, 'rgba(245, 178, 66, 0.22)');
      glow.addColorStop(1, 'rgba(245, 178, 66, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y + 6, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Sheltered lee shimmer when braced behind rock in gale
      if (g.inWindShelter) {
        ctx.strokeStyle = 'rgba(104, 238, 218, 0.65)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(x, y, 36 + Math.sin(tick * 0.1) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }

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
      ctx.fillStyle = 'rgba(4, 10, 16, 0.38)';
      ctx.beginPath();
      ctx.ellipse(x, y + 23.5, 30, 5.8, 0, 0, Math.PI * 2);
      ctx.fill();

      drawMaya(x - 14 + shiver, y - bob, g.scarfGiven, g.stride);
      drawRosa(x + 14, y - bob * 0.85, g.scarfGiven, g.stride);

      // Clasped inner arms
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

      // Shared swinging brass lantern
      var sway = Math.sin(g.stride) * (g.moving ? 0.16 : 0.04);
      ctx.save();
      ctx.translate(x, y + 6.5 - bob);
      ctx.rotate(sway);
      ctx.beginPath();
      ctx.arc(0, 5.5, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 224, 128, 0.5)';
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
      ctx.fillStyle = '#f2b824';
      ctx.beginPath();
      ctx.arc(0, 0.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7d4f0a';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.restore();

      // Cold breath vapor puffs when chilly (<48% warmth)
      if (g.state === 'playing' && g.warmth < 48 && !g.settings.reducedMotion) {
        var bp = (tick * 0.025) % 1;
        ctx.fillStyle = 'rgba(222, 240, 255, ' + ((1 - bp) * 0.32).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(x + g.player.face * (10 + bp * 10), y - 14 - bp * 8, 2.5 + bp * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      if (g.holding) {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 134, 146, ' + (0.72 + 0.25 * Math.sin(tick * 0.12)).toFixed(2) + ')';
        drawHeartShape(ctx, x, y - 48 + Math.sin(tick * 0.09) * 2.5, 6.2);
        ctx.fill();
        ctx.restore();
      }

      if (g.breathe > 0) {
        var bph = (2.4 - g.breathe) / 2.4;
        ctx.strokeStyle = 'rgba(130, 224, 210, 0.78)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(x, y, 36 + Math.sin(Math.max(0, bph) * Math.PI) * 14, 0, Math.PI * 2);
        ctx.stroke();
        if (!g.bubble || g.bubble.life <= 0) {
          ctx.fillStyle = 'rgba(235, 250, 245, 0.95)';
          ctx.font = '600 12px "Barlow", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('Breathe in... and out...', x, y - 47);
        }
      }

      if (g.bubble && g.bubble.life > 0) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, g.bubble.life * 1.4));
        ctx.font = '600 12.5px "Barlow", sans-serif';
        var bw = ctx.measureText(g.bubble.text).width + 18;
        var bh = 25;
        var bx = Math.max(10, Math.min(W - bw - 10, x - bw / 2));
        var by = Math.max(10, y - 76);
        drawRoundedRect(ctx, bx, by, bw, bh, 2);
        ctx.fillStyle = 'rgba(248, 242, 224, 0.96)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(166, 111, 20, 0.75)';
        ctx.lineWidth = 1;
        ctx.stroke();
        var px = Math.max(bx + 8, Math.min(bx + bw - 8, x));
        ctx.beginPath();
        ctx.moveTo(px - 4, by + bh);
        ctx.lineTo(px, by + bh + 5);
        ctx.lineTo(px + 4, by + bh);
        ctx.closePath();
        ctx.fillStyle = 'rgba(248, 242, 224, 0.96)';
        ctx.fill();
        ctx.fillStyle = '#201606';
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
      ctx.fillStyle = 'rgba(14, 10, 4, ' + (0.36 * sa).toFixed(2) + ')';
      ctx.fillRect(0, 0, W, H);

      ctx.globalAlpha = sa;
      var bw = 430;
      var bh = 94;
      var bx = (W - bw) / 2;
      var by = H * 0.68;

      drawRoundedRect(ctx, bx, by, bw, bh, 2);
      ctx.fillStyle = 'rgba(9, 19, 30, 0.94)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(240, 178, 46, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.save();
      ctx.translate(W / 2 - 108, by + 27);
      ctx.fillStyle = '#f2b824';
      drawRoundedRect(ctx, -10, -3.5, 20, 6.5, 1.5);
      ctx.fill();
      drawRoundedRect(ctx, 2, 2, 5.5, 10, 1);
      ctx.fill();
      ctx.restore();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd970';
      ctx.font = '900 18px "Fraunces", Georgia, serif';
      ctx.fillText('THE SCARF MOMENT', W / 2 + 8, by + 28);

      ctx.fillStyle = '#f5eedc';
      ctx.font = '500 13.5px "Barlow", sans-serif';
      ctx.fillText('"You need it more."   "Then we help each other."', W / 2, by + 60);

      ctx.restore();
    }

    // A distant treeline breaks up the straight join between the ridge and
    // the snow. Its silhouette only changes when the viewport width does.
    var treelineWidth = 0;
    var treeline;
    function drawTreeline(width, horizon, snowColor) {
      if (treelineWidth !== width) {
        treelineWidth = width;
        treeline = new Path2D();
        var rand = makeRng(1907);
        treeline.moveTo(0, 6);
        for (var x = 0; x < width + 10; x += 4 + rand() * 5) {
          var base = -5 + Math.sin(x * 0.022) * 3 + Math.sin(x * 0.051) * 1.5;
          var height = 6 + rand() * 13;
          treeline.lineTo(x - 6, base);
          treeline.lineTo(x, base - height);
          treeline.lineTo(x + 6, base);
        }
        treeline.lineTo(width, 6);
        treeline.closePath();
      }
      ctx.save();
      ctx.translate(0, horizon);
      var mist = ctx.createLinearGradient(0, -28, 0, 0);
      mist.addColorStop(0, 'rgba(11, 25, 42, 0.6)');
      mist.addColorStop(1, snowColor);
      ctx.fillStyle = mist;
      ctx.fill(treeline);
      ctx.restore();
    }

    function render(g) {
      resize();
      if (g.bounceDirty) {
        rebakeBounceField(g);
      }

      var vw = view.width;
      var vh = view.height;
      var dpr = view.dpr;
      var tick = g.tick;
      var biome = g.biome || NS.BIOMES[0];

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var ratio = g.totalLights > 0 ? g.collected / g.totalLights : 0;
      var bright = Math.min(1, ratio * 0.5 + (biome.id === 4 ? 0.25 : 0) + (g.state === 'finished' ? 0.42 : 0) + g.winGlow);

      // 1. Full-viewport biome-matched sky & perimeter snow floor
      var topRgb = hexToRgb(biome.skyTop);
      var midRgb = hexToRgb(biome.skyMid);
      var lowRgb = hexToRgb(biome.skyLow);
      var skyGrad = ctx.createLinearGradient(0, 0, 0, vh);
      skyGrad.addColorStop(0, lerpColor(topRgb, [48, 44, 78], bright * 0.65));
      skyGrad.addColorStop(0.45, lerpColor(midRgb, [118, 82, 98], bright * 0.65));
      skyGrad.addColorStop(1, lerpColor(lowRgb, [178, 134, 96], bright * 0.55));
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, vw, vh);

      // 2. Twinkling winter starfield
      if (bright < 0.82) {
        var starAlphaBase = Math.max(0, 1 - bright * 1.15);
        for (var si = 0; si < stars.length; si++) {
          var st = stars[si];
          var tw = 0.35 + 0.65 * Math.abs(Math.sin(tick * st.sp + st.p));
          ctx.fillStyle = 'rgba(232, 244, 255, ' + (tw * starAlphaBase * 0.85).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(st.u * vw, st.v * vh, st.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3. Biome-tinted northern aurora shimmer ribbon
      var aur = biome.aurora || [64, 212, 184];
      ctx.save();
      var aurAlpha = (0.14 * Math.max(0.25, 1 - bright * 0.9)).toFixed(3);
      var ag = ctx.createLinearGradient(vw * 0.12, vh * 0.04, vw * 0.82, vh * 0.24);
      ag.addColorStop(0, 'rgba(' + aur[0] + ',' + aur[1] + ',' + aur[2] + ',0)');
      ag.addColorStop(0.5, 'rgba(' + aur[0] + ',' + aur[1] + ',' + aur[2] + ',' + aurAlpha + ')');
      ag.addColorStop(1, 'rgba(140, 184, 255, 0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.moveTo(0, vh * 0.12);
      ctx.bezierCurveTo(
        vw * 0.32, vh * (0.03 + Math.sin(tick * 0.008) * 0.02),
        vw * 0.68, vh * (0.19 + Math.cos(tick * 0.007) * 0.02),
        vw, vh * 0.08
      );
      ctx.lineTo(vw, vh * 0.26);
      ctx.bezierCurveTo(vw * 0.68, vh * 0.3, vw * 0.32, vh * 0.16, 0, vh * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 4. Crescent moon / Alpine Dawn sun above horizon (keeps horizon cleanly above the Cycles snowfield)
      var horizonY = Math.min(vh * 0.24, Math.max(48, view.offsetY - 6));
      if (biome.id !== 4 && bright < 0.65) {
        var mx = vw * 0.14;
        var my = Math.max(36, horizonY - 40);
        var ma = Math.max(0, 0.92 - bright * 1.3);
        var mh = ctx.createRadialGradient(mx, my, 4, mx, my, 66);
        mh.addColorStop(0, 'rgba(225, 240, 255, ' + (ma * 0.34).toFixed(2) + ')');
        mh.addColorStop(1, 'rgba(225, 240, 255, 0)');
        ctx.fillStyle = mh;
        ctx.beginPath();
        ctx.arc(mx, my, 66, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(-0.32);
        ctx.fillStyle = 'rgba(248, 249, 232, ' + ma.toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0.55, Math.PI * 2 - 0.55, false);
        ctx.arc(6.2, 0, 11.4, Math.PI * 2 - 0.72, 0.72, true);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      if (biome.id === 4 || bright > 0.32) {
        var sunA = biome.id === 4 ? 0.86 : Math.min(1, (bright - 0.32) / 0.52);
        var sx = vw * 0.84;
        var sy = Math.max(44, horizonY - 18 - sunA * 14);
        var sg = ctx.createRadialGradient(sx, sy, 6, sx, sy, 128);
        sg.addColorStop(0, 'rgba(255, 224, 162, ' + (0.88 * sunA).toFixed(2) + ')');
        sg.addColorStop(0.42, 'rgba(245, 168, 104, ' + (0.36 * sunA).toFixed(2) + ')');
        sg.addColorStop(1, 'rgba(245, 168, 104, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sx, sy, 128, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Distant snowy mountain silhouette & perimeter winter ground
      ctx.fillStyle = lerpColor([14, 28, 44], [58, 52, 74], bright);
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 12);
      ctx.lineTo(vw * 0.16, horizonY - 46);
      ctx.lineTo(vw * 0.34, horizonY - 12);
      ctx.lineTo(vw * 0.56, horizonY - 58);
      ctx.lineTo(vw * 0.78, horizonY - 14);
      ctx.lineTo(vw * 0.94, horizonY - 44);
      ctx.lineTo(vw, horizonY - 22);
      ctx.lineTo(vw, vh);
      ctx.lineTo(0, vh);
      ctx.closePath();
      ctx.fill();

      var amb = biome.ambientTint || [18, 34, 52];
      var outerR = Math.max(8, Math.round(amb[0] * 0.78 + 4));
      var outerG = Math.max(16, Math.round(amb[1] * 0.95 + 10));
      var outerB = Math.max(28, Math.round(amb[2] * 1.15 + 18));
      var edgeColor = 'rgb(' + outerR + ',' + outerG + ',' + outerB + ')';
      var floorGrad = ctx.createLinearGradient(0, horizonY - 36, 0, horizonY);
      floorGrad.addColorStop(0, 'rgba(' + outerR + ',' + outerG + ',' + outerB + ',0)');
      floorGrad.addColorStop(1, edgeColor);
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, horizonY - 36, vw, vh);
      drawTreeline(vw, horizonY, edgeColor);

      // 6. Enter Playable World Space
      ctx.save();
      var shakeX = 0;
      var shakeY = 0;
      if (g.shake > 0 && !g.settings.reducedMotion) {
        shakeX = (Math.random() - 0.5) * g.shake * 0.6;
        shakeY = (Math.random() - 0.5) * g.shake * 0.6;
      }
      ctx.translate(view.offsetX + shakeX, view.offsetY + shakeY);
      ctx.scale(view.scale, view.scale);

      // 6A. Offline Blender 4.4.3 Cycles Baked Terrain + Shadow + GI Lightmap!
      var lm = lightmapImages[biome.id];
      if (lm && lm.complete && lm.naturalWidth > 0) {
        ctx.drawImage(lm, 0, 0, W, H);
        // Deep 64px feathered edge melt so the Cycles stage dissolves seamlessly into perimeter forest
        var edgeMid = 'rgba(' + outerR + ',' + outerG + ',' + outerB + ',0.55)';
        var edgeClear = 'rgba(' + outerR + ',' + outerG + ',' + outerB + ',0)';
        var fadeD = 68;
        var topFade = ctx.createLinearGradient(0, 0, 0, fadeD);
        topFade.addColorStop(0, edgeColor);
        topFade.addColorStop(0.45, edgeMid);
        topFade.addColorStop(1, edgeClear);
        ctx.fillStyle = topFade;
        ctx.fillRect(-4, -4, W + 8, fadeD + 4);

        var botFade = ctx.createLinearGradient(0, H, 0, H - fadeD);
        botFade.addColorStop(0, edgeColor);
        botFade.addColorStop(0.45, edgeMid);
        botFade.addColorStop(1, edgeClear);
        ctx.fillStyle = botFade;
        ctx.fillRect(-4, H - fadeD, W + 8, fadeD + 4);

        var leftFade = ctx.createLinearGradient(0, 0, fadeD, 0);
        leftFade.addColorStop(0, edgeColor);
        leftFade.addColorStop(0.45, edgeMid);
        leftFade.addColorStop(1, edgeClear);
        ctx.fillStyle = leftFade;
        ctx.fillRect(-4, -4, fadeD + 4, H + 8);

        var rightFade = ctx.createLinearGradient(W, 0, W - fadeD, 0);
        rightFade.addColorStop(0, edgeColor);
        rightFade.addColorStop(0.45, edgeMid);
        rightFade.addColorStop(1, edgeClear);
        ctx.fillStyle = rightFade;
        ctx.fillRect(W - fadeD, -4, fadeD + 4, H + 8);
      } else {
        var fallbackG = ctx.createRadialGradient(W * 0.5, H * 0.5, 40, W * 0.5, H * 0.5, W * 0.64);
        fallbackG.addColorStop(0, lerpColor([28, 52, 72], [76, 86, 96], bright));
        fallbackG.addColorStop(1, 'rgba(14, 28, 44, 0)');
        ctx.fillStyle = fallbackG;
        ctx.fillRect(0, 0, W, H);
      }

      // 6B. Marginsystems real-time bounce-light 2.5D occluded GI volume composite!
      if (bounceVolume) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.72;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(bounceCanvas, 0, 0, W, H);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.14;
        ctx.drawImage(bounceCanvas, 0, 0, W, H);
        ctx.restore();
      }

      // 6C. Interactive terrain overlays (Deep Snowdrifts, Frozen Ice & Diamond-Dust Snow Glints)
      drawSnowDrifts(g);
      drawIceZones(g);
      drawDiamondDust(g);

      // 6C-2. Low-lying drifting atmospheric winter mist gliding over snow and frozen lakes
      drawAtmosphericFog(g, false);

      // Soft footprints in the snow
      for (var fp = 0; fp < g.footprints.length; fp++) {
        var f = g.footprints[fp];
        ctx.fillStyle = 'rgba(6, 16, 28, ' + (f.life * 0.42).toFixed(2) + ')';
        ctx.beginPath();
        ctx.ellipse(f.x, f.y, 3.2, 2.0, f.ang, 0, Math.PI * 2);
        ctx.fill();
      }

      // 6D. Real-time dynamic soft shadows cast behind trees & boulders from Maya & Rosa's moving lantern & lit braziers!
      var trees = biome.trees || [];
      for (var dsi = 0; dsi < trees.length; dsi++) {
        var dt = trees[dsi];
        drawDynamicShadowWedge(dt.x, dt.y + 2, 11 * dt.s, g.player.x, g.player.y + 4, 240, 0.46 + g.flareFlash * 0.16);
        for (var dbi = 0; dbi < g.braziers.length; dbi++) {
          if (g.braziers[dbi].lit) {
            drawDynamicShadowWedge(dt.x, dt.y + 2, 11 * dt.s, g.braziers[dbi].x, g.braziers[dbi].y, 210, 0.36);
          }
        }
      }
      for (var dwi = 0; dwi < g.windbreaks.length; dwi++) {
        var dw = g.windbreaks[dwi];
        drawDynamicShadowWedge(dw.x, dw.y + 4, dw.rx * 0.72, g.player.x, g.player.y + 4, 260, 0.52);
        for (var dwb = 0; dwb < g.braziers.length; dwb++) {
          if (g.braziers[dwb].lit) {
            drawDynamicShadowWedge(dw.x, dw.y + 4, dw.rx * 0.72, g.braziers[dwb].x, g.braziers[dwb].y, 230, 0.4);
          }
        }
      }

      // 6E. Outer perimeter border pines
      for (var bi2 = 0; bi2 < borderTrees.length; bi2++) {
        var bt = borderTrees[bi2];
        if (view.offsetY + bt.y * view.scale < horizonY) continue;
        drawPineTree(bt.x, bt.y, bt.s, bt.tone, bt.phase, g.displayStorm, tick, g.settings.reducedMotion, null);
      }

      // 6F. Depth-sorted world props (biome pines + stone windbreaks + braziers)
      var props = [];
      for (var ti2 = 0; ti2 < trees.length; ti2++) {
        props.push({ kind: 'tree', y: trees[ti2].y, item: trees[ti2] });
      }
      for (var wi2 = 0; wi2 < g.windbreaks.length; wi2++) {
        props.push({ kind: 'rock', y: g.windbreaks[wi2].y + g.windbreaks[wi2].ry * 0.4, item: g.windbreaks[wi2] });
      }
      for (var bzi = 0; bzi < g.braziers.length; bzi++) {
        props.push({ kind: 'brazier', y: g.braziers[bzi].y + 8, item: g.braziers[bzi] });
      }
      props.sort(function (a, b) { return a.y - b.y; });

      for (var pri = 0; pri < props.length; pri++) {
        var pr = props[pri];
        if (pr.kind === 'tree') {
          var ct = pr.item;
          drawPineTree(ct.x, ct.y, ct.s, ct.tone, ct.phase, g.displayStorm, tick, g.settings.reducedMotion, g);
        } else if (pr.kind === 'rock') {
          drawWindbreakRock(pr.item, g);
        } else if (pr.kind === 'brazier') {
          drawBrazier(pr.item, g);
        }
      }

      // Soft golden guiding dots to next objective
      if (g.state === 'playing' && g.nearestTarget) {
        var tl = g.nearestTarget;
        var fdx = tl.x - g.player.x;
        var fdy = tl.y - g.player.y;
        var fdist = Math.hypot(fdx, fdy);
        var fsteps = Math.floor(fdist / 28);
        var brightGuide = g.hintTime > 0 || g.isTutorial;
        for (var fi2 = 1; fi2 < fsteps; fi2++) {
          var frac2 = fi2 / fsteps;
          var gx = g.player.x + fdx * frac2;
          var gy = g.player.y + fdy * frac2;
          var wave = 0.28 + 0.42 * Math.sin(tick * 0.12 - fi2 * 0.8);
          var alpha = brightGuide ? Math.max(0.28, wave * 0.95) : Math.max(0.1, wave * 0.52);
          ctx.fillStyle = 'rgba(255, 214, 102, ' + alpha.toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(gx, gy, (brightGuide ? 4.2 : 2.6) * (0.75 + 0.25 * Math.sin(tick * 0.12 - fi2 * 0.8)), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Ambient warm drifting motes
      for (var mi2 = 0; mi2 < motes.length; mi2++) {
        var m = motes[mi2];
        var ma2 = 0.22 + 0.5 * Math.abs(Math.sin(tick * 0.02 * m.s + m.p));
        ctx.fillStyle = 'rgba(255, 224, 138, ' + ma2.toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(m.x + Math.sin(tick * 0.012 + m.p) * 7, m.y + Math.cos(tick * 0.014 + m.p) * 5, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Collectible lanterns
      for (var li2 = 0; li2 < g.lights.length; li2++) {
        var L = g.lights[li2];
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

      drawWalkTarget(g);

      // Frost shadows & Stalkers
      for (var shi = 0; shi < g.shadows.length; shi++) {
        drawShadow(g.shadows[shi], tick);
      }

      // Maya & Rosa
      if (g.state !== 'finished') {
        drawPlayer(g);
      }

      // Lantern Flare Shockwave Pulse (Q)
      if (g.flareWave) {
        var fw = g.flareWave;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        var fwg = ctx.createRadialGradient(fw.x, fw.y, Math.max(2, fw.r - 36), fw.x, fw.y, fw.r + 12);
        fwg.addColorStop(0, 'rgba(255, 238, 168, 0)');
        fwg.addColorStop(0.65, 'rgba(255, 214, 108, ' + (fw.life * 0.65).toFixed(2) + ')');
        fwg.addColorStop(1, 'rgba(255, 238, 168, 0)');
        ctx.fillStyle = fwg;
        ctx.beginPath();
        ctx.arc(fw.x, fw.y, fw.r + 12, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 244, 194, ' + (fw.life * 0.92).toFixed(2) + ')';
        ctx.lineWidth = 3 * fw.life + 1;
        ctx.beginPath();
        ctx.arc(fw.x, fw.y, fw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Warm ember, snow-kick & crystalline skate particles
      for (var pi = 0; pi < g.particles.length; pi++) {
        var p = g.particles[pi];
        var pr2 = (p.r || 2.6) * Math.max(0.25, p.life) + 0.5;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        if (p.glow) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = p.color || '#ffe082';
          ctx.beginPath();
          ctx.arc(p.x, p.y, pr2 * 1.9, 0, Math.PI * 2);
          ctx.globalAlpha = Math.max(0, p.life * 0.32);
          ctx.fill();
          ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        }
        ctx.fillStyle = p.color || '#ffde78';
        ctx.beginPath();
        ctx.arc(p.x, p.y, pr2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 6G. Real multi-pass offscreen blurred light bloom + delicate foreground mist wisps
      renderWorldBloom(g);
      drawAtmosphericFog(g, true);

      // Confetti
      for (var ci = 0; ci < g.confetti.length; ci++) {
        var c = g.confetti[ci];
        ctx.fillStyle = c.c;
        ctx.fillRect(c.x, c.y, c.r, c.r * 0.55);
      }

      // Crisp world floaters
      for (var fli = 0; fli < g.floaters.length; fli++) {
        var fl = g.floaters[fli];
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, fl.life * 1.25));
        ctx.font = '700 15px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(8, 16, 26, 0.78)';
        ctx.fillText(fl.text, fl.x + 1, fl.y + 1);
        ctx.fillStyle = fl.color || '#ffd970';
        ctx.fillText(fl.text, fl.x, fl.y);
        ctx.restore();
      }

      if (g.scarfBeat > 0) {
        drawScarfMomentOverlay(g);
      }

      ctx.restore(); // Exit World Space

      // 7. Full-viewport parallax snowfall & directional wind gust ribbons
      var gustFactor = g.windPhase === 'gust' ? g.windStrength : g.windPhase === 'warn' ? 0.25 : 0;
      var snowCount = Math.floor(55 + g.displayStorm * 165 + gustFactor * 40);
      var speedMult = g.settings.reducedMotion ? 0.35 : (0.55 + g.displayStorm * 1.55 + gustFactor * 1.2);
      var windU = g.settings.reducedMotion ? 0.0002 : (g.windCfg ? g.windDirX * (0.0007 + gustFactor * 0.0065) : -(0.00035 + g.displayStorm * 0.0018));

      for (var sfi = 0; sfi < snowCount && sfi < flakes.length; sfi++) {
        var flk = flakes[sfi];
        flk.v += flk.vy * speedMult;
        flk.u += Math.sin(tick * 0.015 + flk.p) * 0.0002 + windU * (0.65 + flk.layer * 0.35);
        if (flk.v > 1.02) { flk.v = -0.02; flk.u = Math.random(); }
        if (flk.u < -0.02) flk.u = 1.02;
        if (flk.u > 1.02) flk.u = -0.02;

        var alphaF = flk.layer === 0 ? 0.35 : flk.layer === 1 ? 0.58 : 0.82;
        ctx.fillStyle = 'rgba(236, 246, 255, ' + (alphaF * (0.7 + g.displayStorm * 0.3)).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(flk.u * vw, flk.v * vh, flk.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Dramatic howling wind ribbons during gusts or heavy storm
      if ((gustFactor > 0.1 || g.displayStorm > 0.52) && !g.settings.reducedMotion) {
        var streakCount = gustFactor > 0.3 ? 18 : 8;
        var streakAlpha = gustFactor > 0.1 ? (0.18 + gustFactor * 0.32) : ((g.displayStorm - 0.52) * 0.32);
        var wdx = g.windCfg ? g.windDirX : -0.95;
        var wdy = g.windCfg ? g.windDirY : 0.16;
        ctx.strokeStyle = g.windPhase === 'warn'
          ? 'rgba(255, 224, 146, ' + (streakAlpha * 0.8).toFixed(2) + ')'
          : 'rgba(210, 238, 255, ' + streakAlpha.toFixed(2) + ')';
        ctx.lineWidth = gustFactor > 0.3 ? 1.8 : 1.3;
        for (var ws = 0; ws < streakCount; ws++) {
          var spd = gustFactor > 0.3 ? 14 : 7.5;
          var wy = ((ws * 73 + tick * spd * Math.abs(wdy + 0.3)) % (vh + 60)) - 30;
          var wx = vw - (((ws * 157 + tick * spd) % (vw + 180)) - 90);
          var slen = gustFactor > 0.3 ? 84 : 44;
          ctx.beginPath();
          ctx.moveTo(wx, wy);
          ctx.lineTo(wx + wdx * slen, wy + wdy * slen);
          ctx.stroke();
        }
      }

      // 8. Atmospheric vignette + fever + cold frost + flare flash
      if (g.combo >= 3) {
        var fevG = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.34, vw / 2, vh / 2, Math.max(vw, vh) * 0.72);
        fevG.addColorStop(0, 'rgba(240, 130, 40, 0)');
        fevG.addColorStop(1, 'rgba(235, 110, 35, 0.16)');
        ctx.fillStyle = fevG;
        ctx.fillRect(0, 0, vw, vh);
      }

      var darkVig = Math.max(0.1, 0.44 - bright * 0.24 + g.displayStorm * 0.08);
      var vig = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.34, vw / 2, vh / 2, Math.max(vw, vh) * 0.78);
      vig.addColorStop(0, 'rgba(3, 9, 18, 0)');
      vig.addColorStop(1, 'rgba(3, 9, 18, ' + Math.min(0.62, darkVig).toFixed(2) + ')');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, vw, vh);

      // Subtle cinematic edge bloom & lens halation around viewport perimeter
      drawEdgeBloom(g, vw, vh, bright);

      if (g.state === 'playing' && g.warmth < 35) {
        var frostAlpha = ((35 - g.warmth) / 35) * 0.42;
        var frostG = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.28, vw / 2, vh / 2, Math.max(vw, vh) * 0.72);
        frostG.addColorStop(0, 'rgba(145, 205, 248, 0)');
        frostG.addColorStop(1, 'rgba(145, 205, 248, ' + frostAlpha.toFixed(2) + ')');
        ctx.fillStyle = frostG;
        ctx.fillRect(0, 0, vw, vh);
      }

      var flash = Math.max(g.collectFlash * 0.12, g.flareFlash * 0.22);
      if (flash > 0.005 && !g.settings.reducedMotion) {
        ctx.fillStyle = 'rgba(255, 214, 108, ' + flash.toFixed(3) + ')';
        ctx.fillRect(0, 0, vw, vh);
      }

      ctx.restore();
    }

    return {
      resize: resize,
      render: render,
      screenToWorld: screenToWorld,
      getView: function () { return view; },
      getBounceStats: function () { return lastBakeStats; }
    };
  }

  NS.createRenderer = createRenderer;
})(window);
