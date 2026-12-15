/* The first twenty costumes use head-local coordinates. The shared actor
   adds eyes, blush and mouth after these ear, coat and muzzle layers. */
(function () {
  'use strict';
  var ivory = '#fffaf1', milk = '#fff4d9', peach = '#ffb09d', pink = '#ff9d98';
  var round = 'M-31 4C-31-12-18-24 0-24S31-12 31 4Q31 24 0 24T-31 4Z';
  var cheeks = 'M-31 6C-31-9-20-24 0-24S31-9 31 6C31 19 16 24 0 24S-31 19-31 6Z';

  // Mirror the local right-hand detail after rotating it about its root.
  function pair(a, x, y, tilt, detail) {
    [-1, 1].forEach(function (side) {
      a.group(side * x, y, side * tilt, function () {
        a.c.scale(side, 1);
        detail(side);
      });
    });
  }
  function roundEars(a, x, y, size, inside) {
    pair(a, x, y, 9 * a.ear, function () {
      a.ellipse(2, -4, size, size, a.fur);
      a.ellipse(2, -4, size * .59, size * .59, inside, null);
    });
  }
  function whiskers(a, high) {
    pair(a, 24, high, 3 * a.ear, function () {
      a.path('M0 0L10-2M0 4L9 7', null, a.ink, 1.45);
    });
  }
  function whiskerDots(a) {
    pair(a, 7, 10, 0, function () {
      a.ellipse(0, 0, 1, .86, '#bd886e', null);
      a.ellipse(3, 2, .9, .8, '#bd886e', null);
    });
  }

  // One continuous contour from the ear tips into the cheeks keeps the
  // pointed ears attached as they splay out on a landing.
  function cat(a, calico) {
    var x = 25 + a.ear * 3, y = -34 + a.ear * 2;
    var orange = calico ? '#ffbe70' : a.fur;
    var left = calico ? '#64504e' : orange, right = orange;
    if (calico && a.style !== 'meadow') { left = orange; right = '#665353'; }
    a.path('M-31 4Q-31-4-26-11Q-' + (x + 6) + ' ' + y + ' -' + (x - 1) + ' ' + y +
      'Q-19-34-10-22Q0-25 10-22Q19-34 ' + (x - 1) + ' ' + y +
      'Q' + (x + 6) + ' ' + y + ' 26-11Q31-4 31 4C31 17 16 23 0 23S-31 17-31 4Z', ivory);
    pair(a, 0, 0, 0, function (side) {
      var coat = side < 0 ? left : right;
      var boundary = calico ? (side < 0 ? 4 : 8) : 0;
      a.path('M' + boundary + ' -21Q7-21 11-20Q19-31 ' + (x - 1) + ' ' + (y + 1.6) +
        'Q' + (x + 4) + ' ' + (y + 2) + ' 24.5-10.5Q29-4 29.5-' + (calico ? .1 : 2) +
        'Q12 2 ' + boundary + ' -21Z', coat, null);
      a.path('M16-19Q20-25 ' + (x - 2) + ' ' + (y + 6) + 'Q' + (x - 1) + ' -21 22-14Z', peach, null);
    });
    if (!calico) {
      a.path('M-7-21Q-6-11 0-13Q6-11 7-21Q0-23-7-21Z', orange, null);
      if (a.style !== 'meadow') {
        a.path('M-7-20L-6-16M0-21V-15M7-20L6-16', null, '#ca783f', 2.9);
      }
    }
    if (a.style !== 'meadow') whiskers(a, 5);
  }

  function pointed(a, fox) {
    var tip = 24 + a.ear * 3.4;
    var outer = 'M-28-9Q-' + (tip + 4) + ' -39 -' + (tip - 1) + ' -37Q-17-36-9-22Q0-25 9-22Q17-36 ' +
      (tip - 1) + ' -37Q' + (tip + 4) + ' -39 28-9Q33-4 32 2';
    var shape = fox ? 'L36 4 32 7 34 9Q26 19 0 24Q-26 19-34 9L-32 7-36 4-32 2Q-33-4-28-9Z'
      : 'C38 13 21 24 0 24S-38 13-32 2Q-33-4-28-9Z';
    a.path(outer + shape, a.fur);
    pair(a, 0, 0, 0, function () {
      a.path('M14-20Q18-27 ' + (tip - 1) + ' -31Q25-22 24-12Q19-18 14-20Z', fox ? '#ffcaaa' : milk, null);
      if (fox) a.path('M18-31Q' + tip + ' -40 ' + (tip + 1) + ' -30L20-29Z', '#864535', null);
      else a.ellipse(11, -5, 3.1, 2.2, ivory, null);
    });
    a.path(fox ? 'M-33 4Q-20-2-9 9Q0 0 9 9Q20-2 33 4L29 7 31 9Q22 19 0 22Q-22 19-31 9L-29 7Z'
      : 'M-30 4Q-23 0-9 8Q0 0 9 8Q23 0 30 4C34 13 19 22 0 22S-34 13-30 4Z', ivory, null);
  }

  function chick(a, duck) {
    var left = -5 + a.ear * 2;
    a.path('M-31 5Q-30-17-9-22Q' + left + ' -34 0-32Q4-31 2-26Q12-32 11-22Q30-16 31 5C31 17 17 24 0 24S-31 17-31 5Z', a.fur);
    if (duck) a.path('M-23-5Q-19-14-11-15', null, '#fff', 3.4);
    else pair(a, 18, -9, 0, function () { a.ellipse(0, 0, 3.6, 2.1, '#fff3af', null); });
  }

  window.GNAnimalHeads = window.GNAnimalHeads || {};
  Object.assign(window.GNAnimalHeads, {
    // Ginger cat, with a white blaze between the two cap patches.
    1: { fur: '#ffb571', belly: ivory, kind: 'paw', nose: 'cat', draw: function (a) { cat(a, false); } },

    // The meadow rabbit stands its ears up. The other two costumes fold
    // different ears over, leaving the same long coral inner ear on view.
    2: { fur: '#fffaf4', belly: '#fff', kind: 'paw', nose: 'cat', draw: function (a) {
      var streaming = a.action === 'dash' || a.action === 'run';
      var drop = a.action === 'hit' && a.frame >= 2 && a.frame < 5;
      var tilt = drop ? 68 : streaming ? 11 : 17 - a.ear * 15;
      pair(a, 12, -16, a.style === 'meadow' ? tilt : 10 + a.ear * 10, function (side) {
        if (streaming && a.style === 'meadow') a.c.rotate(-side * (0.54 - a.ear * .39));
        var down = a.style === 'pixel' || (a.style === 'seaside' && side < 0);
        if (down) {
          a.group(3, 0, -14 - a.ear * 4, function () {
            a.path('M-7-3C-7-22 12-22 16-8Q19 1 25 9C33 22 19 29 13 19Q7 9 3-1Z', a.fur);
            a.path('M9-9Q14-3 21 9C28 19 20 23 17 17Q10 8 9-9Z', '#ffb6ad', null);
          });
        } else if (a.style === 'seaside') {
          a.path('M-8 0C-13-26 3-33 17-20Q30-6 15-8L8-11 8 1Z', a.fur);
          a.path('M-3-5Q-3-26 14-16Q4-16 3-4Z', peach, null);
        } else {
          a.path('M-8 2C-14-35 12-35 9-10L7 3Z', a.fur);
          a.ellipse(0, -13, 4.1, 9.2, pink, null);
        }
      });
      a.path('M-30 7Q-28-22 0-22T30 7C30 18 15 23 0 23S-30 18-30 7Z', a.fur);
    } },

    3: { fur: '#ffdaa9', belly: '#fff1da', kind: 'paw', nose: 'cat', draw: function (a) {
      pair(a, 21, -10, -6 + a.ear * 15, function () {
        a.path('M-6 0Q2-9 9-3Q15-2 14 4Q22 8 18 14Q22 20 16 23Q14 30 8 27Q1 31-2 23Q-8 19-6 12Z',
          a.style === 'meadow' ? '#ffc48c' : '#da945e');
      });
      a.path('M-27 3Q-30-4-25-9Q-25-19-17-18Q-12-26-5-22Q1-28 8-22Q17-24 20-17Q29-15 26-6Q31-1 27 5C29 18 14 23 0 23S-29 18-27 3Z', a.fur);
      a.path('M-25-6Q-28-13-22-16Q-21-23-14-22Q-9-30 0-25Q8-30 13-23Q22-25 23-16Q30-11 24-6Q18-2 15-7Q9-3 4-8Q-4-3-10-9Q-15-3-20-7Q-24-4-25-6Z', a.fur);
      a.ellipse(0, 10, 11, 8, a.belly, null);
    } },

    4: { fur: '#535666', belly: ivory, kind: 'bird', nose: 'beak', draw: function (a) {
      a.group(0, -21, a.ear * 21, function () { a.ellipse(0, -4, 6.6, 4.8, a.fur); });
      a.path('M-31 6Q-29-25 0-25T31 6Q30 23 0 24T-31 6Z', a.fur);
      a.path('M-25 7C-25-13-8-18 0-5C8-18 25-13 25 7Q23 22 0 22T-25 7Z', a.belly, null);
    } },

    5: { fur: '#b6d996', belly: '#fff4cd', kind: 'paw', nose: 'smile', draw: function (a) {
      [[-1,-22,0], [15,-19,27], [25,-10,55], [29,1,83]].forEach(function (p) {
        a.group(p[0], p[1], p[2] + a.ear * 9, function () {
          a.path('M-8 1Q0-23 8 1Z', a.style === 'seaside' ? '#6da997' : '#ffe292');
        });
      });
      a.path('M-32 7C-32-1-26-3-24-9C-20-20-9-24 1-24Q31-25 31 4Q31 25 0 24Q-31 24-32 7Z', a.fur);
      a.ellipse(0, 14, 13, 6, '#d7e7a7', null);
      [[-6,-15,2], [2,-13,3.4], [8,-17,2.4]].forEach(function (p) {
        a.ellipse(p[0], p[1], p[2], p[2] * .9, '#82b674', null);
      });
    } },

    6: { fur: '#efae72', belly: '#ffdc9d', kind: 'paw', nose: 'button', draw: function (a) {
      roundEars(a, 19, -14, 10.8, '#c27448');
      a.path(round, a.fur);
      a.ellipse(0, 9, 10.2, 8.1, '#ffebc5', null);
    } },

    7: { fur: ivory, belly: '#fff', kind: 'paw', nose: 'cat', draw: function (a) { cat(a, true); } },

    8: { fur: ivory, belly: '#fff', kind: 'hoof', nose: 'cat', draw: function (a) {
      pair(a, 21, -6, -5 + a.ear * 14, function () {
        a.path('M-1-6C8-10 27 3 19 12Q13 18 4 10Z', a.fur);
        a.path('M5-2Q21 2 16 9Q12 13 5 6Z', '#ffc8b6', null);
      });
      a.path('M-29 1Q-35-6-27-11Q-30-20-19-20Q-16-29-7-25Q0-33 7-25Q17-29 20-20Q31-20 28-10Q36-4 29 2Q35 9 26 13Q28 21 17 20Q12 27 4 23Q-3 29-10 22Q-20 26-22 18Q-32 18-28 10Q-36 7-29 1Z', a.fur);
      a.path('M-23 4Q-23-5-18-8Q-12-5-9-10Q-3-4 3-10Q9-5 14-10Q23-7 23 4Q23 18 0 18T-23 4Z', '#ffe7d5', null);
    } },

    9: { fur: '#ff934e', belly: ivory, kind: 'paw', nose: 'cat', draw: function (a) { pointed(a, true); } },

    10: { fur: '#c8b7ae', belly: '#fff5de', kind: 'paw', nose: 'button', draw: function (a) {
      pair(a, 19, -8, a.ear * 15, function () {
        a.path('M-5-3Q-9-13 0-17Q6-23 13-18Q22-18 21-10Q29-4 22 2Q24 11 15 10Q9 16-1 8Z', a.fur);
        a.ellipse(9, -4, 10.6, 11, '#fff2e6', null);
      });
      a.path('M-27 5Q-28-22 0-22T27 5C28 18 15 23 0 23S-28 18-27 5Z', a.fur);
      a.ellipse(0, 10, 8, 9, '#ddccc2', null);
    } },

    11: { fur: '#584237', belly: ivory, kind: 'paw', nose: 'cat', draw: function (a) {
      pair(a, 20, -12, a.ear * 12, function () {
        a.ellipse(3, -5, 10.5, 11, a.fur);
      });
      a.path(round, ivory);
      pair(a, 11, 3, 31, function () {
        a.ellipse(1, 1, 7.5, 9.4, '#735649', null);
      });
    } },

    12: { fur: '#ffe387', belly: '#fff3b8', kind: 'bird', nose: 'beak', draw: function (a) { chick(a, false); } },

    // A spiny outer ruff, tiny ears and a softly pointed fringe.
    13: { fur: '#a66244', belly: '#ffe1bd', kind: 'paw', nose: 'cat', draw: function (a) {
      a.path('M-33 4Q-43-2-34-6Q-40-15-30-15Q-34-23-24-22Q-26-31-15-27Q-13-36-6-29Q0-39 5-29Q15-36 15-27Q25-32 24-22Q35-24 31-15Q41-15 34-6Q43-3 35 4Q42 11 33 13Q38 22 28 20Q29 28 18 23L0 24-18 23Q-29 27-28 19Q-37 22-33 13Q-43 11-33 4Z', a.fur);
      pair(a, 18, -10, a.ear * 16, function () {
        a.ellipse(2, -2, 6.4, 6.2, a.belly, '#75432e', 1.7);
        a.ellipse(2, -2, 3.7, 3.5, '#f5997f', null);
      });
      a.path('M-25 6Q-25-4-15-10Q-10-19-4-10Q0-21 6-10Q12-19 17-9Q25-2 25 6C25 20 13 24 0 24S-25 20-25 6Z', '#ffead3', '#75432e', 1.7);
      a.path('M-20-20L-16-16M-10-24L-8-20M0-26V-22M10-24L8-20M20-20L16-16', null, '#db9366', 2.3);
    } },

    14: { fur: '#fffaf6', belly: '#fff', kind: 'fish', nose: 'cat', draw: function (a) {
      a.path('M-32 8C-30-13-17-24 0-24S30-13 32 8Q31 23 0 23T-32 8Z', a.fur);
      a.ellipse(0, 12, 14, 7, '#f1e7dd', null);
      whiskerDots(a);
      pair(a, 21, 8, a.ear * 8, function () {
        a.path('M0-1L15-3M1 2L17 4M0 5L12 10', null, '#856b5c', 1.6);
      });
    } },

    15: { fur: '#e78e51', belly: milk, kind: 'paw', nose: 'cat', draw: function (a) {
      pair(a, 17, -13, 9 + a.ear * 12, function () {
        a.path('M-7 0C-6-22 10-29 9-8Q9 0 6 4Z', a.fur);
        a.path('M-2-6Q4-21 6-11Q7-6 4-2Z', peach, null);
      });
      a.path(cheeks, a.fur);
      a.path('M-29 8C-25 6-23-5-17-7Q-6-12 0 6Q6-12 17-7C23-5 25 6 29 8C28 16 14 22 0 22S-28 16-29 8Z', ivory, null);
      a.path('M-6-22Q-4-16-3-9Q0-12 0-20Q1-11 4-9L6-22Q0-23-6-22', '#ba6034', null);
    } },

    16: { fur: '#e7a06b', belly: '#fff1d6', kind: 'hoof', nose: 'button', draw: function (a) {
      pair(a, 12, -18, 0, function () {
        var branch = 'M1 1Q7-9 3-19M5-11L12-17M4-7L-2-12';
        a.path(branch, null, a.ink, 6.6);
        a.path(branch, null, '#9f6139', 2.6);
      });
      pair(a, 20, -10, a.ear * 12, function () {
        a.path('M-4-1Q3-16 18-17Q24-2 6 6Z', a.fur);
        a.path('M2-4Q7-12 15-13Q16-4 6 1Z', '#ffccb1', null);
      });
      a.path('M-28 2Q-28-23 0-23T28 2C28 13 15 24 0 24S-28 13-28 2Z', a.fur);
      a.path('M-26 4C-26-4-17-8-11-5Q-6-3 0 7Q6-3 11-5C17-8 26-4 26 4Q21 21 0 22Q-21 21-26 4Z', milk, null);
      [[0,-15], [-9,-12], [9,-12], [0,-7]].forEach(function (p) {
        a.ellipse(p[0], p[1], 2.5, 2.6, ivory, null);
      });
    } },

    17: { fur: '#d7c5bd', belly: '#fff3e2', kind: 'paw', nose: 'cat', draw: function (a) {
      pair(a, 19, -10, a.ear * 12, function () {
        a.ellipse(4, -7, 15.7, 16.4, a.fur);
        a.ellipse(4.5, -7.2, 10.1, 10.6, '#ffbeb1', null);
        a.path('M3-16Q-3-15-4-10', null, '#ffded3', 2.3);
      });
      a.path('M-27 6Q-25-20 0-20T27 6Q26 23 0 23T-27 6Z', a.fur);
      a.ellipse(0, 11, 10, 6.5, a.belly, null);
      whiskers(a, 6);
    } },

    18: { fur: '#a68772', belly: ivory, kind: 'paw', nose: 'button', draw: function (a) {
      pair(a, 18, -13, 10 + a.ear * 11, function () {
        a.path('M-7-2C-4-22 8-24 10-8L9 4Z', a.fur);
        a.path('M-3-3Q3-20 7-5L6 0Z', '#61473e', null);
      });
      a.path('M-31 2Q-25-25 0-23Q25-25 31 2L35 6 31 8 32 12Q21 23 0 23Q-21 23-32 12L-31 8-35 6Z', a.fur);
      a.path('M-30 5Q-19-15-9-10Q-3-9 0-3Q3-9 9-10Q19-15 30 5L31 11Q21 21 0 21Q-21 21-31 11Z', ivory, null);
      pair(a, 0, 0, 0, function () {
        a.path('M1 3Q9-14 21-2L31 6Q19 17 8 10L1 7Z', '#71534a', null);
      });
      a.ellipse(0, 11, 9, 6, ivory, null);
    } },

    19: { fur: '#fffaf5', belly: '#fff', kind: 'bird', nose: 'beak', draw: function (a) { chick(a, true); } },

    20: { fur: '#ffb35e', belly: ivory, kind: 'paw', nose: 'cat', draw: function (a) { pointed(a, false); } }
  });
})();
