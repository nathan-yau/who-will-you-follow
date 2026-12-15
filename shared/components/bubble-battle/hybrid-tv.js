/* Hybrid TV is a presenter. WebSocket frames own game state, points, sound
   and interactions. No speculative input enters a live game engine. */
(function () {
  'use strict';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const step = 1000 / 60, horizon = 100, ttl = 185;
  const pace = {crown:182, soccer:190, paint:164, tiles:189, giant:184, infection:149};
  const kinds = new Set(['move','a','b','upA','upB','c','item','find','push','dodge']);
  function skill(mode, p, key) {
    if (mode === 'tiles') return key === 'a' ? 'jump' : 'dash';
    if (mode === 'soccer' && key === 'a') return 'kick';
    if (mode === 'paint' && key === 'a') return 'cast';
    if (key === 'a') return 'dash';
    if (mode === 'giant' || mode === 'infection') return p.carrier ? 'cast' : 'guard';
    return 'dodge';
  }
  function arena(mode, p, events, age, tick, now) {
    if (p.popped || p.out || p.waiting || p.stun > tick / 1000) return;
    let vx = p.vx, vy = p.vy, span = age;
    for (const e of events) {
      const elapsed = Math.min(90, now - e.time + step);
      if (mode === 'classic') {
        if (e.k === 'push') p.dashUntil = tick + 450 - elapsed;
        if (e.k === 'dodge') { p.dodgeAt = tick - elapsed; p.evadeUntil = tick + 150 - elapsed; }
        if (e.k === 'find') p.findUntil = tick + 250;
        continue;
      }
      if (e.k === 'find') { p.located = tick / 1000 + .25; continue; }
      if (e.k === 'a' || e.k === 'b') {
        p.motion = skill(mode, p, e.k);
        p.motionStart = (tick - elapsed) / 1000;
      }
      if (e.k === 'move') {
        const speed = pace[mode] / Math.max(100, Math.hypot(e.x, e.y));
        const blend = 1 - Math.exp(-elapsed * .021);
        vx = p.vx + (e.x * speed - p.vx) * blend;
        vy = p.vy + (e.y * speed - p.vy) * blend;
        span = Math.max(age, elapsed);
        if (e.x) p.facing = Math.sign(e.x);
      }
    }
    // Bound any unconfirmed travel. Never advance field ownership, ball
    // contacts, tile collapses, elimination or pickup state in a preview.
    p.x = clamp(p.x + clamp(vx * span / 1000, -26, 26), 0, 1024);
    p.y = clamp(p.y + clamp(vy * span / 1000, -26, 26), mode === 'classic' ? 0 : 152, 576);
    p.vx = vx; p.vy = vy;
  }

  // Project a disposable runner through the same platforms and contact
  // rules as the phone. Never forecast a successful grab, throw or pickup.
  function runner(p, state, scene, bodies, age, now) {
    const A = window.GNAdventure;
    if (!A || scene.phase === 'show' || p.flags & (4|8|2048|A.LOWER)) return;
    if (p.pose !== 'leap') p.anim += age;
    const pending = state.events;
    if (!pending.length && !p.vx && !p.vy && p.ground >= 0) return;
    if (p.flags & A.THROWN || ['hit','escape','rescue','tumble'].includes(p.pose)) {
      p.x += p.vx * age / 1000; p.y += p.vy * age / 1000; return;
    }
    const lead = pending.length ? Math.max(age, now - pending[0].time + step) : age;
    const n = Math.min(6, Math.ceil(lead / step));
    const clock = scene.t - age / 1000, start = scene.time - age / 1000;
    const a = {id:p.id, x:p.x, y:p.y, vx:p.vx, vy:p.vy, flags:p.flags,
      facing:p.facing, power:p.power, charge:p.charge};
    // The public frame carries velocity, not a controller's private input.
    A.restore(a, [p.ground, clamp(p.vx / 2.15,-100,100), 0, 0], clock);
    a.takeoff = -10;
    let j = 0, gesture;
    for (let i = 0; i < n; i++) {
      const at = clock + i / 60;
      while (j < pending.length && pending[j].time <= now - (n - i - 1) * step + .01) {
        const e = pending[j++];
        if (e.k === 'find') { p.flags |= 16; continue; }
        const norm = Math.max(100, Math.hypot(e.x, e.y));
        a.dx = e.x / norm; a.dy = e.y / norm;
        if (e.k === 'a' || e.k === 'upA') A.jump(a, e.k, at, e);
        if (e.k === 'c' || e.k === 'b' || e.k === 'upB') gesture = e;
      }
      A.advance(a, scene.map, scene.off, at + 1/60, start + (i+1)/60, scene.boss, bodies, (i+1)/60);
    }
    if (!Number.isFinite(a.x + a.y)) return;
    p.x = a.x; p.y = a.y; p.facing = a.facing;
    if (p.flags & 2 || p.pose === 'toss') return;
    if (gesture) {
      p.pose = gesture.k === 'c' ? 'duck' : gesture.k === 'upB' ? 'push' : 'charge';
      p.anim = now - gesture.time;
    } else if (a.ground < 0 && !a.onHead && (pending.length || p.pose === 'leap')) {
      p.pose = 'leap'; p.anim = A.jumpFrame(a.vy);
    } else if (pending.length && Math.abs(a.vx)>24 && a.ground>=0) {
      p.pose = Math.abs(a.vx)>122 ? 'jog' : 'walk';
    }
  }

  window.GNHybridTV = function ({engine, mode, onFrame}) {
    const states = new Map(), drawn = new Map();
    let current, course, received, raf = 0, lastDraw = -Infinity, lastFrame = -Infinity, revision = 0, stopped = false;
    let samples = [], sounds = [];
    function schedule() {
      if (!raf && !stopped) raf = requestAnimationFrame(draw);
    }
    function remember(s, key, time) {
      if (s.seen.has(key)) return false;
      if (s.seen.size >= 96) s.seen.delete(s.seen.keys().next().value);
      s.seen.set(key, time);
      return true;
    }
    function input(id, event, via, sample) {
      const s = states.get(id), now = performance.now();
      if (stopped || !current || !s || now - received > ttl || !event ||
          typeof event.hint !== 'string' || !/^[a-z0-9]{1,22}$/i.test(event.hint) ||
          !kinds.has(event.k)) return false;
      const x = event.x ?? 0, y = event.y ?? 0;
      if (![x,y].every(v=>Number.isInteger(v) && Math.abs(v)<=100) ||
          !remember(s,event.hint,now)) return false;
      if (s.events.length >= 8) s.events.shift();
      s.events.push({k:event.k, x, y, hint:event.hint, time:now});
      if (sample && samples.length < 128) samples.push(sample);
      schedule();
      return true;
    }
    function frame(data) {
      if (stopped || !data || data.mode !== mode || !Number.isFinite(data.t) ||
          !Array.isArray(data.actors)) return;
      const key = mode === 'adventure' ?
        [data.field.seed,data.field.zone,data.field.world,data.field.phase,data.field.boss?.id].join('/') : mode;
      if (key !== course || (current && data.t < current.t)) {
        course = key; states.clear(); samples = []; sounds = [];
      }
      received = performance.now(); revision++;
      for (const row of data.actors) {
        if (!states.has(row[0])) states.set(row[0],{events:[],seen:new Map()});
        const s = states.get(row[0]);
        s.live = revision;
        for (const [hint,t] of s.seen) {
          if (received-t < 1800) break;
          s.seen.delete(hint);
        }
      }
      for (const [id,s] of states) if (s.live !== revision) states.delete(id);
      for (const [id,ids] of data.hints || []) {
        const s = states.get(id);
        if (!s) continue;
        for (const hint of ids) remember(s,hint,received);
        if (s.events.length) s.events = s.events.filter(e=>!ids.includes(e.hint));
      }
      if (data.sounds) sounds.push(...data.sounds);
      current = data;
      schedule();
    }
    function draw(stamp) {
      raf = 0;
      if (stopped || !current || document.hidden) return;
      const now = performance.now(), gap = now - received;
      // A busy callback can start late. Throttle using display timestamps
      // so that a late paint doesn't force us to skip the next refresh.
      const frameTime = Number.isFinite(stamp) ? stamp : now;
      if (frameTime - lastFrame < 13) { schedule(); return; }
      lastFrame = frameTime;
      const age = clamp(gap,0,horizon), tick = current.t + age;
      // Rebuild from the last confirmed frame, never a prediction. Render
      // each sound once even when several paints use the same snapshot.
      const output = {...current,t:tick,sounds:sounds.length ? sounds : undefined};
      sounds = [];
      const painted = engine.remoteFrame(output, (actors,scene) => {
        drawn.clear();
        const bodies = scene && actors.map(p=>({id:p.id,flags:p.flags,tx:p.x,ty:p.y,vx:p.vx,vy:p.vy}));
        for (const p of actors) {
          const s = states.get(p.id);
          if (!s) continue;
          while (s.events.length && now-s.events[0].time>ttl) s.events.shift();
          const flags = scene ? p.flags & (4|8|2048|window.GNAdventure.LOWER|window.GNAdventure.THROWN) : p.popped || p.out;
          if (!p.resting && gap < ttl) {
            if (scene) runner(p,s,scene,bodies,age,now);
            else arena(mode,p,s.events,age,tick,now);
          }
          // Correct modest differences over a few paints, but snap warps,
          // drops, respawns, and all changes of carrier immediately.
          if (s.rev !== revision) {
            const smooth = s.flags===flags && !flags && !p.resting && now-lastDraw<90 &&
              Math.hypot(s.x-p.x, s.y-p.y)<42;
            s.ox = smooth ? (s.x-p.x)*.55 : 0; s.oy = smooth ? (s.y-p.y)*.55 : 0;
            s.rev = revision;
          }
          if (gap < ttl) { p.x+=s.ox; p.y+=s.oy; }
          s.ox*=.38; s.oy*=.38; s.x=p.x; s.y=p.y; s.flags=flags;
          drawn.set(p.id,p);
        }
        if (scene) for (const [base,passenger] of current.pairs || []) {
          const b=drawn.get(base), r=drawn.get(passenger);
          if (b && r && b.flags&2 && r.flags&4) {
            const original = bodies.find(q=>q.id===base);
            r.x += b.x-original.tx; r.y += b.y-original.ty; r.facing=b.facing;
          }
        }
      });
      lastDraw = now;
      if (painted && onFrame) {
        if (!samples.length) onFrame();
        else samples.forEach(sample=>onFrame(sample));
      }
      samples = [];
      // Drop previews and repaint the last authoritative state on a gap.
      if (gap < ttl) schedule();
    }
    function stop() {
      stopped = true;
      if (raf) cancelAnimationFrame(raf);
      current=null; states.clear(); drawn.clear(); samples=[]; sounds=[];
    }
    return {input,frame,stop};
  };
})();
