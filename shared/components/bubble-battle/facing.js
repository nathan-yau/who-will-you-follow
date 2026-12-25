/* Sign for drawing an ORIGINAL character illustration facing right.
   Generated atlases already use this orientation, including their effects. */
(function () {
  'use strict';
  const originals = {
    meadow: [5,7,9,14,15,18,19,20,28,34,35,38,39,45,48,50,51,52,53,54,55,57,59,60],
    seaside: [39],
    pixel: [1,5,7,9,14,15,16,17,18,19,20,21,22,25,26,27,28,34,35,36,38,39,41,43,45,46,47,48,50,51,52,53,54,56,57,59,60]
  };
  originals.christmas = originals.meadow; // same animals with a fitted hat
  // The original artist supplied separate drawings for meadow 01–20.
  // Their running poses all face right. Other alternates need their own signs.
  const variants = ['stale1','stale2','running1','running2','hit1','hit2'];
  const alternate = [null,[15,18,20],[],[],[7,9,14,15,18,19,20],[5,7,9,14,15,18,19,20]];
  window.GNSpriteFacing = function (style,id,variant) {
    const n=+id;
    if (!Object.prototype.hasOwnProperty.call(originals,style)) return 1;
    const index=typeof variant==='string'?variants.indexOf(variant):variant;
    const ids=style==='meadow'&&n<=20&&index>0&&index<variants.length ?
      alternate[index] : originals[style];
    return ids.includes(n)?-1:1;
  };
})();
