(function (global) {
  'use strict';

  var NS = global.SnowedIn = global.SnowedIn || {};

  NS.WORLD = {
    W: 960,
    H: 540,
    START: { x: 86, y: 452 },
    SHELTER: { x: 868, y: 92 }
  };

  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
  }

  function farEnough(x, y, pts, minDist) {
    for (var i = 0; i < pts.length; i++) {
      var dx = pts[i].x - x;
      var dy = pts[i].y - y;
      if (dx * dx + dy * dy < minDist * minDist) return false;
    }
    return true;
  }

  function insideEllipse(x, y, zone, pad) {
    var rx = (zone.rx || 40) + (pad || 0);
    var ry = (zone.ry || 24) + (pad || 0);
    var dx = (x - zone.x) / rx;
    var dy = (y - zone.y) / ry;
    return dx * dx + dy * dy <= 1;
  }

  // 5 distinct biomes baked offline in Blender 4.4 Cycles (assets/lightmaps/biome_<id>.webp)
  // and paired at runtime with bounce-light 2.5D volume baking and dynamic lantern shadows.
  var BIOME_SPECS = [
    {
      id: 0,
      key: 'midnight-pines',
      name: 'Midnight Pines',
      seed: 20261201,
      lightmap: './assets/lightmaps/biome_0.webp',
      skyTop: '#060d18',
      skyMid: '#0c1c2e',
      skyLow: '#142c3f',
      aurora: [64, 212, 184],
      moonDir: [-0.62, -0.78],
      moonTint: [120, 178, 240],
      ambientTint: [18, 34, 52],
      hearthColor: [255, 168, 72],
      treeCount: 28,
      windbreaks: [
        { x: 356, y: 312, rx: 32, ry: 18 },
        { x: 618, y: 214, rx: 34, ry: 19 }
      ],
      iceZones: [],
      drifts: [
        { x: 256, y: 310, rx: 68, ry: 28 },
        { x: 520, y: 374, rx: 82, ry: 30 },
        { x: 668, y: 152, rx: 64, ry: 26 }
      ],
      braziers: [
        { x: 484, y: 286 }
      ]
    },
    {
      id: 1,
      key: 'frozen-brook',
      name: 'Frozen Brook',
      seed: 20261202,
      lightmap: './assets/lightmaps/biome_1.webp',
      skyTop: '#05111c',
      skyMid: '#0b2236',
      skyLow: '#15384c',
      aurora: [82, 226, 232],
      moonDir: [-0.72, -0.69],
      moonTint: [126, 208, 248],
      ambientTint: [16, 38, 56],
      hearthColor: [255, 174, 78],
      treeCount: 24,
      windbreaks: [
        { x: 284, y: 212, rx: 30, ry: 18 },
        { x: 652, y: 346, rx: 34, ry: 19 }
      ],
      iceZones: [
        { x: 346, y: 368, rx: 112, ry: 52, thin: false },
        { x: 518, y: 254, rx: 122, ry: 56, thin: false },
        { x: 684, y: 178, rx: 88, ry: 44, thin: false }
      ],
      drifts: [
        { x: 214, y: 308, rx: 62, ry: 24 },
        { x: 452, y: 422, rx: 76, ry: 28 },
        { x: 754, y: 292, rx: 68, ry: 26 }
      ],
      braziers: [
        { x: 422, y: 268 },
        { x: 610, y: 216 }
      ]
    },
    {
      id: 2,
      key: 'howling-ridge',
      name: 'Howling Ridge',
      seed: 20261203,
      lightmap: './assets/lightmaps/biome_2.webp',
      skyTop: '#0b0c1c',
      skyMid: '#181d38',
      skyLow: '#252c4e',
      aurora: [132, 162, 255],
      moonDir: [-0.82, -0.57],
      moonTint: [152, 178, 252],
      ambientTint: [24, 28, 54],
      hearthColor: [255, 154, 62],
      treeCount: 24,
      windbreaks: [
        { x: 242, y: 362, rx: 38, ry: 22 },
        { x: 446, y: 296, rx: 42, ry: 22 },
        { x: 608, y: 226, rx: 38, ry: 22 },
        { x: 492, y: 158, rx: 34, ry: 19 },
        { x: 718, y: 318, rx: 36, ry: 20 }
      ],
      iceZones: [
        { x: 344, y: 224, rx: 74, ry: 34, thin: false }
      ],
      drifts: [
        { x: 312, y: 428, rx: 86, ry: 28 },
        { x: 558, y: 386, rx: 82, ry: 28 },
        { x: 368, y: 126, rx: 74, ry: 24 }
      ],
      braziers: [
        { x: 284, y: 356 },
        { x: 488, y: 288 },
        { x: 652, y: 218 }
      ]
    },
    {
      id: 3,
      key: 'shattered-lake',
      name: 'Shattered Lake',
      seed: 20261204,
      lightmap: './assets/lightmaps/biome_3.webp',
      skyTop: '#050b18',
      skyMid: '#0c1a32',
      skyLow: '#142c4c',
      aurora: [74, 236, 176],
      moonDir: [-0.54, -0.84],
      moonTint: [118, 198, 255],
      ambientTint: [15, 30, 54],
      hearthColor: [255, 164, 66],
      treeCount: 22,
      windbreaks: [
        { x: 224, y: 266, rx: 34, ry: 20 },
        { x: 526, y: 392, rx: 36, ry: 20 },
        { x: 724, y: 256, rx: 34, ry: 19 }
      ],
      iceZones: [
        { x: 320, y: 356, rx: 96, ry: 48, thin: true },
        { x: 492, y: 268, rx: 118, ry: 58, thin: true },
        { x: 658, y: 184, rx: 96, ry: 48, thin: true },
        { x: 416, y: 158, rx: 80, ry: 38, thin: false }
      ],
      drifts: [
        { x: 238, y: 432, rx: 66, ry: 24 },
        { x: 752, y: 366, rx: 74, ry: 28 }
      ],
      braziers: [
        { x: 374, y: 262 },
        { x: 604, y: 292 }
      ]
    },
    {
      id: 4,
      key: 'alpine-dawn',
      name: 'Alpine Dawn',
      seed: 20261205,
      lightmap: './assets/lightmaps/biome_4.webp',
      skyTop: '#0d142c',
      skyMid: '#1f2648',
      skyLow: '#483552',
      aurora: [216, 146, 186],
      moonDir: [-0.84, -0.54],
      moonTint: [255, 208, 174],
      ambientTint: [22, 34, 68],
      hearthColor: [255, 182, 84],
      treeCount: 26,
      windbreaks: [
        { x: 258, y: 334, rx: 38, ry: 21 },
        { x: 472, y: 258, rx: 40, ry: 22 },
        { x: 668, y: 214, rx: 38, ry: 21 },
        { x: 392, y: 414, rx: 34, ry: 19 }
      ],
      iceZones: [
        { x: 364, y: 296, rx: 88, ry: 42, thin: true },
        { x: 582, y: 312, rx: 96, ry: 46, thin: false },
        { x: 564, y: 146, rx: 84, ry: 38, thin: true }
      ],
      drifts: [
        { x: 222, y: 204, rx: 70, ry: 26 },
        { x: 748, y: 336, rx: 78, ry: 28 }
      ],
      braziers: [
        { x: 298, y: 334 },
        { x: 516, y: 252 },
        { x: 708, y: 206 }
      ]
    }
  ];

  // Generate deterministic trees per biome so Blender Cycles bake and runtime blockers align pixel-for-pixel.
  NS.BIOMES = BIOME_SPECS.map(function (spec) {
    var rng = makeRng(spec.seed);
    var W = NS.WORLD.W;
    var H = NS.WORLD.H;
    var START = NS.WORLD.START;
    var SHELTER = NS.WORLD.SHELTER;
    var trees = [];
    var keepClear = [
      { x: START.x, y: START.y, r: 96 },
      { x: SHELTER.x, y: SHELTER.y, r: 108 },
      { x: 260, y: 406, r: 58 },
      { x: 480, y: 282, r: 56 },
      { x: 690, y: 176, r: 58 }
    ];

    function blockedForTree(x, y) {
      var i;
      for (i = 0; i < keepClear.length; i++) {
        var dx = keepClear[i].x - x;
        var dy = keepClear[i].y - y;
        if (dx * dx + dy * dy < keepClear[i].r * keepClear[i].r) return true;
      }
      for (i = 0; i < spec.iceZones.length; i++) {
        if (insideEllipse(x, y, spec.iceZones[i], 24)) return true;
      }
      for (i = 0; i < spec.windbreaks.length; i++) {
        if (insideEllipse(x, y, spec.windbreaks[i], 30)) return true;
      }
      for (i = 0; i < spec.braziers.length; i++) {
        var bdx = spec.braziers[i].x - x;
        var bdy = spec.braziers[i].y - y;
        if (bdx * bdx + bdy * bdy < 56 * 56) return true;
      }
      return false;
    }

    for (var attempt = 0; attempt < 360 && trees.length < spec.treeCount; attempt++) {
      var tx = Math.round(34 + rng() * (W - 68));
      var ty = Math.round(48 + rng() * (H - 80));
      if (blockedForTree(tx, ty)) continue;
      if (!farEnough(tx, ty, trees, 72)) continue;
      trees.push({
        x: tx,
        y: ty,
        s: Number((0.76 + rng() * 0.5).toFixed(2)),
        tone: Number(rng().toFixed(2)),
        phase: Number((rng() * 6.28).toFixed(2))
      });
    }
    trees.sort(function (a, b) { return a.y - b.y; });

    return Object.assign({}, spec, { trees: trees });
  });

  // 10 handcrafted chapters with escalating difficulty and mechanics across the 5 biomes
  NS.CHAPTERS = [
    {
      index: 0,
      id: 'ch1',
      shortTitle: 'Ch. 1',
      title: 'Snowed In',
      biome: 0,
      lights: 3,
      shadows: 2,
      speed: 0.64,
      chaser: false,
      stalkers: 0,
      wind: null,
      useDrifts: false,
      useIce: false,
      useThinIce: false,
      brazierCount: 0,
      flareUnlocked: false,
      drainMult: 0.92,
      startBubble: 'Cold tonight. Hold my hand.',
      mechanicTag: 'Lanterns & Dash',
      teaser: 'A storm buried the path home. Gather the lights and reach the cabin.'
    },
    {
      index: 1,
      id: 'ch2',
      shortTitle: 'Ch. 2',
      title: 'Whispering Drift',
      biome: 0,
      lights: 4,
      shadows: 3,
      speed: 0.78,
      chaser: false,
      stalkers: 0,
      wind: null,
      useDrifts: true,
      useIce: false,
      useThinIce: false,
      brazierCount: 1,
      flareUnlocked: false,
      drainMult: 1.0,
      startBubble: 'Deep snow ahead. Dash or hold tight.',
      mechanicTag: 'Deep Snowdrifts',
      teaser: 'Waist-deep drifts slow every step. Dash through or brace together.'
    },
    {
      index: 2,
      id: 'ch3',
      shortTitle: 'Ch. 3',
      title: 'Frozen Brook',
      biome: 1,
      lights: 4,
      shadows: 3,
      speed: 0.88,
      chaser: true,
      stalkers: 0,
      wind: null,
      useDrifts: false,
      useIce: true,
      useThinIce: false,
      brazierCount: 1,
      flareUnlocked: false,
      drainMult: 1.04,
      startBubble: 'Careful! The brook froze into glass.',
      mechanicTag: 'Black Ice Gliding',
      teaser: 'Carve across slick black ice sheets and dash to break momentum.'
    },
    {
      index: 3,
      id: 'ch4',
      shortTitle: 'Ch. 4',
      title: 'The Long Way Round',
      biome: 1,
      lights: 5,
      shadows: 4,
      speed: 0.96,
      chaser: true,
      stalkers: 0,
      wind: null,
      useDrifts: true,
      useIce: true,
      useThinIce: false,
      brazierCount: 2,
      flareUnlocked: false,
      drainMult: 1.08,
      startBubble: 'Rosa: My turn to carry the light.',
      mechanicTag: 'Ice & Snowbanks',
      teaser: 'Frozen channels meet deep banks while frost shadows sweep the valley.'
    },
    {
      index: 4,
      id: 'ch5',
      shortTitle: 'Ch. 5',
      title: 'Howling Ridge',
      biome: 2,
      lights: 5,
      shadows: 4,
      speed: 1.02,
      chaser: true,
      stalkers: 0,
      wind: { period: 9.5, duration: 3.4, strength: 1.75, dirX: -0.88, dirY: 0.47 },
      useDrifts: true,
      useIce: false,
      useThinIce: false,
      brazierCount: 2,
      flareUnlocked: false,
      drainMult: 1.12,
      startBubble: 'Gale incoming! Duck behind the rocks.',
      mechanicTag: 'Wind Gusts & Braziers',
      teaser: 'Blizzard squalls roar off the ridge. Shelter behind stones and light braziers.'
    },
    {
      index: 5,
      id: 'ch6',
      shortTitle: 'Ch. 6',
      title: 'Ember Watch',
      biome: 2,
      lights: 5,
      shadows: 5,
      speed: 1.08,
      chaser: true,
      stalkers: 1,
      wind: { period: 8.5, duration: 3.6, strength: 2.0, dirX: -0.92, dirY: 0.39 },
      useDrifts: true,
      useIce: true,
      useThinIce: false,
      brazierCount: 3,
      flareUnlocked: false,
      drainMult: 1.16,
      startBubble: 'Light the stone hearths to push back the dark.',
      mechanicTag: 'Brazier Chain & Stalker',
      teaser: 'Ignite ancient braziers to carve warm sanctuaries against a stalking wisp.'
    },
    {
      index: 6,
      id: 'ch7',
      shortTitle: 'Ch. 7',
      title: 'Shattered Ice',
      biome: 3,
      lights: 6,
      shadows: 5,
      speed: 1.14,
      chaser: true,
      stalkers: 1,
      wind: null,
      useDrifts: true,
      useIce: true,
      useThinIce: true,
      brazierCount: 2,
      flareUnlocked: true,
      drainMult: 1.2,
      startBubble: 'Thin ice! Press Q to flare the lantern.',
      mechanicTag: 'Cracking Ice & Flare (Q)',
      teaser: 'Thin ice fractures underfoot. Unleash Lantern Flare (Q) to banish shadows.'
    },
    {
      index: 7,
      id: 'ch8',
      shortTitle: 'Ch. 8',
      title: 'Wolf\'s Crossing',
      biome: 3,
      lights: 6,
      shadows: 6,
      speed: 1.2,
      chaser: true,
      stalkers: 2,
      wind: { period: 8.2, duration: 3.4, strength: 1.85, dirX: -0.78, dirY: 0.62 },
      useDrifts: true,
      useIce: true,
      useThinIce: true,
      brazierCount: 2,
      flareUnlocked: true,
      drainMult: 1.25,
      startBubble: 'Two stalkers on the ice. Stay sharp.',
      mechanicTag: 'Dual Stalkers & Gales',
      teaser: 'Two prowling wisps hunt across cracking ice in the howling dark.'
    },
    {
      index: 8,
      id: 'ch9',
      shortTitle: 'Ch. 9',
      title: 'Frostbite Summit',
      biome: 4,
      lights: 7,
      shadows: 6,
      speed: 1.26,
      chaser: true,
      stalkers: 2,
      wind: { period: 7.4, duration: 3.6, strength: 2.15, dirX: -0.9, dirY: 0.44 },
      useDrifts: true,
      useIce: true,
      useThinIce: true,
      brazierCount: 3,
      flareUnlocked: true,
      drainMult: 1.3,
      startBubble: 'Maya wrapped her scarf round Rosa. Nearly there.',
      mechanicTag: 'All Hazards Combined',
      teaser: 'The steepest pass before sunrise. Chain braziers, windbreaks, and flares.'
    },
    {
      index: 9,
      id: 'ch10',
      shortTitle: 'Ch. 10',
      title: 'Hearth at Dawn',
      biome: 4,
      lights: 8,
      shadows: 7,
      speed: 1.34,
      chaser: true,
      stalkers: 2,
      wind: { period: 6.8, duration: 3.8, strength: 2.3, dirX: -0.86, dirY: 0.51 },
      useDrifts: true,
      useIce: true,
      useThinIce: true,
      brazierCount: 3,
      flareUnlocked: true,
      drainMult: 1.36,
      startBubble: 'First light on the ridge. Home together.',
      mechanicTag: 'Final Dawn Sprint',
      teaser: 'Every hazard between you and the mountain lodge as golden dawn breaks.'
    }
  ];

  // Preserves Shamika Moses's original story beats and extends cleanly across the 10-chapter journey.
  NS.STORY = [
    'Maya: "Hold my hand. We go together, always."',
    'Rosa: "Look! A warm light, under the snow."',
    '"I\'m not cold," Maya smiled, hiding her shaking hands.',
    'The snowdrifts rose knee-deep, yet neither girl let go.',
    'Rosa lifted the lantern high. "My turn to help."',
    'Under the frozen brook, golden reflections danced like trapped stars.',
    'The short path meant letting go. Maya chose the long way, together.',
    'A frost shadow drifted between them. Clasped hands held fast.',
    'Behind the ancient stones, the howling ridge fell hush for a breath.',
    'An old stone brazier caught spark and painted the pines in amber.',
    '"I\'m fine!" Rosa smiled, hiding her tired legs.',
    'Beneath the cracking lake, their lantern flare split the night wide open.',
    'The pines whispered: "Nearly morning. Nearly home."',
    'Maya wrapped her own gold scarf round Rosa. "You need it more."',
    'At last, Rosa whispered: "I need help." The bravest words all night.',
    'One final lantern. The horizon softened into rose and gold.',
    'Morning. Inside the warm cabin, Maya admitted she was scared too. Rosa smiled: "I knew. I held on tighter."'
  ];

  NS.CLASH_BUBBLES = {
    2: 'Maya: "I\'m not cold."',
    4: 'Rosa: "My turn to carry it!"',
    6: 'Maya: "The long way. Together."',
    10: 'Rosa: "I\'m fine! Keep going."',
    13: 'Maya: "You need it more."',
    14: 'Rosa: "...I need help."'
  };

  NS.AMBIENT_TALK = [
    'We go together.',
    'One step at a time.',
    'Warm hands, brave hearts.',
    'Nearly home.',
    'Hold on. I have you.'
  ];

  NS.TUTORIAL_STEPS = [
    {
      id: 'move',
      icon: 'lantern',
      keyHint: 'WASD / Arrows / Tap / Drag',
      prompt: 'Walk to the glowing lantern'
    },
    {
      id: 'dash',
      icon: 'dash',
      keyHint: 'Space',
      prompt: 'Dash past the frost shadow to the lantern'
    },
    {
      id: 'hold',
      icon: 'hands',
      keyHint: 'E',
      prompt: 'Hold hands and stand still to restore warmth'
    },
    {
      id: 'shelter',
      icon: 'cabin',
      keyHint: 'Follow the trail',
      prompt: 'Step into the glowing cabin shelter'
    }
  ];

  NS.biomeForChapter = function (chapterIndex) {
    var ch = NS.CHAPTERS[chapterIndex] || NS.CHAPTERS[0];
    return NS.BIOMES[ch.biome] || NS.BIOMES[0];
  };

  NS.storyForChapter = function (chapterIndex, collectedCount) {
    var ratio = NS.CHAPTERS.length > 1 ? chapterIndex / (NS.CHAPTERS.length - 1) : 0;
    var base = Math.floor(ratio * (NS.STORY.length - 3));
    var idx = base + Math.min(2, Math.max(0, collectedCount - 1));
    if (idx >= NS.STORY.length) idx = NS.STORY.length - 1;
    return { index: idx, text: NS.STORY[idx] };
  };
})(window);
