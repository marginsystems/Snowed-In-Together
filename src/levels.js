(function (global) {
  'use strict';

  var NS = global.SnowedIn = global.SnowedIn || {};

  NS.WORLD = {
    W: 960,
    H: 540,
    START: { x: 86, y: 452 },
    SHELTER: { x: 868, y: 92 }
  };

  NS.CHAPTERS = [
    {
      index: 0,
      id: 'ch1',
      shortTitle: 'Ch. 1',
      title: 'Snowed In',
      lights: 3,
      shadows: 2,
      speed: 0.56,
      chaser: false,
      startBubble: 'Cold tonight. Hold my hand.',
      teaser: 'A storm buried the path home. Gather the lights and reach the cabin.'
    },
    {
      index: 1,
      id: 'ch2',
      shortTitle: 'Ch. 2',
      title: 'The Long Way Round',
      lights: 4,
      shadows: 3,
      speed: 0.82,
      chaser: true,
      startBubble: 'Rosa: My turn to carry the light.',
      teaser: 'The wind grows sharper. A frost shadow stalks the clearing.'
    },
    {
      index: 2,
      id: 'ch3',
      shortTitle: 'Ch. 3',
      title: 'The Scarf',
      lights: 5,
      shadows: 4,
      speed: 1.04,
      chaser: true,
      startBubble: 'Maya is shivering. Stay close.',
      teaser: 'The final stretch through the blizzard before dawn breaks.'
    }
  ];

  // Preserves Shamika Moses's 12 story beats, stripped of emojis for clean UI/Journal display.
  NS.STORY = [
    'Maya: "Hold my hand. We go together, always."',
    'Rosa: "Look! A warm light, under the snow."',
    '"I\'m not cold," Maya smiled, hiding her shaking hands.',
    'Rosa lifted the lantern high. "My turn to help."',
    'The short path meant letting go. Maya chose the long way, together.',
    'A frost shadow drifted between them. Clasped hands held fast.',
    '"I\'m fine!" Rosa smiled, hiding her tired legs.',
    'The pines whispered: "Nearly morning. Nearly home."',
    'Maya wrapped her own gold scarf round Rosa. "You need it more."',
    'At last, Rosa whispered: "I need help." The bravest words all night.',
    'One final lantern. The horizon softened into pink and gold.',
    'Morning. Inside the warm cabin, Maya admitted she was scared too. Rosa smiled: "I knew. I held on tighter."'
  ];

  NS.CLASH_BUBBLES = {
    2: 'Maya: "I\'m not cold."',
    3: 'Rosa: "My turn to carry it!"',
    4: 'Maya: "The long way. Together."',
    6: 'Rosa: "I\'m fine! Keep going."',
    8: 'Maya: "You need it more."',
    9: 'Rosa: "...I need help."'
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
      keyHint: 'WASD / Arrows / Drag',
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

  NS.storyForChapter = function (chapterIndex, collectedCount) {
    var base = chapterIndex === 0 ? 0 : chapterIndex === 1 ? 3 : 7;
    var idx = base + collectedCount - 1;
    if (idx < 0) idx = 0;
    if (idx >= NS.STORY.length) idx = NS.STORY.length - 1;
    return { index: idx, text: NS.STORY[idx] };
  };
})(window);
