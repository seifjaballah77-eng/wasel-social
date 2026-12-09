/* Wasel login atmosphere — event-driven, low-cost canvas */
(function(){
 "use strict";
 const gate=document.getElementById("authGate");
 if(!gate)return;
 const canvas=document.createElement("canvas");
 canvas.className="wasel-auth-grid-canvas";
 canvas.setAttribute("aria-hidden","true");
 gate.prepend(canvas);
 const ctx=canvas.getContext("2d",{alpha:true});
 if(!ctx)return;
 const card=gate.querySelector(".auth-card");
 const pointer={x:0,y:0,active:false};
 let width=0,height=0,dpr=1,raf=0;
 const spacing=54,cell=30;
 function draw(){
  raf=0;
  if(!ctx||!width||!height)return;
  ctx.clearRect(0,0,width,height);
  const cols=Math.ceil(width/spacing)+1,rows=Math.ceil(height/spacing)+1;
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
   const px=x*spacing-8,py=y*spacing-8;
   const dx=px+cell/2-pointer.x,dy=py+cell/2-pointer.y;
   const distance=pointer.active?Math.hypot(dx,dy):9999;
   const near=Math.max(0,1-distance/190);
   const palette=(x*7+y*11)%3;
   const color=palette===0?"0,245,212":palette===1?"192,132,252":"251,191,36";
   ctx.fillStyle=near>.04?"rgba("+color+","+(0.035+near*.12)+")":"rgba(155,190,220,.025)";
   ctx.fillRect(px,py,cell,cell);
   ctx.strokeStyle=near>.04?"rgba("+color+","+(near*.18)+")":"rgba(155,190,220,.035)";
   ctx.lineWidth=1;
   ctx.strokeRect(px+.5,py+.5,cell-1,cell-1);
  }
 }
 function scheduleDraw(){if(!raf)raf=requestAnimationFrame(draw);}
 function resize(){
  const rect=gate.getBoundingClientRect();
  width=Math.max(1,rect.width);height=Math.max(1,rect.height);
  dpr=Math.min(window.devicePixelRatio||1,1.15);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  canvas.style.width=width+"px";canvas.style.height=height+"px";
  ctx.setTransform(dpr,0,0,dpr,0,0);
  if(!pointer.active){pointer.x=width/2;pointer.y=height/2;}
  scheduleDraw();
 }
 function movePointer(event){
  const rect=gate.getBoundingClientRect();
  pointer.x=event.clientX-rect.left;pointer.y=event.clientY-rect.top;pointer.active=true;
  card&&card.classList.add("is-pointer-near");
  scheduleDraw();
 }
 gate.addEventListener("pointermove",movePointer,{passive:true});
 gate.addEventListener("pointerleave",()=>{pointer.active=false;card&&card.classList.remove("is-pointer-near");scheduleDraw();},{passive:true});
 gate.addEventListener("focusin",event=>{
  const rect=event.target.getBoundingClientRect(),base=gate.getBoundingClientRect();
  pointer.x=rect.left+rect.width/2-base.left;pointer.y=rect.top+rect.height/2-base.top;pointer.active=true;scheduleDraw();
 });
 gate.addEventListener("input",event=>{
  if(!event.target.matches("input"))return;
  const r=event.target.getBoundingClientRect(),b=gate.getBoundingClientRect();
  pointer.x=r.left+r.width/2-b.left;pointer.y=r.top+r.height/2-b.top;pointer.active=true;scheduleDraw();
 });
 window.addEventListener("resize",resize,{passive:true});
 if("ResizeObserver" in window)new ResizeObserver(resize).observe(gate);
 resize();
 window.addEventListener("pagehide",()=>{if(raf)cancelAnimationFrame(raf);},{once:true});
})();