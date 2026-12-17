(() => {
  "use strict";
  const limit = 4096 * 4096;
  function surface(w,h) {
    const canvas=document.createElement("canvas");
    canvas.width=w; canvas.height=h;
    return canvas;
  }
  function processor() {
    const worker=new Worker("cutout-engine.js");
    function run(source,options) {
      return new Promise((resolve,reject)=>{
        const data={options},transfer=[];
        if(source) {
          data.image=source.getContext("2d",{willReadFrequently:true}).getImageData(0,0,source.width,source.height);
          transfer.push(data.image.data.buffer);
        }
        worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data);
        worker.onerror=()=>reject(Error("Could not load the cutout engine. Reload PX Buddy and retry."));
        worker.postMessage(data,transfer);
      });
    }
    return {run,close:()=>worker.terminate()};
  }
  function draw(canvas,result) {
    canvas.getContext("2d").putImageData(new ImageData(result.pixels,canvas.width,canvas.height),0,0);
    return canvas;
  }
  function validate(canvas) {
    if(canvas.width*canvas.height>limit) throw Error("Resize to 16 megapixels or less before removing the background.");
  }
  const tips={
    keep:"Click inside the subject. Add more green points to keep separate parts.",
    drop:"Click the background. With green points, red points guide the selection around the subject.",
    wand:"Click a connected color to remove it. Shift-click to restore a region.",
    erase:"Paint over pixels to remove them. Zoom in for finer control.",
    restore:"Paint to bring back original pixels. Switch to Original to see hidden areas."
  };
  function markup() {
    return `
      <header><div><small>PX BUDDY  /  IMAGE STUDIO</small><h2 id="cutTitle">Remove background</h2></div>
        <button data-do="cancel" aria-label="Close without applying" class="cut-close">×</button></header>
      <div class="cut-bar">
        <div class="cut-group">
          <button data-mode="keep" aria-pressed="true"><b>+</b> Subject</button>
          <button data-mode="drop" aria-pressed="false"><b>−</b> Background</button>
          <button data-mode="wand" aria-pressed="false">✧ Wand</button>
          <button data-mode="erase" aria-pressed="false">Erase</button>
          <button data-mode="restore" aria-pressed="false">Restore</button>
        </div>
        <div class="cut-group">
          <button data-do="undo" disabled>Undo</button><button data-do="redo" disabled>Redo</button>
          <button data-do="reset">Reset</button>
        </div>
      </div>
      <p class="cut-tip"></p>
      <div class="cut-stage">
        <div class="cut-frame"><canvas aria-label="Interactive cutout preview"></canvas>
          <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><polyline fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <div class="cut-pins"></div><i></i>
        </div>
      </div>
      <div class="cut-view">
        <label>Preview <select name="backdrop"><option value="grid">Transparent</option><option value="black">Dark</option><option value="white">Light</option><option value="original">Original</option></select></label>
        <label><input type="checkbox" name="pins" checked> Points</label>
        <label>Zoom <select name="zoom"><option value="1">Fit</option><option value="2">2×</option><option value="4">4×</option><option value="8">8×</option></select></label>
      </div>
      <div class="cut-controls">
        <label>Selection range <output></output><input type="range" name="tolerance" min="0" max="180"></label>
        <label>Feather <output></output><input type="range" name="feather" min="0" max="12"></label>
        <label>Brush size <output></output><input type="range" name="brush" min="1"></label>
      </div>
      <div class="cut-options"><label><input type="checkbox" name="auto" checked> Auto edges</label>
        <label title="Reduce the outline left by a light or colored background"><input type="checkbox" name="fringe" checked> Clean edge color</label>
        <label class="cut-paper"><input type="checkbox" name="paper"> Set Studio paper to transparent</label></div>
      <footer><span role="status"></span><button data-do="cancel">Cancel</button><button class="cut-primary" data-do="apply" disabled>Apply cutout</button></footer>`;
  }

  function edit(source,{tolerance=48,feather=0,color=null,paper=false,auto=true}={}) {
    validate(source);
    if(document.querySelector(".cut-editor")) throw Error("Finish the current cutout first.");
    const job=processor();
    const dialog=document.createElement("dialog");
    dialog.className="cut-editor";
    dialog.setAttribute("aria-labelledby","cutTitle");
    dialog.innerHTML=markup();
    document.body.append(dialog);
    const el=s=>dialog.querySelector(s), field=name=>el('[name="'+name+'"]'), btn=name=>el('[data-do="'+name+'"]');
    const stage=el(".cut-stage"),frame=el(".cut-frame"),canvas=el("canvas"),pins=el(".cut-pins"),cursor=el("i");
    const status=el('[role="status"]'),apply=btn("apply");
    const w=source.width,h=source.height;
    const scale=Math.min(1,1440/Math.max(w,h));
    canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    const original=surface(canvas.width,canvas.height);
    original.getContext("2d").drawImage(source,0,0,canvas.width,canvas.height);
    canvas.getContext("2d").drawImage(original,0,0);
    const result=surface(canvas.width,canvas.height);
    field("tolerance").value=tolerance;
    field("feather").value=feather;
    field("brush").max=Math.max(16,Math.min(500,Math.round(Math.max(w,h)/3)));
    field("brush").value=Math.max(1,Math.round(Math.min(w,h)/24));
    field("auto").checked=auto;
    el(".cut-paper").hidden=!paper;
    field("paper").checked=paper;
    const actions=[],redo=[];
    let mode="keep",stroke=null,first=true,dirty=false,busy=false,closed=false,ready=false,finalizing=false;
    const options=()=>({actions,auto:field("auto").checked,fringe:field("fringe").checked,tolerance:+field("tolerance").value,feather:+field("feather").value,color});
    function fit() {
      const factor=Math.min((stage.clientWidth-12)/w,(stage.clientHeight-12)/h)*Number(field("zoom").value);
      frame.style.width=Math.max(1,Math.round(w*factor))+"px";
      frame.style.height=Math.max(1,Math.round(h*factor))+"px";
    }
    function display() {
      const context=canvas.getContext("2d");
      context.clearRect(0,0,canvas.width,canvas.height);
      context.drawImage(field("backdrop").value==="original"||!ready?original:result,0,0);
      frame.dataset.bg=field("backdrop").value;
      pins.hidden=!field("pins").checked;
    }
    function updatePoints() {
      pins.replaceChildren();
      for(const a of actions) {
        if(a.mode!=="keep" && a.mode!=="drop") continue;
        const marker=document.createElement("span");
        marker.className=a.mode;
        marker.textContent=a.mode==="keep"?"+":"−";
        marker.style.left=a.point[0]*100+"%";marker.style.top=a.point[1]*100+"%";
        pins.append(marker);
      }
      btn("undo").disabled=!actions.length;
      btn("redo").disabled=!redo.length;
      field("auto").disabled=actions.some(a=>a.mode==="keep");
    }
    function readouts() {
      for(const range of dialog.querySelectorAll('input[type="range"]'))
        range.previousElementSibling.textContent=range.value+(range.name==="tolerance"?"":" px");
    }
    async function refresh() {
      dirty=true; apply.disabled=true;
      if(busy||closed||finalizing) return;
      busy=true;
      while(dirty&&!closed) {
        dirty=false;
        status.textContent="Finding edges…";
        try {
          const next=await job.run(first?original:null,{...options(),scale});
          first=false;
          if(closed||dirty) continue;
          draw(result,next);ready=true;display();
          apply.disabled=!next.removed||!next.remaining;
          status.textContent=!next.remaining?"All pixels selected. Restore the subject.":!next.removed?"Mark the subject or click a background color.":w+" × "+h+"  ·  "+Math.round(100*next.removed/next.visible)+"% selected";
        } catch(error) {status.textContent=error.message;}
      }
      busy=false;
    }
    function change() {updatePoints();readouts();refresh();}
    function add(action) {actions.push(action);redo.length=0;change();}
    function history(forward) {
      const from=forward?redo:actions,to=forward?actions:redo;
      if(from.length) {to.push(from.pop());change();}
    }
    function select(next) {
      mode=next;
      for(const b of dialog.querySelectorAll("[data-mode]")) b.setAttribute("aria-pressed",String(b.dataset.mode===mode));
      el(".cut-tip").textContent=tips[mode];
      cursor.style.display="none";
    }
    const brush=()=>mode==="erase"||mode==="restore";
    const point=e=>{
      const r=canvas.getBoundingClientRect();
      return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))];
    };
    const trace=el("polyline");
    function tracePoint(pos) {
      stroke.points.push(pos);
      const dot=el("svg").createSVGPoint();
      dot.x=pos[0]*canvas.clientWidth;dot.y=pos[1]*canvas.clientHeight;
      trace.points.appendItem(dot);
    }
    canvas.onpointerdown=e=>{
      if(e.button!==0||stroke||finalizing) return;
      e.preventDefault();
      const pos=point(e);
      if(!brush() && !original.getContext("2d").getImageData(Math.min(canvas.width-1,Math.floor(pos[0]*canvas.width)),Math.min(canvas.height-1,Math.floor(pos[1]*canvas.height)),1,1).data[3]) {
        status.textContent="That spot is already transparent. Click on the image.";
        return;
      }
      if(!brush()) {add({mode,point:pos,restore:e.shiftKey});return;}
      stroke={mode,points:[],radius:+field("brush").value/2,id:e.pointerId};
      canvas.setPointerCapture(e.pointerId);
      trace.style.stroke=mode==="erase"?"#f3396dbb":"#05dc9abb";
      trace.style.strokeWidth=Math.max(1,2*stroke.radius*canvas.clientWidth/w);
      tracePoint(pos);
    };
    canvas.onpointermove=e=>{
      if(!brush())return;
      const pos=point(e);
      const d=Math.max(2,+field("brush").value*canvas.clientWidth/w);
      Object.assign(cursor.style,{display:"block",left:pos[0]*100+"%",top:pos[1]*100+"%",width:d+"px",height:d+"px"});
      if(stroke?.id===e.pointerId) tracePoint(pos);
    };
    canvas.onpointerleave=()=>cursor.style.display="none";
    canvas.onpointerup=e=>{
      if(stroke?.id!==e.pointerId) return;
      tracePoint(point(e));add(stroke);stroke=null;trace.points.clear();
    };
    canvas.onlostpointercapture=()=>{stroke=null;trace.points.clear();};
    dialog.oninput=e=>{
      const name=e.target.name;
      if(name==="zoom") {fit();stage.scrollTo((stage.scrollWidth-stage.clientWidth)/2,(stage.scrollHeight-stage.clientHeight)/2);}
      else if(name==="backdrop"||name==="pins") display();
      else if(name==="brush") readouts();
      else if(name!=="paper") change();
    };
    dialog.onkeydown=e=>{
      e.stopPropagation();
      if((e.ctrlKey||e.metaKey)&&["z","y"].includes(e.key.toLowerCase())) {
        e.preventDefault();
        if(!finalizing) history(e.shiftKey||e.key.toLowerCase()==="y");
      }
    };
    const observer=new ResizeObserver(fit);
    observer.observe(stage);
    return new Promise(resolve=>{
      function finish(value) {
        if(closed) return;
        closed=true;job.close();observer.disconnect();dialog.close();dialog.remove();resolve(value);
      }
      dialog.oncancel=e=>{e.preventDefault();finish(null);};
      dialog.onclick=async e=>{
        const b=e.target.closest("button");
        if(!b) return;
        const command=b.dataset.do;
        if(command==="cancel") return finish(null);
        if(finalizing) return;
        if(b.dataset.mode) select(b.dataset.mode);
        if(command==="undo"||command==="redo") history(command==="redo");
        if(command==="reset") {
          actions.length=redo.length=0;field("auto").checked=auto;
          field("tolerance").value=tolerance;field("feather").value=feather;
          field("backdrop").value="grid";field("fringe").checked=true;field("pins").checked=true;select("keep");change();
        }
        if(command!=="apply"||busy||apply.disabled) return;
        finalizing=true;apply.disabled=true;status.textContent="Applying at full resolution…";
        dialog.classList.add("cut-busy");
        try {
          const full=scale===1?null:await job.run(source,options());
          if(closed)return;
          if(full&&(!full.remaining||!full.removed)) throw Error("Check the selection at full size. Adjust your points and try again.");
          finish({canvas:full?draw(surface(w,h),full):result,transparent:field("paper").checked});
        } catch(error) {
          first=true;finalizing=false;dialog.classList.remove("cut-busy");status.textContent=error.message;
        }
      };
      dialog.showModal();select("keep");fit();change();
    });
  }
  async function run(text, context) {
    const [file,...rest]=requireLocalFiles(context,1,"image");
    if(rest.length) throw Error("Choose one image at a time for background removal.");
    const source=await loadImageCanvas(file);
    validate(source);
    const match=text.match(/(?:^|\s)#?([a-f\d]{6}|[a-f\d]{3})(?=\s|$)/i);
    const hex=match?.[1];
    const color=hex?(hex.length===3?[...hex].map(c=>c+c).join(""):hex).match(/../g).map(c=>parseInt(c,16)):null;
    const options={auto:true,actions:[],color,tolerance:Math.min(180,Number(text.match(/tolerance\s*=\s*(\d+)/i)?.[1]??48)),
      feather:Math.min(12,Number(text.match(/feather\s*=\s*(\d+)/i)?.[1]??0))};
    if(context.interactive) {
      const selection=await edit(source,options);
      if(!selection) return {message:"Canceled. Your image is unchanged.",canceled:true};
      return imageFileResult(file,selection.canvas,"Background removed. Save the transparent PNG.");
    }
    const job=processor();
    try {
      const result=await job.run(source,options);
      if(!result.removed||!result.remaining) throw Error("No clear background found. Open Images → Remove background and mark the subject.");
      return imageFileResult(file,draw(source,result),"Removed the connected background locally.");
    } finally {job.close();}
  }
  window.PXCutout={edit,run};
})();
