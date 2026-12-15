/* Character gallery 21–40. All paths are local to the head; the common
   rig supplies the face, expression, body and the three material finishes. */
(function () {
  'use strict';
  const heads = window.GNAnimalHeads = window.GNAnimalHeads || {};
  const cream = '#fff3dc', milk = '#fffaf1', rose = '#f4a49c';
  // Draw in the right ear's coordinate system. Mirroring about the head
  // makes positive rotations flop both ears outwards around their roots.
  function pair({ c, group }, x, y, angle, draw) {
    group(x, y, angle, draw);
    c.save(); c.scale(-1, 1);
    group(x, y, angle, draw);
    c.restore();
  }
  function roundFace({ path, fur }, color = fur) {
    path('M0 -25 C18 -25 28 -15 31 1 C35 17 19 25 0 25 C-19 25 -35 17 -31 1 C-28 -15 -18 -25 0 -25Z', color);
  }
  function cheeks({ path, belly }) {
    path('M-29 10 Q-26 3 -16 5 C-8 7 -7 0 0 0 C7 0 8 7 16 5 Q26 3 29 10 C24 21 11 23 0 23 C-11 23 -24 21 -29 10Z', belly, null);
  }

  Object.assign(heads, {
    // Pink piglet with soft, forward-folded ears.
    21: {
      fur: '#ffc4b6', belly: '#ffe3ce', kind: 'hoof', nose: 'none', eyes: [12, 1],
      draw(a) {
        const { path, ellipse, fur, ear, ink } = a;
        roundFace(a);
        pair(a, 21, -18, 11 * ear, () => {
          path('M-5 -1 Q0 -13 10 -8 Q15 -5 20 -2 C26 2 20 12 11 12 Q4 11 3 2', fur);
          path('M3 -3 Q8 -7 14 -1 L18 2 Q15 9 10 9 Q6 8 3 -3Z', '#ec8c87', null);
          path('M4 0 Q5 7 11 10', null, '#b56464', 1.8);
        });
        ellipse(0, 6, 9, 6.6, '#ff928e', '#914f49', 2);
        ellipse(-3.1, 6, 1.35, 2.3, ink, null);
        ellipse(3.1, 6, 1.35, 2.3, ink, null);
        path('M-5 2.5 Q-3 1 0 1.6', null, '#ffd6ce', 1.6);
      }
    },
    // Tuxedo cat. Keep the eyes off the dark cap.
    22: {
      fur: '#48383b', belly: '#fff9f3', kind: 'paw', nose: 'cat', eyes: [11, 4],
      draw(a) {
        const { path, ear, fur, ink } = a;
        pair(a, 19, -16, 7 * ear, () => {
          path('M-12 -2 Q-7 -15 5 -21 C11 -25 14 -6 11 10Z', fur);
          path('M-4 -6 Q0 -14 6 -16 Q9 -9 8 0Z', rose, null);
        });
        roundFace(a);
        path('M-29 11 C-21 2 -12 5 -7 -4 Q0 -13 7 -4 C12 5 21 2 29 11 Q22 24 0 23 Q-22 24 -29 11Z', a.belly, null);
        pair(a, 24, 8, 0, () => {
          path('M0 -1 L12 -3 M1 3 L11 5', null, ink, 1.5);
        });
      }
    },
    // Spaniel, long feathered ears and a white blaze.
    23: {
      fur: '#b77951', belly: milk, kind: 'paw', nose: 'cat',
      draw(a) {
        const { path, ear, fur, belly } = a;
        pair(a, 17, -13, -5 * ear, () => {
          path('M-6 -3 C5 -9 17 -3 20 9 C28 14 27 23 24 26 C29 35 23 41 17 39 C11 46 1 42 -1 36 L-8 20Z', '#975938');
          path('M11 35 Q16 32 14 27 M21 24 Q23 18 19 15', null, '#753d2f', 1.9);
        });
        path('M0 -26 C17 -26 25 -15 24 -3 C24 6 30 8 25 15 Q18 25 0 25 Q-18 25 -25 15 C-30 8 -24 6 -24 -3 C-25 -15 -17 -26 0 -26Z', fur);
        path('M-8 -23 Q0 -26 8 -23 Q2 -14 4 -5 Q8 6 25 9 Q25 23 0 23 Q-25 23 -25 9 Q-8 6 -4 -5 Q-2 -14 -8 -23Z', belly, null);
      }
    },
    // Sea turtle. Two clusters of scales distinguish it from the frog.
    24: {
      fur: '#add48b', belly: '#fff1b9', kind: 'paw', nose: 'smile', eyes: [13, 2],
      draw(a) {
        const { path, ellipse, fur, belly, ear } = a;
        path('M0 -27 C20 -27 33 -12 33 5 Q33 24 0 24 Q-33 24 -33 5 C-33 -12 -20 -27 0 -27Z', fur);
        path('M-29 12 Q-16 17 0 15 Q16 17 29 12 Q22 23 0 22 Q-22 23 -29 12Z', belly, null);
        pair(a, 17, -11, 5 * ear, () => {
          ellipse(0, 0, 3.4, 2.9, '#82b16d', null);
          ellipse(6, 4, 2.1, 2, '#82b16d', null);
          ellipse(-6, -5, 1.8, 1.6, '#82b16d', null);
        });
        path('M-8 -21 Q-1 -24 6 -22', null, '#d9edb8', 2.5);
      }
    },
    // Elephant calf. The tip of the trunk curls on the upbeat.
    25: {
      fur: '#cabee1', belly: '#eddbeb', kind: 'paw', nose: 'none', eyes: [12, 2],
      draw(a) {
        const { path, ellipse, group, fur, ear, ink } = a;
        pair(a, 21, -8, 9 * ear, () => {
          path('M-9 -6 C0 -19 20 -18 23 -1 C27 13 20 19 14 20 C13 29 -1 29 -6 13Z', fur);
          path('M-3 -2 C3 -13 17 -11 18 0 Q22 12 11 14 Q9 24 -2 15Z', '#f8bec8', null);
        });
        path('M0 -24 C21 -24 26 -13 25 2 C26 18 12 23 0 23 C-12 23 -26 18 -25 2 C-26 -13 -21 -24 0 -24Z', fur);
        group(0, 6, 8 * ear, () => {
          path('M-6 1 C-5 23 16 26 19 9 C20 3 13 2 12 8 Q7 15 6 1', fur);
          path('M-2 4 L3 4 M-1 8 L4 8', null, '#8b78a4', 1.6);
          ellipse(16, 7, 2.2, 1.4, '#8b78a4', null);
        });
        path('M-5 -23 Q-2 -32 1 -25 Q4 -30 7 -23', null, ink, 2);
      }
    },
    // Arctic fox. The ruff continues around the temples and chin.
    26: {
      fur: '#fffaf3', belly: '#ffffff', kind: 'paw', nose: 'cat',
      draw(a) {
        const { path, ear, fur, belly } = a;
        pair(a, 19, -16, 8 * ear, () => {
          path('M-11 -4 Q-4 -21 4 -25 Q13 -23 11 10Z', fur);
          path('M-5 -6 Q0 -16 4 -18 Q8 -14 7 -1Z', '#bdbacc', null);
        });
        path('M0 -23 Q17 -23 27 -10 L32 -6 L29 -3 L34 2 L30 4 L33 8 Q29 16 18 19 Q15 27 8 23 Q0 31 -8 23 Q-15 27 -18 19 Q-29 16 -33 8 L-30 4 L-34 2 L-29 -3 L-32 -6 L-27 -10 Q-17 -23 0 -23Z', fur);
        path('M-30 7 Q-21 5 -13 9 Q0 -3 13 9 Q21 5 30 7 Q24 19 0 23 Q-24 19 -30 7Z', belly, null);
        path('M-10 -18 Q0 -24 10 -18 Q2 -19 0 -13 Q-2 -19 -10 -18Z', '#e1dce8', null);
      }
    },
    // Lion with a full scalloped russet mane.
    27: {
      fur: '#ffce6a', belly: cream, kind: 'paw', nose: 'button',
      draw(a) {
        const { path, ellipse, fur, belly, ear } = a;
        path('M-13 -29 Q-5 -43 7 -32 Q20 -39 25 -26 Q40 -26 39 -12 Q49 -3 40 6 Q44 19 30 22 Q25 35 12 29 Q2 37 -9 30 Q-24 36 -29 23 Q-44 23 -40 8 Q-50 -2 -39 -12 Q-40 -28 -26 -26 Q-24 -36 -13 -29Z', '#bc642d');
        pair(a, 22, -14, ear * 9, () => {
          ellipse(0, -2, 11.2, 10.8, fur);
          ellipse(1, -2, 6.1, 5.8, '#ed9560', null);
        });
        path('M0 -19 Q17 -30 25 -14 Q28 -8 28 1 C35 17 14 24 0 24 C-14 24 -35 17 -28 1 Q-28 -8 -25 -14 Q-17 -30 0 -19Z', fur);
        ellipse(0, 12, 12.5, 9.5, belly, null);
        pair(a, 9, -9, 0, () => ellipse(0, 0, 3.4, 1.8, '#ffe8a9', null));
      }
    },
    // Red panda, dark paws, cream ears and the distinctive tear stripes.
    28: {
      fur: '#7b4837', belly: '#986048', kind: 'paw', nose: 'cat',
      draw(a) {
        const { path, ellipse, ear, fur } = a;
        pair(a, 20, -13, 7 * ear, () => {
          path('M-11 -3 Q-4 -20 8 -21 Q17 -20 12 2Z', milk);
          path('M-4 -5 Q0 -15 8 -15 Q12 -10 8 1Z', fur, null);
        });
        path('M-26 -11 Q-17 -24 0 -24 Q17 -24 26 -11 L34 -3 L31 -1 L35 4 L30 4 Q34 11 24 17 Q15 25 0 25 Q-15 25 -24 17 Q-34 11 -30 4 L-35 4 L-31 -1 L-34 -3Z', '#df7640');
        pair(a, 0, 0, 0, () => {
          path('M12 -6 C11 -10 6 -11 5 -7 Q5 -4 12 -6Z', milk, null);
          path('M14 0 Q26 -2 30 4 Q28 15 21 16 Q25 6 14 0Z', milk, null);
          path('M11 5 Q17 6 19 18 L13 21 L10 13Z', '#994733', null);
        });
        ellipse(0, 13, 13.5, 9.8, milk, null);
      }
    },
    // Honeybee's antennae swing from the roots, not from the tips.
    29: {
      fur: '#ffcb49', belly: '#814228', kind: 'bug', nose: 'smile',
      draw(a) {
        const { path, ellipse, ear, ink, fur } = a;
        pair(a, 9, -19, 12 * ear, () => {
          path('M0 0 Q1 -10 7 -14', null, ink, 3);
          ellipse(8, -15, 5.3, 5.4, '#eaa539');
          ellipse(7, -17, 1.8, 1.4, '#fff6ba', null);
        });
        path('M0 -23 C21 -23 31 -12 32 3 C34 21 16 24 0 24 C-16 24 -34 21 -32 3 C-31 -12 -21 -23 0 -23Z', fur);
        path('M-24 -8 Q-15 -23 6 -20 Q-11 -16 -24 -8Z', '#ffed99', null);
        ellipse(-20, -6, 2.5, 1.6, cream, null);
      }
    },
    // Frog's eyes sit on raised domes, well above the smile.
    30: {
      fur: '#acd86c', belly: '#fff3bf', kind: 'paw', nose: 'smile', eyes: [15, -8],
      draw(a) {
        const { path, ellipse, fur, belly } = a;
        path('M-5 -18 C-14 -32 -32 -25 -29 -8 C-43 8 -28 25 0 25 C28 25 43 8 29 -8 C32 -25 14 -32 5 -18 Q0 -20 -5 -18Z', fur);
        path('M-23 16 Q0 6 23 16 Q14 24 0 23 Q-14 24 -23 16Z', belly, null);
        pair(a, 15, -8, 0, () => {
          ellipse(0, 0, 9, 9.8, '#cde97d', null);
          ellipse(7, 10, 3.1, 2.3, '#86bd59', null);
          ellipse(12, 13, 1.6, 1.7, '#86bd59', null);
        });
      }
    },
    // Barn owl. Cream facial discs meet at the beak.
    31: {
      fur: '#996044', belly: cream, kind: 'bird', nose: 'beak', eyes: [12, 3],
      draw(a) {
        const { path, ear, fur, belly } = a;
        pair(a, 20, -15, ear * 8, () => {
          path('M-10 -3 Q-2 -12 9 -13 Q15 -11 7 4Z', fur);
        });
        path('M0 -24 C18 -24 32 -14 33 3 C34 20 16 25 0 25 C-16 25 -34 20 -33 3 C-32 -14 -18 -24 0 -24Z', fur);
        path('M0 -7 C-11 -24 -29 -11 -28 6 Q-27 20 0 23 Q27 20 28 6 C29 -11 11 -24 0 -7Z', belly, '#784a37', 1.8);
        pair(a, 7, -16, 0, () => path('M-3 -1 L0 2 L3 -2', null, '#c4865b', 2));
      }
    },
    // Alpaca's fringe, cheeks and chin are separate woolly scallops.
    32: {
      fur: '#fff1db', belly: '#fffaf3', kind: 'hoof', nose: 'cat', eyes: [10, 4],
      draw(a) {
        const { path, ellipse, ear, fur, belly } = a;
        pair(a, 16, -16, 10 * ear, () => {
          path('M-6 -2 Q-8 -21 3 -22 Q13 -21 9 1Z', fur);
          ellipse(2, -11, 4, 7, rose, null);
        });
        path('M-21 -14 Q-31 -11 -27 -3 Q-34 0 -29 9 Q-32 18 -21 19 Q-17 27 -7 24 Q0 29 8 24 Q19 27 22 18 Q31 17 28 10 Q35 3 28 -3 Q31 -12 21 -14 Q0 -26 -21 -14Z', fur);
        ellipse(0, 11, 11.7, 8, belly, null);
        path('M-25 -11 Q-30 -22 -18 -24 Q-12 -32 -4 -26 Q2 -33 9 -26 Q19 -30 22 -21 Q31 -16 25 -9 Q18 -5 14 -10 Q10 -4 3 -9 Q-4 -3 -10 -10 Q-19 -5 -25 -11Z', belly);
      }
    },
    33: {
      fur: '#ffbf72', belly: '#fff8ee', kind: 'paw', nose: 'cat',
      draw(a) {
        const { ellipse, path, ear, fur } = a;
        pair(a, 20, -18, 8 * ear, () => {
          ellipse(0, -2, 10.7, 11, fur);
          ellipse(0, -1, 7.1, 7, '#f5a89e', null);
        });
        path('M0 -24 Q20 -24 25 -9 C43 7 31 24 13 23 Q0 26 -13 23 C-31 24 -43 7 -25 -9 Q-20 -24 0 -24Z', fur);
        cheeks(a);
        pair(a, 15, 13, 0, () => path('M-5 5 Q-2 1 3 2', null, '#efccb4', 1.8));
      }
    },
    // Axolotl: three independent feathery gill branches per side.
    34: {
      fur: '#ffc1c2', belly: '#ffdfd1', kind: 'paw', nose: 'smile',
      draw(a) {
        const { path, ellipse, ear, fur, ink } = a;
        for (const angle of [-58, -12, 25]) {
          pair(a, 23, angle / 6, angle + ear * (angle < 0 ? 8 : 12), () => {
            path('M0 -3 L7 -5 Q6 -12 13 -7 Q18 -12 19 -5 Q26 -4 21 2 Q25 9 16 6 Q10 10 9 5 L0 5Z', '#ff808a', ink, 2.1);
            path('M4 1 Q10 2 16 -2', null, '#da5469', 1.6);
          });
        }
        path('M0 -22 C17 -22 29 -10 30 3 Q33 23 0 23 Q-33 23 -30 3 C-29 -10 -17 -22 0 -22Z', fur);
        ellipse(-10, -14, 3, 2, '#ffe7df', null);
        ellipse(-4, -16, 1.9, 1.4, '#ffe7df', null);
      }
    },
    // Giraffe with round-tipped ossicones and a broad pale muzzle.
    35: {
      fur: '#ffd269', belly: cream, kind: 'hoof', nose: 'smile', eyes: [12, 3],
      draw(a) {
        const { path, ellipse, ear, fur, belly } = a;
        pair(a, 20, -10, 10 * ear, () => {
          path('M-1 -4 Q10 -20 23 -8 Q25 4 5 6Z', fur);
          path('M3 -1 Q11 -11 19 -6 Q16 1 6 2Z', rose, null);
        });
        pair(a, 10, -19, 4 * ear, () => {
          path('M-4 1 L-2 -14 L5 -14 L4 1Z', '#da9031');
          ellipse(2, -15, 5.8, 6.2, '#b46a2f');
        });
        roundFace(a);
        ellipse(0, -15, 6, 4.8, '#d8912e', null);
        pair(a, 14, -9, 0, () => {
          ellipse(0, 0, 4.6, 4.1, '#df9333', null);
          ellipse(10, 6, 3.4, 4.7, '#df9333', null);
        });
        ellipse(0, 13, 17.5, 10, belly, null);
        pair(a, 4, 7, 0, () => ellipse(0, 0, 1.1, 1.5, '#b77440', null));
      }
    },
    36: {
      fur: '#ffae5e', belly: '#fff5df', kind: 'paw', nose: 'cat',
      draw(a) {
        const { path, ellipse, fur, ear } = a;
        pair(a, 21, -17, 10 * ear, () => {
          ellipse(1, -2, 11.7, 11.8, '#733b23');
          ellipse(1, -2, 8.3, 8.6, fur, null);
          ellipse(1, -1, 5.8, 5.8, '#ffdac3', null);
        });
        roundFace(a);
        cheeks(a);
        const stripe = '#6b3922';
        path('M-3 -24 L0 -6 L3 -24Z', stripe, null);
        path('M-10 -19 Q0 -23 10 -19 M-7 -13 Q0 -16 7 -13', null, stripe, 3.4);
        pair(a, 0, 0, 0, () => {
          path('M26 -11 L17 -5 Q23 -5 29 -5Z M30 -1 L20 2 L30 5Z M30 7 L23 12 L28 13Z', stripe, null);
        });
      }
    },
    // Little goat with swept horns and horizontal ears.
    37: {
      fur: '#fff4e4', belly: '#fffdf7', kind: 'hoof', nose: 'cat',
      draw(a) {
        const { path, ear, fur, belly } = a;
        pair(a, 11, -15, 0, () => {
          path('M-5 -3 C-4 -17 5 -25 13 -21 Q17 -20 13 -17 Q6 -11 6 -2Z', '#bf8656');
          path('M1 -15 L8 -11 M-1 -10 L6 -6', null, '#865130', 1.8);
        });
        pair(a, 18, -12, 9 * ear, () => {
          path('M-3 -2 Q4 -8 14 -3 L26 0 Q27 13 10 11 L-4 5Z', fur);
          path('M-1 1 L21 2 Q14 11 4 5Z', rose, null);
        });
        path('M0 -23 C17 -23 24 -12 26 3 C29 17 14 25 0 25 C-14 25 -29 17 -26 3 C-24 -12 -17 -23 0 -23Z', fur);
        path('M-10 -18 Q-10 -25 -2 -23 Q4 -29 8 -22 Q18 -19 10 -12 Q5 -8 3 -12 Q-3 -6 -6 -12 Q-12 -9 -10 -18Z', belly, '#bc906d', 2);
      }
    },
    38: {
      fur: '#b87f60', belly: '#ffe9ce', kind: 'paw', nose: 'cat',
      draw(a) {
        const { path, ellipse, ear, fur, ink, belly } = a;
        pair(a, 26, -6, 10 * ear, () => {
          ellipse(0, -1, 7.8, 8.3, fur);
          ellipse(1, -1, 4, 4.5, '#87503b', null);
        });
        path('M0 -24 C20 -24 32 -10 31 6 Q31 23 0 24 Q-31 23 -31 6 C-32 -10 -20 -24 0 -24Z', fur);
        path('M-29 11 Q-25 3 -13 6 Q0 -4 13 6 Q25 3 29 11 Q25 21 0 22 Q-25 21 -29 11Z', belly, null);
        pair(a, 19, 10, 0, () => {
          path('M0 0 Q7 -3 15 1 M1 4 L11 8', null, ink, 1.6);
          ellipse(-10, 0, 1, .9, '#aa7053', null);
          ellipse(-7, 2, .8, .8, '#aa7053', null);
        });
      }
    },
    // Whale calf. The blowhole spout stretches with each beat.
    39: {
      fur: '#8db6ee', belly: '#fff8e8', kind: 'fish', nose: 'smile', eyes: [13, 2],
      draw(a) {
        const { path, ellipse, group, ear, fur, belly } = a;
        group(0, -23, ear * 8, () => {
          path('M-2 2 Q-4 -5 -10 -5 C-17 -5 -16 -14 -10 -14 Q-4 -14 -2 -7 C-6 -19 6 -22 5 -13 L4 -7 Q10 -15 15 -10 Q20 -4 11 -4 Q5 -4 3 2Z', '#c4ebff', '#48739c', 2);
          ellipse(-10, -10, 2, 1.3, milk, null);
          ellipse(2, -15, 1.3, 1.3, milk, null);
        });
        path('M0 -24 C23 -24 32 -7 32 6 C32 22 10 25 -4 24 C-23 23 -33 16 -33 6 C-33 -10 -20 -24 0 -24Z', fur);
        path('M-30 10 Q-12 8 -3 10 Q14 20 26 16 Q22 22 -4 22 Q-25 21 -30 10Z', belly, null);
        path('M-17 12 L-13 19 M-9 12 L-5 21 M0 15 L3 21', null, '#e4d5be', 1.7);
        ellipse(11, -13, 4, 2.3, '#c5e0ff', null);
        ellipse(18, -10, 2, 1.6, '#c5e0ff', null);
      }
    },
    // Lop rabbit's long ear tips trail the head movement.
    40: {
      fur: '#c2b1ae', belly: '#fffaf4', kind: 'paw', nose: 'cat', eyes: [10, 4],
      draw(a) {
        const { path, ear, fur, belly } = a;
        pair(a, 17, -13, -7 * ear, () => {
          path('M-6 -4 Q7 -13 17 7 C23 19 29 38 20 42 Q8 48 4 31 L-4 12Z', fur);
          path('M4 -1 Q11 5 17 19 C22 31 21 39 15 37 Q11 36 9 24Z', '#f5b7b7', null);
        });
        path('M0 -24 C17 -24 25 -13 25 2 Q28 23 0 24 Q-28 23 -25 2 C-25 -13 -17 -24 0 -24Z', fur);
        path('M0 -18 C-5 -11 -2 -2 -11 4 C-21 6 -26 15 -14 20 Q0 25 14 20 C26 15 21 6 11 4 C2 -2 5 -11 0 -18Z', belly, null);
      }
    },
  });
})();
