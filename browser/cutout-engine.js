"use strict";
// All edits are replayed against the original RGBA data. Mask 255 means remove.
let image;
function cutout({ tolerance, feather, color, actions, auto, fringe = true, scale = 1 }) {
  const {width:w, height:h, data:p} = image;
  const n = w*h, mask = new Uint8Array(n);
  let left=w, right=-1, top=h, bottom=-1, visible=0;
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    if (!p[4*(y*w+x)+3]) continue;
    visible++;
    if (x<left) left=x;
    if (x>right) right=x;
    if (y<top) top=y;
    bottom=y;
  }
  if (!visible) throw Error("There are no visible pixels. Select a layer with artwork.");
  const rim=[];
  for(let x=left; x<=right; x++) {
    rim.push(top*w+x);
    if (bottom!==top) rim.push(bottom*w+x);
  }
  for(let y=top+1; y<bottom; y++) {
    rim.push(y*w+left);
    if (left!==right) rim.push(y*w+right);
  }
  const edge=rim.filter(i=>p[i*4+3]>0);
  const index = ([x,y]) => Math.min(h-1,Math.floor(y*h))*w+Math.min(w-1,Math.floor(x*w));
  const dist = (i,r,g,b) => {
    const a=p[4*i]-r, c=p[4*i+1]-g, d=p[4*i+2]-b;
    return a*a+c*c+d*d;
  };
  const delta = (i,j) => dist(i,p[4*j],p[4*j+1],p[4*j+2]);
  const rgb = i => [p[i*4],p[i*4+1],p[i*4+2]];
  const limit=tolerance*tolerance;
  let queue, visited;
  // Four-way connectivity prevents a diagonal crack from emptying a sprite.
  function flood(seeds, accepts, value, protectEdges) {
    queue ||= new Uint32Array(n);
    visited ||= new Uint8Array(n);
    visited.fill(0);
    let end=0;
    const stepLimit=(14+tolerance*.72)**2;
    function visit(i,from) {
      if(visited[i] || !p[4*i+3]) return;
      if(protectEdges && delta(i,from)>stepLimit) return;
      visited[i]=1;
      if (!accepts(i)) return;
      mask[i]=value;
      queue[end++]=i;
    }
    for(const i of seeds) visit(i,i);
    for(let head=0;head<end;head++) {
      const i=queue[head],x=i%w;
      if(x>0) visit(i-1,i);
      if(x<w-1) visit(i+1,i);
      if(i>=w) visit(i-w,i);
      if(i<n-w) visit(i+w,i);
    }
    return end;
  }
  function automatic() {
    // Imported layers often have transparent padding. Use their actual content bounds.
    if (!color && edge.length < rim.length*.65) return;
    const bins = new Map();
    for(const i of edge) {
      const [r,g,b]=rgb(i), key=(r>>5)*64+(g>>5)*8+(b>>5);
      const bin=bins.get(key)||{count:0,r:0,g:0,b:0};
      bin.count++; bin.r+=r; bin.g+=g; bin.b+=b;
      bins.set(key,bin);
    }
    const common=[...bins.values()].sort((a,b)=>b.count-a.count);
    const palette=color?[color]:common.slice(0,10)
      .filter(bin=>bin.count>=edge.length*.035 && bin.count>=common[0].count*.18)
      .map(bin=>[bin.r/bin.count,bin.g/bin.count,bin.b/bin.count].map(Math.round));
    if (!palette.length) return;
    const count=flood(edge, i=>{
      for(let k=0;k<palette.length;k++) {
        const c=palette[k];
        if(dist(i,c[0],c[1],c[2])<=limit) return true;
      }
      return false;
    },255,!color);
    if(count===visible) mask.fill(0);
  }
  // Competing paths are cheap through flat areas and expensive across contours.
  // Repeated raster sweeps approximate geodesic distance with bounded memory.
  function smart(keep, drop) {
    const cost=new Float32Array(n).fill(Infinity);
    function seed(i,value) { if(p[4*i+3]) { cost[i]=0; mask[i]=value; } }
    if (!drop.length) for(const i of edge) seed(i,255);
    for(const a of drop) seed(index(a.point),255);
    for(const a of keep) seed(index(a.point),0);
    const bias=2**((48-tolerance)/65);
    // A modest color boundary must cost more than moving a few pixels
    // through a solid fill, including on small sprites.
    const base=65/Math.max(w,h);
    function relax(i,j) {
      if(cost[j]>=cost[i]) return;
      const d=delta(i,j)+(p[4*i+3]-p[4*j+3])**2;
      const next=cost[j]+(base+d*.025)*(mask[j]?bias:1);
      if(next<cost[i]) {cost[i]=next;mask[i]=mask[j];}
    }
    for(let pass=0;pass<3;pass++) {
      for(let i=0;i<n;i++) if(p[i*4+3] && cost[i]) {
        if(i%w) relax(i,i-1);
        if(i>=w) relax(i,i-w);
      }
      for(let i=n-1;i>=0;i--) if(p[i*4+3] && cost[i]) {
        if((i+1)%w) relax(i,i+1);
        if(i<n-w) relax(i,i+w);
      }
    }
  }
  const keep=actions.filter(a=>a.mode==="keep"),drop=actions.filter(a=>a.mode==="drop");
  if(keep.length) smart(keep,drop);
  else {
    if(auto) automatic();
    for(const a of drop) {
      const start=index(a.point);
      flood([start], i=>delta(i,start)<=limit,255,false);
    }
  }
  function brush(a) {
    const r=Math.max(.5,a.radius*scale);
    function dab(x,y) {
      const min=Math.max(0,Math.ceil(y-r)),max=Math.min(h-1,Math.floor(y+r));
      for(let row=min;row<=max;row++) {
        const extent=Math.sqrt(Math.max(0,r*r-(row-y)**2));
        mask.fill(a.mode==="erase"?255:0,row*w+Math.max(0,Math.ceil(x-extent)),row*w+Math.min(w,Math.floor(x+extent)+1));
      }
    }
    let last;
    for(const point of a.points) {
      const i=index(point),x=i%w,y=Math.floor(i/w);
      if(last) {
        const dx=x-last[0],dy=y-last[1],steps=Math.ceil(Math.hypot(dx,dy)/Math.max(1,r*.45));
        for(let j=1;j<steps;j++) dab(last[0]+dx*j/steps,last[1]+dy*j/steps);
      }
      dab(x,y);
      last=[x,y];
    }
  }
  for(const a of actions) {
    if(a.mode==="wand") {
      const start=index(a.point);
      flood([start], i=>delta(i,start)<=limit,a.restore?0:255,false);
    } else if(a.points) brush(a);
  }
  const out=new Uint8ClampedArray(p);
  // An anti-aliased edge contains a mix of foreground and background. Estimate
  // its coverage from the two adjacent colors, rejecting unrelated colors.
  if(fringe) {
    function unmix(i,behind,ahead) {
      if(mask[behind]!==255 || mask[ahead] || !p[4*ahead+3]) return;
      const length=delta(ahead,behind);
      if(length<3600) return;
      const distance=delta(i,behind);
      const fraction=(distance+length-delta(i,ahead))/(2*length);
      if(fraction<.04 || fraction>.96 || distance-fraction*fraction*length > 320) return;
      mask[i]=Math.round(255*(1-fraction));
      for(let c=0;c<3;c++) out[4*i+c]=p[4*ahead+c];
    }
    for(let i=0;i<n;i++) {
      if(mask[i] || p[4*i+3]!==255) continue;
      if(i%w && (i+1)%w) {
        if(mask[i-1]===255) unmix(i,i-1,i+1);
        else if(mask[i+1]===255) unmix(i,i+1,i-1);
      }
      if(!mask[i] && i>=w && i<n-w) {
        if(mask[i-w]===255) unmix(i,i-w,i+w);
        else if(mask[i+w]===255) unmix(i,i+w,i-w);
      }
    }
  }
  const radius=Math.round(feather*scale);
  if(radius>0) {
    // Separable blur on the mask only. Never blur the source artwork.
    const tmp=new Uint8Array(n);
    function blur(src,dst,start,length,stride) {
      let total=0;
      for(let i=0;i<length;i++) {
        if(i===0) for(let j=0;j<Math.min(length,radius);j++) total+=src[start+j*stride];
        if(i+radius<length) total+=src[start+(i+radius)*stride];
        if(i>radius) total-=src[start+(i-radius-1)*stride];
        const value=Math.round(total/(1+Math.min(i,radius)+Math.min(length-1-i,radius)));
        dst[start+i*stride]=dst===mask?Math.max(dst[start+i*stride],value):value;
      }
    }
    for(let y=0;y<h;y++) blur(mask,tmp,y*w,w,1);
    for(let x=0;x<w;x++) blur(tmp,mask,x,h,w);
  }
  let removed=0,remaining=0;
  for(let i=0;i<n;i++) {
    const a=i*4+3;
    if(!p[a]) continue;
    out[a]=Math.round(p[a]*(255-mask[i])/255);
    if(out[a]<p[a]) removed++;
    if(out[a]) remaining++;
    else out[a-3]=out[a-2]=out[a-1]=0;
  }
  return {pixels:out,removed,remaining,visible};
}

self.onmessage = ({data}) => {
  try {
    if (data.image) image=data.image;
    const result=cutout(data.options);
    self.postMessage(result,[result.pixels.buffer]);
  } catch(error) { self.postMessage({error:error.message}); }
};
