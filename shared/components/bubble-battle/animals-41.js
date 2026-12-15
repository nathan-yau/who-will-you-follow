// Character drawings for the offline sprite compiler. All paths are in
// head-local coordinates, so ears and crests can react to the action.
(function () {
  'use strict';
  const white = '#fff7e9';
  const both = fn => { fn(-1); fn(1); };
  function pair(a, fn) {
    both(s => a.group(0,0,0, () => { a.c.scale(s,1); fn(s); }));
  }
  function points(a, inner, size = 1) {
    const { group, c, path, ear, fur } = a;
    pair(a, s => group(19,-13,ear*9*s, () => {
      c.scale(1,size);
      path('M-13 -4 Q-9 -23 4 -26 Q10 -26 9 2 Z',fur);
      path('M-7 -5 Q-1 -19 4 -19 L5 -3Z',inner,null);
    }));
  }
  function teddy(a, r = 10) {
    both(s => a.group(21*s,-16-a.ear*2,0,()=>{
      a.ellipse(0,0,r,r,a.fur);
      a.ellipse(0,0,r*.57,r*.57,'#f39a87',null);
    }));
  }
  function cheeks({path,fur}) {
    path('M-30 0 C-28 -35 28 -35 30 0 L34 6 L30 7 L31 11 Q25 18 15 20 Q0 26 -15 20 Q-25 18 -31 11 L-30 7 L-34 6Z',fur);
  }
  function round(a) { a.ellipse(0,0,30,24,a.fur); }
  function bib(a, fill = white) {
    a.path('M-29 4 Q-22 15 -9 6 Q0 -5 9 6 Q22 15 29 4 Q26 21 0 22 Q-26 21 -29 4', fill,null);
  }
  function muzzle(a, fill = white) { a.ellipse(0,11,13,8,fill,null); }
  window.GNAnimalHeads = window.GNAnimalHeads || {};
  Object.assign(window.GNAnimalHeads, {
    41: {fur:'#b8a5a0',belly:white,nose:'cat',draw(a) {
      points(a,'#ffb4b4'); cheeks(a);
      a.path('M-29 1 Q-20 3 -10 -6 Q-5 -10 0 -15 Q7 -7 10 -6 Q20 3 29 1 L26 6 L31 6 L26 11 Q17 20 0 21 Q-17 20 -26 11 L-31 6 L-26 6Z',white,null);
      a.path('M-5 -22 l5 7 5 -7','#89777a',null);
    }},
    42: {fur:'#ffde60',belly:'#fff5b5',kind:'bird',nose:'beak',draw(a) {
      a.group(0,-18,a.ear*16,()=>a.path('M-6 0 Q-20 -20 -10 -19 Q-6 -20 -2 -10 Q0 -25 5 -22 Q9 -20 6 -10 Q16 -14 13 -7 L5 2',a.fur));
      round(a);
      both(s=>a.ellipse(18*s,8,6.5,6.5,'#ff9f45',null));
    }},
    43: {fur:'#c7834e',belly:'#fce2ba',nose:'cat',draw(a){
      teddy(a); round(a);
      pair(a,()=>{a.path('M5 -21 Q16 -24 24 -10 Q16 -13 12 -5Z','#724230',null);
        a.path('M6 -17 Q13 -23 21 -12 Q13 -15 10 -7Z','#ffe3b0',null);});
      a.path('M-5 -22 Q-4 -12 0 -6 Q4 -12 5 -22','#713d28',null);
      bib(a,'#fff2cf');
    }},
    44: {fur:'#ff969e',belly:'#ffc7b3',kind:'octo',nose:'smile',draw(a){
      a.ellipse(0,-1,31,27,a.fur);
      a.ellipse(-11,-18,6,3,'#ffe0d5',null);a.ellipse(-20,-12,2,2,'#ffe0d5',null);
      if(a.style==='seaside')a.group(20,-19,a.ear*14,()=>a.path('M0 -10 L3 -3 L11 -3 L5 2 L7 10 L0 6 L-7 10 L-5 2 L-11 -3 L-3 -3Z','#ffca52','#aa5828',1.6));
    }},
    45: {fur:'#fff9f4',belly:'#ffe7d7',kind:'hoof',nose:'none',eyes:[12,0],draw(a) {
      pair(a,()=>a.group(20,-13,a.ear*12,()=>{
        a.path('M-9 -3 Q-6 -19 0 -18 L5 -2','#ffda9b');
        a.path('M2 2 Q31 -6 20 9 Q14 16 2 11Z',a.fur);a.ellipse(12,6,6,4,'#ffa4a8',null);
      }));
      round(a);
      a.path('M-27 -7 Q-21 -21 -7 -22 Q-3 -16 -7 -13 Q-10 -6 -16 -7Z M5 -22 Q26 -18 28 -3 Q20 -2 17 -10 Q4 -10 5 -22','#584346',null);
      a.ellipse(0,12,14,9,'#ffb1b2',null);
      both(s=>a.ellipse(s*6,11,1.8,2.5,'#6b3434',null));
    }},
    46: {fur:'#d9b5e8',belly:'#fff4f5',nose:'cat',draw(a) {
      points(a,'#ffb6b7'); round(a); muzzle(a);
      both(s=>{a.path('M'+s*24+' 7 l'+s*12+' -2 m'+s*-12+' 7 l'+s*10+' 3',null,a.ink,1.9);
        a.ellipse(s*7,-16,2.1,5,'#ad80c7',null);});
      a.ellipse(0,-15,2.6,7,'#ad80c7',null);
    }},
    47: {fur:'#ffad63',belly:white,nose:'button',draw(a) {
      points(a,'#ffcfad',1.2);cheeks(a);bib(a);
      a.path('M-4 -22 L-6 6 L6 6 L4 -22 Q0 -20 -4 -22',white,null);
    }},
    48: {fur:'#ff9da2',belly:'#ffd7c6',kind:'bird',nose:'beak',draw(a){
      round(a);
      a.path('M-22 6 Q-22 18 0 21 Q22 18 22 6 Q4 -1 0 2 Q-4 -1 -22 6','#ffd6ce',null);
      a.group(-4,-22,a.ear*10,()=>a.path('M-5 0 Q-10 -10 1 -7 Q14 -12 9 0',a.fur));
    }},
    49: {fur:'#fffdfa',belly:'#f4ece9',kind:'bird',nose:'beak',draw(a) {
      round(a);
      both(s=>{a.ellipse(12*s,4,14,13,'#f1e4de',null);a.ellipse(12*s,5,13,11,'#fffdfb',null);});
      for(let n=-2;n<=2;n++)a.group(n*8,-16+Math.abs(n)*2,0,()=>a.path('M-3 -2 L0 1 L3 -2',null,'#b6a7a0',2));
    }},
    50: {fur:'#b7d785',belly:'#ffe3a8',nose:'smile',draw(a){
      round(a);bib(a,'#e3f0b6');
      a.path('M-28 -6 C-27 -36 24 -38 28 -6 Q14 -14 0 -10 Q-14 -14 -28 -6','#c28450');
      a.path('M-12 -13 L-9 -21 L9 -21 L12 -13 M-9 -21 L-14 -26 M9 -21 L14 -26',null,'#915036',2);
    }},
    51: {fur:'#8b5439',belly:'#e2a570',nose:'button',draw(a) {
      round(a);
      pair(a,s=>a.group(24,-15,a.ear*15*s,()=>a.path('M-4 0 Q12 -11 17 9 Q27 37 12 37 Q3 39 3 18 L-4 8','#653c30')));
      muzzle(a,'#f4bb7b');
      both(s=>a.ellipse(11*s,-7,4,2.5,'#f7ba71',null));
    }},
    52: {fur:'#92c575',belly:'#ffefc1',nose:'smile',eyes:[13,-6],draw(a){
      a.path('M-27 0 Q-33 -15 -23 -17 Q-18 -32 -6 -24 L0 -22 Q17 -35 22 -19 Q33 -15 27 0 C42 32 -42 32 -27 0Z',a.fur);
      a.ellipse(0,7,26,12,'#b6db88',null);
      both(s=>{a.ellipse(s*5,-2,1.1,1.6,'#598044',null);a.path('M'+s*12+' 7 l5 0 -3 5Z',white,a.ink,1.2);});
    }},
    53: {fur:'#ffd998',belly:'#fff1c7',kind:'hoof',nose:'smile',draw(a){
      points(a,'#f5b090',.76);round(a);muzzle(a);
      a.group(-2,-19,7*a.ear,()=>a.path('M-16 9 C-25 -9 -9 -17 0 -12 C12 -18 23 -2 14 9 Q13 4 8 2 Q9 12 -2 15 Q-2 8 -7 5 Q-8 10 -16 9','#9c5936'));
      both(s=>a.ellipse(4*s,8,1.15,1.4,'#8f6148',null));
    }},
    54: {fur:'#59444a',belly:white,nose:'cat',draw(a){
      teddy(a,8); round(a);
      a.path('M-10 -21 Q-8 -15 -4 -9 L0 4 L4 -9 Q8 -15 10 -21 Q0 -25 -10 -21',white,null);
      muzzle(a,'#e8cbbf');
    }},
    55: {fur:'#c78a61',belly:'#f9cf97',nose:'button',draw(a){
      teddy(a,9);round(a);muzzle(a,'#efbc7c');
      a.path('M-6 -23 L-9 -29 Q-3 -30 0 -26 L5 -29 L5 -23',a.fur,a.ink,2);
    }},
    56: {fur:'#739aeb',belly:white,kind:'bird',nose:'beak',draw(a){
      round(a);bib(a);
      a.group(0,-21,a.ear*9,()=>a.path('M-20 5 Q-28 2 -33 -14 Q-19 -13 -12 -10 L-15 -16 Q10 -15 21 6 Q9 1 -2 9 Q-10 2 -20 5',a.fur));
      both(s=>a.ellipse(s*20,0,5,3,'#d8efff',null));
    }},
    57: {fur:'#e0a16d',belly:'#ecc192',nose:'button',draw(a){
      teddy(a,7);round(a);a.ellipse(0,10,15,10,'#b7754d',null);
      a.group(1,-27,a.ear*11,()=>{a.ellipse(0,0,10,8,'#ffac29');a.path('M0 -7 Q4 -17 12 -12 Q12 -6 0 -7','#90c15e',a.ink,1.8);});
    }},
    58: {fur:'#ffe6a9',belly:'#ffcc83',kind:'bug',nose:'smile',eyes:[8,1],draw(a){
      both(s=>a.group(s*5,-12,s*(15+a.ear*7),()=>{a.path('M0 0 q0 -10 5 -14',null,a.ink,2.4);a.ellipse(5,-14,3,3,'#ff9c92');}));
      a.ellipse(0,0,20,18,a.fur);
    }},
    59: {fur:'#c8a9b7',belly:'#f4ccca',nose:'none',eyes:[13,-7],draw(a){
      teddy(a,7);round(a);a.ellipse(0,11,27,12,'#ffdbce',a.ink,2);
      both(s=>{a.ellipse(9*s,5,1.65,2.3,'#80484b',null);a.ellipse(10*s,22,3.4,4,'#fff8da',a.ink,1.6);});
    }},
    60: {fur:'#cea2ec',belly:'#ffe7a8',nose:'cat',draw(a){
      pair(a,()=>a.group(18,-16,13*a.ear,()=>{
        a.path('M-7 0 Q-4 -24 8 -27 Q6 -8 10 2Z','#ffd892');
        a.path('M0 3 L23 -1 Q22 12 7 14Z',a.fur);
        a.path('M6 7 L17 4 L11 11','#f89cb5',null);
      }));
      round(a);muzzle(a,'#e7c8fc');
      a.path('M-6 -22 L0 -31 L6 -22 L0 -16Z','#ffda7b',a.ink,1.9);
    }}
  });
})();
