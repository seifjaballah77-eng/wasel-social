/* Wasel interactive login grid + post-login reveal */
(function(){
 "use strict";
 const gate=document.getElementById("authGate");
 if(!gate)return;
 const reduceMotion=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 const canvas=document.createElement("canvas");
 canvas.className="wasel-auth-grid-canvas";
 canvas.setAttribute("aria-hidden","true");
 gate.prepend(canvas);
 const ctx=canvas.getContext("2d",{alpha:true});
 const card=gate.querySelector(".auth-card");
 const pointer={x:0,y:0,active:false};
 let width=0,height=0,dpr=1,raf=0,lastFrame=0,phase=0;
 const spacing=38,cell=25;
 function resize(){
  const rect=gate.getBoundingClientRect();
  width=Math.max(1,rect.width);height=Math.max(1,rect.height);
  dpr=Math.min(window.devicePixelRatio||1,1.35);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  canvas.style.width=width+"px";canvas.style.height=height+"px";
  ctx.setTransform(dpr,0,0,dpr,0,0);
  if(!pointer.active){pointer.x=width/2;pointer.y=height/2;}
  draw(performance.now(),true);
 }
 function draw(now,force){
  if(!ctx)return;
  if(!force&&now-lastFrame<32){raf=requestAnimationFrame(draw);return;}
  lastFrame=now;phase=now*.00042;
  ctx.clearRect(0,0,width,height);
  const cols=Math.ceil(width/spacing)+2,rows=Math.ceil(height/spacing)+2;
  const cx=pointer.x,cy=pointer.y;
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
   const px=x*spacing-8,py=y*spacing-8;
   const dx=px+cell/2-cx,dy=py+cell/2-cy;
   const distance=Math.sqrt(dx*dx+dy*dy);
   const wave=(Math.sin(phase*2.2+x*.63+y*.47)+1)*.5;
   const near=pointer.active?Math.max(0,1-distance/245):0;
   const pulse=(Math.sin(phase*3-x*.31+y*.24)+1)*.5;
   const intensity=.045+wave*.075+near*(.12+pulse*.24);
   const palette=(x*7+y*11)%3;
   const color=palette===0?"0,245,212":palette===1?"192,132,252":"251,191,36";
   ctx.fillStyle="rgba("+color+","+intensity+")";
   ctx.fillRect(px,py,cell,cell);
   if(near>.12){
    ctx.shadowBlur=12*near;ctx.shadowColor="rgba("+color+","+(near*.45)+")";
    ctx.strokeStyle="rgba("+color+","+(near*.5)+")";ctx.lineWidth=1;
    ctx.strokeRect(px+.5,py+.5,cell-1,cell-1);ctx.shadowBlur=0;
   }else{
    ctx.strokeStyle="rgba(155,190,220,.055)";ctx.lineWidth=1;
    ctx.strokeRect(px+.5,py+.5,cell-1,cell-1);
   }
  }
  if(!force&&!reduceMotion)raf=requestAnimationFrame(draw);
 }
 function movePointer(event){
  const rect=gate.getBoundingClientRect();
  pointer.x=event.clientX-rect.left;pointer.y=event.clientY-rect.top;pointer.active=true;
  card&&card.classList.add("is-pointer-near");
 }
 gate.addEventListener("pointermove",movePointer,{passive:true});
 gate.addEventListener("pointerleave",()=>{pointer.active=false;card&&card.classList.remove("is-pointer-near");},{passive:true});
 gate.addEventListener("focusin",event=>{
  const rect=event.target.getBoundingClientRect(),base=gate.getBoundingClientRect();
  pointer.x=rect.left+rect.width/2-base.left;pointer.y=rect.top+rect.height/2-base.top;pointer.active=true;
 });
 gate.addEventListener("input",event=>{if(event.target.matches("input")){const r=event.target.getBoundingClientRect(),b=gate.getBoundingClientRect();pointer.x=r.left+r.width/2-b.left;pointer.y=r.top+r.height/2-b.top;pointer.active=true;}});
 window.addEventListener("resize",resize,{passive:true});
 if("ResizeObserver" in window)new ResizeObserver(resize).observe(gate);
 resize();
 if(!reduceMotion)raf=requestAnimationFrame(draw);
 // No automatic post-login reveal or user-number screen. Login continues directly to the app.
 window.addEventListener("pagehide",()=>{cancelAnimationFrame(raf);observer.disconnect();},{once:true});
})();
