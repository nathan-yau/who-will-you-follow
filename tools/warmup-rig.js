/* Offline character rig for build-warmup-sprites. The texture is the actual
   selection artwork, including costume, hands, feet and any held object.
   Model coordinates correspond to the image contained in a 120-unit square. */
(function () {
  'use strict';
  const rad = Math.PI / 180, n = 40, step = 120 / n, sample = 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function smooth(t) { t = clamp(t,0,1); return t*t*(3-2*t); }

  // Construct the head, shoulder, ankle and secondary bone weights once.
  // Foreground features sit on an ellipsoid, with the muzzle slightly proud.
  function model(image, anchors, style, id, alt) {
    const side = 120 * sample;
    const bitmap = document.createElement('canvas');
    bitmap.width = bitmap.height = side;
    const ctx = bitmap.getContext('2d', { willReadFrequently: true });
    const s = side / Math.max(image.naturalWidth, image.naturalHeight);
    const w = image.naturalWidth*s, h = image.naturalHeight*s;
    ctx.imageSmoothingEnabled = style !== 'pixel';
    ctx.drawImage(image, (side-w)/2, (side-h)/2, w, h);
    const rgba = ctx.getImageData(0,0,side,side).data;
    let left = side, top = side, right = 0, bottom = 0;
    for (let i = 3; i < rgba.length; i += 4) {
      if (rgba[i] < 80) continue;
      const x = (i>>2)%side, y = Math.floor((i>>2)/side);
      left=Math.min(left,x); top=Math.min(top,y); right=Math.max(right,x); bottom=Math.max(bottom,y);
    }
    if (!bottom) throw Error('Empty source '+style+'/'+id);
    const [lx,ly,rx,ry,mx,my,chin,ax,ay,bx,by,ex,ey] = anchors;
    const midX = (left+right)/(2*sample), midY = (top+bottom)/(2*sample);
    const eyeX = rx ? (lx+rx)/2 : lx, eyeY = rx ? (ly+ry)/2 : ly;
    const radius = clamp((rx-lx)*1.42,23,40);
    const skullX = eyeX - clamp(mx-eyeX,-5,5);
    const ankleX = ax && bx ? (ax+bx)/2 : midX;
    const floor = bottom/sample;
    // Resolve once per actual source drawing, before adding effects. A left
    // tail alone says nothing about the amount of head rotation available.
    const direction = window.GNSpriteFacing(style,id,alt);
    const profile = style==='seaside'||[5,14,15,19,39,48,50,51,52,53,54,56,57,59,60].includes(id);
    const nodes = [];
    for (let j = 0; j <= n; ++j) for (let i = 0; i <= n; ++i) {
      const x = i*step, y = j*step;
      const influence = (a,b,r) => a ? smooth(1-Math.hypot(x-a,y-b)/r) : 0;
      const jaw = smooth((chin+8-y)/17);
      const face = Math.max(0,1-((x-skullX)/(radius*1.12))**2-((y-eyeY)/radius)**2);
      const z = radius * .89 * face ** 1.35 + influence(mx,my,15)*2;
      const front = influence(ex,ey,32);
      const feet = smooth((y-Math.max(chin-3,floor-26))/19);
      const span = clamp((bx-ax)*.52,7,20);
      const la = ax ? smooth((y-ay+21)/21) * smooth((span+10-Math.abs(x-ax))/16) : 0;
      const lb = bx ? smooth((y-by+21)/21) * smooth((span+10-Math.abs(x-bx))/16) : 0;
      const arm = smooth((y-chin+10)/17) * smooth((floor-y)/17);
      nodes.push({x,y,z,jaw,feet,la,lb,arm,front});
    }
    return {bitmap,ctx,rgba,nodes,anchors,style,alt,id,midX,midY,floor,ankleX,direction,profile,eyeX,eyeY,
      scale:Math.min(94*sample/(bottom-top+1),97*sample/(right-left+1))};
  }

  // Project the rig in a right-facing coordinate system. Roll is shared by
  // the spine and neck. Yaw and pitch displace the face according to depth.
  function project(m,p, vertex) {
    let {x,y,z,jaw,feet,la,lb,arm,front} = vertex;
    const direction = m.direction;
    // Front views settle into a gentle three-quarter angle. Preserve nods,
    // recoil and anticipations without ever swinging the nose to the left.
    const turn = Math.max(6,14+p.yaw*.54) * (m.profile || m.alt ? .35 : 1) * rad;
    const tilt = p.pitch * rad;
    const size = m.scale;
    let u = (x-m.midX)*direction;
    let v = y-m.midY;
    const rel = (x-m.eyeX)*direction;
    // Rotate the head around its own axis, foreshorten the far cheek.
    u += (rel*(Math.cos(turn)-1) + z*Math.sin(turn))*jaw;
    v += (z * Math.cos(turn)-rel*Math.sin(turn)) * Math.sin(tilt)*jaw;
    const stride = direction===1 ? lb-la : la-lb;
    const lead = direction===1 ? lb : la;
    const trail = direction===1 ? la : lb;
    const swing = Math.sin(p.step*rad);
    const finite = m.alt ? .18 : 1;
    u += finite*(stride*swing*(swing<0?5:9) + lead*p.kick*.56 - trail*p.tuck*.28);
    v -= finite*(Math.max(0,swing)*trail*5 + Math.max(0,-swing)*lead*5 +
      lead*p.knee*.59 + (la+lb)*p.tuck*.67);
    // The shoulder line counters the stride. Hands holding a prop move
    // together. Wingtips, ears, and tails lag the torso on take-off.
    u -= arm*swing*4.8*finite;
    v -= arm*p.reach*smooth((Math.abs(x-m.ankleX)-3)/14)*finite;
    u += front * p.flick * .45 * (y < m.eyeY ? 1 : -.4) * finite;
    v += front * p.flick * (y < m.eyeY ? .35 : 1) * finite;
    const bend = rad*(p.lean * (.94+.06*jaw) + p.nod*jaw);
    const height = p.height;
    u *= size * (1+(1-height)*.56);
    v *= size * height;
    const sx = u*Math.cos(bend)-v*Math.sin(bend);
    const sy = u*Math.sin(bend)+v*Math.cos(bend);
    return {
      x:sx+p.x,
      y:sy-p.up+(m.floor-m.midY)*size*(1-height) - feet*clamp(p.lean,-11,11)*.003*u,
      z:z*Math.cos(turn)-rel*Math.sin(turn)+lead*p.kick
    };
  }

  // Texture the posed surface using barycentric coordinates. Supersample
  // at build time only. TV and phones have a single drawImage per actor.
  function raster(m, p, image, dim, buffer) {
    const vertices = m.nodes.map(v=>project(m,p,v));
    // Pad the silhouette even when a long ear swings past the neutral bounds.
    let x0=0, y0=0, x1=0, y1=0;
    for(let i=0;i<vertices.length;i++) {
      const v=m.nodes[i], side=120*sample;
      // The last vertex is on the outside edge of the texture.
      const k=(Math.min(side-1,v.y*sample)*side+Math.min(side-1,v.x*sample))*4;
      if(m.rgba[k+3]<45)continue;
      const pt=vertices[i];
      x0=Math.min(x0,pt.x);x1=Math.max(x1,pt.x);
      y0=Math.min(y0,pt.y);y1=Math.max(y1,pt.y);
    }
    const margin=61, fit=Math.min(1,2*margin/(x1-x0),2*margin/(y1-y0));
    const dx=clamp(0,-margin-x0*fit,margin-x1*fit), dy=clamp(0,-margin-y0*fit,margin-y1*fit);
    const target = image.data, factor = dim/144;
    for(const pt of vertices) {
      pt.x = (pt.x*fit+dx+72)*factor-.5;
      pt.y = (pt.y*fit+dy+72)*factor-.5;
    }
    const source = expression(m,p.mood);
    buffer.fill(-Infinity);
    target.fill(0);
    function triangle(a,b,d,iu,iv,sign) {
      const dx=b.x-a.x, dy=b.y-a.y, ex=d.x-a.x, ey=d.y-a.y;
      const det=dx*ey-dy*ex;
      if(Math.abs(det)<.00001)return;
      const l=Math.max(0,Math.ceil(Math.min(a.x,b.x,d.x))),r=Math.min(dim-1,Math.floor(Math.max(a.x,b.x,d.x)));
      const t=Math.max(0,Math.ceil(Math.min(a.y,b.y,d.y))),bottom=Math.min(dim-1,Math.floor(Math.max(a.y,b.y,d.y)));
      for(let y=t;y<=bottom;y++)for(let x=l;x<=r;x++) {
        const u=((x-a.x)*ey-(y-a.y)*ex)/det, v=((y-a.y)*dx-(x-a.x)*dy)/det;
        if(u<-.00001 || v<-.00001 || u+v>1.00001)continue;
        const off=y*dim+x, depth=a.z+u*(b.z-a.z)+v*(d.z-a.z);
        if(buffer[off]>depth)continue;
        const tx=Math.min(239,Math.floor((iu+sign*u)*step*sample));
        const ty=Math.min(239,Math.floor((iv+sign*v)*step*sample));
        const at = (ty*240+tx)*4, out=off*4;
        if(!source[at+3])continue;
        buffer[off]=depth;
        target[out]=source[at];target[out+1]=source[at+1];target[out+2]=source[at+2];target[out+3]=source[at+3];
      }
    }
    for(let j=0;j<n;j++)for(let i=0;i<n;i++) {
      const k=j*(n+1)+i;
      triangle(vertices[k],vertices[k+1],vertices[k+n+1],i,j,1);
      triangle(vertices[k+n+2],vertices[k+n+1],vertices[k+1],i+1,j+1,-1);
    }
  }

  // Blink lids use the surrounding fur colour. Preserve each character's
  // natural pupil size and spacing, including birds with only one visible eye.
  function expression(m,mood) {
    if(m.alt || !mood || mood==='soft') return m.rgba;
    const [lx,ly,rx,ry,mx,my] = m.anchors;
    const c=m.ctx, ink=m.style==='seaside'?'#69422f':m.style==='pixel'?'#361e1b':'#351810';
    const pixel=m.style==='pixel', water=m.style==='seaside';
    const wide=clamp(rx ? (rx-lx)*.15 : 3.6,3.2,5);
    c.putImageData(new ImageData(m.rgba,240,240),0,0);
    c.save(); c.scale(sample,sample);
    c.lineCap='round'; c.lineJoin='round'; c.strokeStyle=ink;
    c.lineWidth=pixel?3.2:water?2.1:2.7;
    function eye(x,y,sign) {
      if (!x) return;
      c.save();
      c.translate(x,y);c.scale(sign,1);
      const r=wide;
      if(mood==='focus'||mood==='wow'||mood==='wink'&&sign<0) {
        if(mood==='focus'){
          c.beginPath();c.moveTo(-r,-r-2);c.lineTo(r,-r+.5);c.stroke();
        } else {
          c.fillStyle=ink;
          c.beginPath();c.ellipse(0,0,r*1.11,r*1.3,0,0,Math.PI*2);c.fill();
          c.fillStyle='#fffdf3';c.beginPath();c.arc(-1,-1.7,r*.45,0,7);c.fill();
        }
      } else {
        // Close the pupil under a curved lid. Sample the local colour above
        // and below the eye so white masks and dark patches keep their tint.
        const radius = Math.max(r+1.45,water?4.8:5);
        const ix=Math.round(x*sample),iy=Math.round(y*sample);
        const color = [0,0,0], samples=[];
        for(let a=0;a<12;a++) {
          const xx=ix+Math.round((radius+1)*sample*Math.cos(a*Math.PI/6));
          const yy=iy+Math.round((radius+1)*sample*Math.sin(a*Math.PI/6));
          const at=(yy*240+xx)*4;
          if(m.rgba[at+3]>164) samples.push(at);
        }
        for(let i=0;i<3;i++){
          const values=samples.map(at=>m.rgba[at+i]).sort((a,b)=>a-b);
          color[i]=values[Math.floor(values.length*.56)]||0;
        }
        c.fillStyle='rgb('+color.join(',')+')';
        c.beginPath();c.ellipse(0,0,radius+1,radius,0,0,7);c.fill();
        if(color[0]<115)c.strokeStyle='#fff1d4';
        c.beginPath();
        if(mood==='ouch'||mood==='squeeze'){
          c.moveTo(-r,-r*.78);c.lineTo(r*.66,0);c.lineTo(-r,r*.78);
        }else if(mood==='dizzy'){
          c.moveTo(-r,-r);c.lineTo(r,r);c.moveTo(r,-r);c.lineTo(-r,r);
        }else{
          c.moveTo(-r,1);c.quadraticCurveTo(0,mood==='blink'?3.8:-5.3,r,1);
        }
        c.stroke();
      }
      c.restore();
    }
    eye(lx,ly,1);eye(rx,ry,-1);
    // Leave beaks, snouts, trunks and the original watercolour smiles intact.
    if(!water && ![4,10,12,19,21,25,31,42,45,48,49,52,53,56,57,59].includes(m.id)) {
      if(mood==='happy'||mood==='wink'||mood==='wow'){
        c.fillStyle=ink;c.beginPath();c.ellipse(mx,my+3.3,4.3,4.4,0,0,7);c.fill();
        c.fillStyle='#ff9086';c.beginPath();c.ellipse(mx,my+4.4,2.55,1.65,0,0,7);c.fill();
      }
    }
    if(mood==='ouch'||mood==='dizzy'){
      c.fillStyle='#72c5f7';c.beginPath();c.ellipse(lx-4,ly+6,2.5,3.3,.64,0,7);c.fill();
    }
    c.restore();
    return c.getImageData(0,0,240,240).data;
  }

  window.GNCharacterRig = {model,project,raster};
})();
