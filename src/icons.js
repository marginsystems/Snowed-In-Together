(function (global) {
  'use strict';

  var NS = global.SnowedIn = global.SnowedIn || {};

  function svg(paths, opts) {
    opts = opts || {};
    var vb = opts.viewBox || '0 0 24 24';
    var cls = opts.className ? ' class="ico ' + opts.className + '"' : ' class="ico"';
    var sw = opts.strokeWidth || '1.9';
    return (
      '<svg' + cls + ' viewBox="' + vb + '" fill="none" stroke="currentColor" ' +
      'stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round" ' +
      'aria-hidden="true" focusable="false">' + paths + '</svg>'
    );
  }

  var RAW = {
    lantern:
      '<path d="M9 5h6"/><path d="M10 5V3.5a2 2 0 0 1 4 0V5"/>' +
      '<path d="M7.5 8h9l1 9.5a2 2 0 0 1-2 2.2h-7a2 2 0 0 1-2-2.2L7.5 8z"/>' +
      '<path d="M6.5 8h11"/><path d="M8 19.7h8"/>' +
      '<path d="M12 11.2c1.1 1.2 1.6 2.1 1.6 3a1.6 1.6 0 1 1-3.2 0c0-.9.5-1.8 1.6-3z" fill="currentColor" stroke="none"/>',
    lanternOff:
      '<path d="M9 5h6"/><path d="M10 5V3.5a2 2 0 0 1 4 0V5"/>' +
      '<path d="M7.5 8h9l1 9.5a2 2 0 0 1-2 2.2h-7a2 2 0 0 1-2-2.2L7.5 8z"/>' +
      '<path d="M6.5 8h11"/>',
    flame:
      '<path d="M12 3.2c.6 2.8 3.6 4.4 4.5 7.4.8 2.7-.2 6.3-4.5 8.2-4.3-1.9-5.3-5.5-4.5-8.2.4-1.4 1.3-2.6 2.2-3.8.1 1.3.7 2.1 1.4 2.5-.2-2 .3-4.2.9-6.1z" fill="currentColor" stroke="none"/>' +
      '<path d="M12 11.5c1.1 1.1 1.6 2.1 1.6 3.1a1.6 1.6 0 0 1-3.2 0c0-1 .5-2 1.6-3.1z" fill="#101822" stroke="none"/>',
    brazier:
      '<path d="M12 3.2c.6 1.9 2.6 3 3.2 5 .5 1.7-.3 3.5-3.2 4.3-2.9-.8-3.7-2.6-3.2-4.3.4-1.3 1.4-2.3 2.1-3.4.1.9.6 1.4 1.1 1.7-.1-1.2.1-2.3 0-3.3z" fill="currentColor" stroke="none"/>' +
      '<path d="M5 13.5h14l-1.5 3.2a2 2 0 0 1-1.8 1.2H8.3a2 2 0 0 1-1.8-1.2L5 13.5z"/>' +
      '<path d="M8.5 17.9L7 21M15.5 17.9L17 21M9 20h6"/>',
    flare:
      '<circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none"/>' +
      '<path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4M5.3 5.3l2.8 2.8M15.9 15.9l2.8 2.8M18.7 5.3l-2.8 2.8M8.1 15.9l-2.8 2.8"/>',
    ice:
      '<polygon points="12,2.8 19.5,10 15.5,20.8 8.5,20.8 4.5,10"/>' +
      '<path d="M12 2.8l-1.6 7.4L15.5 20.8M4.5 10l5.9.2 9.1-.2"/>',
    rock:
      '<path d="M3.5 18.5l3.2-8.2 4.8-3.8 5.2 2.2 3.8 9.8H3.5z"/>' +
      '<path d="M11.5 6.5l1.2 5.4 4 1.6"/>',
    chapters:
      '<rect x="3.5" y="4.5" width="7" height="6" rx="0.5"/>' +
      '<rect x="13.5" y="4.5" width="7" height="6" rx="0.5"/>' +
      '<rect x="3.5" y="13.5" width="7" height="6" rx="0.5"/>' +
      '<rect x="13.5" y="13.5" width="7" height="6" rx="0.5"/>',
    stalker:
      '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/>' +
      '<circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/>',
    chevronRight:
      '<path d="M9 5.5L15.5 12 9 18.5"/>',
    snowflake:
      '<path d="M12 3v18"/><path d="M4.2 7.5l15.6 9"/><path d="M19.8 7.5l-15.6 9"/>' +
      '<path d="M9.5 5.2L12 7.5l2.5-2.3"/><path d="M9.5 18.8L12 16.5l2.5 2.3"/>' +
      '<path d="M5.5 11l2.8-.6-.8-2.7"/><path d="M18.5 13l-2.8.6.8 2.7"/>',
    wind:
      '<path d="M3 8.5h11.5a2.5 2.5 0 1 0-2.4-3"/><path d="M3 12.5h15.5a2.5 2.5 0 1 1-2.4 3"/>' +
      '<path d="M3 16.5h7.5a2 2 0 1 1-2 2"/>',
    cabin:
      '<path d="M3 11.2L12 4l9 7.2"/><path d="M5.5 9.8V19.5h13V9.8"/>' +
      '<path d="M10 19.5V14h4v5.5"/><path d="M16 5.2V3.5h2.2v3.6"/>' +
      '<rect x="7.4" y="11.8" width="2" height="2" fill="currentColor" stroke="none"/>' +
      '<rect x="14.6" y="11.8" width="2" height="2" fill="currentColor" stroke="none"/>',
    dash:
      '<path d="M13.5 2.8L5.2 13.5h6L10.2 21.2l8.6-10.7h-6l.7-7.7z" fill="currentColor" stroke="none"/>',
    hands:
      '<path d="M12 19.5c-4.7-3.2-7.5-6-7.5-9.4A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.5 2.7c0 3.4-2.8 6.2-7.5 9.4z"/>' +
      '<path d="M8.8 12.2l2.1 1.6 4.3-3.4"/>',
    hint:
      '<circle cx="12" cy="12" r="8.5"/><polygon points="15.5,8.5 13.4,13.4 8.5,15.5 10.6,10.6" fill="currentColor" stroke="none"/>',
    shield:
      '<path d="M12 3.2l7 2.8v5.5c0 4.6-3 7.7-7 9.3-4-1.6-7-4.7-7-9.3V6l7-2.8z"/>' +
      '<path d="M9.3 12l1.9 1.9 3.8-4"/>',
    pause:
      '<rect x="6.5" y="5" width="3.8" height="14" rx="0.6" fill="currentColor" stroke="none"/>' +
      '<rect x="13.7" y="5" width="3.8" height="14" rx="0.6" fill="currentColor" stroke="none"/>',
    play:
      '<path d="M7.2 4.8l12.2 7.2-12.2 7.2V4.8z" fill="currentColor" stroke="none"/>',
    restart:
      '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.8V9h4.2"/>',
    soundOn:
      '<path d="M4.2 9.4H7.8l4.7-4v13.2l-4.7-4H4.2z" fill="currentColor" stroke="none"/>' +
      '<path d="M15.8 9.1a4.2 4.2 0 0 1 0 5.8"/><path d="M18.4 6.6a7.6 7.6 0 0 1 0 10.8"/>',
    soundOff:
      '<path d="M4.2 9.4H7.8l4.7-4v13.2l-4.7-4H4.2z" fill="currentColor" stroke="none"/>' +
      '<path d="M15.8 9.2l4.8 5.6"/><path d="M20.6 9.2l-4.8 5.6"/>',
    music:
      '<path d="M9 17.5V7.2l9-2v10.3"/>' +
      '<circle cx="6.8" cy="17.5" r="2.2" fill="currentColor" stroke="none"/>' +
      '<circle cx="15.8" cy="15.5" r="2.2" fill="currentColor" stroke="none"/>',
    settings:
      '<circle cx="12" cy="12" r="3.2"/>' +
      '<path d="M12 3.2v2.2M12 18.6v2.2M3.2 12h2.2M18.6 12h2.2M5.8 5.8l1.6 1.6M16.6 16.6l1.6 1.6M18.2 5.8l-1.6 1.6M7.4 16.6l-1.6 1.6"/>',
    controls:
      '<rect x="3" y="6.2" width="18" height="11.6" rx="1"/>' +
      '<path d="M7 10.4h.01M10 10.4h.01M13 10.4h.01M16 10.4h.01M7.8 14.2h8.4"/>',
    fullscreen:
      '<path d="M4.5 9V4.5H9"/><path d="M15 4.5h4.5V9"/><path d="M19.5 15v4.5H15"/><path d="M9 19.5H4.5V15"/>',
    exitFullscreen:
      '<path d="M9 4.5V9H4.5"/><path d="M15 4.5V9h4.5"/><path d="M15 19.5V15h4.5"/><path d="M9 19.5V15H4.5"/>',
    starFull:
      '<path d="M12 3.3l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.5l-5.2 2.8 1-5.8-4.2-4.1 5.8-.8L12 3.3z" fill="currentColor" stroke="none"/>',
    starEmpty:
      '<path d="M12 3.8l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.1l-4.8 2.6.9-5.4-3.9-3.8 5.4-.8L12 3.8z"/>',
    book:
      '<path d="M4.5 5.5h5.8A2.7 2.7 0 0 1 13 8.2v10.5a2 2 0 0 0-2-2H4.5z"/>' +
      '<path d="M19.5 5.5h-5.8A2.7 2.7 0 0 0 11 8.2v10.5a2 2 0 0 1 2-2h6.5z"/>',
    scarf:
      '<path d="M5.5 7.5h13a2 2 0 0 1 0 4h-13a2 2 0 0 1 0-4z"/>' +
      '<path d="M14 11.5v7.5l2.8-1.5 1.7 1.5v-7.5"/>' +
      '<path d="M8.5 7.5v4M11.5 7.5v4"/>',
    cosy:
      '<path d="M6.2 15.6a5.8 5.8 0 0 1 11.6 0H6.2z"/>' +
      '<path d="M4.2 18.2h15.6"/><path d="M12 6v2.2M7.6 8l1.5 1.5M16.4 8l-1.5 1.5"/>',
    brave:
      '<path d="M3.8 17.8L10.4 5.8l4.2 6.8 2.4-3.3 3.2 8.5H3.8z"/>' +
      '<path d="M8.9 9.5l1.5 1.2 1.6-1.1"/>',
    close:
      '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
    arrowUp: '<path d="M12 18V6"/><path d="M6.5 11.5L12 6l5.5 5.5"/>',
    arrowDown: '<path d="M12 6v12"/><path d="M6.5 12.5L12 18l5.5-5.5"/>',
    arrowLeft: '<path d="M18 12H6"/><path d="M11.5 6.5L6 12l5.5 5.5"/>',
    arrowRight: '<path d="M6 12h12"/><path d="M12.5 6.5L18 12l-5.5 5.5"/>',
    skip:
      '<path d="M5.5 5.8l8.8 6.2-8.8 6.2V5.8z" fill="currentColor" stroke="none"/>' +
      '<path d="M17.5 6.2v11.6"/>',
    check: '<path d="M5.2 12.6l4.4 4.4L18.8 7.5"/>',
    trophy:
      '<path d="M7 5h10v4.5a5 5 0 0 1-10 0V5z"/>' +
      '<path d="M7 6.5H4.5v2a3 3 0 0 0 2.5 3"/><path d="M17 6.5h2.5v2a3 3 0 0 1-2.5 3"/>' +
      '<path d="M12 14.5v4"/><path d="M8.5 18.5h7"/>',
    spark:
      '<path d="M12 2.8l2.3 6.9L21.2 12l-6.9 2.3L12 21.2l-2.3-6.9L2.8 12l6.9-2.3L12 2.8z" fill="currentColor" stroke="none"/>'
  };

  NS.icon = function (name, opts) {
    var body = RAW[name] || RAW.lantern;
    return svg(body, opts);
  };

  NS.starsSvg = function (count, max) {
    max = max || 3;
    var out = '';
    for (var i = 0; i < max; i++) {
      out += NS.icon(i < count ? 'starFull' : 'starEmpty', {
        className: i < count ? 'star-on' : 'star-off'
      });
    }
    return out;
  };
})(window);
