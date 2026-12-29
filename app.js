// Seif Messages — lightweight public-room chat prototype.
// This app uses browser-stored IDs, not authenticated accounts. Do not use for sensitive conversations.
const $ = id => document.getElementById(id);
// UUID fallback for browsers/environments without createUuid().
function createUuid(){
 if(window.crypto&&typeof window.crypto.randomUUID==="function")return window.createUuid();
 const bytes=new Uint8Array(16);
 if(window.crypto&&typeof window.crypto.getRandomValues==="function")window.crypto.getRandomValues(bytes);
 else for(let i=0;i<bytes.length;i++)bytes[i]=Math.floor(Math.random()*256);
 bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
 return hex.slice(0,8)+"-"+hex.slice(8,12)+"-"+hex.slice(12,16)+"-"+hex.slice(16,20)+"-"+hex.slice(20);
}
const SUPABASE_URL = "https://qlcrvffejuscbftjotmp.supabase.co";
const SUPABASE_KEY = "sb_publishable_nY14ZzU_YiOfBrySQlBuFA_G-jg2VOc";
const ROOM = "wasel-friends", DOTS_ACCOUNT_ID="35c867e6-c445-4ae0-823a-c2cb474e3e7e", SEIF_ARABIC_ID="4ce247c3-6439-40b4-8de7-0130895f3e01", ROUA_ID="846863e1-2e1d-48e8-82da-3860cbe83df3", PROFILE_KEY = "wasel-personal-name-v1", ID_KEY = "wasel-chat-user-id-v1";
const LEGACY_ID_KEY = "wasel-legacy-chat-id-v1";
const PHOTO_KEY = "wasel-chat-photo-v1", SOUND_KEY = "wasel-chat-sound-v1", NOTIFY_KEY = "wasel-chat-notify-v1", BIO_KEY = "wasel-chat-bio-v1", FAVORITES_KEY = "wasel-chat-favorites-v1", THEME_KEY = "wasel-chat-theme-v1", PIN_KEY = "wasel-chat-pins-v1", BG_KEY = "wasel-chat-backgrounds-v1", MUTE_KEY = "wasel-chat-muted-v1", MODE_KEY = "wasel-chat-mode-v1", SELECTED_KEY = "wasel-chat-selected-v1", CHAT_LOCKS_KEY="seif-chat-locks-v1", AUTO_LOCK_KEY="seif-auto-lock-minutes-v1", MASTER_PIN_KEY="seif-app-lock-pin-v1", GHOST_KEY="seif-ghost-mode-v1", ACCOUNTS_KEY="seif-local-accounts-v1", PENDING_QUEUE_KEY="seif-pending-messages-v1";
const API = SUPABASE_URL + "/rest/v1/";
let myId = localStorage.getItem(ID_KEY) || createUuid();
localStorage.setItem(ID_KEY,myId);
let lastMessagesByUser={},people=[],myUserNumber="",selectedId=localStorage.getItem(SELECTED_KEY)||null,messages=[],unreadCounts={},lastSignature="",messageLoadVersion=0,polling=false,replyTo=null,typingTimer=null,lastIncomingId=0,notifiedIds=new Set(),messageSearchTerm="",messageSearchMatches=[],messageSearchIndex=0;
const animatedMessageIds=new Set();
const headers={"apikey":SUPABASE_KEY,"Content-Type":"application/json"};
const MODERATION_URL = SUPABASE_URL + "/functions/v1/wasel-moderation";
const OWNER_GOLD_DEVICE_KEY = "seif-owner-gold-device-id-v1";
let moderationCache = null, moderationCheckedAt = 0, moderationOverlay = null;
async function loadPublicAppSettings(){
 try{
  const result=await moderationRequest({action:"public_settings",user_id:myId});
  window.seifHiddenFromViewer=Array.isArray(result.hiddenUserIds)?result.hiddenUserIds:[];
  window.seifReportsEnabled=result.reportsEnabled!==false;
  const message=String(result.announcement||"").trim(),links=result.supportLinks||{};
  let banner=document.getElementById("seifGlobalAnnouncement");
  if(!message&&!links.support&&!links.telegram){banner?.remove();return;}
  if(!banner){banner=document.createElement("div");banner.id="seifGlobalAnnouncement";banner.className="seif-global-announcement";banner.setAttribute("role","status");document.body.prepend(banner);}
  banner.replaceChildren();if(message){const textNode=document.createElement("span");textNode.textContent=message;banner.append(textNode);}
  [["الدعم الفني",links.support],["تيليجرام",links.telegram]].forEach(([label,url])=>{if(/^https:\/\//i.test(String(url||""))){const a=document.createElement("a");a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.textContent=label;banner.append(" · ",a);}});
 }catch(error){console.warn("Public app settings unavailable",error);}
}

const TIME_CAPSULE_PREFIX="[[SEIF_TIME_CAPSULE]]";
function parseTimeCapsule(body){if(typeof body!=="string"||!body.startsWith(TIME_CAPSULE_PREFIX))return null;try{const value=JSON.parse(body.slice(TIME_CAPSULE_PREFIX.length));if(!value||!Number.isFinite(Date.parse(value.unlockAt))||typeof value.content!=="string")return null;return value;}catch(e){return null;}}
function createTimeCapsuleCard(capsule,senderName){
 const card=document.createElement("section");card.className="time-capsule-card";
 const head=document.createElement("div");head.className="time-capsule-head";
 const seal=document.createElement("span");seal.className="time-capsule-seal";seal.textContent="✦";
 const title=document.createElement("strong");title.textContent="كبسولة وقت";
 const tag=document.createElement("span");tag.className="time-capsule-tag";tag.textContent="رسالة مؤجلة";
 head.append(seal,title,tag);
 const note=document.createElement("p");note.className="time-capsule-note";note.textContent="هناك رسالة تنتظر لحظتها المناسبة…";
 const target=document.createElement("time");target.className="time-capsule-target";target.dateTime=capsule.unlockAt;target.textContent="تُفتح في "+new Date(capsule.unlockAt).toLocaleString("ar-TN",{dateStyle:"medium",timeStyle:"short"});
 const countdown=document.createElement("strong");countdown.className="time-capsule-countdown";countdown.dataset.unlockAt=capsule.unlockAt;
 const unlocked=Date.now()>=Date.parse(capsule.unlockAt);
 if(unlocked){note.textContent="حان وقت فتح الكبسولة";countdown.textContent="افتح رسالتك";const reveal=document.createElement("button");reveal.type="button";reveal.className="time-capsule-open";reveal.textContent="فتح الكبسولة";reveal.addEventListener("click",async()=>{card.classList.add("is-open");note.textContent="رسالة من "+(senderName||"صديقك");const content=document.createElement("div");content.className="time-capsule-content";content.textContent=capsule.content;card.replaceChildren(head,note,target,content);});card.append(head,note,target,countdown,reveal);}
 else {countdown.textContent="…";card.append(head,note,target,countdown);}
 return card;
}
function updateTimeCapsuleCountdowns(){
 document.querySelectorAll(".time-capsule-countdown[data-unlock-at]").forEach(node=>{const remaining=Date.parse(node.dataset.unlockAt)-Date.now();if(remaining<=0){node.textContent="حان وقت الفتح";const card=node.closest(".time-capsule-card");if(card&&!card.querySelector(".time-capsule-open")){const capsuleMessage=messages.find(m=>{const c=parseTimeCapsule(m.body);return c&&c.unlockAt===node.dataset.unlockAt;});if(capsuleMessage){const c=parseTimeCapsule(capsuleMessage.body);const fresh=createTimeCapsuleCard(c,capsuleMessage.sender_name);card.replaceWith(fresh);}}return;}const seconds=Math.floor(remaining/1000),days=Math.floor(seconds/86400),hours=Math.floor(seconds%86400/3600),minutes=Math.floor(seconds%3600/60),secs=seconds%60;node.textContent=(days?days+" يوم ":"")+String(hours).padStart(2,"0")+":"+String(minutes).padStart(2,"0")+":"+String(secs).padStart(2,"0");});
}
async function sendTimeCapsule(){
 if(!selectedId||selectedId===myId){status("اختر محادثة مع صديق أولاً.",true);return;}
 if(!canContact(selectedId)){contactRestrictionNotice();return;}
 const raw=await waselPrompt("موعد فتح الكبسولة بصيغة YYYY-MM-DDTHH:MM\nمثال: 2027-01-01T00:00");
 if(!raw)return;const unlockDate=new Date(raw);
 if(!Number.isFinite(unlockDate.getTime())||unlockDate.getTime()<Date.now()+60000){status("اختر موعداً صحيحاً بعد دقيقة واحدة على الأقل.",true);return;}
 const content=await waselPrompt("اكتب الرسالة التي ستُفتح في الموعد المحدد:");
 if(!content||!content.trim())return;
 try{const body=TIME_CAPSULE_PREFIX+JSON.stringify({unlockAt:unlockDate.toISOString(),content:content.trim()});await api("wasel_chat_messages",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({room_id:ROOM,sender_id:myId,sender_name:currentName(),recipient_id:selectedId,body,image_data:null,reply_to:null})});await loadMessages(true);status("تم إرسال كبسولة الوقت.");}
 catch(e){status("تعذر إنشاء كبسولة الوقت: "+e.message,true);}
}
function showWaselToast(message,error=false){const toast=$("waselToast"),label=$("waselToastText");if(!toast||!label)return;clearTimeout(showWaselToast.timer);label.textContent=String(message||"");toast.classList.toggle("error",!!error);toast.querySelector(".wasel-toast-mark").textContent=error?"!":"✓";const bar=toast.querySelector("i");if(bar){bar.style.animation="none";void bar.offsetWidth;bar.style.animation="toastLife 3.8s linear both";}toast.hidden=false;showWaselToast.timer=setTimeout(async()=>{toast.hidden=true;},3800);}
function waselConfirm(message,title="تأكيد العملية"){return new Promise(resolve=>{const modal=$("waselDialog");if(!modal){resolve(false);return;}$("waselDialogTitle").textContent=title;$("waselDialogText").textContent=message;const ok=$("waselDialogConfirm"),cancel=$("waselDialogCancel");modal.hidden=false;const finish=value=>{modal.hidden=true;ok.removeEventListener("click",yes);cancel.removeEventListener("click",no);modal.removeEventListener("click",outside);document.removeEventListener("keydown",escape);resolve(value);};const yes=()=>finish(true),no=()=>finish(false),outside=e=>{if(e.target===modal)finish(false);},escape=e=>{if(e.key==="Escape")finish(false);};ok.addEventListener("click",yes);cancel.addEventListener("click",no);modal.addEventListener("click",outside);document.addEventListener("keydown",escape);cancel.focus();});}
function waselPrompt(message,defaultValue="",title="إدخال البيانات"){return new Promise(resolve=>{const modal=$("waselPromptDialog");if(!modal){resolve(null);return;}const form=modal.querySelector("form"),input=$("waselPromptInput"),label=$("waselPromptText"),error=$("waselPromptError"),confirm=$("waselPromptConfirm"),cancel=$("waselPromptCancel");$("waselPromptTitle").textContent=title;label.textContent=String(message||"");input.value=defaultValue==null?"":String(defaultValue);input.type=/رمز|كلمة مرور|password/i.test(String(message))?"password":"text";input.placeholder="اكتب هنا…";error.hidden=true;modal.hidden=false;const finish=value=>{modal.hidden=true;confirm.removeEventListener("click",submit);form.removeEventListener("submit",submit);cancel.removeEventListener("click",no);modal.removeEventListener("click",outside);document.removeEventListener("keydown",escape);resolve(value);};const submit=e=>{e?.preventDefault();finish(input.value);},no=()=>finish(null),outside=e=>{if(e.target===modal)finish(null);},escape=e=>{if(e.key==="Escape")finish(null);if(e.key==="Enter"&&document.activeElement===input){e.preventDefault();submit();}};confirm.addEventListener("click",submit);form.addEventListener("submit",submit);cancel.addEventListener("click",no);modal.addEventListener("click",outside);document.addEventListener("keydown",escape);setTimeout(()=>input.focus(),30);});}
function status(text,error=false){const node=$("callStatus");if(node){node.textContent=text;node.className="statusline"+(error?" error":"");}if(text)showWaselToast(text,error);}
function currentName(){return localStorage.getItem(PROFILE_KEY)||"";}
function isSeifOwnerView(){return window.seifIsOwner===true;}
function canContact(id){const hiddenForMe=new Set(window.seifHiddenFromViewer||[]);return !hiddenForMe.has(id)&&!((myId===DOTS_ACCOUNT_ID&&id===ROUA_ID)||(myId===ROUA_ID&&id===DOTS_ACCOUNT_ID));}
function addSeifCrown(parent){
 const crown=document.createElement("span");crown.className="seif-owner-crown";crown.textContent="♛";crown.title="الحساب الرسمي لسيف";crown.setAttribute("aria-label","الحساب الرسمي لسيف");parent.appendChild(crown);return crown;
}
(function installSeifOwnerStyle(){if(document.getElementById("seifOwnerNameStyle"))return;const style=document.createElement("style");style.id="seifOwnerNameStyle";style.textContent=".seif-owner-name{color:#e5b93f!important;text-shadow:0 0 8px rgba(229,185,63,.35)}.seif-owner-crown{display:inline-flex;align-items:center;justify-content:center;margin-inline-start:5px;color:#f3c64e;font-size:1.05em;text-shadow:0 0 9px rgba(243,198,78,.65);vertical-align:middle}.seif-owner-person{border-color:rgba(229,185,63,.45)!important;box-shadow:inset 0 0 0 1px rgba(229,185,63,.08)}";document.head.appendChild(style);})();
function contactRestrictionNotice(){status("تم حظر التواصل بين هذا الحساب وحساب roua في هذه الواجهة. يلزم أيضًا تفعيل قيد قاعدة البيانات.",true);}
function currentPhoto(){return localStorage.getItem(PHOTO_KEY)||"";}
function initials(name){return (name||"").trim().charAt(0)||"؟";}
function setAvatarFallback(element,name){
 if(!element)return;
 element.replaceChildren();
 const label=String(name||"").trim();
 if(label){element.textContent=initials(label);element.classList.add("avatar-initial-fallback");return;}
 element.classList.add("avatar-icon-fallback");
 const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
 svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");svg.setAttribute("focusable","false");
 const path=document.createElementNS("http://www.w3.org/2000/svg","path");
 path.setAttribute("d","M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z");
 path.setAttribute("fill","none");path.setAttribute("stroke","currentColor");path.setAttribute("stroke-width","1.7");path.setAttribute("stroke-linecap","round");path.setAttribute("stroke-linejoin","round");
 svg.append(path);element.append(svg);
}
function timeLabel(value){const time=new Date(value).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});return "\u2066"+time+"\u2069";}
function lastSeenLabel(value){const date=new Date(value);if(!Number.isFinite(date.getTime()))return "وقت غير معروف";const seconds=Math.max(0,Math.floor((Date.now()-date.getTime())/1000));const plural=(n,one,two,few,many)=>n===1?one:n===2?two:n>=3&&n<=10?few:many;if(seconds<60)return "منذ لحظات";if(seconds<3600){const n=Math.floor(seconds/60);return "منذ "+n+" "+plural(n,"دقيقة","دقيقتين","دقائق","دقيقة");}if(seconds<86400){const n=Math.floor(seconds/3600);return "منذ "+n+" "+plural(n,"ساعة","ساعتين","ساعات","ساعة");}if(seconds<30*86400){const n=Math.floor(seconds/86400);return "منذ "+n+" "+plural(n,"يوم","يومين","أيام","يوماً");}return "بتاريخ "+date.toLocaleDateString("ar-TN",{day:"numeric",month:"long",year:"numeric"});}function messagePreviewText(message){if(!message)return "رسالة";if(message.deleted_at)return "تم حذف الرسالة";const body=String(message.body||"");if(body.startsWith(CALL_LOG_PREFIX)){const bits=body.split("|");const kind=bits[1]==="video"?"فيديو":"صوتية";const outcome=bits[2]==="completed"?"مكتملة":bits[2]==="missed"?"فائتة":bits[2]==="declined"?"مرفوضة":"غير مكتملة";return "مكالمة "+kind+" · "+outcome;}if(message.audio_data)return "رسالة صوتية";if(message.image_data)return body||"صورة";return body.trim()||"رسالة";}
function escapeText(v){return String(v??"");}
function setConnectionState(state){
 const node=$("connectionState");if(!node)return;
 const labels={connecting:"جارٍ الاتصال…",online:"متصل",offline:"غير متصل بالإنترنت",service:"تعذر الوصول إلى الخدمة",ready:"جاهز للاتصال"};
 if(state==="connecting"&&node.dataset.state==="online")return;
 node.textContent=labels[state]||labels.connecting;
 node.dataset.state=state;
 const dot=node.parentElement?.querySelector("i");
 if(dot){
  const color=state==="online"?"#39e6a0":state==="offline"||state==="service"?"#ff657a":state==="ready"?"#9aa8bb":"#f4c45e";
  dot.style.background=color;dot.style.boxShadow="0 0 10px "+color;
 }
}
async function api(path,options={}){
 if(!navigator.onLine){setConnectionState("offline");throw new TypeError("لا يوجد اتصال بالإنترنت");}
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),12000);
 let response;
 try{
  response=await fetch(API+path,{...options,signal:controller.signal,headers:{...headers,...(options.headers||{})}});
 }catch(error){
  setConnectionState("service");
  if(error.name==="AbortError")throw new Error("انتهت مهلة الاتصال. حاول مرة أخرى.");
  throw new TypeError("تعذر الوصول إلى خدمة Seif Messages. تحقق من اتصالك ثم حاول مجددًا.");
 }finally{clearTimeout(timeout);}
 if(!response.ok){
  const detail=await response.text().catch(()=>"");
  const error=new Error(detail||("HTTP "+response.status));error.status=response.status;
  if(response.status>=500)setConnectionState("service");
  throw error;
 }
 setConnectionState("online");
 if(response.status===204)return [];
 const raw=await response.text();return raw?JSON.parse(raw):[];
}

let activeCallApi=null,callScriptPromise=null,activeCallInfo=null,callClockTimer=null,callSignalTimer=null,incomingRingTimer=null,incomingToneTimer=null,handledCallOffers=new Set(),incomingCallOffer=null,ringAudioContext=null,incomingRingtoneAudio=null,ringtonePreviewAudio=null,ringtoneObjectUrl=null,ringtonePreviewUrl=null,ringtonePreviewTimer=null;
const RINGTONE_KEY="seif-chat-ringtone-v1",RINGTONE_DB="seif-ringtone-store-v1";
const CALL_LOG_PREFIX="[[SEIF_CALL_LOG]]";
const CALL_OFFER_PREFIX="[[SEIF_CALL_OFFER]]";
function ringtoneDb(){
 return new Promise((resolve,reject)=>{if(!("indexedDB" in window)){reject(new Error("التخزين المحلي غير متاح في هذا المتصفح."));return;}const req=indexedDB.open(RINGTONE_DB,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains("clips"))req.result.createObjectStore("clips");};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error("تعذر فتح التخزين المحلي."));});
}
async function storeRingtoneClip(blob,meta){const db=await ringtoneDb();return new Promise((resolve,reject)=>{const tx=db.transaction("clips","readwrite");tx.objectStore("clips").put({blob,name:meta.name,duration:meta.duration,start:meta.start,end:meta.end},"custom");tx.oncomplete=()=>{db.close();resolve(true);};tx.onerror=()=>{db.close();reject(tx.error||new Error("تعذر حفظ المقطع."));};});}
async function getRingtoneClip(){const db=await ringtoneDb();return new Promise((resolve,reject)=>{const tx=db.transaction("clips","readonly"),req=tx.objectStore("clips").get("custom");req.onsuccess=()=>{db.close();resolve(req.result||null);};req.onerror=()=>{db.close();reject(req.error||new Error("تعذر قراءة النغمة المحفوظة."));};});}
function ringtoneSegment(){const start=Math.max(0,Number($("ringtoneStart")?.value)||0),end=Math.max(0,Number($("ringtoneEnd")?.value)||0);return {start,end};}
function stopRingtone(){
 clearInterval(incomingToneTimer);clearTimeout(incomingRingTimer);clearTimeout(ringtonePreviewTimer);ringtonePreviewTimer=null;incomingToneTimer=null;incomingRingTimer=null;
 if(incomingRingtoneAudio){incomingRingtoneAudio.pause();incomingRingtoneAudio.removeAttribute("src");incomingRingtoneAudio.load();incomingRingtoneAudio=null;}
 if(ringAudioContext){try{ringAudioContext.close();}catch(e){}ringAudioContext=null;}
 if(ringtoneObjectUrl){URL.revokeObjectURL(ringtoneObjectUrl);ringtoneObjectUrl=null;}
}
function playPresetRingtone(preset){
 const patterns={
  classic:[[880,.2],[0,.12],[880,.2],[0,.65],[880,.2],[0,.12],[880,.2],[0,.9]],
  digital:[[660,.1],[880,.1],[1100,.18],[0,.45],[1100,.1],[880,.1],[660,.18],[0,.75]],
  gentle:[[523,.28],[659,.28],[784,.42],[0,1.05]],
  pulse:[[740,.12],[0,.12],[740,.12],[0,.12],[740,.12],[0,.7]],
  melody:[[659,.2],[784,.2],[988,.3],[784,.2],[659,.35],[0,.8]]
 };
 const pattern=patterns[preset]||patterns.classic;let index=0;
 const tick=()=>{if(!ringAudioContext||ringAudioContext.state!=="running")return;const [frequency,duration]=pattern[index++%pattern.length];if(frequency){const osc=ringAudioContext.createOscillator(),gain=ringAudioContext.createGain();osc.type=preset==="digital"?"square":"sine";osc.frequency.value=frequency;gain.gain.setValueAtTime(.0001,ringAudioContext.currentTime);gain.gain.exponentialRampToValueAtTime(.055,ringAudioContext.currentTime+.015);gain.gain.exponentialRampToValueAtTime(.0001,ringAudioContext.currentTime+duration);osc.connect(gain);gain.connect(ringAudioContext.destination);osc.start();osc.stop(ringAudioContext.currentTime+duration+.02);}incomingToneTimer=setTimeout(tick,duration*1000);};
 tick();
}
async function startRingtone(){
 stopRingtone();
 const preset=localStorage.getItem(RINGTONE_KEY)||"classic";
 if(preset==="custom"){
  try{const clip=await getRingtoneClip();if(!clip?.blob)throw new Error("لم يتم حفظ مقطع مخصص بعد.");ringtoneObjectUrl=URL.createObjectURL(clip.blob);const audio=new Audio();audio.src=ringtoneObjectUrl;incomingRingtoneAudio=audio;audio.preload="auto";if(audio.readyState<1)await new Promise(resolve=>audio.addEventListener("loadedmetadata",resolve,{once:true}));audio.currentTime=clip.start||0;const finish=()=>{if(incomingRingtoneAudio!==audio)return;audio.currentTime=clip.start||0;audio.play().catch(()=>{});};audio.addEventListener("timeupdate",async()=>{if(audio.currentTime>=(clip.end||clip.duration))finish();});audio.addEventListener("ended",finish);await audio.play();return;}catch(e){console.warn("Custom ringtone unavailable",e);localStorage.setItem(RINGTONE_KEY,"classic");}
 }
 try{ringAudioContext=new (window.AudioContext||window.webkitAudioContext)();await ringAudioContext.resume();playPresetRingtone(preset);}catch(e){console.warn("Ringtone unavailable",e);}
}
function ensureIncomingCallModal(){
 let overlay=$("incomingCallModal");if(overlay)return overlay;
 overlay=document.createElement("div");overlay.id="incomingCallModal";overlay.className="modal-overlay incoming-call-overlay";overlay.hidden=true;
 const card=document.createElement("section");card.className="incoming-call-card";
 const icon=document.createElement("div");icon.className="incoming-call-icon";icon.textContent="☎";
 const title=document.createElement("h2");title.id="incomingCallTitle";title.textContent="مكالمة واردة";
 const note=document.createElement("p");note.id="incomingCallNote";note.textContent="يتصل بك صديقك";
 const actions=document.createElement("div");actions.className="incoming-call-actions";
 const decline=document.createElement("button");decline.type="button";decline.className="decline-call";decline.textContent="رفض";decline.addEventListener("click",async()=>answerIncomingCall(false));
 const accept=document.createElement("button");accept.type="button";accept.className="accept-call";accept.textContent="قبول";accept.addEventListener("click",async()=>answerIncomingCall(true));
 actions.append(decline,accept);card.append(icon,title,note,actions);overlay.append(card);document.body.append(overlay);return overlay;
}
function showIncomingCall(m,kind){
 if(activeCallInfo||incomingCallOffer||handledCallOffers.has(String(m.id)))return;
 const offerBits=(m.body||"").split("|");incomingCallOffer={id:m.id,callerId:m.sender_id,callerName:m.sender_name||"صديقك",kind,roomUrl:offerBits[4]||null,meetingId:offerBits[5]||null,createdAt:m.created_at};
 const overlay=ensureIncomingCallModal();$("incomingCallTitle").textContent=kind==="video"?"مكالمة فيديو واردة":"مكالمة صوتية واردة";$("incomingCallNote").textContent=(m.sender_name||"صديقك")+" يتصل بك…";
 overlay.hidden=false;startRingtone();status("مكالمة واردة من "+(m.sender_name||"صديقك"));
}
async function answerIncomingCall(accept){
 const offer=incomingCallOffer;if(!offer)return;
 incomingCallOffer=null;handledCallOffers.add(String(offer.id));stopRingtone();const overlay=$("incomingCallModal");if(overlay)overlay.hidden=true;
 try{
  const result=accept?"accepted":"declined";
  await api("wasel_chat_messages?id=eq."+encodeURIComponent(offer.id)+"&recipient_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({body:[CALL_OFFER_PREFIX,offer.kind,result,String(Date.now()),offer.roomUrl||"",offer.meetingId||""].join("|")})});
 }catch(e){console.warn("Could not update call request",e);}
 if(accept){await selectPerson(offer.callerId);await startCall(offer.kind,true,offer.roomUrl,offer.id,offer.meetingId);}
 else{status("تم رفض المكالمة.");}
}
function formatCallDuration(seconds){const n=Math.max(0,Number(seconds)||0);return String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");}
async function saveCallLog(info){
 if(!info||info.saved)return;info.saved=true;
 const duration=info.joinedAt?Math.max(0,Math.floor((Date.now()-info.joinedAt)/1000)):0;
 const outcome=info.peerJoined?"completed":"missed";
 const body=[CALL_LOG_PREFIX,info.kind,outcome,String(duration)].join("|");
 try{
  await api("wasel_chat_messages",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({room_id:ROOM,sender_id:myId,sender_name:currentName()||"مستخدم",recipient_id:info.peerId,body,image_data:null})});
  if(selectedId===info.peerId)await loadMessages();
 }catch(e){console.warn("Call history could not be saved",e);status("انتهت المكالمة، لكن تعذّر حفظها في سجل الدردشة. تحقق من صلاحيات Supabase.",true);}
}
function ensureCallModal(){
 let overlay=$("callModal");if(overlay)return overlay;
 overlay=document.createElement("div");overlay.id="callModal";overlay.className="modal-overlay call-overlay";overlay.hidden=true;
 const card=document.createElement("section");card.className="call-card";
 const head=document.createElement("div");head.className="call-card-head";
 const title=document.createElement("strong");title.id="callModalTitle";title.textContent="مكالمة Seif Messages";
 const close=document.createElement("button");close.type="button";close.className="call-close";close.textContent="إنهاء";close.addEventListener("click",endCall);
 head.append(title,close);const note=document.createElement("p");note.id="callModalNote";note.className="call-note";
 const mount=document.createElement("div");mount.id="jitsiMount";mount.className="jitsi-mount";
 card.append(head,note,mount);overlay.appendChild(card);overlay.addEventListener("click",e=>{if(e.target===overlay)endCall();});document.body.appendChild(overlay);return overlay;
}
function toggleMiniCall(force){
 const overlay=$("callModal");if(!overlay||!activeCallInfo)return;
 const minimized=typeof force==="boolean"?force:!overlay.classList.contains("is-minimized");
 overlay.classList.toggle("is-minimized",minimized);
 const button=overlay.querySelector(".call-mini-toggle");
 if(button){button.textContent=minimized?"تكبير":"تصغير";button.setAttribute("aria-label",minimized?"تكبير نافذة المكالمة":"تصغير نافذة المكالمة");}
}
let wherebyEmbedPromise=null,callAuthClient=null,callAuthLoading=null;
function loadWherebyEmbed(){
 if(customElements.get("whereby-embed"))return Promise.resolve();
 if(wherebyEmbedPromise)return wherebyEmbedPromise;
 wherebyEmbedPromise=new Promise((resolve,reject)=>{
  const script=document.createElement("script");
  script.src="https://cdn.srv.whereby.com/embed/v3-embed.js";
  script.type="module";
  script.onload=()=>customElements.whenDefined("whereby-embed").then(resolve).catch(()=>reject(new Error("تعذر تهيئة واجهة Whereby.")));
  script.onerror=()=>reject(new Error("تعذر تحميل خدمة Whereby. تحقق من الإنترنت."));
  document.head.appendChild(script);
 });
 return wherebyEmbedPromise;
}
async function ensureCallAuthSession(){
 return getCallSession();
}
async function getCallSession(){
 if(!socialAuthClient)throw new Error("سجّل الدخول أولاً لبدء المكالمة.");
 const {data,error}=await socialAuthClient.auth.getSession();
 if(error)throw error;
 if(!data.session?.access_token||data.session.user?.is_anonymous===true)throw new Error("يلزم تسجيل الدخول بحساب موثّق قبل بدء المكالمة.");
 return data.session;
}
async function createWherebyRoom(kind,peerId){
 const session=await ensureCallAuthSession();
 const requestId=createUuid();
 const response=await fetch(SUPABASE_URL+"/functions/v1/create-whereby-room",{
  method:"POST",
  headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,"Authorization":"Bearer "+session.access_token},
  body:JSON.stringify({kind,peer_user_id:peerId,request_id:requestId})
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.error||"تعذر إنشاء غرفة المكالمة.");
 if(!result.roomUrl||!result.meetingId)throw new Error("لم تصل بيانات غرفة المكالمة بشكل صحيح.");
 return result;
}
async function endWherebyRoom(meetingId){
 if(!meetingId)return;
 const session=await ensureCallAuthSession();
 const response=await fetch(SUPABASE_URL+"/functions/v1/end-whereby-room",{
  method:"POST",
  headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,"Authorization":"Bearer "+session.access_token},
  body:JSON.stringify({meeting_id:meetingId})
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.error||"تعذر إنهاء غرفة Whereby.");
 return result;
}
async function testCallConnection(kind){
 if(!navigator.mediaDevices?.getUserMedia){status("هذا المتصفح لا يدعم اختبار الميكروفون والكاميرا عبر اتصال آمن HTTPS.",true);return false;}
 let stream=null;
 try{
  status("جارٍ اختبار الميكروفون"+(kind==="video"?" والكاميرا":"")+" والاتصال…");
  stream=await navigator.mediaDevices.getUserMedia({audio:true,video:kind==="video"});
  const audioOk=stream.getAudioTracks().some(t=>t.readyState==="live");
  const videoOk=kind!=="video"||stream.getVideoTracks().some(t=>t.readyState==="live");
  await loadWherebyEmbed();
  stream.getTracks().forEach(t=>t.stop());stream=null;
  const summary="نتيجة الاختبار:\nالميكروفون: "+(audioOk?"جاهز":"غير متاح")+"\n"+(kind==="video"?"الكاميرا: "+(videoOk?"جاهزة":"غير متاحة")+"\n":"")+"خدمة الاتصال: تم تحميلها بنجاح.\n\nهل تريد بدء المكالمة؟";
  if(!audioOk||!videoOk){showWaselToast(summary);return false;}
  return await waselConfirm(summary);
 }catch(error){
  if(stream)stream.getTracks().forEach(t=>t.stop());
  const message=error?.name==="NotAllowedError"?"لم تسمح للمتصفح باستخدام الميكروفون أو الكاميرا.":error?.name==="NotFoundError"?"لم يتم العثور على جهاز صوت أو كاميرا مناسب.":("فشل الاختبار: "+(error.message||"خطأ غير معروف"));
  status(message,true);showWaselToast(message+"\nتحقق من أذونات الموقع والأجهزة ثم أعد المحاولة.");return false;
 }
}
async function startCall(kind,isIncoming=false,sharedRoomUrl=null,incomingOfferId=null,sharedMeetingId=null){
 if(selectedId&&!canContact(selectedId)){contactRestrictionNotice();return;}
 if(!selectedId||selectedId===myId){status("اختر صديقًا من قائمة الأشخاص أولًا.",true);return;}
 const person=people.find(p=>p.user_id===selectedId);if(!person){status("لم يتم العثور على جهة الاتصال. حدّث قائمة الأشخاص أولًا.",true);return;}
 if(activeCallApi||activeCallInfo){status("هناك مكالمة جارية بالفعل.",true);return;}
 if(!isIncoming&&!await testCallConnection(kind)){status("تم إلغاء المكالمة قبل الاتصال.",true);return;}
 const peerId=selectedId;
 let roomUrl=sharedRoomUrl,meetingId=sharedMeetingId;
 if(!isIncoming){
  try{
   status("جارٍ إنشاء غرفة مكالمة آمنة…");
   const room=await createWherebyRoom(kind,peerId);
   roomUrl=room.roomUrl;meetingId=room.meetingId;
  }catch(e){status(e.message||"تعذر إنشاء غرفة المكالمة.",true);return;}
 }
 if(!roomUrl){status("رابط غرفة المكالمة غير متاح. اطلب مكالمة جديدة.",true);return;}
 let offerMessageId=incomingOfferId||null;
 if(!isIncoming){
  try{
   const inserted=await api("wasel_chat_messages",{method:"POST",headers:{"Prefer":"return=representation"},body:JSON.stringify({room_id:ROOM,sender_id:myId,sender_name:currentName()||"مستخدم",recipient_id:peerId,body:[CALL_OFFER_PREFIX,kind,"ringing",String(Date.now()),roomUrl,meetingId].join("|"),image_data:null})});
   offerMessageId=inserted?.[0]?.id||null;
  }catch(e){status("تعذر إرسال طلب المكالمة: "+e.message,true);try{await endWherebyRoom(meetingId);}catch(_){}return;}
 }
 const overlay=ensureCallModal();overlay.hidden=false;overlay.classList.remove("is-minimized");
 $("callModalTitle").textContent=(kind==="video"?"مكالمة فيديو مع ":"مكالمة صوتية مع ")+(person.display_name||"صديقك");
 $("callModalNote").textContent=isIncoming?"جارٍ الانضمام إلى المكالمة…":"تم إرسال طلب المكالمة؛ جارٍ انتظار الرد…";
 const mount=$("jitsiMount");mount.replaceChildren();status(isIncoming?"جارٍ الانضمام إلى المكالمة…":"تم إرسال طلب المكالمة؛ جارٍ الاتصال…");
 activeCallInfo={peerId,peerName:person.display_name||"صديقك",kind,roomUrl,meetingId,offerMessageId,startedAt:Date.now(),joinedAt:0,peerJoined:false,saved:false,isRoomOwner:!isIncoming};
 clearInterval(callSignalTimer);callSignalTimer=null;
 if(offerMessageId){
  callSignalTimer=setInterval(async()=>{
   const info=activeCallInfo;if(!info||info.offerMessageId!==offerMessageId)return;
   try{
    const rows=await api("wasel_chat_messages?select=body&id=eq."+encodeURIComponent(offerMessageId));
    const bits=(rows[0]?.body||"").split("|");
    if(bits[2]==="ended"){
     status("أنهى الطرف الآخر المكالمة.");
     await endCall(true);return;
    }
    if(bits[2]==="accepted"&&!info.peerJoined){
     info.peerJoined=true;$("callModalNote").textContent="قبل صديقك المكالمة. يمكنكما التحدث الآن.";
    }
    if(bits[2]==="declined"||bits[2]==="missed"){
     status(bits[2]==="declined"?"رفض الطرف الآخر المكالمة.":"لم يتم الرد على المكالمة.",true);
     await endCall(true);return;
    }
    if(!info.peerJoined&&Date.now()-info.startedAt>45000){
     status("انتهت مهلة انتظار رد الطرف الآخر.",true);
     try{await api("wasel_chat_messages?id=eq."+encodeURIComponent(offerMessageId)+"&recipient_id=eq."+encodeURIComponent(peerId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({body:[CALL_OFFER_PREFIX,info.kind,"missed",String(Date.now()),info.roomUrl,info.meetingId].join("|")})});}catch(e){}
     await endCall();
    }
   }catch(e){console.warn("Call signal check failed",e);}
  },2500);
 }
 try{
  await loadWherebyEmbed();
  if(overlay.hidden||!activeCallInfo)return;
  const embed=document.createElement("whereby-embed");
  embed.setAttribute("room",roomUrl);
  embed.setAttribute("displayName",(currentName()||"مستخدم").slice(0,100));
  embed.setAttribute("screenshare","on");
  embed.setAttribute("chat","off");
  embed.setAttribute("people","on");
  embed.setAttribute("participantCount","on");
  if(kind==="audio")embed.setAttribute("video","off");
  embed.addEventListener("join",async()=>{
   if(!activeCallInfo)return;
   activeCallInfo.joinedAt=Date.now();status("أنت داخل المكالمة.");
   $("callModalNote").textContent="مدة المكالمة "+formatCallDuration(0);
   clearInterval(callClockTimer);
   callClockTimer=setInterval(()=>{if(activeCallInfo&&activeCallInfo.joinedAt)$("callModalNote").textContent="مدة المكالمة "+formatCallDuration(Math.floor((Date.now()-activeCallInfo.joinedAt)/1000));},1000);
  });
  embed.addEventListener("participant_join",async()=>{
   if(activeCallInfo){activeCallInfo.peerJoined=true;$("callModalNote").textContent="انضم صديقك إلى المكالمة.";}
  });
  embed.addEventListener("participant_leave",async()=>{
   if(activeCallInfo&&activeCallInfo.peerJoined){status("غادر الطرف الآخر المكالمة.");endCall(true);}
  });
  embed.addEventListener("connection_status_change",event=>{
   if(event.detail?.status==="unstable")status("الاتصال غير مستقر؛ نحاول استعادته…",true);
   else if(event.detail?.status==="stable")status("عاد الاتصال بشكل مستقر.");
  });
  embed.addEventListener("leave",async()=>{
   if(activeCallInfo)endCall();
  });
  activeCallApi=embed;
  mount.replaceChildren(embed);
 }catch(e){status("تعذر بدء المكالمة: "+e.message,true);await endCall();}
}
async function endCall(remoteEnded=false){
 const info=activeCallInfo;activeCallInfo=null;clearInterval(callClockTimer);callClockTimer=null;clearInterval(callSignalTimer);callSignalTimer=null;
 if(info?.offerMessageId&&!remoteEnded){
  try{await api("wasel_chat_messages?id=eq."+encodeURIComponent(info.offerMessageId)+"&room_id=eq."+encodeURIComponent(ROOM),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({body:[CALL_OFFER_PREFIX,info.kind,"ended",String(Date.now()),info.roomUrl||"",info.meetingId||""].join("|")})});}
  catch(error){console.warn("Could not notify the other participant that the call ended",error);}
 }
 const embed=activeCallApi;activeCallApi=null;
 if(embed){try{embed.leaveRoom?.();}catch(e){}}
 if(info?.isRoomOwner&&info.meetingId){
  try{await endWherebyRoom(info.meetingId);}
  catch(e){console.warn("Whereby room cleanup failed; it will expire automatically.",e);}
 }
 const overlay=$("callModal");if(overlay){overlay.hidden=true;overlay.classList.remove("is-minimized");}
 const mount=$("jitsiMount");if(mount)mount.replaceChildren();
 if(info)await saveCallLog(info);
 status("انتهت المكالمة.");
}
// End the active call when the tab, browser, or app page is closed or navigated away.
function terminateCallOnPageExit(){
 const info=activeCallInfo;
 if(!info)return;
 activeCallInfo=null;
 clearInterval(callClockTimer);callClockTimer=null;
 clearInterval(callSignalTimer);callSignalTimer=null;
 if(info.offerMessageId){
  try{
   fetch(API+"wasel_chat_messages?id=eq."+encodeURIComponent(info.offerMessageId)+"&room_id=eq."+encodeURIComponent(ROOM),{
    method:"PATCH",headers,
    body:JSON.stringify({body:[CALL_OFFER_PREFIX,info.kind,"ended",String(Date.now())].join("|")}),
    keepalive:true
   }).catch(()=>{});
  }catch(e){}
 }
 const embed=activeCallApi;activeCallApi=null;
 if(embed){try{embed.leaveRoom?.();}catch(e){}}
}
window.addEventListener("pagehide",terminateCallOnPageExit);
window.addEventListener("beforeunload",terminateCallOnPageExit);

async function openCallsHistory(){
 let overlay=$("callsHistoryModal");
 if(!overlay){
  overlay=document.createElement("div");overlay.id="callsHistoryModal";overlay.className="modal-overlay calls-history-overlay";
  const card=document.createElement("section");card.className="calls-history-card";
  const head=document.createElement("div");head.className="calls-history-head";
  const title=document.createElement("h2");title.textContent="سجل المكالمات";
  const close=document.createElement("button");close.type="button";close.className="call-close";close.textContent="إغلاق";close.addEventListener("click",async()=>overlay.hidden=true);
  head.append(title,close);const list=document.createElement("div");list.id="callsHistoryList";list.className="calls-history-list";card.append(head,list);overlay.append(card);overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.hidden=true;});document.body.append(overlay);
 }
 overlay.hidden=false;const list=$("callsHistoryList");list.textContent="جارٍ تحميل سجل المكالمات…";
 try{
  const rows=await api("wasel_chat_messages?select=id,sender_id,sender_name,recipient_id,body,created_at&room_id=eq."+ROOM+"&body=like."+encodeURIComponent(CALL_LOG_PREFIX+"*")+"&order=created_at.desc&limit=100");
  list.replaceChildren();
  const relevant=rows.filter(m=>m.sender_id===myId||m.recipient_id===myId);
  if(!relevant.length){list.textContent="لا توجد مكالمات مسجلة بعد.";return;}
  for(const m of relevant){
   const bits=(m.body||"").split("|");if(bits[0]!==CALL_LOG_PREFIX)continue;
   const item=document.createElement("button");item.type="button";item.className="call-history-item";
   const icon=document.createElement("span");icon.className="call-history-icon";icon.textContent=bits[1]==="video"?"▣":"☎";
   const details=document.createElement("span");details.className="call-history-details";
   const title=document.createElement("strong");title.textContent=(bits[1]==="video"?"مكالمة فيديو":"مكالمة صوتية")+" · "+(bits[2]==="completed"?"تمت":"لم يتم الرد");
   const sub=document.createElement("small");const peer=m.sender_id===myId?m.recipient_id:m.sender_id;const person=people.find(p=>p.user_id===peer);sub.textContent=(person?.display_name||m.sender_name||"جهة اتصال")+" · "+timeLabel(m.created_at)+(bits[2]==="completed"?" · "+formatCallDuration(bits[3]):"");
   details.append(title,sub);item.append(icon,details);item.addEventListener("click",async()=>{overlay.hidden=true;selectPerson(peer);});list.append(item);
  }
 }catch(e){list.textContent="تعذّر تحميل سجل المكالمات. تحقق من صلاحيات قراءة الرسائل في Supabase.";}
}

const UI_ICON_PATHS={"chevron":"<path d=\"m7 10 5 5 5-5\"/>","status":"<circle cx=\"12\" cy=\"12\" r=\"8\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>","edit":"<path d=\"m14 5 5 5M4 20l4-.8L19 8a2 2 0 0 0-3-3L5 16Z\"/>","more":"<circle cx=\"12\" cy=\"5\" r=\"1\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/><circle cx=\"12\" cy=\"19\" r=\"1\"/>","search":"<circle cx=\"10\" cy=\"10\" r=\"7\"/><path d=\"m15 15 5 5\"/>","phone":"<path d=\"M7 3H5a2 2 0 0 0-2 2 16 16 0 0 0 14 14 2 2 0 0 0 2-2v-2l-5-2-2 2a12 12 0 0 1-5-5l2-2Z\"/>","video":"<rect x=\"3\" y=\"6\" width=\"13\" height=\"12\" rx=\"2\"/><path d=\"m16 10 5-3v10l-5-3\"/>","mail":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"m4 7 8 6 8-6\"/>","paperclip":"<path d=\"m8 12 7-7a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l8-8\"/>","image":"<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"/><circle cx=\"8\" cy=\"9\" r=\"1.5\"/><path d=\"m21 15-5-5L5 20\"/>","camera":"<path d=\"M4 7h3l2-3h6l2 3h3v13H4Z\"/><circle cx=\"12\" cy=\"13\" r=\"4\"/>","file":"<path d=\"M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6\"/>","music":"<path d=\"M9 18V5l12-2v13\"/><circle cx=\"6\" cy=\"18\" r=\"3\"/><circle cx=\"18\" cy=\"16\" r=\"3\"/>","pin":"<path d=\"m16 3 5 5-4 1-4 4 2 5-2 2-4-6-5-1 4-4 1-4Z\"/>","contact":"<circle cx=\"12\" cy=\"7\" r=\"4\"/><path d=\"M4 21a8 8 0 0 1 16 0\"/>","poll":"<path d=\"M4 19h16M6 16V9m6 7V4m6 12v-5\"/>","chat":"<path d=\"M20 11.5a7.5 7.5 0 0 1-8 7.5 8.6 8.6 0 0 1-3.7-.8L4 20l1.3-3.5A7.2 7.2 0 0 1 4 12c0-4.4 3.6-8 8-8s8 3.1 8 7.5Z\"/>","people":"<circle cx=\"9\" cy=\"8\" r=\"3.5\"/><path d=\"M2 20a7 7 0 0 1 14 0M16 5a3.5 3.5 0 0 1 0 7M18 14a5 5 0 0 1 4 5\"/>","settings":"<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19 15 21 16l-2 3-2-1-2 1v2h-4v-2l-2-1-2 1-2-3 2-1v-2l-2-1 2-3 2 1 2-1V7h4v2l2 1 2-1 2 3-2 1Z\"/>","send":"<path d=\"m22 2-7 20-4-9-9-4Z\"/><path d=\"M22 2 11 13\"/>","mic":"<rect x=\"9\" y=\"3\" width=\"6\" height=\"12\" rx=\"3\"/><path d=\"M5 11a7 7 0 0 0 14 0M12 18v3m-4 0h8\"/>","bell":"<path d=\"M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4\"/>","bellOff":"<path d=\"M18 8a6 6 0 0 0-11-3M6 8c0 7-3 7-3 9h14M10 21h4M3 3l18 18\"/>","star":"<path d=\"m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z\"/>","close":"<path d=\"m6 6 12 12M18 6 6 18\"/>","smile":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01\"/>","reply":"<path d=\"M9 14 4 9l5-5\"/><path d=\"M4 9h9a7 7 0 0 1 7 7v2\"/>","sun":"<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42\"/>"};
function uiIcon(name,cls="ui-icon"){const path=UI_ICON_PATHS[name];if(!path)return "";return '<svg class="'+cls+'" aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';}
function parseEmoji(root){if(root&&window.twemoji)window.twemoji.parse(root,{base:"https://cdn.jsdelivr.net/npm/twemoji@14.0.2/assets/",folder:"svg",ext:".svg"});}
function setupExtras(){
 installEnhancementToolbar();
 const capsuleTools=document.querySelector(".composer-tools");
 if(capsuleTools){const capsuleButton=document.createElement("button");capsuleButton.type="button";capsuleButton.id="timeCapsuleButton";capsuleButton.className="attach-button time-capsule-trigger";capsuleButton.textContent="✦ كبسولة الوقت";capsuleButton.title="إرسال رسالة تُفتح لاحقاً";capsuleButton.addEventListener("click",sendTimeCapsule);capsuleTools.insertBefore(capsuleButton,capsuleTools.querySelector(".composerhint"));}
 const attach=$("attachmentToggle"),menu=$("attachmentMenu"),form=$("messageForm"),field=$("messageText");
 if(attach&&form&&field&&attach.parentElement!==form)form.insertBefore(attach,field);
 if(attach&&!attach.dataset.ready){attach.dataset.ready="1";attach.addEventListener("click",async()=>{menu.hidden=!menu.hidden;attach.setAttribute("aria-expanded",String(!menu.hidden));attach.classList.toggle("is-active",!menu.hidden);});}
 [$("chatDocument"),$("chatAudio")].forEach(input=>input?.addEventListener("change",async()=>{if(input.files?.[0])status("إرسال الملفات غير مفعّل بعد؛ نحتاج ربط Supabase Storage.",true);input.value="";}));
 $("cameraImage")?.addEventListener("change",e=>{if(e.target.files?.[0])sendImage(e.target.files[0]);e.target.value="";});
 menu?.querySelectorAll("[data-attachment]").forEach(b=>b.addEventListener("click",async()=>{menu.hidden=true;if(b.dataset.attachment==="location")status("مشاركة الموقع غير مفعّلة بعد.");else if(b.dataset.attachment==="contact")status("مشاركة جهات الاتصال غير مفعّلة بعد.");else status("إنشاء استطلاع رأي يحتاج جداول خاصة في قاعدة البيانات.");}));
 document.querySelectorAll(".head-icon").forEach(b=>{if(b.dataset.ready)return;b.dataset.ready="1";b.addEventListener("click",async()=>{if(b.id==="chatMenuButton"){const m=$("chatMenu");m.hidden=!m.hidden;b.setAttribute("aria-expanded",String(!m.hidden));return;}startCall(b.id==="videoCall"?"video":"audio");});});
 const callsButton=$("callsHistoryButton");if(callsButton&&!callsButton.dataset.ready){callsButton.dataset.ready="1";callsButton.addEventListener("click",openCallsHistory);}
 $("chatMenu")?.querySelectorAll("[data-menu-action]").forEach(b=>{if(b.dataset.ready)return;b.dataset.ready="1";b.addEventListener("click",async()=>handleChatMenu(b.dataset.menuAction));});
 const tools=document.querySelector(".composer-tools");
 if(!$("emojiPicker")){
  const b=document.createElement("button");b.type="button";b.id="emojiPicker";b.className="attach-button emoji-trigger";b.innerHTML=uiIcon("smile");b.title="كل الإيموجيات";b.setAttribute("aria-label","فتح لوحة الإيموجي");
  b.addEventListener("click",async()=>{let panel=$("emojiPanel");if(panel){panel.remove();b.classList.remove("is-active");return;}b.classList.add("is-active");panel=document.createElement("section");panel.id="emojiPanel";panel.className="emoji-panel emoji-picker-full";panel.setAttribute("aria-label","لوحة الإيموجي");
   const search=document.createElement("input");search.type="search";search.className="emoji-search";search.placeholder="ابحث في الإيموجيات…";search.setAttribute("aria-label","ابحث في الإيموجيات");panel.appendChild(search);
   const tabs=document.createElement("div");tabs.className="emoji-tabs";panel.appendChild(tabs);
   const grid=document.createElement("div");grid.className="emoji-grid";panel.appendChild(grid);
   const categories=[
    ["وجوه","😀 😃 😄 😁 😆 😅 😂 🤣 🥲 🥹 ☺️ 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🥸 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 ☹️ 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🫣 🤭 🫢 🤫 🤥 😶 😐 😑 😬 🫠 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕"],
    ["قلوب","❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 🩷 🩵 🩶 💔 ❤️‍🔥 ❤️‍🩹 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 ♥️ 💌 💋 💑 💏 🫶"],
    ["حيوانات","🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐻‍❄️ 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐒 🐔 🐧 🐦 🐤 🐣 🐥 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🪱 🐛 🦋 🐌 🐞 🐜 🪰 🪲 🪳 🦟 🦗 🕷️ 🕸️ 🦂 🐢 🐍 🦎 🦖 🦕 🐙 🦑 🦐 🦞 🦀 🐡 🐠 🐟 🐬 🐳 🐋 🦈 🐊 🐅 🐆 🦓 🦍 🦧 🦣 🐘 🦛 🦏 🐪 🐫 🦒 🦘 🦬 🐃 🐂 🐄 🐎 🐖 🐏 🐑 🦙 🐐 🦌 🐕 🦮 🐕‍🦺 🐩 🐈 🐈‍⬛ 🪶 🐓 🦃 🦤 🦚 🦜 🦢 🦩 🕊️ 🐇 🦝 🦨 🦡 🦫 🦦 🦥 🐁 🐀 🐿️ 🦔"],
    ["الطقس والطبيعة","🌱 🌿 ☘️ 🍀 🎍 🪴 🌵 🌴 🌳 🌲 🌾 🌷 🌹 🥀 🌺 🌸 🌼 🌻 🌞 🌝 🌛 🌜 🌚 🌕 🌖 🌗 🌘 🌑 🌒 🌓 🌔 🌙 🌎 🌍 🌏 🪐 💫 ⭐ 🌟 ✨ ⚡ ☄️ 💥 🔥 🌪️ 🌈 ☀️ 🌤️ ⛅ 🌥️ ☁️ 🌦️ 🌧️ ⛈️ 🌩️ 🌨️ ❄️ ☃️ ⛄ 🌬️ 💨 💧 💦 ☔ ☂️ 🌊 🌫️"],
    ["طعام وشراب","🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🫒 🥑 🍆 🥔 🥕 🌽 🌶️ 🫑 🥒 🥬 🥦 🧄 🧅 🍄 🥜 🌰 🍞 🥐 🥖 🫓 🥨 🥯 🥞 🧇 🧀 🍖 🍗 🥩 🥓 🍔 🍟 🍕 🌭 🥪 🌮 🌯 🫔 🥙 🧆 🥚 🍳 🥘 🍲 🥣 🥗 🍿 🧈 🧂 🥫 🍱 🍘 🍙 🍚 🍛 🍜 🍝 🍠 🍢 🍣 🍤 🍥 🥮 🍡 🥟 🥠 🥡 🦪 🍦 🍧 🍨 🍩 🍪 🎂 🍰 🧁 🥧 🍫 🍬 🍭 🍮 🍯 🍼 🥛 ☕ 🫖 🍵 🍶 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🧉 🧃 🧋"],
    ["أنشطة وألعاب","⚽ 🏀 🏈 ⚾ 🥎 🎾 🏐 🏉 🥏 🎱 🪀 🏓 🏸 🏒 🏑 🥍 🏏 🪃 🥅 ⛳ 🪁 🏹 🎣 🤿 🥊 🥋 🎽 🛹 🛼 🛷 ⛸️ 🥌 🎿 ⛷️ 🏂 🏋️ 🤼 🤸 ⛹️ 🤺 🤾 🏌️ 🏇 🧘 🏄 🏊 🚴 🚵 🧗 🏆 🥇 🥈 🥉 🏅 🎖️ 🏵️ 🎗️ 🎫 🎟️ 🎪 🤹 🎭 🩰 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🪘 🎷 🎺 🎸 🪕 🎻 🎲 ♟️ 🎯 🎳 🎮 🕹️ 🧩"],
    ["السفر والأشياء","🚗 🚕 🚙 🚌 🚎 🏎️ 🚓 🚑 🚒 🚐 🛻 🚚 🚛 🚜 🛵 🏍️ 🚲 🛴 🛹 🚏 🛣️ 🛤️ 🚦 🚥 🛑 🚧 ⚓ ⛵ 🚤 🛳️ ⛴️ 🚢 ✈️ 🛩️ 🛫 🛬 🪂 💺 🚁 🚟 🚠 🚡 🛰️ 🚀 🛸 🌋 🗻 🏕️ 🏖️ 🏜️ 🏝️ 🏞️ 🏟️ 🏛️ 🏗️ 🧱 🏠 🏡 🏢 🏣 🏥 🏦 🏨 🏪 🏫 🏬 🏭 🏯 🏰 💒 🗼 🗽 ⛪ 🕌 🛕 🕍 ⛩️ 🕋 ⛲ 🌁 🌃 🌆 🌇 🌉 🎆 🎇 🌌"],
    ["رموز وأعلام","❤️‍🔥 💯 💢 💬 👁️‍🗨️ 🗨️ 🗯️ 💭 💤 🔔 🔕 🎵 🎶 🏧 🚮 🚰 ♿ 🚹 🚺 🚻 🚼 🚾 🛂 🛃 🛄 🛅 ⚠️ 🚸 ⛔ 🚫 🚳 🚭 🚯 🚱 🚷 📵 🔞 ☢️ ☣️ ⬆️ ↗️ ➡️ ↘️ ⬇️ ↙️ ⬅️ ↖️ ↕️ ↔️ 🔄 🔃 🔙 🔚 🔛 🔜 🔝 🛐 ⚛️ 🕉️ ✡️ ☸️ ☯️ ✝️ ☦️ ☪️ ☮️ 🕎 🔯 🪯 ♈ ♉ ♊ ♋ ♌ ♍ ♎ ♏ ♐ ♑ ♒ ♓ 🔀 🔁 🔂 ▶️ ⏸️ ⏹️ ⏺️ ⏭️ ⏮️ 🔼 🔽 ⏫ ⏬ ➕ ➖ ➗ ✖️ ♾️ 💲 💱 ™️ ©️ ®️ 〰️ ➰ ➿ ✔️ ☑️ 🔘 ⚪ ⚫ 🔴 🟠 🟡 🟢 🔵 🟣 🟤 🟥 🟧 🟨 🟩 🟦 🟪 🟫 ⬛ ⬜ 🔶 🔷 🔸 🔹 🔺 🔻 💠 🔈 🔉 🔊 🔇 🔍 🔎 🔒 🔓 🔑 🗝️ 🧿 🔮 🪬 🎃 🎄 🎁 🎈 🎉 🎊 🪅 🪩 🧨"]
   ];
   const addEmoji=(emoji)=>{const x=document.createElement("button");x.type="button";x.className="emoji-choice";x.dataset.emoji=emoji;x.textContent=emoji;x.title=emoji;x.setAttribute("aria-label",emoji);x.addEventListener("click",async()=>{const field=$("messageText");const start=field.selectionStart??field.value.length,end=field.selectionEnd??field.value.length;field.value=field.value.slice(0,start)+emoji+field.value.slice(end);field.setSelectionRange(start+emoji.length,start+emoji.length);field.dispatchEvent(new Event("input",{bubbles:true}));field.focus();});grid.appendChild(x);};
   const draw=(filter="",category=0)=>{grid.replaceChildren();const term=filter.trim().toLocaleLowerCase();const all=categories.flatMap(c=>c[1].split(" ").map(e=>e.trim()).filter(Boolean)).filter((e,i,a)=>a.indexOf(e)===i);const keywords=[{words:["ثلج","ثلجي","snow","برد","ice"],emojis:["❄️","☃️","⛄","🌨️","🥶"]},{words:["حيوان","حيوانات","حيوانات أليفة","animal","animals"],category:2},{words:["قلب","قلوب","حب","heart","hearts","love"],category:1},{words:["وجه","وجوه","ضحك","بكاء","وجه سعيد","face","faces","smile"],category:0},{words:["طقس","طبيعة","مطر","شمس","weather","nature","rain"],category:3},{words:["طعام","أكل","فاكهة","food","fruit"],category:4},{words:["رياضة","لعبة","ألعاب","sport","game"],category:5},{words:["سيارة","سفر","طائرة","travel","car"],category:6},{words:["رمز","رموز","علم","أعلام","symbol","flag"],category:7}];let list;if(term){const exact=keywords.find(k=>k.words.includes(term));if(exact)list=exact.emojis||categories[exact.category][1].split(" ").filter(Boolean);else list=all.filter(e=>e.includes(term));}else list=categories[category][1].split(" ").filter(Boolean);list.forEach(addEmoji);if(!list.length){const empty=document.createElement("p");empty.className="emoji-empty";empty.textContent="جرّب البحث عن: ثلج، حيوانات، قلوب، وجوه، طقس.";grid.appendChild(empty);}if(window.twemoji)window.twemoji.parse(grid,{base:"https://cdn.jsdelivr.net/npm/twemoji@14.0.2/assets/",folder:"svg",ext:".svg"});};
   categories.forEach((c,i)=>{const t=document.createElement("button");t.type="button";t.className="emoji-tab";t.textContent=c[0];t.addEventListener("click",async()=>{tabs.querySelectorAll("button").forEach(n=>n.classList.toggle("active",n===t));search.value="";draw("",i);});tabs.appendChild(t);if(i===0)t.classList.add("active");});
   search.addEventListener("input",async()=>{tabs.querySelectorAll("button").forEach(n=>n.classList.remove("active"));draw(search.value);});
   draw();form.insertAdjacentElement("beforebegin",panel);search.focus();
  });form.insertBefore(b,field);
 }
 if(!$("replyPreview")){const p=document.createElement("div");p.id="replyPreview";p.className="reply-preview";p.hidden=true;const label=document.createElement("span");label.id="replyPreviewText";p.appendChild(label);const cancel=document.createElement("button");cancel.type="button";cancel.innerHTML=uiIcon("close");cancel.setAttribute("aria-label","إلغاء الرد");cancel.addEventListener("click",clearReply);p.appendChild(cancel);form.parentElement.insertBefore(p,form);}
}
function playSound(){if(localStorage.getItem(SOUND_KEY)==="off")return;try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;const c=new C(),o=c.createOscillator(),g=c.createGain();o.type="sine";o.frequency.value=740;g.gain.setValueAtTime(.0001,c.currentTime);g.gain.exponentialRampToValueAtTime(.08,c.currentTime+.015);g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+.16);o.connect(g);g.connect(c.destination);o.start();o.stop(c.currentTime+.17);o.onended=()=>c.close();}catch(e){}}
async function enableNotifications(){if(!("Notification"in window)){status("هذا المتصفح لا يدعم إشعارات الرسائل.",true);return false;}if(!window.isSecureContext){status("الإشعارات تحتاج اتصالًا آمنًا HTTPS.",true);return false;}try{let p=Notification.permission;if(p!=="granted")p=await Notification.requestPermission();if(p==="granted"){localStorage.setItem(NOTIFY_KEY,"on");syncNotificationButton();status("الإشعارات مفعّلة على هذا الجهاز ما دام الموقع يعمل في الخلفية.");return true;}localStorage.setItem(NOTIFY_KEY,"off");syncNotificationButton();status("لم يُسمح بالإشعارات. اسمح بها من إعدادات الموقع في المتصفح.",true);return false;}catch(e){status("تعذر تفعيل الإشعارات: "+e.message,true);return false;}}
function syncNotificationButton(){const b=$("notificationsButton");if(!b)return;const granted=("Notification"in window)&&Notification.permission==="granted"&&localStorage.getItem(NOTIFY_KEY)==="on";b.classList.toggle("is-enabled",granted);b.setAttribute("aria-pressed",String(granted));b.title=granted?"الإشعارات مفعّلة — اضغط لإيقافها":"تفعيل إشعارات الرسائل";b.setAttribute("aria-label",b.title);}
function notifyIncoming(m){if(!JSON.parse(localStorage.getItem(MUTE_KEY)||"{}")[m.sender_id])playSound();if(localStorage.getItem(NOTIFY_KEY)==="on"&&!JSON.parse(localStorage.getItem(MUTE_KEY)||"{}")[m.sender_id]&&"Notification"in window&&Notification.permission==="granted"&&(document.visibilityState!=="visible"||!selectedId||selectedId!==m.sender_id)){try{new Notification(m.sender_name||"رسالة جديدة",{body:m.body||"أرسل صورة",icon:"icon.svg",tag:"seif-msg-"+m.id});}catch(e){}}}
async function savePhoto(file){if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>100*1024){status("اختر صورة JPG أو PNG أو WEBP بحجم لا يتجاوز 100KB.",true);return;}const reader=new FileReader();reader.onload=async()=>{const photo=String(reader.result);localStorage.setItem(PHOTO_KEY,photo);try{await api("wasel_chat_people?user_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({avatar_data:photo})});renderPeople();$("chatAvatar").textContent=initials(currentName());status("تم حفظ صورتك في هذا المتصفح وقائمة الأشخاص.");}catch(e){status("حُفظت الصورة محليًا، لكن قاعدة البيانات تحتاج تحديث schema.sql: "+e.message,true);}};reader.readAsDataURL(file);}
async function savePresence(){
 if(!currentName()||(!legacyMode&&!socialAuthSession?.user?.id))return;
 if(localStorage.getItem(GHOST_KEY)==="on")return;
 if(!legacyMode){
  const profile={id:myId,display_name:currentName(),bio:localStorage.getItem(BIO_KEY)||""};
  await api("profiles?on_conflict=id",{method:"POST",headers:{"Prefer":"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(profile)});
 }
 const presence={user_id:myId,display_name:currentName(),room_id:ROOM,last_seen:new Date().toISOString()};
 if(!legacyMode)presence.account_id=myId;
 if(currentPhoto())presence.avatar_data=currentPhoto();
 await api("wasel_chat_people?on_conflict=user_id",{method:"POST",headers:{"Prefer":"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(presence)});
}
async function loadPeople(){
 people=await api("wasel_chat_people?select=user_id,user_number,display_name,last_seen,room_id,avatar_data,is_typing,typing_to,presence_mode,is_verified,badge_type,is_hidden&room_id=eq."+ROOM+"&order=last_seen.desc&limit=300");if(!window.seifIsOwner){const hiddenForMe=new Set(window.seifHiddenFromViewer||[]);people=people.filter(p=>(!p.is_hidden||p.user_id===myId)&&(!hiddenForMe.has(p.user_id)||p.user_id===myId));}if(selectedId&&selectedId!==myId&&!window.seifIsOwner&&!people.some(p=>p.user_id===selectedId)){selectedId=null;localStorage.removeItem(SELECTED_KEY);messages=[];lastSignature="";renderMessages();}if(myId===DOTS_ACCOUNT_ID||myId===ROUA_ID)people=people.filter(p=>!((myId===DOTS_ACCOUNT_ID&&p.user_id===ROUA_ID)||(myId===ROUA_ID&&p.user_id===DOTS_ACCOUNT_ID)));myUserNumber=String(people.find(p=>p.user_id===myId)?.user_number||"");
 try{const recent=await api("wasel_chat_messages?select=id,sender_id,recipient_id,body,created_at,read_at,delivered_at,deleted_at,room_id&room_id=eq."+ROOM+"&order=created_at.desc&limit=180");lastMessagesByUser={};for(const m of recent){const other=m.sender_id===myId?m.recipient_id:m.sender_id;if(!other||other===myId||lastMessagesByUser[other])continue;lastMessagesByUser[other]=m;}}catch(e){console.warn("Last-message previews unavailable",e);lastMessagesByUser={};}
 // Render the people list before loading optional unread counters. A message-query
 // failure must never make the entire people directory disappear.
 unreadCounts={};
 renderPeople();updateChatSubtitle();
 try{
  const unread=await api("wasel_chat_messages?select=id,sender_id&recipient_id=eq."+encodeURIComponent(myId)+"&read_at=is.null&deleted_at=is.null&room_id=eq."+ROOM+"&limit=250");
  unreadCounts={};for(const m of unread)unreadCounts[m.sender_id]=(unreadCounts[m.sender_id]||0)+1;
  renderPeople();
 }catch(error){console.warn("Unread counters unavailable; keeping people list visible",error);}
}
const USER_NAME_PALETTE={
 dark:["#00F5D4","#C084FC","#FBBF24","#FF7A90","#38BDF8"],
 light:["#00897B","#7E22CE","#B45309","#E11D48","#0284C7"]
};
function userNameColor(user){
 const key=String(user?.user_id||user?.display_name||"user");let hash=2166136261;
 for(let i=0;i<key.length;i++){hash^=key.charCodeAt(i);hash=Math.imul(hash,16777619);}
 const palette=document.documentElement.dataset.mode==="light"?USER_NAME_PALETTE.light:USER_NAME_PALETTE.dark;
 return palette[(hash>>>0)%palette.length];
}
function applyUserNameColor(element,user){
 if(!element)return;
 element.classList.add("user-name-color");
 element.style.setProperty("--user-name-color",userNameColor(user));
}
const USER_CELEBRATION_PREFIX="seif-user-celebration-v1:";
function stableUserDisplayNumber(){return myUserNumber;}
function showUserCelebration(){
 if(!currentName()||!myUserNumber)return;
 const seenKey=USER_CELEBRATION_PREFIX+myId;
 if(localStorage.getItem(seenKey)==="1"||document.getElementById("seifUserCelebration"))return;
 const overlay=document.createElement("div");overlay.id="seifUserCelebration";overlay.className="seif-celebration-overlay";overlay.setAttribute("role","dialog");overlay.setAttribute("aria-modal","true");overlay.setAttribute("aria-labelledby","seifCelebrationTitle");
 const card=document.createElement("section");card.className="seif-celebration-card";
 const wrapper=document.createElement("div");wrapper.className="seif-blood-wrapper";
 const title=document.createElement("h2");title.id="seifCelebrationTitle";title.className="seif-blood-title";title.textContent="أنت المستخدم رقم #"+stableUserDisplayNumber();
 const drips=document.createElement("div");drips.className="seif-blood-drips";drips.setAttribute("aria-hidden","true");
 for(let i=0;i<7;i++){const drip=document.createElement("span");drip.className="seif-blood-drip";drips.appendChild(drip);}
 wrapper.append(title,drips);
 const badge=document.createElement("div");badge.className="seif-user-number";badge.textContent="رقم المستخدم: #"+stableUserDisplayNumber();
 const countdown=document.createElement("p");countdown.className="seif-celebration-countdown";countdown.setAttribute("aria-live","polite");
 const agree=document.createElement("button");agree.type="button";agree.className="seif-celebration-agree";agree.textContent="موافق";agree.disabled=true;
 const banner=document.createElement("div");banner.className="seif-celebration-banner";banner.textContent="مبروك! تم التأكيد وانطلق الاحتفال داخل التطبيق!";
 const canvas=document.createElement("canvas");canvas.className="seif-celebration-canvas";canvas.setAttribute("aria-hidden","true");
 card.append(wrapper,badge,countdown,agree,banner);overlay.append(card,canvas);document.body.appendChild(overlay);
 let secondsLeft=7,timer=null,animationId=0,particles=[];
 const paintCountdown=()=>{countdown.textContent=secondsLeft===0?"انتهت الـ 7 ثوانٍ — اضغط موافق الآن!":"المدة المتبقية: "+secondsLeft+(secondsLeft===1?" ثانية":" ثوانٍ");};
 paintCountdown();
 timer=setInterval(()=>{secondsLeft=Math.max(0,secondsLeft-1);paintCountdown();if(secondsLeft===0){clearInterval(timer);agree.disabled=false;agree.focus();}},1000);
 const ctx=canvas.getContext("2d");
 const resize=()=>{canvas.width=Math.max(1,window.innerWidth);canvas.height=Math.max(1,window.innerHeight);};
 resize();window.addEventListener("resize",resize);
 const colors=["#00f5d4","#c084fc","#fbbf24","#ff6b6b","#38bdf8","#4ade80"];
 const celebrate=()=>{
  if(window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  particles=Array.from({length:160},()=>({x:canvas.width/2+(Math.random()-.5)*160,y:canvas.height/2+(Math.random()-.5)*70,vx:(Math.random()-.5)*15,vy:(Math.random()-.85)*15-3,size:Math.random()*8+4,color:colors[Math.floor(Math.random()*colors.length)],rotation:Math.random()*Math.PI*2,spin:(Math.random()-.5)*.22,alpha:1}));
  const render=()=>{
   ctx.clearRect(0,0,canvas.width,canvas.height);
   for(const p of particles){p.x+=p.vx;p.y+=p.vy;p.vy+=.34;p.rotation+=p.spin;p.alpha-=.009;if(p.alpha>0){ctx.save();ctx.globalAlpha=Math.max(0,p.alpha);ctx.translate(p.x,p.y);ctx.rotate(p.rotation);ctx.fillStyle=p.color;ctx.fillRect(-p.size/2,-p.size/2,p.size,p.size*.65);ctx.restore();}}
   particles=particles.filter(p=>p.alpha>0&&p.y<canvas.height+40);
   if(particles.length)animationId=requestAnimationFrame(render);else ctx.clearRect(0,0,canvas.width,canvas.height);
  };
  cancelAnimationFrame(animationId);render();
 };
 const close=()=>{clearInterval(timer);cancelAnimationFrame(animationId);window.removeEventListener("resize",resize);overlay.remove();};
 agree.addEventListener("click",async()=>{
  if(agree.disabled)return;
  localStorage.setItem(seenKey,"1");agree.disabled=true;countdown.textContent="تمت الموافقة!";banner.classList.add("show");celebrate();setTimeout(close,3200);
 });
}

function renderPeople(){
 const root=$("people");root.replaceChildren();const query=$("peopleSearch").value.trim().toLocaleLowerCase(),now=Date.now(),favorites=JSON.parse(localStorage.getItem(FAVORITES_KEY)||"[]"),onlyFavorites=$("favoritesToggle")?.getAttribute("aria-pressed")==="true";
 const matches=people.filter(p=>(p.display_name||"").toLocaleLowerCase().includes(query)&&(!onlyFavorites||favorites.includes(p.user_id)));$("peopleCount").textContent=String(matches.length);
 if(!matches.length){const e=document.createElement("div");e.className="empty";e.textContent=query?"لا يوجد شخص بهذا الاسم. تأكد أن صديقك فتح الموقع وكتب اسمه.":"لا يوجد أشخاص بعد. افتح الموقع واكتب اسمك.";root.appendChild(e);}
 for(const p of matches){
  const isSeif=p.user_id===SEIF_ARABIC_ID;const online=now-new Date(p.last_seen).getTime()<90000,b=document.createElement("button");b.type="button";b.className="person"+(p.user_id===selectedId?" active":"")+(isSeif?" seif-owner-person":"");
  const av=document.createElement("span");av.className="avatar"+(isSeif?" seif-owner-avatar":"");if(p.avatar_data){const img=document.createElement("img");img.src=p.avatar_data;img.alt="";av.appendChild(img);}else setAvatarFallback(av,p.display_name);
  const meta=document.createElement("span");meta.className="personmeta";
  const top=document.createElement("span");top.className="person-topline";const strong=document.createElement("strong");strong.textContent=isSeif?"سيف":(p.display_name||"مستخدم")+(p.user_id===myId?" (أنت)":"");applyUserNameColor(strong,p);if(isSeif){strong.classList.add("seif-owner-name");}top.appendChild(strong);if(isSeif)addSeifCrown(top);if(p.is_verified){const verified=document.createElement("span");verified.className="seif-verified-badge "+(p.badge_type==="gold"?"is-gold":"is-blue");verified.textContent=p.badge_type==="gold"?"✦":"✓";verified.title=p.badge_type==="gold"?"توثيق ذهبي رسمي من إدارة Seif Messages":"توثيق أزرق من إدارة Seif Messages";verified.setAttribute("aria-label",verified.title);top.appendChild(verified);}
  const last=lastMessagesByUser[p.user_id];if(last){const tm=document.createElement("small");tm.className="person-time";tm.textContent=timeLabel(last.created_at);top.appendChild(tm);}
  const preview=document.createElement("span");preview.className="person-preview";const previewText=document.createElement("span");previewText.className="person-preview-text";
  if(last){previewText.textContent=messagePreviewText(last);if(last.sender_id===myId){const ticks=document.createElement("span");ticks.className="person-ticks";ticks.textContent=last.read_at?"✓✓":last.delivered_at?"✓✓":"✓";ticks.title=last.read_at?"تمت القراءة":last.delivered_at?"تم التسليم":"تم الإرسال";preview.appendChild(ticks);}}
  else previewText.textContent=p.user_id===myId?"ملاحظاتي":"ابدأ محادثة جديدة";
  preview.appendChild(previewText);meta.append(top,preview);
  const small=document.createElement("small");small.className="personstatus";const dot=document.createElement("i");dot.className="dot "+(online?"online":"offline");dot.setAttribute("aria-label",online?"متصل":"غير متصل");dot.title=online?"متصل الآن":"غير متصل";const label=document.createElement("span");label.className=online?"online":"offline";label.textContent=p.user_id!==myId&&p.is_typing&&p.typing_to===myId?"يكتب الآن…":online?"متصل الآن":"غير متصل · آخر ظهور: "+lastSeenLabel(p.last_seen);small.append(dot,label);meta.append(small);b.append(av,meta);
  if(unreadCounts[p.user_id]&&!(p.user_id===selectedId&&document.visibilityState==="visible")){const badge=document.createElement("span");badge.className="unread-badge";badge.textContent=unreadCounts[p.user_id]>99?"99+":String(unreadCounts[p.user_id]);badge.setAttribute("aria-label",unreadCounts[p.user_id]+" رسائل غير مقروءة");b.appendChild(badge);}
  b.addEventListener("click",async()=>selectPerson(p.user_id));const star=document.createElement("button");star.type="button";star.className="favorite-star"+(favorites.includes(p.user_id)?" is-favorite":"");star.innerHTML=uiIcon("star");star.title=favorites.includes(p.user_id)?"إزالة من المفضّلين":"إضافة إلى المفضّلين";star.setAttribute("aria-label",star.title);star.addEventListener("click",e=>{e.stopPropagation();const list=JSON.parse(localStorage.getItem(FAVORITES_KEY)||"[]");const next=list.includes(p.user_id)?list.filter(x=>x!==p.user_id):[...list,p.user_id];localStorage.setItem(FAVORITES_KEY,JSON.stringify(next));renderPeople();});b.appendChild(star);root.appendChild(b);
 }
}
function updateChatSubtitle(){
 const subtitle=$("chatSubtitle");if(!subtitle)return;
 const p=people.find(x=>x.user_id===selectedId);
 if(!selectedId||!p){subtitle.textContent="رسائل وصور محفوظة على هذا الجهاز";subtitle.classList.remove("typing-now");return;}
 const active=selectedId!==myId&&Boolean(p.is_typing)&&p.typing_to===myId;
 const typing=active&&p.presence_mode!=="recording";
 if(active&&p.presence_mode==="recording"){subtitle.textContent="يسجّل مقطعاً صوتياً…";}
 else if(typing){subtitle.replaceChildren(document.createTextNode("يكتب الآن"));const dots=document.createElement("span");dots.className="typing-dots";for(let i=0;i<3;i++){const dot=document.createElement("i");dots.appendChild(dot);}subtitle.append(" ",dots);}
 else subtitle.textContent=Date.now()-new Date(p.last_seen).getTime()<90000?"متصل الآن":"آخر ظهور: "+lastSeenLabel(p.last_seen);
 subtitle.classList.toggle("typing-now",typing);subtitle.classList.toggle("is-recording",active&&p.presence_mode==="recording");subtitle.classList.toggle("is-online",!active&&Date.now()-new Date(p.last_seen).getTime()<90000);
}
async function selectPerson(id){
 if(!canContact(id)){contactRestrictionNotice();return;}
 if(id!==myId&&!await unlockChatIfNeeded(id))return;selectedId=id;messageLoadVersion++;messages=[];lastSignature="";localStorage.setItem(SELECTED_KEY,id);if(window.matchMedia("(max-width: 620px)").matches&&!document.body.classList.contains("mobile-chat-open")){history.pushState({seifChatView:true},"",location.href);mobileChatHistoryActive=true;}document.body.classList.add("mobile-chat-open","chat-open");const chatPanel=document.querySelector(".chat");if(chatPanel){chatPanel.classList.remove("is-entering");requestAnimationFrame(()=>{chatPanel.classList.add("is-entering");chatPanel.addEventListener("animationend",async()=>chatPanel.classList.remove("is-entering"),{once:true});});}document.querySelectorAll(".navitem").forEach(n=>n.classList.toggle("active",n.dataset.view==="people"));
 const p=people.find(x=>x.user_id===id);$("chatTitle").textContent=p?(id===myId?"ملاحظاتي":p.display_name):"المحادثة";if(p)applyUserNameColor($("chatTitle"),p);else $("chatTitle")?.classList.remove("user-name-color");updateChatSubtitle();
 applyChatBackground();const muteMap=JSON.parse(localStorage.getItem(MUTE_KEY)||"{}");$("muteChat").textContent=muteMap[id]?uiIcon("bellOff")+" إلغاء كتم المحادثة":uiIcon("bell")+" كتم المحادثة";$("chatAvatar").classList.toggle("seif-owner-avatar",id===SEIF_ARABIC_ID);$("chatAvatar").replaceChildren();if(p?.avatar_data){const img=document.createElement("img");img.src=p.avatar_data;img.alt="";$("chatAvatar").appendChild(img);}else setAvatarFallback($("chatAvatar"),p?.display_name);
 $("messageText").disabled=!p||id===myId;$("sendMessage").disabled=!p||id===myId;$("chatImage").disabled=!p||id===myId;$("cameraImage").disabled=!p||id===myId;$("chatDocument").disabled=!p||id===myId;$("chatAudio").disabled=!p||id===myId;
 status(id===myId?"هذه مساحتك الشخصية. اختر صديقك لإرسال رسالة.":"المحادثة مع "+(p?.display_name||"صديقك"));renderPeople();renderMessages();await loadMessages();
}
function clearReply(){replyTo=null;$("replyPreview").hidden=true;$("replyPreviewText").textContent="";}
function setReply(m){replyTo=m.id;$("replyPreview").hidden=false;$("replyPreviewText").textContent="رد على: "+(m.body||"صورة");$("messageText").focus();}
async function markChatAsRead(chatId){
 if(!chatId||chatId===myId||document.visibilityState!=="visible"||localStorage.getItem(GHOST_KEY)==="on")return false;
 const filter="room_id=eq."+encodeURIComponent(ROOM)+"&recipient_id=eq."+encodeURIComponent(myId)+"&sender_id=eq."+encodeURIComponent(chatId)+"&read_at=is.null&deleted_at=is.null";
 const now=new Date().toISOString();
 const updated=await api("wasel_chat_messages?"+filter,{method:"PATCH",headers:{"Prefer":"return=representation"},body:JSON.stringify({read_at:now})});
 const updatedRows=Array.isArray(updated)?updated:[];
 const updatedIds=new Set(updatedRows.map(row=>String(row.id)));
 if(updatedIds.size)messages=messages.map(message=>updatedIds.has(String(message.id))?{...message,read_at:now}:message);
 const remaining=await api("wasel_chat_messages?select=id&"+filter+"&limit=1000");
 const remainingCount=Array.isArray(remaining)?remaining.length:0;
 if(remainingCount===0){
  messages=messages.map(message=>message.sender_id===chatId&&message.recipient_id===myId?{...message,read_at:message.read_at||now}:message);
 }
 unreadCounts[chatId]=remainingCount;
 renderPeople();
 if(remainingCount>0)console.warn("Messages remain unread after marking chat as read",remainingCount);
 return updatedRows.length>0||remainingCount===0;
}

async function loadMessages(forceBottom=false){
 const targetId=selectedId;if(!targetId)return;if(!canContact(targetId)){selectedId=null;messageLoadVersion++;localStorage.removeItem(SELECTED_KEY);messages=[];lastSignature="";renderMessages();return;}
 const requestVersion=++messageLoadVersion;
 const rows=await api("wasel_chat_messages?select=id,room_id,sender_id,sender_name,recipient_id,body,image_data,audio_data,view_once,viewed_at,created_at,read_at,delivered_at,reply_to,reactions,pinned_at,deleted_at&room_id=eq."+ROOM+"&or=(and(sender_id.eq."+encodeURIComponent(myId)+",recipient_id.eq."+encodeURIComponent(targetId)+"),and(sender_id.eq."+encodeURIComponent(targetId)+",recipient_id.eq."+encodeURIComponent(myId)+"))&order=created_at.desc&limit=200");
 if(requestVersion!==messageLoadVersion||targetId!==selectedId)return;
 rows.reverse();
 const oldIncoming=new Set(messages.filter(m=>m.sender_id===targetId).map(m=>String(m.id)));
 messages=rows.filter(m=>!(m.body||"").startsWith(CALL_OFFER_PREFIX));
 const incoming=messages.filter(m=>m.sender_id===targetId&&m.recipient_id===myId&&!m.deleted_at);
 for(const m of incoming){if(!oldIncoming.has(String(m.id))&&lastIncomingId!==0&&!notifiedIds.has(String(m.id))){notifyIncoming(m);notifiedIds.add(String(m.id));}lastIncomingId=Math.max(lastIncomingId,Number(m.id)||0);}
 if(document.visibilityState==="visible"&&localStorage.getItem(GHOST_KEY)!=="on"){
  const undelivered=incoming.filter(m=>!m.delivered_at);if(undelivered.length){const now=new Date().toISOString();try{await api("wasel_chat_messages?id=in.("+undelivered.map(m=>m.id).join(",")+")&recipient_id=eq."+encodeURIComponent(myId)+"&delivered_at=is.null",{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({delivered_at:now})});messages=messages.map(m=>undelivered.some(x=>x.id===m.id)?{...m,delivered_at:now}:m);}catch(e){console.warn("Delivery status unavailable",e);}}
  if(incoming.some(m=>!m.read_at)||unreadCounts[targetId]){try{await markChatAsRead(targetId);}catch(e){console.warn("Read receipts unavailable; unread count was kept",e);}}
 }
 if(requestVersion!==messageLoadVersion||targetId!==selectedId)return;
 const sig=messages.map(m=>[m.id,m.read_at,m.delivered_at,m.deleted_at,m.pinned_at,JSON.stringify(m.reactions||{})].join(":")).join("|");if(sig!==lastSignature){lastSignature=sig;renderMessages(forceBottom);}
}
function appendFormattedText(root,text){
 const pattern=/\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g;let last=0,match;while((match=pattern.exec(text))){if(match.index>last)root.appendChild(document.createTextNode(text.slice(last,match.index)));const node=document.createElement(match[1]?"strong":match[2]?"em":"code");node.textContent=match[1]||match[2]||match[3];root.appendChild(node);last=pattern.lastIndex;}if(last<text.length)root.appendChild(document.createTextNode(text.slice(last)));
}
function createVoiceMessagePlayer(src){
 const wrap=document.createElement("div");wrap.className="seif-voice-player";
 const audio=document.createElement("audio");audio.preload="metadata";audio.src=src;audio.className="seif-voice-audio";
 const play=document.createElement("button");play.type="button";play.className="seif-voice-play";play.setAttribute("aria-label","تشغيل الرسالة الصوتية");play.textContent="▶";
 const wave=document.createElement("button");wave.type="button";wave.className="seif-voice-wave";wave.setAttribute("aria-label","تقديم أو إرجاع التسجيل");
 const bars=document.createElement("span");bars.className="seif-voice-bars";
 for(let i=0;i<32;i++){const bar=document.createElement("i");bar.style.setProperty("--bar-height",(18+((i*17+11)%29))+"%");bars.appendChild(bar);}
 wave.appendChild(bars);
 const time=document.createElement("span");time.className="seif-voice-time";time.textContent="00:00";
 const speed=document.createElement("button");speed.type="button";speed.className="seif-voice-speed";speed.textContent="1×";speed.title="سرعة التشغيل";
 const fmt=n=>{if(!Number.isFinite(n))return"00:00";const v=Math.max(0,Math.floor(n));return String(Math.floor(v/60)).padStart(2,"0")+":"+String(v%60).padStart(2,"0");};
 const paint=()=>{time.textContent=fmt(audio.currentTime);wrap.classList.toggle("is-playing",!audio.paused);play.textContent=audio.paused?"▶":"Ⅱ";play.setAttribute("aria-label",audio.paused?"تشغيل الرسالة الصوتية":"إيقاف الرسالة الصوتية");};
 play.addEventListener("click",async()=>{if(audio.paused)audio.play().catch(()=>{});else audio.pause();});
 wave.addEventListener("click",e=>{if(!Number.isFinite(audio.duration)||!audio.duration)return;const r=wave.getBoundingClientRect();audio.currentTime=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*audio.duration;paint();});
 audio.addEventListener("timeupdate",paint);audio.addEventListener("play",paint);audio.addEventListener("pause",paint);audio.addEventListener("ended",async()=>{audio.currentTime=0;paint();});audio.addEventListener("loadedmetadata",async()=>{time.textContent=fmt(audio.duration);});
 speed.addEventListener("click",async()=>{const rates=[1,1.25,1.5,2];const i=rates.indexOf(audio.playbackRate);audio.playbackRate=rates[(i+1)%rates.length];speed.textContent=String(audio.playbackRate).replace(/\.0$/,"")+"×";});
 wrap.append(play,wave,time,speed,audio);return wrap;
}
function buildWelcomeState(title,description){
 const w=document.createElement("section");w.className="welcome welcome-explore";
 const icon=document.createElement("div");icon.className="welcomeicon";icon.innerHTML=uiIcon("mail");
 const h=document.createElement("h3");h.textContent=title;
 const p=document.createElement("p");p.textContent=description;
 const cards=document.createElement("div");cards.className="welcome-quick-actions";
 const actions=[
  {key:"chat",title:"ابدأ دردشة فورية",desc:"ابحث عن شخص وابدأ الحديث",tone:"mint",icon:"↗"},
  {key:"theme",title:"اختر لونًا مبهجًا",desc:"غيّر ألوان التطبيق من ملفك",tone:"violet",icon:"✦"},
  {key:"spark",title:"جرّب تفاعلات سريعة",desc:"أضف لمسة احتفالية للواجهة",tone:"gold",icon:"✧"}
 ];
 for(const item of actions){
  const b=document.createElement("button");b.type="button";b.className="welcome-action "+item.tone;b.dataset.welcomeAction=item.key;
  const mark=document.createElement("span");mark.className="welcome-action-icon";mark.textContent=item.icon;
  const copy=document.createElement("span");copy.className="welcome-action-copy";
  const strong=document.createElement("strong");strong.textContent=item.title;
  const small=document.createElement("small");small.textContent=item.desc;
  copy.append(strong,small);b.append(mark,copy);cards.append(b);
 }
 w.append(icon,h,p,cards);
 cards.addEventListener("click",e=>{
  const b=e.target.closest("[data-welcome-action]");if(!b)return;
  if(b.dataset.welcomeAction==="chat"){
   const search=document.querySelector(".searchbox input:not([type=hidden])");
   search?.focus();search?.scrollIntoView({behavior:"smooth",block:"nearest"});
  }else if(b.dataset.welcomeAction==="theme"){
   const modal=$("profileModal");if(modal){modal.hidden=false;modal.setAttribute("aria-hidden","false");}
  }else{
   w.classList.remove("welcome-celebrate");void w.offsetWidth;w.classList.add("welcome-celebrate");
   const note=document.createElement("span");note.className="welcome-spark-note";note.textContent="✨ أجواء مليئة بالحيوية";cards.append(note);
   setTimeout(()=>note.remove(),1800);
  }
 });
 return w;
}
function renderMessages(forceBottom=false){
 const log=$("chatLog");
 const wasNearBottom=log.scrollHeight-log.scrollTop-log.clientHeight<72;
 const previousScrollTop=log.scrollTop;
 log.replaceChildren();
 renderPinnedBanner();
 if(!selectedId){log.appendChild(buildWelcomeState("أهلاً بك في Seif Messages","ابدأ محادثة جديدة، واكتشف ألوانًا وتفاعلات تجعل تجربتك أكثر بهجة."));return;}
 if(!messages.length&&!pendingForSelected().length&&selectedId===myId){const hint=document.createElement("div");hint.className="chat-empty-hint";hint.textContent="مساحة ملاحظاتك الشخصية — اكتب أفكارك واحفظ ما تريد الرجوع إليه.";log.appendChild(hint);}
 const visibleMessages=messageSearchTerm?messages.filter(m=>(m.body||"").toLocaleLowerCase().includes(messageSearchTerm)):messages;
 if(messages.length&&!visibleMessages.length){const no=document.createElement("div");no.className="empty";no.textContent="لا توجد رسائل تطابق البحث.";log.appendChild(no);return;}
 const byId=new Map(messages.map(m=>[String(m.id),m]));
 let previousDay="";for(let messageIndex=0;messageIndex<visibleMessages.length;messageIndex++){const m=visibleMessages[messageIndex];
  const dayKey=new Date(m.created_at).toLocaleDateString("en-CA");if(dayKey!==previousDay){const divider=document.createElement("div");divider.className="day-divider";const today=new Date().toLocaleDateString("en-CA"),yesterday=new Date(Date.now()-86400000).toLocaleDateString("en-CA");divider.textContent=dayKey===today?"اليوم":dayKey===yesterday?"الأمس":new Date(m.created_at).toLocaleDateString("ar-TN",{year:"numeric",month:"long",day:"numeric"});log.appendChild(divider);previousDay=dayKey;}
  const prior=visibleMessages[messageIndex-1],next=visibleMessages[messageIndex+1],samePrior=!!prior&&prior.sender_id===m.sender_id&&new Date(prior.created_at).toLocaleDateString("en-CA")===dayKey,sameNext=!!next&&next.sender_id===m.sender_id&&new Date(next.created_at).toLocaleDateString("en-CA")===dayKey;
  const item=document.createElement("div");item.className="message-item "+(m.sender_id===myId?"mine":"theirs");item.dataset.messageId=String(m.id);const bubble=document.createElement("div");bubble.className="bubble "+(m.sender_id===myId?"mine ":"")+(m.deleted_at?"deleted ":"")+(samePrior?(sameNext?"group-middle":"group-last"):(sameNext?"group-first":"group-single"));
  const animationKey=String(m.id);if(!animatedMessageIds.has(animationKey)){bubble.classList.add("spring-in");if(m.sender_id!==myId&&Date.now()-new Date(m.created_at).getTime()<20000)bubble.classList.add("incoming-ping");animatedMessageIds.add(animationKey);}
  if(!m.deleted_at&&(m.body||"").startsWith(CALL_LOG_PREFIX)){
   const bits=m.body.split("|");bubble.classList.add("call-history-bubble");
   const icon=document.createElement("span");icon.className="call-bubble-icon";icon.textContent=bits[1]==="video"?"▣":"☎";
   const details=document.createElement("span");details.className="call-bubble-details";
   const heading=document.createElement("strong");heading.textContent=bits[1]==="video"?"مكالمة فيديو":"مكالمة صوتية";
   const sub=document.createElement("small");sub.textContent=bits[2]==="completed"?"تمت المكالمة · "+formatCallDuration(bits[3]):"لم يتم الرد";
   details.append(heading,sub);bubble.append(icon,details);
   const stamp=document.createElement("span");stamp.className="stamp";stamp.textContent=timeLabel(m.created_at);bubble.append(stamp);log.appendChild(bubble);continue;
  }
  if(!m.deleted_at&&m.body&&isGiantEmoji(m.body))bubble.classList.add("giant-emoji");
  if(m.reply_to){const original=byId.get(String(m.reply_to));const q=document.createElement("div");q.className="quoted-message";q.textContent="↪ "+(original?(original.deleted_at?"تم حذف الرسالة":original.body||"صورة"):"رسالة سابقة");bubble.appendChild(q);}
  if(m.deleted_at){const gone=document.createElement("div");gone.className="deleted-text";gone.textContent="تم حذف هذه الرسالة";bubble.appendChild(gone);}
  else {if(m.audio_data){bubble.appendChild(createVoiceMessagePlayer(m.audio_data));}if(m.image_data){if(m.view_once&&m.viewed_at&&m.sender_id!==myId){const used=document.createElement("div");used.className="view-once-used";used.textContent="✓ تم فتح الصورة لمرة واحدة";bubble.appendChild(used);}else{const img=document.createElement("img");img.alt=m.view_once?"صورة للعرض مرة واحدة — اضغط للفتح":"صورة مرسلة — اضغط للتكبير";img.loading="lazy";img.src=m.image_data;img.style.maxWidth="100%";img.style.borderRadius="12px";img.tabIndex=0;img.role="button";img.addEventListener("click",async()=>m.view_once&&m.sender_id!==myId?openViewOnceImage(m):openImageViewer(m.image_data));img.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();m.view_once&&m.sender_id!==myId?openViewOnceImage(m):openImageViewer(m.image_data);}});bubble.appendChild(img);}}if(m.body){const timeCapsule=parseTimeCapsule(m.body);if(timeCapsule){bubble.appendChild(createTimeCapsuleCard(timeCapsule,m.sender_name));}else{const secretPrefix="!secret ";const secret=m.body.startsWith(secretPrefix);const body=document.createElement("div");body.className="formatted-message"+(secret?" secret-message":"");if(secret){body.tabIndex=0;body.setAttribute("role","button");body.setAttribute("aria-label","رسالة مخفية، اضغط لإظهارها");body.addEventListener("click",async()=>{body.classList.toggle("is-revealed");body.setAttribute("aria-label",body.classList.contains("is-revealed")?"رسالة ظاهرة":"رسالة مخفية، اضغط لإظهارها");});body.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();body.click();}});}appendFormattedText(body,secret?m.body.slice(secretPrefix.length):m.body);parseEmoji(body);bubble.appendChild(body);}}}
  if(!m.deleted_at&&!m.body?.trim()&&!m.image_data&&!m.audio_data){const unavailable=document.createElement("div");unavailable.className="formatted-message unavailable-message";unavailable.textContent="لا يوجد محتوى قابل للعرض لهذه الرسالة";bubble.appendChild(unavailable);}
  const reacts=document.createElement("div");reacts.className="reaction-row";const reactions=m.reactions&&typeof m.reactions==="object"?m.reactions:{};Object.entries(reactions).forEach(([emoji,ids])=>{const count=Array.isArray(ids)?ids.length:Number(ids)||0;if(count){const r=document.createElement("button");r.type="button";r.className="reaction-chip";r.textContent=emoji+" "+count;r.addEventListener("click",async()=>toggleReaction(m,emoji));parseEmoji(r);reacts.appendChild(r);}});item.appendChild(bubble);item.appendChild(reacts);
  const actions=document.createElement("div");actions.className="message-actions";actions.hidden=false;const toggle=document.createElement("button");toggle.type="button";toggle.className="message-actions-toggle";toggle.innerHTML=uiIcon("chevron")+" خيارات";toggle.setAttribute("aria-expanded","false");toggle.addEventListener("click",async()=>{actions.hidden=!actions.hidden;toggle.setAttribute("aria-expanded",String(!actions.hidden));});actions.appendChild(toggle);const pin=document.createElement("button");pin.type="button";pin.innerHTML=uiIcon("pin")+" "+(m.pinned_at?"إلغاء التثبيت":"تثبيت");pin.addEventListener("click",async()=>togglePinnedMessage(m));actions.appendChild(pin);const reply=document.createElement("button");reply.type="button";reply.innerHTML=uiIcon("reply")+" رد";reply.addEventListener("click",async()=>{log.querySelectorAll(".bubble.is-highlighted").forEach(x=>x.classList.remove("is-highlighted"));bubble.classList.add("is-highlighted");setTimeout(()=>bubble.classList.remove("is-highlighted"),1800);setReply(m);});actions.appendChild(reply);const copy=document.createElement("button");copy.type="button";copy.textContent="نسخ";copy.addEventListener("click",async()=>{if(navigator.clipboard?.writeText)navigator.clipboard.writeText(m.body||"").then(()=>status("تم نسخ الرسالة.")).catch(()=>status("تعذر نسخ الرسالة.",true));else status("النسخ غير مدعوم في هذا المتصفح.",true);});actions.appendChild(copy);
  for(const emoji of ["👍","❤️","😂","😮","😢","🙏"]){const react=document.createElement("button");react.type="button";react.textContent=emoji;react.setAttribute("aria-label","تفاعل "+emoji);parseEmoji(react);react.addEventListener("click",async()=>toggleReaction(m,emoji));actions.appendChild(react);}const moreReact=document.createElement("button");moreReact.type="button";moreReact.innerHTML=uiIcon("star");moreReact.title="رمز آخر";moreReact.addEventListener("click",async()=>{const choice=await waselPrompt("اكتب رمز الإيموجي الذي تريد التفاعل به:","✨");if(choice&&choice.trim())toggleReaction(m,choice.trim());});actions.appendChild(moreReact);
  let pressTimer=null,startX=0,startY=0;bubble.addEventListener("dblclick",async()=>toggleReaction(m,"❤️"));bubble.addEventListener("pointerdown",e=>{startX=e.clientX;startY=e.clientY;pressTimer=setTimeout(async()=>{pressTimer=null;const choice=await waselPrompt("تفاعل مع الرسالة: 👍 ❤️ 😂 😮 😢 🙏 أو اكتب رمزًا آخر","❤️");if(choice&&choice.trim())toggleReaction(m,choice.trim());},650);});bubble.addEventListener("pointerup",e=>{if(pressTimer){clearTimeout(pressTimer);pressTimer=null;}const dx=e.clientX-startX,dy=e.clientY-startY;if(Math.abs(dx)>65&&Math.abs(dy)<45){log.querySelectorAll(".bubble.is-highlighted").forEach(x=>x.classList.remove("is-highlighted"));bubble.classList.add("is-highlighted");setTimeout(()=>bubble.classList.remove("is-highlighted"),1800);setReply(m);}});bubble.addEventListener("pointercancel",async()=>{if(pressTimer)clearTimeout(pressTimer);});bubble.addEventListener("pointermove",e=>{if(Math.abs(e.clientX-startX)>15||Math.abs(e.clientY-startY)>15){if(pressTimer){clearTimeout(pressTimer);pressTimer=null;}}});
  if(m.sender_id===myId&&!m.deleted_at){if(m.body){const edit=document.createElement("button");edit.type="button";edit.textContent="تعديل";edit.addEventListener("click",async()=>editMessage(m));actions.appendChild(edit);}const del=document.createElement("button");del.type="button";del.textContent="حذف";del.addEventListener("click",async()=>deleteMessage(m));actions.appendChild(del);}item.appendChild(actions);
  if(m.pinned_at){const pinned=document.createElement("small");pinned.className="pinned-label";pinned.innerHTML=uiIcon("pin")+" رسالة مثبتة";bubble.appendChild(pinned);}const stamp=document.createElement("span");stamp.className="stamp";stamp.textContent=(m.sender_id===myId?"أنت":m.sender_name||"صديقك")+" · "+timeLabel(m.created_at);
  if(m.sender_id===myId){const receipt=document.createElement("span");receipt.className="read-receipt"+(m.read_at?" is-read":"");receipt.textContent=m.read_at?" ✓✓":m.delivered_at?" ✓✓":" ✓";receipt.title=m.read_at?"تمت القراءة":m.delivered_at?"تم التسليم":"تم الإرسال";stamp.appendChild(receipt);}
  bubble.appendChild(stamp);log.appendChild(item);
 }
 for(const item of pendingForSelected()){
  const bubble=document.createElement("div");bubble.className="bubble mine pending-bubble";
  const body=document.createElement("div");body.className="formatted-message";appendFormattedText(body,item.body);parseEmoji(body);bubble.appendChild(body);
  const stamp=document.createElement("span");stamp.className="stamp";stamp.textContent="معلّقة · لم تُرسل بعد";bubble.appendChild(stamp);
  const actions=document.createElement("div");actions.className="pending-actions";
  const retry=document.createElement("button");retry.type="button";retry.textContent="إعادة الإرسال";retry.disabled=!navigator.onLine;retry.addEventListener("click",async()=>retryPendingMessage(item.id));actions.appendChild(retry);
  const edit=document.createElement("button");edit.type="button";edit.textContent="تعديل";edit.addEventListener("click",async()=>{const value=await waselPrompt("عدّل الرسالة قبل إرسالها:",item.body);if(value===null)return;if(!value.trim()){status("اكتب نصًا أو احذف الرسالة المعلّقة.",true);return;}const q=readPendingQueue().map(x=>x.id===item.id?{...x,body:value.trim()}:x);localStorage.setItem(PENDING_QUEUE_KEY,JSON.stringify(q));renderMessages();updateOfflineBanner();});actions.appendChild(edit);
  const remove=document.createElement("button");remove.type="button";remove.textContent="حذف";remove.addEventListener("click",async()=>{localStorage.setItem(PENDING_QUEUE_KEY,JSON.stringify(readPendingQueue().filter(x=>x.id!==item.id)));updateOfflineBanner();renderMessages();status("حُذفت الرسالة المعلّقة من هذا الجهاز.");});actions.appendChild(remove);bubble.appendChild(actions);log.appendChild(bubble);
 }
 if(forceBottom||wasNearBottom){requestAnimationFrame(()=>{log.scrollTop=log.scrollHeight;requestAnimationFrame(()=>{if(forceBottom||log.scrollHeight-log.scrollTop-log.clientHeight<120)log.scrollTop=log.scrollHeight;});});}else{log.scrollTop=previousScrollTop;}
 }
 async function togglePinnedMessage(m){try{const next=m.pinned_at?null:new Date().toISOString();await api("wasel_chat_messages?id=eq."+encodeURIComponent(m.id)+"&room_id=eq."+ROOM,{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({pinned_at:next})});m.pinned_at=next;lastSignature="";renderMessages();status(next?"تم تثبيت الرسالة لجميع أطراف المحادثة.":"تم إلغاء تثبيت الرسالة.");}catch(e){status("تعذر تثبيت الرسالة. تحقق من تحديث قاعدة البيانات. "+e.message,true);}}
function renderPinnedBanner(){const old=document.getElementById("pinnedMessageBanner");if(old)old.remove();if(!selectedId)return;const pinned=messages.find(m=>m.pinned_at&&!m.deleted_at);if(!pinned)return;const bar=document.createElement("button");bar.type="button";bar.id="pinnedMessageBanner";bar.className="pinned-message-banner";bar.innerHTML=uiIcon("pin")+" <span></span><small>عرض</small>";bar.querySelector("span").textContent=(pinned.body||(pinned.image_data?"صورة":"رسالة صوتية")).slice(0,110);bar.addEventListener("click",async()=>{const target=[...$("chatLog").querySelectorAll(".message-item")].find(x=>x.dataset.messageId===String(pinned.id));if(target){target.scrollIntoView({behavior:"smooth",block:"center"});const bubble=target.querySelector(".bubble");bubble?.classList.add("is-highlighted");setTimeout(()=>bubble?.classList.remove("is-highlighted"),1800);}});$("chatLog").before(bar);}
async function toggleReaction(m,emoji){const old=m.reactions&&typeof m.reactions==="object"?{...m.reactions}:{};let ids=Array.isArray(old[emoji])?old[emoji].slice():[];ids=ids.includes(myId)?ids.filter(x=>x!==myId):[...ids,myId];if(ids.length)old[emoji]=ids;else delete old[emoji];try{await api("wasel_chat_messages?id=eq."+m.id+"&room_id=eq."+ROOM,{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({reactions:old})});m.reactions=old;lastSignature="";renderMessages();}catch(e){status("تعذر حفظ التفاعل. تحقق من تشغيل schema.sql.",true);}}
async function editMessage(m){
 const next=await waselPrompt("عدّل نص الرسالة:",m.body||"");if(next===null)return;const body=next.trim();if(!body){status("لا يمكن حفظ رسالة فارغة؛ احذفها بدلًا من ذلك.",true);return;}if(body.length>2000){status("الحد الأقصى 2000 حرف.",true);return;}try{await api("wasel_chat_messages?id=eq."+m.id+"&sender_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({body})});m.body=body;lastSignature="";status("تم تحديث نص الرسالة.");await loadMessages();}catch(e){status("تعذر تعديل الرسالة؛ تحقق من صلاحيات UPDATE في Supabase. "+e.message,true);}
}
function updateSearchMatches(){messageSearchMatches=messageSearchTerm?messages.filter(m=>(m.body||"").toLocaleLowerCase().includes(messageSearchTerm)):[];messageSearchIndex=messageSearchMatches.length?Math.min(messageSearchIndex,messageSearchMatches.length-1):0;const count=document.getElementById("messageSearchCount");if(count)count.textContent=messageSearchMatches.length?`${messageSearchIndex+1} / ${messageSearchMatches.length}`:"0 / 0";}
function moveSearchResult(direction){updateSearchMatches();if(!messageSearchMatches.length){status("لا توجد نتائج بحث في هذه المحادثة.");return;}messageSearchIndex=(messageSearchIndex+direction+messageSearchMatches.length)%messageSearchMatches.length;renderMessages();const id=String(messageSearchMatches[messageSearchIndex].id);requestAnimationFrame(()=>{const target=[...$("chatLog").querySelectorAll(".message-item")].find(x=>x.dataset.messageId===id);target?.scrollIntoView({behavior:"smooth",block:"center"});target?.querySelector(".bubble")?.classList.add("is-highlighted");});updateSearchMatches();}
async function handleChatMenu(action){
 $("chatMenu").hidden=true;$("chatMenuButton").setAttribute("aria-expanded","false");
 if(action==="mute"){return;}if(action==="contact"){openContactProfile();return;}
 if(action==="media"){const imgs=messages.filter(m=>m.image_data&&!m.deleted_at);if(!imgs.length){status("لا توجد صور في هذه المحادثة بعد.");return;}openImageViewer(imgs[0].image_data);return;}
 if(action==="search"){$("chatMenu").hidden=false;$("chatMenuButton").setAttribute("aria-expanded","true");$("messageSearchInput").focus();$("messageSearchInput").scrollIntoView({block:"nearest"});return;}
 if(action==="clear"){if(!await waselConfirm("مسح عرض هذه المحادثة؟ لن نحذف الرسائل من قاعدة البيانات."))return;messages=[];lastSignature="";renderMessages();status("تم مسح عرض الرسائل الحالي فقط؛ الرسائل ما زالت على الخادم.");return;}
 if(action==="report"){if(!selectedId)return;const reason=await waselPrompt("اختر سبب البلاغ أو اكتبه (مثل إساءة أو انتحال أو إزعاج):","إساءة أو سلوك مخالف");if(reason===null)return;const details=await waselPrompt("تفاصيل إضافية (اختياري):","")||"";moderationRequest({action:"report",user_id:myId,reported_user_id:selectedId,reason:reason.trim(),details}).then(()=>status("تم إرسال البلاغ إلى إدارة التطبيق.")).catch(e=>status(e.message||"تعذر إرسال البلاغ.",true));return;}
 if(action==="block"){if(!selectedId)return;if(window.seifIsOwner){const target=people.find(p=>p.user_id===selectedId);const reason=await waselPrompt("سبب تعليق الحساب (سيظهر للمستخدم):","مخالفة شروط الاستخدام");if(reason===null)return;if(!await waselConfirm("سيتم تعليق حساب "+(target?.display_name||"هذا الشخص")+" على الخادم. هل تريد المتابعة؟"))return;window.seifModerationAction("suspend",selectedId,{reason,display_name:target?.display_name||"مستخدم"}).then(()=>status("تم تعليق الحساب على الخادم.")).catch(e=>status(e.message||"تعذر تعليق الحساب.",true));}else{const blocked=JSON.parse(localStorage.getItem("wasel-blocked-v1")||"[]");const next=blocked.includes(selectedId)?blocked.filter(x=>x!==selectedId):[...blocked,selectedId];localStorage.setItem("wasel-blocked-v1",JSON.stringify(next));status(next.includes(selectedId)?"تم حظر الشخص على هذا الجهاز فقط.":"تم إلغاء الحظر.");}return;}
}
function buildShareUrl(kind,id){
 const url=new URL(location.href);url.searchParams.delete("refresh");url.searchParams.delete("user");url.searchParams.delete("chat");url.searchParams.set(kind,id);return url.toString();
}
async function shareAppLink(kind,id,label){
 const url=buildShareUrl(kind,id);
 try{
  if(navigator.share){await navigator.share({title:"Seif Messages",text:label,url});status("تم فتح نافذة مشاركة الرابط.");}
  else if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(url);status("تم نسخ الرابط الخاص.");}
  else{await waselPrompt("انسخ الرابط التالي:",url);}
 }catch(e){if(e.name!=="AbortError")status("تعذرت مشاركة الرابط تلقائيًا؛ يمكنك نسخه من النافذة.",true);}
}
async function shareConversationLink(peerId){
 const url=new URL(location.href);url.searchParams.delete("refresh");url.searchParams.delete("user");url.searchParams.delete("chat");url.searchParams.delete("with");url.searchParams.set("chat",myId);url.searchParams.set("with",peerId);
 try{
  if(navigator.share){await navigator.share({title:"Seif Messages",text:"رابط هذه المحادثة على Seif Messages",url:url.toString()});status("تم فتح نافذة مشاركة رابط المحادثة.");}
  else if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(url.toString());status("تم نسخ رابط المحادثة.");}
  else{await waselPrompt("انسخ رابط المحادثة:",url.toString());}
 }catch(e){if(e.name!=="AbortError")status("تعذرت مشاركة الرابط تلقائيًا؛ يمكنك نسخه من النافذة.",true);}
}
let sharedLinkHandled=false;
async function handleSharedLink(){
 if(sharedLinkHandled||!currentName())return;
 const params=new URLSearchParams(location.search),chatId=params.get("chat"),withId=params.get("with"),userId=params.get("user");
 if(!chatId&&!userId)return;
 sharedLinkHandled=true;
 let target=userId;
 if(chatId){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(chatId)){status("رابط Seif Messages غير صالح.",true);return;}
  if(withId){
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(withId)){status("رابط المحادثة غير صالح.",true);return;}
   if(myId===chatId)target=withId;else if(myId===withId)target=chatId;else{status("هذا رابط محادثة مخصص لطرفيها. استخدم رابط الملف الشخصي لبدء محادثة جديدة.",true);return;}
  }else target=chatId;
 }
 if(!target||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target)){status("رابط Seif Messages غير صالح.",true);return;}
 const person=people.find(p=>p.user_id===target);
 if(!person){status("لم نعثر على هذا الحساب. اطلب من صاحبه فتح التطبيق وتحديث ملفه أولًا.",true);return;}
 if(chatId){await selectPerson(target);status("تم فتح المحادثة من الرابط.");}
 else{openContactProfile(target);status("تم فتح الملف الشخصي من الرابط.");}
}
function openContactProfile(personId=selectedId){
 const p=people.find(x=>x.user_id===personId);if(!p)return;
 const root=$("contactProfile");root.replaceChildren();const avatar=document.createElement("div");avatar.className="avatar profile-avatar";
 if(p.avatar_data){const img=document.createElement("img");img.src=p.avatar_data;img.alt="";avatar.appendChild(img);}else setAvatarFallback(avatar,p.display_name);
 const name=document.createElement("h2");name.textContent=p.user_id===SEIF_ARABIC_ID?"سيف":p.display_name||"جهة اتصال";if(p.user_id===SEIF_ARABIC_ID){name.classList.add("seif-owner-name");addSeifCrown(name);}
 const online=Date.now()-new Date(p.last_seen).getTime()<90000;const state=document.createElement("p");state.textContent=online?"متصل الآن":"آخر ظهور: "+lastSeenLabel(p.last_seen);
 const share=document.createElement("button");share.type="button";share.className="primary-button share-link-button";share.textContent="مشاركة رابط الملف الشخصي";
 share.addEventListener("click",async()=>shareAppLink("user",p.user_id,"افتح ملفي على Seif Messages"));
 const chatShare=document.createElement("button");chatShare.type="button";chatShare.className="secondary-button share-link-button";chatShare.textContent="مشاركة رابط المحادثة";
 chatShare.addEventListener("click",async()=>shareConversationLink(p.user_id));
 root.append(avatar,name,state,share,chatShare);$("contactBio").textContent=p.user_id===myId?(localStorage.getItem(BIO_KEY)||""):"";$("contactModal").hidden=false;
}
function openImageViewer(src){$("imageViewerImage").src=src;$("imageViewer").hidden=false;}
async function openViewOnceImage(m){if(m.viewed_at||!m.image_data){status("تم فتح هذه الصورة من قبل.");return;}openImageViewer(m.image_data);try{const stamp=new Date().toISOString();await api("wasel_chat_messages?id=eq."+m.id+"&recipient_id=eq."+encodeURIComponent(myId)+"&viewed_at=is.null",{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({viewed_at:stamp,image_data:null,body:"تم فتح الصورة مرة واحدة"})});m.viewed_at=stamp;m.image_data=null;m.body="تم فتح الصورة مرة واحدة";status("تم فتح الصورة وحذف ملفها من سجل المحادثة.");await loadMessages();}catch(e){closeImageViewer();status("تعذر تسجيل فتح الصورة مرة واحدة. تحقق من تشغيل schema.sql المحدّث.",true);}}
function applyChatBackground(){
 const all=JSON.parse(localStorage.getItem(BG_KEY)||"{}");
 const saved=selectedId?all[selectedId]||"classic":"classic";
 const log=$("chatLog"),picker=$("chatBackground"),note=$("wallpaperNote");
 log.style.backgroundImage="";log.style.backgroundSize="";log.style.backgroundPosition="";log.style.backgroundAttachment="";
 ["--wall-bubble-sent","--wall-bubble-received","--wall-text","--wall-stamp"].forEach(k=>log.style.removeProperty(k));
 if(saved&&typeof saved==="object"&&saved.type==="custom"&&saved.data){
  log.dataset.background="custom";log.style.backgroundColor=saved.dark?"#101820":"#e8e6e2";
  log.style.backgroundImage="linear-gradient(rgba(0,0,0,.08),rgba(0,0,0,.08)),url('"+saved.data+"')";
  log.style.backgroundSize="cover";log.style.backgroundPosition="center";log.style.backgroundAttachment="scroll";
  if(saved.dark){log.style.setProperty("--wall-bubble-sent","#145a49");log.style.setProperty("--wall-bubble-received","rgba(28,39,51,.96)");log.style.setProperty("--wall-text","#f5f7fa");log.style.setProperty("--wall-stamp","#d1dbe4");}
  else{log.style.setProperty("--wall-bubble-sent","#d9fdd3");log.style.setProperty("--wall-bubble-received","rgba(255,255,255,.96)");log.style.setProperty("--wall-text","#17212b");log.style.setProperty("--wall-stamp","#52616b");}
  if(picker)picker.value="custom";if(note)note.textContent="خلفية خاصة محفوظة على هذا الجهاز لهذه المحادثة.";return;
 }
 const value=typeof saved==="string"?saved:"classic";
 log.dataset.background=["classic","dark","purple","ocean","aurora","nebula","particles"].includes(value)?value:"classic";
 if(picker)picker.value=log.dataset.background;
 if(value==="dark"){log.style.setProperty("--wall-bubble-sent","#145a49");log.style.setProperty("--wall-bubble-received","#26343e");log.style.setProperty("--wall-text","#f4f7f8");log.style.setProperty("--wall-stamp","#c4d0d5");if(note)note.textContent="خلفية داكنة مع فقاعات خضراء ورمادية ونص واضح.";}
 else if(value==="purple"){log.style.setProperty("--wall-bubble-sent","#e7d8ff");log.style.setProperty("--wall-bubble-received","#fffaff");log.style.setProperty("--wall-text","#271b3b");log.style.setProperty("--wall-stamp","#6c5a80");if(note)note.textContent="درجات بنفسجية هادئة وفقاعات متناسقة.";}
 else if(value==="ocean"){log.style.setProperty("--wall-bubble-sent","#bfefff");log.style.setProperty("--wall-bubble-received","#f4fbff");log.style.setProperty("--wall-text","#102b3b");log.style.setProperty("--wall-stamp","#496a7a");if(note)note.textContent="خلفية محيطية زرقاء وفقاعات سماوية.";}
 else if(value==="aurora"||value==="nebula"||value==="particles"){log.style.setProperty("--wall-bubble-sent","rgba(30,91,91,.88)");log.style.setProperty("--wall-bubble-received","rgba(20,25,43,.88)");log.style.setProperty("--wall-text","#f5f7ff");log.style.setProperty("--wall-stamp","#d2d9e8");if(note)note.textContent=value==="aurora"?"شفق قطبي متحرك بألوان هادئة.":value==="nebula"?"سديم فضائي متحرك بألوان بنفسجية وزرقاء.":"نجوم متحركة بخفة في خلفية المحادثة."; }
 else{log.style.setProperty("--wall-bubble-sent","#d9fdd3");log.style.setProperty("--wall-bubble-received","#ffffff");log.style.setProperty("--wall-text","#17212b");log.style.setProperty("--wall-stamp","#52616b");if(note)note.textContent="خلفية كلاسيكية دافئة وفقاعات خضراء وبيضاء.";}
}
function closeImageViewer(){$("imageViewer").hidden=true;$("imageViewerImage").removeAttribute("src");}
function openProfile(){
 ensureProfileShareButton();
 $("profileNameInput").value=currentName();
 $("profileBioInput").value=localStorage.getItem(BIO_KEY)||"";
 $("profileAvatarPreview").replaceChildren();
 if(currentPhoto()){const img=document.createElement("img");img.src=currentPhoto();img.alt="صورتك الشخصية";$("profileAvatarPreview").appendChild(img);}else $("profileAvatarPreview").textContent=initials(currentName());
 $("themeSelect").value=localStorage.getItem(THEME_KEY)||"blue";
 $("soundSetting").checked=localStorage.getItem(SOUND_KEY)!=="off";
 $("ringtonePreset").value=localStorage.getItem(RINGTONE_KEY)||"classic";
 $("ringtoneStatus").textContent="";
 getRingtoneClip().then(clip=>{if(clip){$("ringtonePreset").value="custom";$("ringtoneFileName").textContent=clip.name||"مقطع محفوظ";$("ringtoneStart").value=clip.start||0;$("ringtoneEnd").value=clip.end||clip.duration;$("ringtoneStartRange").max=clip.duration;$("ringtoneEndRange").max=clip.duration;$("ringtoneStartRange").value=clip.start||0;$("ringtoneEndRange").value=clip.end||clip.duration;$("ringtoneDuration").textContent="مدة الملف: "+clip.duration.toFixed(1)+" ثانية";$("saveRingtoneClip").disabled=false;}}).catch(()=>{});
 $("notifySetting").checked=localStorage.getItem(NOTIFY_KEY)==="on";
 $("profileError").hidden=true;$("profileModal").hidden=false;
}
function ensureProfileShareButton(){
 const form=$("profileForm");if(!form||$("shareMyProfileLink"))return;
 const button=document.createElement("button");button.id="shareMyProfileLink";button.type="button";button.className="secondary-button share-link-button";button.textContent="مشاركة رابط حسابي";
 button.addEventListener("click",async()=>shareAppLink("user",myId,"أضفني إلى Seif Messages"));
 const anchor=form.querySelector(".delete-account-area");if(anchor)form.insertBefore(button,anchor);else form.appendChild(button);
}
function applyTheme(theme){const allowed=["blue","purple","green"];const value=allowed.includes(theme)?theme:"blue";document.documentElement.dataset.theme=value;localStorage.setItem(THEME_KEY,value);const picker=$("themeSelect");if(picker&&picker.value!==value)picker.value=value;document.querySelectorAll("[data-theme-choice]").forEach(card=>card.setAttribute("aria-pressed",String(card.dataset.themeChoice===value)));}
function applyMode(mode,animate=true){const root=document.documentElement,value=mode==="dark"?"dark":"light",button=$("themeModeToggle"),reduced=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
 const commit=()=>{root.dataset.mode=value;localStorage.setItem(MODE_KEY,value);root.style.colorScheme=value;if(button){button.innerHTML=`<span class="mode-switch-track" aria-hidden="true"><span class="mode-switch-stars"></span><span class="mode-switch-orb">${uiIcon(value==="dark"?"moon":"sun")}</span></span><span class="mode-switch-label">${value==="dark"?"الوضع الفاتح":"الوضع الداكن"}</span>`;button.setAttribute("aria-pressed",String(value==="dark"));button.title=value==="dark"?"التبديل إلى الوضع الفاتح":"التبديل إلى الوضع الليلي";}};
 if(!animate||reduced){commit();return;}
 const rect=button?.getBoundingClientRect();
 if(rect){root.style.setProperty("--theme-origin-x",(rect.left+rect.width/2)+"px");root.style.setProperty("--theme-origin-y",(rect.top+rect.height/2)+"px");}
 root.classList.remove("theme-switching");void root.offsetWidth;root.classList.add("theme-switching");
 if(button){button.classList.remove("theme-toggle-animating");void button.offsetWidth;button.classList.add("theme-toggle-animating");}
 if(typeof document.startViewTransition==="function"){const transition=document.startViewTransition(commit);transition.finished.catch(()=>{}).finally(()=>{root.classList.remove("theme-switching");root.style.removeProperty("--theme-origin-x");root.style.removeProperty("--theme-origin-y");});}
 else{commit();window.setTimeout(async()=>{root.classList.remove("theme-switching");root.style.removeProperty("--theme-origin-x");root.style.removeProperty("--theme-origin-y");button?.classList.remove("theme-toggle-animating");},720);}
}
async function saveProfilePhoto(file){if(!file)return;if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>100*1024){$("profileError").textContent="اختر صورة JPG أو PNG أو WEBP بحجم لا يتجاوز 100KB.";$("profileError").hidden=false;return;}const reader=new FileReader();reader.onload=async()=>{localStorage.setItem(PHOTO_KEY,String(reader.result));$("profileAvatarPreview").replaceChildren();const img=document.createElement("img");img.src=String(reader.result);img.alt="صورتك الشخصية";$("profileAvatarPreview").appendChild(img);try{await api("wasel_chat_people?user_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({avatar_data:String(reader.result)})});await loadPeople();}catch(e){status("الصورة محفوظة على هذا الجهاز، لكن لم يتأكد حفظها على الخادم: "+e.message,true);}};reader.readAsDataURL(file);}
async function deleteMessage(m){if(!await waselConfirm("حذف هذه الرسالة من المحادثة؟"))return;try{await api("wasel_chat_messages?id=eq."+m.id+"&sender_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({deleted_at:new Date().toISOString(),})});status("تم وضع علامة الحذف على الرسالة.");await loadMessages();}catch(e){status("تعذر حذف الرسالة. تحقق من تحديث قاعدة البيانات.",true);}}
function readPendingQueue(){try{const q=JSON.parse(localStorage.getItem(PENDING_QUEUE_KEY)||"[]");return Array.isArray(q)?q:[];}catch(e){return [];}}
function writePendingQueue(queue){localStorage.setItem(PENDING_QUEUE_KEY,JSON.stringify(queue));updateOfflineBanner();if(selectedId)renderMessages();}
function pendingForSelected(){return readPendingQueue().filter(item=>item.recipient_id===selectedId&&item.sender_id===myId);}
function updateOfflineBanner(){
 let banner=$("offlineQueueBanner");if(!banner){banner=document.createElement("div");banner.id="offlineQueueBanner";banner.className="offline-queue-banner";banner.setAttribute("role","status");const anchor=document.querySelector(".app")||document.body;anchor.insertBefore(banner,anchor.firstChild);}
 const count=readPendingQueue().length;banner.hidden=navigator.onLine&&count===0;
 banner.textContent=!navigator.onLine?(count?"أنت غير متصل — "+count+" رسالة بانتظار الإرسال.":"أنت غير متصل بالإنترنت؛ يمكنك قراءة الرسائل المحفوظة."):(count?"عاد الاتصال — لديك "+count+" رسالة معلّقة.":"");
 if(count&&navigator.onLine){const retry=document.createElement("button");retry.type="button";retry.textContent="إعادة المحاولة";retry.addEventListener("click",retryAllPending);banner.appendChild(retry);}
}
function queueTextMessage(body,recipientId,quotedId){
 const queue=readPendingQueue();const item={id:createUuid(),sender_id:myId,sender_name:currentName(),recipient_id:recipientId,body,reply_to:quotedId||null,created_at:new Date().toISOString(),pending:true};
 queue.push(item);localStorage.setItem(PENDING_QUEUE_KEY,JSON.stringify(queue));updateOfflineBanner();if(selectedId===recipientId)renderMessages(true);return item;
}
async function retryPendingMessage(id){
 const item=readPendingQueue().find(x=>x.id===id);if(!item)return;if(!canContact(item.recipient_id)){localStorage.setItem(PENDING_QUEUE_KEY,JSON.stringify(readPendingQueue().filter(x=>x.id!==id)));updateOfflineBanner();contactRestrictionNotice();return;}
 if(!navigator.onLine){status("لا يوجد اتصال بالإنترنت بعد.",true);updateOfflineBanner();return;}
 try{
  await api("wasel_chat_messages",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({room_id:ROOM,sender_id:item.sender_id,sender_name:item.sender_name,recipient_id:item.recipient_id,body:item.body,image_data:null,reply_to:item.reply_to})});
  localStorage.setItem(PENDING_QUEUE_KEY,JSON.stringify(readPendingQueue().filter(x=>x.id!==id)));updateOfflineBanner();status("تم إرسال الرسالة المعلّقة.");if(selectedId===item.recipient_id)await loadMessages(true);renderMessages(true);
 }catch(e){status(e instanceof TypeError?"تعذر الاتصال بالخادم؛ بقيت الرسالة محفوظة محليًا.":"تعذّر إرسال الرسالة: "+e.message,true);updateOfflineBanner();}
}
async function retryAllPending(){for(const item of readPendingQueue()){if(!navigator.onLine)break;await retryPendingMessage(item.id);}}
function installOfflineQueue(){
 updateOfflineBanner();
 setConnectionState(navigator.onLine?"connecting":"offline");
 window.addEventListener("offline",async()=>{setConnectionState("offline");updateOfflineBanner();});
 window.addEventListener("online",async()=>{setConnectionState("connecting");updateOfflineBanner();retryAllPending().catch(()=>{});refresh().catch(()=>{});});
 window.addEventListener("visibilitychange",async()=>{if(document.visibilityState==="visible")refresh().catch(()=>{});});
}
async function sendText(){
 const field=$("messageText"),body=field.value.trim();if(!body||!selectedId||selectedId===myId)return;if(!canContact(selectedId)){contactRestrictionNotice();return;}
 const recipientId=selectedId,quotedId=replyTo,firstMessageKey="wasel-first-message-animation-v1:"+myId+":"+recipientId,animateFirstMessage=localStorage.getItem(firstMessageKey)!=="1";
 if(!navigator.onLine){queueTextMessage(body,recipientId,quotedId);field.value="";field.dispatchEvent(new Event("input",{bubbles:true}));clearReply();await setTyping(false);status("حُفظت الرسالة على هذا الجهاز وستحتاج إلى الإرسال عند عودة الإنترنت.");field.focus();return;}
 try{await api("wasel_chat_messages",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({room_id:ROOM,sender_id:myId,sender_name:currentName(),recipient_id:recipientId,body,image_data:null,reply_to:quotedId})});field.value="";field.dispatchEvent(new Event("input",{bubbles:true}));clearReply();await setTyping(false);playSound();if(animateFirstMessage){localStorage.setItem(firstMessageKey,"1");playFirstConversationBurst();}await loadMessages(true);field.focus();}
 catch(e){if(e instanceof TypeError||!navigator.onLine){queueTextMessage(body,recipientId,quotedId);field.value="";field.dispatchEvent(new Event("input",{bubbles:true}));clearReply();status("انقطع الاتصال؛ حُفظت الرسالة محليًا لإعادة المحاولة.",true);}else status("تعذر إرسال الرسالة. شغّل schema.sql المحدّث في Supabase. "+e.message,true);}
}
async function sendImage(file){
 if(!file||!selectedId||selectedId===myId)return;if(!canContact(selectedId)){contactRestrictionNotice();return;}if(!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)){status("اختر صورة JPG أو PNG أو WEBP أو GIF.",true);return;}if(file.size>350*1024){status("اختر صورة أصغر من 350KB حتى يمكن إرسالها.",true);return;}const viewOnce=await waselConfirm("هل تريد إرسال هذه الصورة للعرض مرة واحدة فقط؟\\nموافق = عرض مرة واحدة، إلغاء = صورة عادية.");
 const reader=new FileReader();reader.onload=async()=>{try{await api("wasel_chat_messages",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({room_id:ROOM,sender_id:myId,sender_name:currentName(),recipient_id:selectedId,body:"",image_data:reader.result,view_once:viewOnce,reply_to:replyTo})});clearReply();await loadMessages(true);}catch(e){status("تعذر إرسال الصورة. شغّل schema.sql المحدّث في Supabase.",true);}};reader.onerror=()=>status("تعذر قراءة الصورة.",true);reader.readAsDataURL(file);
}
async function setTyping(on,mode="typing"){if(localStorage.getItem(GHOST_KEY)==="on"||!currentName()||!selectedId||selectedId===myId)return;try{await api("wasel_chat_people?user_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({is_typing:on,typing_to:on?selectedId:null,presence_mode:on?mode:"online",last_seen:new Date().toISOString()})});}catch(e){}}
function enableMobileSwipeNavigation(){let startX=0,startY=0;const chat=$("chatLog");chat.addEventListener("touchstart",e=>{if(!e.touches||e.touches.length!==1)return;startX=e.touches[0].clientX;startY=e.touches[0].clientY;},{passive:true});chat.addEventListener("touchend",e=>{if(!e.changedTouches||!e.changedTouches.length)return;const dx=e.changedTouches[0].clientX-startX,dy=e.changedTouches[0].clientY-startY;if(window.matchMedia("(max-width: 620px)").matches&&document.body.classList.contains("mobile-chat-open")&&dx>100&&Math.abs(dy)<65){mobileBack();}},{passive:true});}enableMobileSwipeNavigation();
let mobileChatHistoryActive=false;
function mobileBack(fromPopState=false){if(!fromPopState&&mobileChatHistoryActive){history.back();return;}mobileChatHistoryActive=false;document.body.classList.remove("mobile-chat-open","chat-open");selectedId="";messageLoadVersion++;messages=[];lastSignature="";localStorage.removeItem(SELECTED_KEY);const title=$("chatTitle");if(title){title.textContent="محادثاتي";title.classList.remove("user-name-color");}const subtitle=$("chatSubtitle");if(subtitle)subtitle.textContent="اختر شخصاً لبدء محادثة";const avatar=$("chatAvatar");if(avatar){avatar.classList.remove("seif-owner-avatar");setAvatarFallback(avatar,"Seif");}["messageText","sendMessage","chatImage","cameraImage","chatDocument","chatAudio"].forEach(id=>{if($(id))$(id).disabled=true;});renderPeople();renderMessages();document.querySelectorAll(".navitem").forEach(n=>n.classList.toggle("active",n.dataset.view==="people"));}
window.addEventListener("popstate",async()=>{if(mobileChatHistoryActive){mobileBack(true);}});
$("mobileBack").addEventListener("click",mobileBack);
function openNewChatPicker(){
 const overlay=document.createElement("div");overlay.className="modal-overlay";overlay.id="newChatPicker";
 const card=document.createElement("section");card.className="calls-history-card";card.style.maxWidth="420px";card.style.width="min(92vw,420px)";
 const head=document.createElement("div");head.className="calls-history-head";
 const title=document.createElement("strong");title.textContent="بدء محادثة جديدة";
 const close=document.createElement("button");close.type="button";close.className="call-close";close.textContent="إغلاق";close.addEventListener("click",async()=>overlay.remove());
 head.append(title,close);
 const search=document.createElement("input");search.type="search";search.placeholder="ابحث عن شخص…";search.setAttribute("aria-label","ابحث عن شخص");search.style.cssText="width:100%;box-sizing:border-box;margin:12px 0;padding:12px;border-radius:12px;border:1px solid var(--line);background:var(--panel);color:inherit";
 const list=document.createElement("div");list.className="calls-history-list";list.style.maxHeight="55vh";list.style.overflowY="auto";
 const candidates=people.filter(p=>p.user_id!==myId&&canContact(p.user_id));
 const draw=()=>{list.replaceChildren();const q=search.value.trim().toLocaleLowerCase();const rows=candidates.filter(p=>(p.display_name||"مستخدم").toLocaleLowerCase().includes(q));if(!rows.length){const empty=document.createElement("p");empty.textContent="لا يوجد أشخاص مطابقون.";list.append(empty);return;}for(const person of rows){const item=document.createElement("button");item.type="button";item.className="person";item.style.cssText="width:100%;text-align:right;margin:4px 0";const name=document.createElement("strong");name.textContent=person.display_name||"مستخدم";const number=document.createElement("small");number.textContent="رقم المستخدم: "+(person.user_number||"—");const info=document.createElement("span");info.className="personmeta";info.append(name,number);item.append(info);item.addEventListener("click",async()=>{overlay.remove();setSocialView("messages");selectPerson(person.user_id);});list.append(item);}};
 search.addEventListener("input",draw);draw();card.append(head,search,list);overlay.append(card);overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.remove();});document.body.append(overlay);search.focus();
}
$("statusShortcut").addEventListener("click",async()=>{setSocialView("home");$("addStoryButton")?.click();});
$("newChatShortcut").addEventListener("click",openNewChatPicker);

// Responsive top navigation and slide-over application drawer.
function setDrawerOpen(open){
 const drawer=$("appDrawer"),backdrop=$("drawerBackdrop"),toggle=$("mainMenuToggle");
 if(!drawer||!backdrop)return;
 drawer.classList.toggle("is-open",open);backdrop.hidden=!open;
 drawer.setAttribute("aria-hidden",String(!open));drawer.inert=!open;
 document.body.classList.toggle("drawer-open",open);
 toggle?.setAttribute("aria-expanded",String(open));
 if(open)$("drawerClose")?.focus();else toggle?.focus();
}
function runAppNavigation(action){
 setDrawerOpen(false);
 $("sidebarMenu").hidden=true;
 document.querySelectorAll("[data-nav-action]").forEach(el=>el.classList.toggle("is-active",el.dataset.navAction===action));
 document.querySelectorAll(".navitem").forEach(el=>el.classList.toggle("active",el.dataset.navAction===action));
 switch(action){
  case "chats":
   if(document.body.classList.contains("mobile-chat-open"))mobileBack(true);
   setSocialView("messages");
   if($("favoritesToggle")?.getAttribute("aria-pressed")==="true")$("favoritesToggle").click();
   $("people")?.scrollTo({top:0,behavior:"smooth"});
   $("peopleSearch")?.blur();
   break;
  case "new-chat":
   if(document.body.classList.contains("mobile-chat-open"))mobileBack(true);
   setSocialView("messages");
   openNewChatPicker();
   break;
  case "calls":openCallsHistory();break;
  case "settings":setSocialView("settings");break;
  case "favorites":
   if(document.body.classList.contains("mobile-chat-open"))mobileBack(true);
   setSocialView("messages");
   $("favoritesToggle")?.click();
   break;
  case "status":$("statusShortcut")?.click();break;
  case "export":
   if($("exportChatBackup"))$("exportChatBackup").click();
   else status("خيار التصدير غير جاهز الآن.",true);
   break;
  case "theme":applyMode(document.documentElement.dataset.mode==="dark"?"light":"dark");break;
  case "admin":
   if($("seifAdminButton"))$("seifAdminButton").click();
   else status("أدوات المالك متاحة للحسابات التي تملك صلاحية المالك.");
   break;
 }
}
$("mainMenuToggle")?.addEventListener("click",async()=>setDrawerOpen(!$("appDrawer").classList.contains("is-open")));
$("sidebarMenuButton").addEventListener("click",async()=>{const menu=$("sidebarMenu"),open=menu.hidden;menu.hidden=!open;$("sidebarMenuButton").setAttribute("aria-expanded",String(open));});
$("drawerClose")?.addEventListener("click",async()=>setDrawerOpen(false));
$("drawerBackdrop")?.addEventListener("click",async()=>setDrawerOpen(false));
document.querySelectorAll("[data-nav-action]").forEach(button=>button.addEventListener("click",async()=>runAppNavigation(button.dataset.navAction)));
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&$("appDrawer")?.classList.contains("is-open"))setDrawerOpen(false);});

$("sidebarProfile").addEventListener("click",async()=>{$("sidebarMenu").hidden=true;openProfile();});
$("sidebarFavorites").addEventListener("click",async()=>{$("sidebarMenu").hidden=true;$("favoritesToggle").click();});
$("sidebarTheme").addEventListener("click",async()=>{$("sidebarMenu").hidden=true;applyMode(document.documentElement.dataset.mode==="dark"?"light":"dark");});
document.addEventListener("click",e=>{if(!$("sidebarMenu").hidden&&!$("sidebarMenu").contains(e.target)&&!$("sidebarMenuButton").contains(e.target)){$("sidebarMenu").hidden=true;$("sidebarMenuButton").setAttribute("aria-expanded","false");}});
$("profileOpen")?.addEventListener("click",openProfile);$("editName").addEventListener("click",openProfile);$("chatBackground").addEventListener("change",e=>{const all=JSON.parse(localStorage.getItem(BG_KEY)||"{}");if(selectedId){all[selectedId]=e.target.value==="custom"&&all[selectedId]?.type==="custom"?all[selectedId]:(e.target.value==="custom"?"classic":e.target.value);localStorage.setItem(BG_KEY,JSON.stringify(all));}applyChatBackground();});$("wallpaperImage").addEventListener("change",e=>{const file=e.target.files&&e.target.files[0];e.target.value="";if(!file)return;if(!selectedId){status("اختر محادثة أولًا لتخصيص خلفيتها.",true);return;}if(!["image/jpeg","image/png","image/webp"].includes(file.type)){status("اختر صورة JPG أو PNG أو WEBP.",true);return;}if(file.size>12*1024*1024){status("حجم الصورة كبير؛ اختر صورة أصغر من 12MB.",true);return;}const reader=new FileReader();reader.onerror=()=>status("تعذر قراءة الصورة المختارة.",true);reader.onload=()=>{const img=new Image();img.onerror=()=>status("تعذر فتح الصورة.",true);img.onload=()=>{try{const max=1600,scale=Math.min(1,max/Math.max(img.width,img.height)),canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0,canvas.width,canvas.height);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;let total=0,count=0;const step=Math.max(4,Math.floor(pixels.length/12000/4)*4);for(let i=0;i<pixels.length;i+=step){total+=(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2])/255;count++;}const dark=count?total/count<.48:false,data=canvas.toDataURL("image/jpeg",.78),all=JSON.parse(localStorage.getItem(BG_KEY)||"{}");all[selectedId]={type:"custom",data,dark};localStorage.setItem(BG_KEY,JSON.stringify(all));applyChatBackground();status("تم تطبيق الخلفية الخاصة وتنسيق ألوان الفقاعات تلقائيًا.");}catch(err){status("تعذر تجهيز الصورة؛ جرّب صورة أصغر.",true);}};img.src=String(reader.result);};reader.readAsDataURL(file);});$("muteChat").addEventListener("click",async()=>{const all=JSON.parse(localStorage.getItem(MUTE_KEY)||"{}");if(!selectedId)return;all[selectedId]=!all[selectedId];localStorage.setItem(MUTE_KEY,JSON.stringify(all));$("muteChat").innerHTML=uiIcon(all[selectedId]?"bellOff":"bell")+" "+(all[selectedId]?"إلغاء كتم المحادثة":"كتم المحادثة");status(all[selectedId]?"تم كتم إشعارات هذه المحادثة على هذا الجهاز":"تم إلغاء كتم المحادثة");});$("profileClose").addEventListener("click",async()=>$("profileModal").hidden=true);$("contactClose").addEventListener("click",async()=>$("contactModal").hidden=true);$("chatAvatarButton").addEventListener("click",openContactProfile);$("contactMessageSearch").addEventListener("click",async()=>{$("contactModal").hidden=true;const term=await waselPrompt("اكتب كلمة للبحث في المحادثة:");if(term){const found=messages.find(m=>(m.body||"").toLowerCase().includes(term.toLowerCase()));status(found?"تم العثور على رسالة مطابقة.":"لا توجد رسالة مطابقة.");}});$("themeModeToggle").addEventListener("click",async()=>applyMode(document.documentElement.dataset.mode==="dark"?"light":"dark"));$("socialThemeToggle").addEventListener("click",async()=>{applyMode(document.documentElement.dataset.mode==="dark"?"light":"dark");$("socialThemeToggle").textContent=document.documentElement.dataset.mode==="dark"?"التبديل إلى الوضع الفاتح":"التبديل إلى الوضع الداكن";});$("messageSearchInput").addEventListener("input",e=>{messageSearchTerm=e.target.value.trim().toLocaleLowerCase();messageSearchIndex=0;updateSearchMatches();renderMessages();});$("imageViewerClose").addEventListener("click",closeImageViewer);$("imageViewer").addEventListener("click",e=>{if(e.target===$("imageViewer"))closeImageViewer();});$("profilePhotoInput").addEventListener("change",e=>{if(e.target.files?.[0])saveProfilePhoto(e.target.files[0]);e.target.value="";});$("favoritesToggle").addEventListener("click",async()=>{const active=$("favoritesToggle").getAttribute("aria-pressed")!=="true";$("favoritesToggle").setAttribute("aria-pressed",String(active));$("favoritesToggle").innerHTML=uiIcon("star")+" "+(active?"عرض الكل":"المفضّلون");renderPeople();});$("themeSelect").addEventListener("change",e=>applyTheme(e.target.value));document.querySelectorAll("[data-theme-choice]").forEach(card=>card.addEventListener("click",async()=>applyTheme(card.dataset.themeChoice)));
document.querySelectorAll(".navitem").forEach(b=>b.addEventListener("click",async()=>{const v=b.dataset.view;document.querySelectorAll(".navitem").forEach(n=>n.classList.toggle("active",n===b));if(v==="settings"){openProfile();return;}if(v==="people"||v==="chats"){document.body.classList.remove("mobile-chat-open");if(v==="chats"){$("peopleSearch").value="";renderPeople();}else $("peopleSearch").focus({preventScroll:true});}}));
function openNameSetup(){$("displayNameInput").value=currentName();$("nameSetupError").hidden=true;$("nameSetup").hidden=false;$("displayNameInput").focus();}
async function recordMissedIncomingCall(message,kind){
 const key="missed-"+String(message.id);if(handledCallOffers.has(key))return;handledCallOffers.add(key);
 const title=kind==="video"?"مكالمة فيديو فائتة":"مكالمة صوتية فائتة";
 if("Notification" in window&&Notification.permission==="granted"){try{new Notification(title,{body:"من "+(message.sender_name||"جهة اتصال"),tag:"seif-missed-"+message.id});}catch(e){}}
 try{
  await api("wasel_chat_messages",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({room_id:ROOM,sender_id:myId,sender_name:currentName()||"مستخدم",recipient_id:message.sender_id,body:[CALL_LOG_PREFIX,kind,"missed","0"].join("|"),image_data:null})});
  await api("wasel_chat_messages?id=eq."+encodeURIComponent(message.id)+"&recipient_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({body:[CALL_OFFER_PREFIX,kind,"missed-recorded",String(Date.now())].join("|")})});
 }catch(e){console.warn("Missed call log could not be saved",e);}
}
let incomingInitialized=false;
async function pollIncoming(){
 let rows=await api("wasel_chat_messages?select=id,sender_id,sender_name,body,image_data,created_at,delivered_at&recipient_id=eq."+encodeURIComponent(myId)+"&room_id=eq."+ROOM+"&order=created_at.desc&limit=100");if(myId===DOTS_ACCOUNT_ID||myId===ROUA_ID)rows=rows.filter(m=>m.sender_id===(myId===DOTS_ACCOUNT_ID?ROUA_ID:DOTS_ACCOUNT_ID));
 const callRows=rows.filter(m=>(m.body||"").startsWith(CALL_OFFER_PREFIX)&&m.sender_id!==myId);
 for(const m of callRows){
  const bits=m.body.split("|"),kind=bits[1]==="video"?"video":"audio";
  if(bits[2]==="missed"){await recordMissedIncomingCall(m,kind);continue;}
  if(bits[2]!=="ringing"||handledCallOffers.has(String(m.id)))continue;
  if(Date.now()-new Date(m.created_at).getTime()>35000){
   handledCallOffers.add(String(m.id));
   try{await api("wasel_chat_messages?id=eq."+encodeURIComponent(m.id)+"&recipient_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({body:[CALL_OFFER_PREFIX,bits[1],"missed",String(Date.now())].join("|")})});}catch(e){}
   await recordMissedIncomingCall(m,kind);continue;
  }
  showIncomingCall(m,kind);
 }
 const regularRows=rows.filter(m=>!(m.body||"").startsWith(CALL_OFFER_PREFIX));
 const newRows=regularRows.filter(m=>m.sender_id!==myId&&!notifiedIds.has(String(m.id)));
 if(!incomingInitialized){newRows.forEach(m=>notifiedIds.add(String(m.id)));incomingInitialized=true;}
 else newRows.forEach(m=>{notifiedIds.add(String(m.id));notifyIncoming(m);});
 const undelivered=rows.filter(m=>!m.delivered_at&&m.sender_id!==myId);
 if(undelivered.length){const now=new Date().toISOString();await api("wasel_chat_messages?id=in.("+undelivered.map(m=>m.id).join(",")+")&recipient_id=eq."+encodeURIComponent(myId)+"&delivered_at=is.null",{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({delivered_at:now})});}
}
async function refresh(){if(!legacyMode&&!socialAuthSession?.user?.id)return;if(polling)return;if(!navigator.onLine){setConnectionState("offline");updateOfflineBanner();return;}if(!currentName()){setConnectionState("ready");return;}polling=true;setConnectionState("connecting");try{if(await checkAccountModeration())return;try{await savePresence();}catch(presenceError){console.warn("Presence update failed; continuing to load people",presenceError);}await loadPeople();await handleSharedLink();await pollIncoming();if(selectedId)await loadMessages();setConnectionState("online");}catch(e){setConnectionState(e instanceof TypeError||!navigator.onLine?"service":"online");status(!navigator.onLine?"انقطع اتصال الإنترنت. ستتم إعادة المحاولة تلقائيًا.":e instanceof TypeError?"تعذر الوصول إلى خدمة التطبيق. تحقق من اتصالك ثم حاول مجددًا.":"تعذر تحديث البيانات: "+e.message,true);}finally{polling=false;}}
$("peopleSearch")?.addEventListener("input",renderPeople);
$("deleteAccountButton").addEventListener("click",async()=>{
 if(!currentName()){status("لا يوجد حساب نشط لحذفه.",true);return;}
 if(!await waselConfirm("هل تريد حذف حسابك «"+currentName()+"» من قائمة الأشخاص؟\n\nسيُحذف ملفك من قائمة الأشخاص وإعدادات الهوية من هذا المتصفح. قد تبقى الرسائل القديمة في قاعدة البيانات.","حذف الحساب"))return;
 const button=$("deleteAccountButton");button.disabled=true;button.textContent="جارٍ الحذف…";$("profileError").hidden=true;
 try{
  const filter="user_id=eq."+encodeURIComponent(myId)+"&room_id=eq."+encodeURIComponent(ROOM);
  const before=await api("wasel_chat_people?select=user_id&"+filter);
  if(before.length){
   const deleted=await api("wasel_chat_people?"+filter,{method:"DELETE",headers:{"Prefer":"return=representation"}});
   if(!Array.isArray(deleted)||deleted.length===0){
    const remaining=await api("wasel_chat_people?select=user_id&"+filter);
    if(remaining.length)throw new Error("ما زال ملفك موجودًا على الخادم؛ صلاحية DELETE أو سياسة RLS تمنع الحذف. شغّل schema.sql المحدّث في Supabase.");
   }
  }
  const accounts=JSON.parse(localStorage.getItem(ACCOUNTS_KEY)||"[]").filter(a=>a.id!==myId);
  localStorage.setItem(ACCOUNTS_KEY,JSON.stringify(accounts));
  [PROFILE_KEY,ID_KEY,PHOTO_KEY,BIO_KEY,SELECTED_KEY].forEach(key=>localStorage.removeItem(key));
  $("profileModal").hidden=true;
  showWaselToast(before.length?"تم حذف ملف الحساب من الخادم وهذا الجهاز.":"لم يكن ملف الحساب موجوداً على الخادم؛ أزلنا الهوية من هذا الجهاز.");
  setTimeout(()=>location.reload(),1200);
 }catch(e){
  button.disabled=false;button.textContent="حذف الحساب";
  $("profileError").textContent="تعذر حذف الحساب: "+e.message;
  $("profileError").hidden=false;
 }
});
$("settingsContactSend")?.addEventListener("click",async()=>{
 const field=$("settingsContactMessage"),note=$("settingsContactStatus"),button=$("settingsContactSend");
 const message=(field?.value||"").trim();
 if(!message){note.textContent="اكتب رسالتك أولاً.";note.hidden=false;return;}
 if(message.length>1800){note.textContent="الرسالة طويلة جدًا.";note.hidden=false;return;}
 if(myId===SEIF_ARABIC_ID){note.textContent="هذا القسم مخصص لرسائل المستخدمين إلى مالك التطبيق.";note.hidden=false;return;}
 button.disabled=true;button.textContent="جارٍ الإرسال…";note.hidden=true;
 try{
  await api("wasel_chat_messages",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({room_id:ROOM,sender_id:myId,sender_name:currentName()||"مستخدم",recipient_id:SEIF_ARABIC_ID,body:message,image_data:null})});
  field.value="";note.textContent="تم إرسال رسالتك إلى سيف كرسالة عادية.";note.className="settings-contact-success";note.hidden=false;
 }catch(error){
  note.textContent="تعذر إرسال الرسالة: "+(error.message||"تحقق من اتصال الإنترنت.");note.className="nameerror";note.hidden=false;
 }finally{button.disabled=false;button.textContent="إرسال إلى سيف";}
});

let selectedRingtoneFile=null,selectedRingtoneDuration=0;
function setRingtoneStatus(message,isError=false){const node=$("ringtoneStatus");if(node){node.textContent=message;node.classList.toggle("error",isError);}}
function stopRingtonePreview(){if(ringtonePreviewAudio){ringtonePreviewAudio.pause();ringtonePreviewAudio.removeAttribute("src");ringtonePreviewAudio.load();ringtonePreviewAudio=null;}if(ringtonePreviewUrl){URL.revokeObjectURL(ringtonePreviewUrl);ringtonePreviewUrl=null;}}
$("ringtonePreset").addEventListener("change",e=>{const value=e.target.value;localStorage.setItem(RINGTONE_KEY,value);if(value!=="custom")setRingtoneStatus("تم اختيار النغمة. ستعمل عند ورود مكالمة.");else setRingtoneStatus("اختر ملفًا صوتيًا واحفظ المقطع المخصص.");});
$("ringtoneFile").addEventListener("change",e=>{
 const file=e.target.files?.[0];if(!file)return;
 if(!file.type.startsWith("audio/")){setRingtoneStatus("اختر ملفًا صوتيًا صالحًا.",true);return;}
 if(file.size>25*1024*1024){setRingtoneStatus("حجم الملف أكبر من 25MB. اختر ملفًا أصغر.",true);e.target.value="";return;}
 selectedRingtoneFile=file;const url=URL.createObjectURL(file),probe=new Audio();probe.preload="metadata";
 probe.onloadedmetadata=()=>{selectedRingtoneDuration=Number.isFinite(probe.duration)?probe.duration:0;URL.revokeObjectURL(url);if(!selectedRingtoneDuration){setRingtoneStatus("تعذر قراءة مدة الملف الصوتي.",true);return;}$("ringtoneFileName").textContent=file.name;$("ringtoneStart").value="0";$("ringtoneEnd").value=selectedRingtoneDuration.toFixed(1);$("ringtoneStart").max=selectedRingtoneDuration;$("ringtoneEnd").max=selectedRingtoneDuration;$("ringtoneStartRange").max=selectedRingtoneDuration;$("ringtoneEndRange").max=selectedRingtoneDuration;$("ringtoneStartRange").value=0;$("ringtoneEndRange").value=selectedRingtoneDuration;$("ringtoneDuration").textContent="مدة الملف: "+selectedRingtoneDuration.toFixed(1)+" ثانية";$("saveRingtoneClip").disabled=false;$("ringtonePreset").value="custom";setRingtoneStatus("حدد بداية ونهاية المقطع ثم جرّبه واحفظه.");};
 probe.onerror=()=>{URL.revokeObjectURL(url);setRingtoneStatus("هذا الملف غير مدعوم أو تالف.",true);};probe.src=url;
});
["ringtoneStart","ringtoneStartRange"].forEach(id=>$(id).addEventListener("input",e=>{const v=e.target.value;$("ringtoneStart").value=v;$("ringtoneStartRange").value=v;}));
["ringtoneEnd","ringtoneEndRange"].forEach(id=>$(id).addEventListener("input",e=>{const v=e.target.value;$("ringtoneEnd").value=v;$("ringtoneEndRange").value=v;}));
$("previewRingtone").addEventListener("click",async()=>{
 try{
  stopRingtonePreview();clearTimeout(ringtonePreviewTimer);
  if($("ringtonePreset").value!=="custom"&&!selectedRingtoneFile){
   await startRingtone();ringtonePreviewTimer=setTimeout(()=>stopRingtone(),4500);setRingtoneStatus("تجربة النغمة الجاهزة لمدة قصيرة.");return;
  }
  let blob=selectedRingtoneFile;
  if(!blob){const saved=await getRingtoneClip();blob=saved?.blob;if(!blob)throw new Error("اختر أغنية من الهاتف أولًا.");}
  const clip=ringtoneSegment();if(clip.start>=clip.end)throw new Error("يجب أن تكون النهاية بعد البداية.");
  ringtonePreviewUrl=URL.createObjectURL(blob);const audio=new Audio(ringtonePreviewUrl);ringtonePreviewAudio=audio;audio.currentTime=clip.start;
  audio.addEventListener("timeupdate",async()=>{if(ringtonePreviewAudio===audio&&audio.currentTime>=clip.end)stopRingtonePreview();});
  audio.addEventListener("ended",async()=>{if(ringtonePreviewAudio===audio)stopRingtonePreview();});
  await audio.play();setRingtoneStatus("تستمع الآن إلى الجزء المحدد.");
 }catch(error){setRingtoneStatus(error.message||"تعذرت تجربة النغمة.",true);}
});
$("stopRingtonePreview").addEventListener("click",async()=>{clearTimeout(ringtonePreviewTimer);stopRingtonePreview();stopRingtone();setRingtoneStatus("تم إيقاف التجربة.");});
$("saveRingtoneClip").addEventListener("click",async()=>{
 try{
  const blob=selectedRingtoneFile|| (await getRingtoneClip())?.blob;if(!blob)throw new Error("اختر أغنية من الهاتف أولًا.");
  const clip=ringtoneSegment(),duration=selectedRingtoneDuration|| (await getRingtoneClip())?.duration;
  if(!duration||clip.start<0||clip.start>=clip.end||clip.end>duration)throw new Error("راجع وقت البداية والنهاية ضمن مدة الملف.");
  const name=selectedRingtoneFile?.name||(await getRingtoneClip())?.name||"مقطع مخصص";
  await storeRingtoneClip(blob,{name,duration,start:clip.start,end:clip.end});
  localStorage.setItem(RINGTONE_KEY,"custom");$("ringtonePreset").value="custom";setRingtoneStatus("تم حفظ المقطع كنغمة رنين على هذا الجهاز.");
 }catch(error){setRingtoneStatus(error.message||"تعذر حفظ النغمة.",true);}
});
$("profileForm").addEventListener("submit",async event=>{event.preventDefault();const name=$("profileNameInput").value.trim();if(name.length<2){$("profileError").textContent="اكتب اسمًا من حرفين على الأقل.";$("profileError").hidden=false;return;}const changed=name!==currentName();localStorage.setItem(PROFILE_KEY,name.slice(0,30));localStorage.setItem(BIO_KEY,$("profileBioInput").value.trim().slice(0,120));localStorage.setItem(SOUND_KEY,$("soundSetting").checked?"on":"off");if($("notifySetting").checked){await enableNotifications();}else{localStorage.setItem(NOTIFY_KEY,"off");}applyTheme($("themeSelect").value);$("identity").textContent="أهلاً، "+name;$("profileModal").hidden=true;try{await savePresence();await loadPeople();}catch(e){status("حُفظت التعديلات محليًا لكن تعذر تحديث الملف على الخادم: "+e.message,true);}if(changed&&selectedId){const p=people.find(x=>x.user_id===selectedId);if(p)$("chatTitle").textContent=p.display_name;}renderPeople();});
$("nameSetupForm").addEventListener("submit",async event=>{event.preventDefault();const name=$("displayNameInput").value.trim();if(name.length<2){$("nameSetupError").textContent="اكتب اسمًا من حرفين على الأقل.";$("nameSetupError").hidden=false;return;}localStorage.setItem(PROFILE_KEY,name.slice(0,30));$("nameSetup").hidden=true;$("identity").textContent="أهلاً، "+name;$("messageText").disabled=true;$("sendMessage").disabled=true;$("chatImage").disabled=true;$("setupNotice").hidden=false;$("setupNotice").textContent="اختر اسم صديقك من القائمة. يجب أن يفتح صديقك الموقع ويكتب اسمه أيضًا.";selectedId=null;lastSignature="";renderMessages();renderPeople();await refresh();});

let voiceRecorder=null,voiceChunks=[],voiceStartedAt=0;
async function sendVoiceBlob(blob){
 if(selectedId&&!canContact(selectedId)){contactRestrictionNotice();return;}
 if(!selectedId||selectedId===myId){status("اختر صديقًا أولًا لإرسال رسالة صوتية.",true);return;}
 if(!blob||!blob.size){status("لم يتم تسجيل صوت. حاول مرة أخرى.",true);return;}
 if(blob.size>350*1024){status("التسجيل كبير جدًا. سجّل مقطعًا أقصر من 45 ثانية.",true);return;}
 const reader=new FileReader();
 reader.onload=async()=>{try{
  await api("wasel_chat_messages",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({room_id:ROOM,sender_id:myId,sender_name:currentName(),recipient_id:selectedId,body:"",image_data:null,audio_data:reader.result,reply_to:replyTo})});
  clearReply();status("تم إرسال الرسالة الصوتية.");await loadMessages();
 }catch(e){status("تعذر إرسال التسجيل. تأكد من تشغيل تحديث schema.sql في Supabase. "+e.message,true);}};
 reader.onerror=()=>status("تعذر قراءة التسجيل الصوتي.",true);
 reader.readAsDataURL(blob);
}
async function toggleVoiceRecording(){
 if(voiceRecorder&&voiceRecorder.state==="recording"){voiceRecorder.stop();$("sendMessage").classList.remove("recording");$("sendIcon").innerHTML=uiIcon("mic");return;}
 if(!selectedId||selectedId===myId){status("اختر صديقًا أولًا لإرسال رسالة صوتية.",true);return;}
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){status("تسجيل الصوت غير مدعوم في هذا المتصفح. افتح الموقع عبر HTTPS على متصفح حديث.",true);return;}
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:true});
  const options=MediaRecorder.isTypeSupported("audio/webm;codecs=opus")?{mimeType:"audio/webm;codecs=opus",audioBitsPerSecond:24000}:{audioBitsPerSecond:24000};
  voiceChunks=[];voiceRecorder=new MediaRecorder(stream,options);voiceStartedAt=Date.now();
  voiceRecorder.ondataavailable=e=>{if(e.data&&e.data.size)voiceChunks.push(e.data);};
  voiceRecorder.onerror=()=>status("حدث خطأ أثناء تسجيل الصوت.",true);
  voiceRecorder.onstop=()=>{const blob=new Blob(voiceChunks,{type:voiceRecorder.mimeType||"audio/webm"});stream.getTracks().forEach(t=>t.stop());voiceRecorder=null;setTyping(false);$("sendMessage").classList.remove("recording");$("sendIcon").innerHTML=uiIcon("mic");if(Date.now()-voiceStartedAt<500){status("سجّل لمدة ثانية على الأقل قبل الإرسال.",true);return;}sendVoiceBlob(blob);};
  voiceRecorder.start();setTyping(true,"recording");$("sendMessage").classList.add("recording");$("sendIcon").textContent="■";status("جارٍ التسجيل… اضغط زر التسجيل مرة أخرى للإرسال. الحد الأقصى 45 ثانية.");
  setTimeout(async()=>{if(voiceRecorder&&voiceRecorder.state==="recording"){status("انتهت مدة التسجيل القصوى.");voiceRecorder.stop();$("sendMessage").classList.remove("recording");}},45000);
 }catch(e){status("لم نتمكن من تشغيل الميكروفون. اسمح للموقع باستخدام الميكروفون ثم أعد المحاولة.",true);}
}

$("messageForm").addEventListener("submit",e=>{e.preventDefault();if(!$("messageText").value.trim()){toggleVoiceRecording();return;}if(voiceRecorder&&voiceRecorder.state==="recording"){status("أوقف التسجيل أولًا.",true);return;}sendText();});
$("chatImage").addEventListener("change",e=>{const f=e.target.files&&e.target.files[0];if(f)sendImage(f);e.target.value="";});
$("messageText").addEventListener("input",async()=>{const hasText=Boolean($("messageText").value.trim());$("sendMessage").classList.toggle("has-text",hasText);$("sendIcon").innerHTML=uiIcon(hasText?"send":"mic");$("sendMessage").setAttribute("aria-label",hasText?"إرسال الرسالة":"بدء أو إنهاء تسجيل رسالة صوتية");setTyping(true);clearTimeout(typingTimer);typingTimer=setTimeout(()=>setTyping(false),1800);});
$("messageText").addEventListener("blur",async()=>setTyping(false));

function isGiantEmoji(text){const value=String(text||"").trim();if(!value)return false;const segments=typeof Intl.Segmenter==="function"?[...new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(value)].map(x=>x.segment):Array.from(value);if(segments.length<1||segments.length>3)return false;return segments.every(g=>/^(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:[\u{1F3FB}-\u{1F3FF}])?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F)?(?:[\u{1F3FB}-\u{1F3FF}])?)*|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)$/u.test(g));}
async function pinHash(pin){const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(pin));return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,"0")).join("");}
async function unlockChatIfNeeded(id){const locks=JSON.parse(localStorage.getItem(CHAT_LOCKS_KEY)||"{}");if(!locks[id])return true;const code=await waselPrompt("هذه المحادثة مقفلة. أدخل الرمز السري:");if(code===null)return false;if(await pinHash(code)!==locks[id]){status("الرمز غير صحيح؛ بقيت المحادثة مقفلة.",true);return false;}return true;}
async function setChatLock(){if(!selectedId||selectedId===myId){status("اختر محادثة صديق أولًا.",true);return;}const locks=JSON.parse(localStorage.getItem(CHAT_LOCKS_KEY)||"{}");if(locks[selectedId]){const old=await waselPrompt("أدخل الرمز الحالي لإلغاء قفل المحادثة:");if(old===null)return;if(await pinHash(old)!==locks[selectedId]){status("الرمز غير صحيح.",true);return;}delete locks[selectedId];localStorage.setItem(CHAT_LOCKS_KEY,JSON.stringify(locks));status("تم إلغاء قفل المحادثة على هذا الجهاز.");return;}const pin=await waselPrompt("أنشئ رمزًا رقميًا من 4 أرقام على الأقل:");if(pin===null)return;if(!/^\d{4,12}$/.test(pin)){status("استخدم 4 إلى 12 رقمًا فقط.",true);return;}const confirmPin=await waselPrompt("أعد كتابة الرمز للتأكيد:");if(pin!==confirmPin){status("الرمزان غير متطابقين.",true);return;}locks[selectedId]=await pinHash(pin);localStorage.setItem(CHAT_LOCKS_KEY,JSON.stringify(locks));status("قُفلت المحادثة على هذا الجهاز فقط.");}
function ensureLocalAccount(){const list=JSON.parse(localStorage.getItem(ACCOUNTS_KEY)||"[]");if(currentName()&&!list.some(a=>a.id===myId)){list.push({id:myId,name:currentName()});localStorage.setItem(ACCOUNTS_KEY,JSON.stringify(list));}}
async function switchLocalAccount(){let list=JSON.parse(localStorage.getItem(ACCOUNTS_KEY)||"[]");if(currentName()&&!list.some(a=>a.id===myId))list.push({id:myId,name:currentName()});const action=await waselPrompt("الحسابات المحفوظة:\n"+(list.map((a,i)=>(i+1)+". "+a.name).join("\n")||"لا توجد حسابات")+"\n\nاكتب رقم حساب للتبديل إليه، أو + لإضافة حساب جديد:");if(action===null)return;if(action.trim()==="+"){const name=await waselPrompt("اسم الحساب الجديد:");if(!name||name.trim().length<2)return;myId=createUuid();localStorage.setItem(ID_KEY,myId);localStorage.setItem(PROFILE_KEY,name.trim().slice(0,30));list.push({id:myId,name:name.trim().slice(0,30)});}else{const n=Number(action)-1;if(!Number.isInteger(n)||n<0||n>=list.length){status("لم يتم اختيار حساب صحيح.",true);return;}myId=list[n].id;localStorage.setItem(ID_KEY,myId);localStorage.setItem(PROFILE_KEY,list[n].name);}localStorage.setItem(ACCOUNTS_KEY,JSON.stringify(list));selectedId=null;localStorage.removeItem(SELECTED_KEY);messages=[];lastSignature="";$("identity").textContent="أهلاً، "+currentName();$("messageText").disabled=true;$("sendMessage").disabled=true;$("chatImage").disabled=true;$("nameSetup").hidden=true;renderMessages();renderPeople();refresh();status("تم التبديل محليًا إلى "+currentName()+".");}
let autoLockTimer=null,autoLockOverlay=null,autoLockListenersReady=false;
function setupAutoLock(){const reset=()=>{clearTimeout(autoLockTimer);const mins=Number(localStorage.getItem(AUTO_LOCK_KEY)||0);if(mins>0&&localStorage.getItem(MASTER_PIN_KEY))autoLockTimer=setTimeout(showAppLock,mins*60000);};if(!autoLockListenersReady){["pointerdown","keydown","touchstart","mousemove"].forEach(ev=>document.addEventListener(ev,reset,{passive:true}));document.addEventListener("visibilitychange",reset);autoLockListenersReady=true;}reset();}
function showAppLock(){if(autoLockOverlay){autoLockOverlay.hidden=false;return;}const overlay=document.createElement("div");overlay.className="modal-overlay app-lock-overlay";const card=document.createElement("section");card.className="modal-card";const title=document.createElement("h2");title.textContent="التطبيق مقفل";const note=document.createElement("p");note.textContent="أدخل رمز التطبيق للمتابعة.";const passwordWrap=document.createElement("div");passwordWrap.className="app-lock-password-wrap";const input=document.createElement("input");input.type="password";input.inputMode="numeric";input.autocomplete="current-password";input.placeholder="رمز المرور";input.setAttribute("aria-label","رمز المرور");const reveal=document.createElement("button");reveal.type="button";reveal.className="app-lock-reveal";reveal.textContent="إظهار";reveal.setAttribute("aria-label","إظهار رمز المرور");reveal.setAttribute("aria-pressed","false");reveal.addEventListener("click",async()=>{const visible=input.type==="password";input.type=visible?"text":"password";reveal.textContent=visible?"إخفاء":"إظهار";reveal.setAttribute("aria-label",visible?"إخفاء رمز المرور":"إظهار رمز المرور");reveal.setAttribute("aria-pressed",String(visible));input.focus();});passwordWrap.append(input,reveal);const btn=document.createElement("button");btn.className="primary-button";btn.textContent="فتح التطبيق";const err=document.createElement("p");err.className="nameerror";err.hidden=true;const unlock=async()=>{if(await pinHash(input.value)===localStorage.getItem(MASTER_PIN_KEY)){overlay.hidden=true;input.value="";err.hidden=true;setupAutoLock();}else{err.textContent="الرمز غير صحيح.";err.hidden=false;input.value="";input.focus();}};btn.addEventListener("click",unlock);input.addEventListener("keydown",e=>{if(e.key==="Enter")unlock();});card.append(title,note,passwordWrap,err,btn);overlay.appendChild(card);document.body.appendChild(overlay);autoLockOverlay=overlay;input.focus();}
async function configureAutoLock(){const existing=localStorage.getItem(MASTER_PIN_KEY)||"";const code=await waselPrompt(existing?"أدخل رمز التطبيق الحالي لتغيير الإعدادات، أو اكتب إزالة لحذفه:":"أنشئ رمزًا رئيسيًا للتطبيق (4 أرقام على الأقل):");if(code===null)return;if(existing&&code==="إزالة"){localStorage.removeItem(MASTER_PIN_KEY);localStorage.setItem(AUTO_LOCK_KEY,"0");status("تم إيقاف قفل التطبيق التلقائي.");return;}if(existing&&code!=="إزالة"&&await pinHash(code)!==existing){status("الرمز الحالي غير صحيح.",true);return;}const pin=existing||await waselPrompt("أكد رمز التطبيق الجديد:");if(!existing&&(!/^\d{4,12}$/.test(code)||code!==pin)){status("استخدم رمزًا رقميًا من 4 إلى 12 رقمًا متطابقًا.",true);return;}if(!existing)localStorage.setItem(MASTER_PIN_KEY,await pinHash(code));const mins=await waselPrompt("القفل بعد كم دقيقة من عدم النشاط؟ اكتب 1 أو 5 أو 15 أو 30:","5");if(!["1","5","15","30"].includes(mins||"")){status("لم يتغير المؤقت.",true);return;}localStorage.setItem(AUTO_LOCK_KEY,mins);setupAutoLock();status("تم إعداد القفل التلقائي بعد "+mins+" دقيقة.");}
function installPrivacyControls(){const menu=$("sidebarMenu");if(!menu||menu.dataset.privacyReady)return;menu.dataset.privacyReady="1";const add=(id,label,fn)=>{const b=document.createElement("button");b.id=id;b.type="button";b.textContent=label;b.addEventListener("click",async()=>{menu.hidden=true;fn();});menu.appendChild(b);};add("quickAccountSwitch","تبديل الحسابات",switchLocalAccount);add("autoLockSetup","قفل التطبيق التلقائي",configureAutoLock);add("ghostModeToggle",localStorage.getItem(GHOST_KEY)==="on"?"إيقاف وضع التخفي":"تفعيل وضع التخفي",()=>{const on=localStorage.getItem(GHOST_KEY)!=="on";localStorage.setItem(GHOST_KEY,on?"on":"off");$("ghostModeToggle").textContent=on?"إيقاف وضع التخفي":"تفعيل وضع التخفي";status(on?"تم تفعيل التخفي على هذا الجهاز؛ لن تُحدّث حالة الاتصال أو القراءة.":"تم إيقاف وضع التخفي.");});const chatMenu=$("chatMenu");if(chatMenu&&!chatMenu.querySelector("#chatLockToggle")){const b=document.createElement("button");b.id="chatLockToggle";b.type="button";b.textContent="قفل هذه المحادثة برمز";b.addEventListener("click",async()=>{chatMenu.hidden=true;setChatLock();});chatMenu.appendChild(b);}}


function setupMobileNavigation(){
 const nav=document.querySelector(".mobile-nav");if(!nav||nav.dataset.ready)return;nav.dataset.ready="1";
 nav.querySelectorAll(".navitem").forEach(button=>button.addEventListener("click",async()=>{
  nav.querySelectorAll(".navitem").forEach(n=>n.classList.toggle("active",n===button));
  if(button.dataset.view==="people"){document.body.classList.remove("mobile-chat-open");$("peopleSearch").blur();}
  if(button.dataset.view==="settings"){openProfile();}
 }));
}
function setupMobileKeyboard(){
 const field=$("messageText"),log=$("chatLog");if(!field||field.dataset.keyboardReady)return;field.dataset.keyboardReady="1";
 const updateHeight=()=>{if(window.visualViewport&&window.innerWidth<=620){document.documentElement.style.setProperty("--visual-height",Math.round(window.visualViewport.height)+"px");}};
 const scrollToLatest=()=>{requestAnimationFrame(()=>{updateHeight();log.scrollTop=log.scrollHeight;});};
 field.addEventListener("focus",async()=>{document.body.classList.add("keyboard-open");scrollToLatest();setTimeout(scrollToLatest,180);setTimeout(scrollToLatest,360);});
 field.addEventListener("blur",async()=>document.body.classList.remove("keyboard-open"));
 field.addEventListener("input",async()=>{field.style.height="auto";field.style.height=Math.min(field.scrollHeight,100)+"px";});
 if(window.visualViewport){window.visualViewport.addEventListener("resize",async()=>{updateHeight();if(document.activeElement===field)scrollToLatest();});window.visualViewport.addEventListener("scroll",updateHeight);}
 window.addEventListener("orientationchange",updateHeight);updateHeight();
}

let lastBackgroundSync=Date.now();

/* WASEL SOCIAL EXPERIENCE */
const WASEL_SOCIAL_POSTS_KEY="wasel-social-posts-v1",WASEL_SOCIAL_LIKES_KEY="wasel-social-likes-v1",WASEL_SOCIAL_SAVED_KEY="wasel-social-saved-v1",WASEL_SOCIAL_STORIES_KEY="wasel-social-stories-v1";
let socialView="home",socialFeedFilter="for-you",socialProfileTab="posts",socialPendingImage="";
const socialTools=[["▤","Archive"],["▣","Saved"],["♧","Friends"],["✉","Message Requests"],["◉","App color"],["▣","App lock"],["↗","Invite a friend"],["◷","Memories"],["♥","Liked"],["▦","Events"],["⌘","More tools"],["▱","Pages"],["▣","Marketplace"],["◌","Spaces"],["⌘","Developer center"]];
function socialRead(key){try{const v=JSON.parse(localStorage.getItem(key)||"[]");return Array.isArray(v)?v:[];}catch{return [];}}
function socialWrite(key,v){try{localStorage.setItem(key,JSON.stringify(v));return true;}catch{status("مساحة التخزين ممتلئة. احذف بعض الوسائط ثم أعد المحاولة.",true);return false;}}
function socialAvatarNode(el,name=currentName(),photo=currentPhoto()){if(!el)return;const action=el.querySelector(":scope > button");el.replaceChildren();if(photo){const img=document.createElement("img");img.src=photo;img.alt="";el.append(img);}else{const label=document.createElement("span");label.textContent=initials(name||"C");el.append(label);}if(action)el.append(action);if(isSeifOwnerView())el.classList.add("social-owner-avatar");else el.classList.remove("social-owner-avatar");}
function socialImageFromFile(file){return new Promise((resolve,reject)=>{if(!file||!file.type.startsWith("image/"))return reject(new Error("اختر صورة صحيحة."));const reader=new FileReader();reader.onerror=()=>reject(new Error("تعذرت قراءة الصورة."));reader.onload=()=>{const img=new Image();img.onerror=()=>reject(new Error("الصورة غير صالحة."));img.onload=()=>{const scale=Math.min(1,1500/Math.max(img.width,img.height)),canvas=document.createElement("canvas");canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);let q=.84,data=canvas.toDataURL("image/jpeg",q);while(data.length>1.8e6&&q>.48){q-=.08;data=canvas.toDataURL("image/jpeg",q);}if(data.length>1.8e6)return reject(new Error("الصورة كبيرة جداً. اختر صورة أصغر."));resolve(data);};img.src=reader.result;};reader.readAsDataURL(file);});}
function socialTime(t){const s=Math.max(0,Math.floor((Date.now()-t)/1000));return s<60?"now":s<3600?Math.floor(s/60)+"m":s<86400?Math.floor(s/3600)+"h":Math.floor(s/86400)+"d";}
function syncSocialMessageBadge(){const badge=document.querySelector(".social-message-badge");if(!badge)return;const count=Object.values(unreadCounts||{}).reduce((sum,value)=>sum+Number(value||0),0);badge.textContent=String(Math.min(count,99));badge.hidden=count===0;}
function renderSocialStories(){
 const root=$("socialStories");if(!root)return;root.querySelectorAll(".social-story-item").forEach(node=>node.remove());
 const now=Date.now(),stories=socialRead(WASEL_SOCIAL_STORIES_KEY).filter(s=>s.expiresAt>now);socialWrite(WASEL_SOCIAL_STORIES_KEY,stories);
 stories.sort((a,b)=>b.createdAt-a.createdAt).forEach(story=>{const button=document.createElement("button");button.type="button";button.className="social-story-item";const ring=document.createElement("span");ring.className="story-ring social-story-ring";const img=document.createElement("img");img.src=story.image;img.alt="";ring.append(img);const label=document.createElement("small");label.textContent=story.author||"Wasel";button.append(ring,label);button.addEventListener("click",async()=>openSocialStory(story));root.append(button);});
 const avatar=$("storyAvatar");if(avatar){avatar.replaceChildren();if(currentPhoto()){const img=document.createElement("img");img.src=currentPhoto();img.alt="";avatar.append(img);}else avatar.textContent=initials(currentName()||"W");}
}
function openSocialStory(story){const viewer=$("socialStoryViewer");if(!viewer)return;$("socialStoryImage").src=story.image;$("socialStoryAuthor").textContent=story.author||"Wasel";viewer.hidden=false;viewer.classList.add("is-visible");}
function closeSocialStory(){const viewer=$("socialStoryViewer");if(!viewer)return;viewer.classList.remove("is-visible");viewer.hidden=true;$("socialStoryImage").removeAttribute("src");}
async function createSocialStory(event){const file=event.target.files&&event.target.files[0];event.target.value="";if(!file)return;try{const image=await socialImageFromFile(file),stories=socialRead(WASEL_SOCIAL_STORIES_KEY);stories.push({id:createUuid(),author:currentName()||"Wasel",image,createdAt:Date.now(),expiresAt:Date.now()+86400000});if(socialWrite(WASEL_SOCIAL_STORIES_KEY,stories)){renderSocialStories();status("تمت إضافة قصتك لمدة 24 ساعة.");}}catch(error){status(error.message||"تعذرت إضافة القصة.",true);}}
function socialRenderPost(post){
 const card=document.createElement("article");card.className="social-post-card";const head=document.createElement("div");head.className="social-post-head";const avatar=document.createElement("div");avatar.className="social-post-avatar";
 if(post.avatar){const im=document.createElement("img");im.src=post.avatar;im.alt="";avatar.append(im);}else avatar.textContent=initials(post.author);
 const meta=document.createElement("div");meta.className="social-post-meta";const author=document.createElement("strong");author.textContent=post.author||"مستخدم";const time=document.createElement("small");time.textContent=socialTime(post.createdAt);meta.append(author,time);
 const more=document.createElement("button");more.type="button";more.className="social-post-more";more.textContent="•••";more.setAttribute("aria-label","خيارات المنشور");more.addEventListener("click",async()=>{if(post.authorId===myId){if(await waselConfirm("هل تريد حذف هذا المنشور؟")){socialWrite(WASEL_SOCIAL_POSTS_KEY,socialRead(WASEL_SOCIAL_POSTS_KEY).filter(x=>x.id!==post.id));renderSocialFeed();renderSocialProfile();}}else status("يمكنك الإبلاغ عن المنشور من أدوات الإشراف.");});
 head.append(avatar,meta,more);card.append(head);if(post.body){const body=document.createElement("p");body.className="social-post-caption";body.textContent=post.body;card.append(body);}
 if(post.image){const media=document.createElement("div");media.className="social-post-media";const img=document.createElement("img");img.src=post.image;img.alt="صورة المنشور";img.loading="lazy";media.append(img);card.append(media);}
 const actions=document.createElement("div");actions.className="social-post-actions";const likes=socialRead(WASEL_SOCIAL_LIKES_KEY),liked=likes.includes(post.id);
 const like=document.createElement("button");like.type="button";like.className=liked?"liked":"";like.innerHTML=(liked?"♥":"♡")+" <span>"+(Number(post.likes||0)+(liked?1:0))+"</span>";like.setAttribute("aria-label","إعجاب");like.addEventListener("click",async()=>{socialWrite(WASEL_SOCIAL_LIKES_KEY,likes.includes(post.id)?likes.filter(x=>x!==post.id):[...likes,post.id]);renderSocialFeed();});
 const comment=document.createElement("button");comment.type="button";comment.innerHTML="▢ <span>"+Number(post.comments||0)+"</span>";comment.setAttribute("aria-label","تعليق");comment.addEventListener("click",async()=>{const value=await waselPrompt("اكتب تعليقك");if(value&&value.trim()){post.comments=Number(post.comments||0)+1;socialWrite(WASEL_SOCIAL_POSTS_KEY,socialRead(WASEL_SOCIAL_POSTS_KEY).map(x=>x.id===post.id?post:x));renderSocialFeed();status("حُفظ التعليق على هذا الجهاز.");}});
 const share=document.createElement("button");share.type="button";share.innerHTML="➤ <span>"+Number(post.shares||0)+"</span>";share.setAttribute("aria-label","مشاركة");share.addEventListener("click",async()=>{const text=post.body||"منشور على Wasel";try{if(navigator.share)await navigator.share({title:"Wasel",text});else if(navigator.clipboard){await navigator.clipboard.writeText(text);status("تم نسخ نص المنشور.");}else status("المشاركة غير مدعومة في هذا المتصفح.",true);}catch{}});
 const saved=socialRead(WASEL_SOCIAL_SAVED_KEY),save=document.createElement("button");save.type="button";save.className="social-save-post"+(saved.includes(post.id)?" is-saved":"");save.innerHTML=saved.includes(post.id)?"◆":"◇";save.setAttribute("aria-label","حفظ المنشور");save.addEventListener("click",async()=>{const next=socialRead(WASEL_SOCIAL_SAVED_KEY);socialWrite(WASEL_SOCIAL_SAVED_KEY,next.includes(post.id)?next.filter(x=>x!==post.id):[...next,post.id]);renderSocialFeed();status(next.includes(post.id)?"أزيل المنشور من المحفوظات.":"تم حفظ المنشور.");});
 actions.append(like,comment,share,save);card.append(actions);return card;
}
function socialRenderSpotlight(){const card=document.createElement("article");card.className="social-spotlight-card";const eyebrow=document.createElement("small");eyebrow.textContent="WASEL SPOTLIGHT";const title=document.createElement("strong");title.textContent="مساحتك، قصتك، وأشخاصك";const copy=document.createElement("p");copy.textContent="اكتشف مجتمع Wasel وابدأ بمشاركة لحظاتك مع الآخرين.";const button=document.createElement("button");button.type="button";button.textContent="أنشئ منشوراً";button.addEventListener("click",openSocialComposer);card.append(eyebrow,title,copy,button);return card;}
function renderSocialFeed(){const root=$("socialFeed");if(!root)return;root.replaceChildren();syncSocialMessageBadge();const query=($("socialSearch")?.value||"").trim().toLowerCase();const posts=socialRead(WASEL_SOCIAL_POSTS_KEY).filter(p=>(socialFeedFilter!=="following"||p.authorId===myId)&&(!query||String(p.body||"").toLowerCase().includes(query)||String(p.author||"").toLowerCase().includes(query))).sort((a,b)=>b.createdAt-a.createdAt);if(!posts.length){const empty=document.createElement("div");empty.className="social-empty social-feed-empty";const icon=document.createElement("span");icon.textContent="✦";const title=document.createElement("strong");title.textContent=socialFeedFilter==="following"?"تابع حسابات لتظهر منشوراتها هنا":"أهلاً بك في wasel";const desc=document.createElement("span");desc.textContent="ابدأ بنشر صورة أو فكرة، وستظهر منشوراتك هنا.";const btn=document.createElement("button");btn.type="button";btn.className="social-primary";btn.textContent="إنشاء أول منشور";btn.addEventListener("click",openSocialComposer);empty.append(icon,title,desc,btn);root.append(empty);renderSocialStories();return;}posts.forEach((p,index)=>{root.append(socialRenderPost(p));if(index===2)root.append(socialRenderSpotlight());});renderSocialStories();}
function openSocialComposer(){$("socialComposer").hidden=false;$("socialPostText").focus();}
function closeSocialComposer(){$("socialComposer").hidden=true;$("socialComposerForm").reset();$("socialPostPreview").hidden=true;$("socialPostPreview").removeAttribute("src");socialPendingImage="";}
function createSocialPost(e){e.preventDefault();const body=$("socialPostText").value.trim();if(!body&&!socialPendingImage){status("أضف نصاً أو صورة للمنشور.",true);return;}const posts=socialRead(WASEL_SOCIAL_POSTS_KEY);posts.push({id:createUuid(),authorId:myId,author:currentName()||"مستخدم",avatar:currentPhoto(),body,image:socialPendingImage,createdAt:Date.now(),likes:0,comments:0,shares:0});if(!socialWrite(WASEL_SOCIAL_POSTS_KEY,posts))return;closeSocialComposer();renderSocialFeed();renderSocialProfile();setSocialView("home");status("تم حفظ المنشور محلياً على هذا الجهاز. المزامنة العامة لم تُفعّل بعد.");}
function renderSocialProfile(){const name=currentName()||"coder Matrix";$("socialProfileName").textContent=name;$("menuAccountName").textContent=name;socialAvatarNode($("socialProfileAvatar"),name);socialAvatarNode($("menuAvatar"),name);socialAvatarNode($("bottomProfileAvatar"),name);socialAvatarNode($("storyAvatar"),name);const posts=socialRead(WASEL_SOCIAL_POSTS_KEY).filter(p=>p.authorId===myId);$("socialLikes").textContent=posts.reduce((n,p)=>n+Number(p.likes||0),0);$("socialFollowers").textContent="0";$("socialFollowing").textContent="0";const root=$("socialProfileContent");root.replaceChildren();if(socialProfileTab==="about"){const p=document.createElement("p");p.className="social-about-text";p.textContent=localStorage.getItem(BIO_KEY)||"أضف نبذة قصيرة من تعديل الملف الشخصي.";root.append(p);return;}const shown=socialProfileTab==="reels"?socialReelsCache.filter(r=>r.author_id===myId):posts.filter(p=>socialProfileTab==="photos"?!!p.image:true);if(socialProfileTab==="reels"&&!socialReelsLoaded)loadSocialReels();if(!shown.length){const empty=document.createElement("div");empty.className="social-empty";const title=document.createElement("strong");title.textContent=socialProfileTab==="reels"?"No reels yet":"No posts yet";const note=document.createElement("span");note.textContent="ابدأ بمشاركة أول محتوى لك.";empty.append(title,note);root.append(empty);return;}const grid=document.createElement("div");grid.className="social-profile-grid";shown.forEach(p=>{const tile=document.createElement("div");tile.className="social-profile-tile";if(socialProfileTab==="reels"){const video=document.createElement("video");video.src=socialReelUrl(p.video_path);video.muted=true;video.playsInline=true;video.preload="metadata";tile.append(video);}else if(p.image){const img=document.createElement("img");img.src=p.image;img.alt="";tile.append(img);}else{const span=document.createElement("span");span.textContent=p.body;tile.append(span);}grid.append(tile);});root.append(grid);}
function renderSocialTools(){const root=$("socialToolGrid");if(!root||root.dataset.ready)return;root.dataset.ready="1";socialTools.forEach(([glyph,label])=>{const card=document.createElement("button");card.type="button";card.className="social-tool-card";const icon=document.createElement("span");icon.className="social-tool-icon";icon.textContent=glyph;const title=document.createElement("strong");title.textContent=label;card.append(icon,title);card.addEventListener("click",async()=>{if(["Saved","Liked"].includes(label)){setSocialView("profile");socialProfileTab="posts";renderSocialProfile();}else if(label==="Friends")setSocialView("messages");else if(label==="App color")openProfile();else if(label==="Developer center"&&isSeifOwnerView())$("seifAdminButton")?.click();else status(label+" — ستتم إضافة الأداة لاحقاً.");});card.addEventListener("contextmenu",e=>{e.preventDefault();});root.append(card);});}
function setSocialView(view){if($("appDrawer")?.classList.contains("is-open"))setDrawerOpen(false);if(view==="notifications"){status("لا توجد إشعارات اجتماعية جديدة.");view="home";}socialView=view;document.querySelectorAll("[data-social-view]").forEach(el=>el.classList.toggle("is-active",el.dataset.socialView===view));if(view==="settings"){const owner=window.seifIsOwner===true;$("settingsOwnerTab").hidden=!owner;$("settingsOwnerPanel").hidden=!owner;activateSettingsTab("profile");}if(view==="messages"){document.body.classList.remove("social-view");$("socialApp").hidden=true;document.querySelector(".app").hidden=false;document.querySelector(".mobile-nav").hidden=false;document.body.classList.remove("mobile-chat-open");return;}document.body.classList.add("social-view");$("socialApp").hidden=false;document.querySelector(".app").hidden=true;document.querySelector(".mobile-nav").hidden=false;document.querySelectorAll("[data-social-page]").forEach(p=>p.hidden=p.dataset.socialPage!==view);document.querySelectorAll(".navitem").forEach(el=>el.classList.toggle("active",el.dataset.socialView===view));if(view==="home")renderSocialFeed();if(view==="reels")loadSocialReels();if(view==="profile")renderSocialProfile();if(view==="menu")renderSocialTools();window.scrollTo({top:0,behavior:"instant"});}
function activateSettingsTab(name){document.querySelectorAll("[data-settings-tab]").forEach(tab=>tab.classList.toggle("is-active",tab.dataset.settingsTab===name));document.querySelectorAll("[data-settings-panel]").forEach(panel=>{const active=panel.dataset.settingsPanel===name;panel.hidden=!active;panel.classList.toggle("is-active",active);});}
function setupWaselSocial(){
 document.querySelectorAll("[data-social-view]").forEach(el=>el.addEventListener("click",async()=>setSocialView(el.dataset.socialView)));document.querySelectorAll("[data-social-action]").forEach(el=>el.addEventListener("click",async()=>{const action=el.dataset.socialAction;if(action==="create")openSocialComposer();else if(action==="search"){setSocialView("home");$("socialSearch").focus();}else if(action==="notifications")setSocialView("notifications");}));$("socialSearch").addEventListener("input",async()=>{if(socialView==="home")renderSocialFeed();});
 document.querySelectorAll("[data-feed-filter]").forEach(el=>el.addEventListener("click",async()=>{socialFeedFilter=el.dataset.feedFilter;document.querySelectorAll("[data-feed-filter]").forEach(b=>b.classList.toggle("active",b===el));renderSocialFeed();}));
 $("createPostButton").addEventListener("click",openSocialComposer);$("closeSocialComposer").addEventListener("click",closeSocialComposer);$("socialComposer").addEventListener("click",e=>{if(e.target===$("socialComposer"))closeSocialComposer();});$("socialComposerForm").addEventListener("submit",createSocialPost);
 $("socialPostImage").addEventListener("change",async e=>{const f=e.target.files?.[0];if(!f)return;try{socialPendingImage=await socialImageFromFile(f);$("socialPostPreview").src=socialPendingImage;$("socialPostPreview").hidden=false;}catch(err){status(err.message,true);}e.target.value="";});
 $("addStoryButton").addEventListener("click",async()=>$("socialStoryInput").click());$("socialStoryInput").addEventListener("change",createSocialStory);$("socialStoryClose").addEventListener("click",closeSocialStory);$("socialStoryViewer").addEventListener("click",e=>{if(e.target===$("socialStoryViewer"))closeSocialStory();});$("addReelButton").addEventListener("click",async()=>$("reelFileInput").click());$("firstReelButton").addEventListener("click",async()=>$("reelFileInput").click());
 $("reelFileInput").addEventListener("change",uploadSocialReel);
 $("editSocialProfile").addEventListener("click",openProfile);$("editSocialProfile2").addEventListener("click",openProfile);$("changeSocialAvatar").addEventListener("click",async()=>$("socialAvatarPicker").click());$("socialAvatarPicker").addEventListener("change",async e=>{const f=e.target.files?.[0];if(!f)return;try{localStorage.setItem(PHOTO_KEY,await socialImageFromFile(f));renderSocialProfile();}catch(err){status(err.message,true);}e.target.value="";});
 $("addBioLink").addEventListener("click",openProfile);$("socialQr").addEventListener("click",async()=>$("shareSocialProfile").click());
 $("shareSocialProfile").addEventListener("click",async()=>{const url=location.href.split("#")[0]+"#profile-"+encodeURIComponent(myId);try{if(navigator.share)await navigator.share({title:"wasel",text:currentName(),url});else{await navigator.clipboard.writeText(url);status("تم نسخ رابط الملف.");}}catch{}});
 document.querySelectorAll("[data-profile-tab]").forEach(b=>b.addEventListener("click",async()=>{socialProfileTab=b.dataset.profileTab;document.querySelectorAll("[data-profile-tab]").forEach(x=>x.classList.toggle("active",x===b));renderSocialProfile();}));
 document.querySelectorAll("[data-settings-tab]").forEach(tab=>tab.addEventListener("click",async()=>activateSettingsTab(tab.dataset.settingsTab)));
 $("openSoundSettings")?.addEventListener("click",openProfile);$("openAccountDetails")?.addEventListener("click",openProfile);
 $("openLegacyProfile").addEventListener("click",openProfile);$("socialExport").addEventListener("click",async()=>$("exportChatBackup")?.click());$("socialOwnerTools").addEventListener("click",async()=>{if($("seifAdminButton"))$("seifAdminButton").click();else status("أدوات المالك للحسابات المخولة فقط.");});
 $("socialLogout").addEventListener("click",logoutSocialAccount);$("switchSocialAccount").addEventListener("click",logoutSocialAccount);
 $("socialSearch").addEventListener("keydown",e=>{if(e.key==="Enter"){const q=e.target.value.trim().toLowerCase();if(q){const person=people.find(x=>(x.display_name||"").toLowerCase().includes(q)||x.user_id.toLowerCase().includes(q));if(person){setSocialView("messages");selectPerson(person.user_id);}else{renderSocialFeed();if(!$("socialFeed").children.length)status("لم نعثر على حساب أو منشور مطابق.");}}}});
 renderSocialFeed();renderSocialProfile();renderSocialTools();syncSocialMessageBadge();setInterval(syncSocialMessageBadge,2500);setSocialView("messages");
}

/* Account authentication — email/password and Facebook OAuth */
let socialAuthClient=null,socialAuthSession=null,socialAuthReady=null,socialAppStarted=false,socialAuthMode="login",legacyMode=false,guestMode=false;
let socialReelsCache=[],socialReelsLoaded=false,socialReelsLoading=false;
const WASel_OWNER_AUTH_ID="4ce247c3-6439-40b4-8de7-0130895f3e01";
async function showLegacyAccessIfEligible(){
 const button=$("legacyAccessButton");if(!button)return false;button.hidden=true;
 const candidates=[localStorage.getItem(LEGACY_ID_KEY),localStorage.getItem(ID_KEY)].filter((value,index,array)=>value&&array.indexOf(value)===index);
 for(const id of candidates){
  try{
   const rows=await api("wasel_chat_people?select=user_id,account_id&user_id=eq."+encodeURIComponent(id)+"&room_id=eq."+encodeURIComponent(ROOM)+"&limit=1");
   if(rows.length&&rows[0].account_id==null){button.dataset.legacyId=id;button.hidden=false;return true;}
  }catch(error){console.warn("Could not verify legacy Wasel identity",error);break;}
 }
 return false;
}
async function enterLegacyWasel(){
 const button=$("legacyAccessButton");if(!button||button.disabled)return;
 button.disabled=true;button.textContent="جارٍ التحقق من هويتك القديمة…";
 try{
  const id=button.dataset.legacyId||localStorage.getItem(LEGACY_ID_KEY)||localStorage.getItem(ID_KEY);
  if(!id)throw new Error("لم نعثر على هوية قديمة محفوظة.");
  delete headers.Authorization;socialAuthSession=null;
  const rows=await api("wasel_chat_people?select=user_id,account_id&user_id=eq."+encodeURIComponent(id)+"&room_id=eq."+encodeURIComponent(ROOM)+"&limit=1");
  if(!rows.length||rows[0].account_id!=null)throw new Error("لم تعد هذه الهوية مسجلة كحساب قديم. سجّل الدخول أو أنشئ حساباً جديداً.");
  let name=currentName();if(!name){name=(await waselPrompt("اكتب الاسم الذي كنت تستخدمه في واصل:"))?.trim()||"";if(name.length<2)throw new Error("اكتب اسماً من حرفين على الأقل.");localStorage.setItem(PROFILE_KEY,name.slice(0,30));}
  myId=id;localStorage.setItem(ID_KEY,id);legacyMode=true;window.seifIsOwner=false;socialAppStarted=true;hideAuthGate();
  await start();
 }catch(error){showAuthGate(error.message||"تعذر الدخول بالهوية القديمة.",true);}
 finally{button.disabled=false;button.textContent="دخول المستخدمين السابقين";}
}
function authRedirectUrl(){return window.location.origin+window.location.pathname;}
function enterGuestWasel(){
 if(socialAppStarted){guestMode=true;hideAuthGate();installGuestAccountButton();return;}
 delete headers.Authorization;socialAuthSession=null;legacyMode=true;guestMode=true;window.seifIsOwner=false;socialAppStarted=true;hideAuthGate();
 start().catch(error=>{socialAppStarted=false;showAuthGate("تعذر تشغيل وضع الضيف: "+(error.message||"حاول مرة أخرى."),true);});
}
function installGuestAccountButton(){
 const host=document.querySelector(".topright");if(!host)return;
 let button=$("guestAccountButton");
 if(!button){button=document.createElement("button");button.id="guestAccountButton";button.type="button";button.className="install-app-button";button.textContent="تسجيل الدخول";button.title="تسجيل الدخول أو إنشاء حساب";host.insertBefore(button,host.firstChild);button.addEventListener("click",()=>showAuthGate("سجّل الدخول أو أنشئ حساباً، أو تابع كضيف."));}
 button.hidden=!guestMode;
}
function showAuthGate(message="",error=false){document.body.classList.add("auth-required");$("authGate").hidden=false;const note=$("authStatus");note.textContent=message;note.classList.toggle("is-error",error);}
function hideAuthGate(){document.body.classList.remove("auth-required");document.documentElement.classList.remove("wasel-auth-pending");$("authGate").hidden=true;}
function runLoginCinematicIntro(session){
 const key="wasel-login-cinematic-v1:"+session.user.id;if(sessionStorage.getItem(key)==="1")return Promise.resolve();sessionStorage.setItem(key,"1");
 return new Promise(resolve=>{const overlay=document.createElement("section");overlay.className="wasel-hacker-intro";const terminal=document.createElement("div");terminal.className="wasel-hacker-terminal";const title=document.createElement("strong");title.textContent="WASEL // SECURE SESSION";const lines=document.createElement("pre");lines.textContent="> initializing secure channel…\n> checking identity token…\n> decrypting social space…\n> session verified";terminal.append(title,lines);overlay.append(terminal);document.body.append(overlay);setTimeout(async()=>{overlay.classList.add("is-exiting");setTimeout(async()=>{overlay.remove();resolve();},420);},3000);});
}
function showFullscreenPrompt(){
 if(document.fullscreenElement||sessionStorage.getItem("wasel-fullscreen-prompted")==="1")return;sessionStorage.setItem("wasel-fullscreen-prompted","1");
 const prompt=document.createElement("div");prompt.className="wasel-fullscreen-prompt";const copy=document.createElement("span");copy.textContent="استمتع بتجربة Wasel بملء الشاشة";const button=document.createElement("button");button.type="button";button.textContent="توسيع الشاشة";const close=document.createElement("button");close.type="button";close.className="quiet";close.textContent="لاحقاً";
 button.addEventListener("click",async()=>{try{await document.documentElement.requestFullscreen();prompt.remove();}catch(e){copy.textContent="المتصفح لم يسمح بملء الشاشة؛ حاول مجدداً.";}});close.addEventListener("click",async()=>prompt.remove());prompt.append(copy,button,close);document.body.append(prompt);
}
function setSocialAuthMode(mode){const card=$("authGate")?.querySelector(".auth-card");if(card){card.classList.add("is-switching");setTimeout(()=>card.classList.remove("is-switching"),430);}socialAuthMode=mode;$("authDisplayNameWrap").hidden=mode!=="signup";$("authSubmitButton").textContent=mode==="signup"?"إنشاء الحساب":"تسجيل الدخول";$("authModePrompt").textContent=mode==="signup"?"لديك حساب بالفعل؟":"ليس لديك حساب؟";$("authModeToggle").textContent=mode==="signup"?"سجّل الدخول":"أنشئ حساباً جديداً";$("authPassword").autocomplete=mode==="signup"?"new-password":"current-password";$("authPassword").minLength=mode==="signup"?8:0;$("authPassword").placeholder=mode==="signup"?"8 أحرف على الأقل":"أدخل كلمة المرور";$("authForgotPassword").hidden=mode!=="login";$("authStatus").textContent="";}
async function loadSocialAuthClient(){
 if(socialAuthClient)return socialAuthClient;
 if(socialAuthReady)return socialAuthReady;
 socialAuthReady=(async()=>{
  if(!window.supabase?.createClient){
   await new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/dist/umd/supabase.js";
    script.crossOrigin="anonymous";
    const loadTimeout=setTimeout(()=>reject(new Error("تأخر تحميل خدمة تسجيل الدخول. يمكنك المتابعة كضيف.")),10000);
    script.onload=()=>{clearTimeout(loadTimeout);window.supabase?.createClient?resolve():reject(new Error("تعذر تحميل مكتبة تسجيل الدخول."));};
    script.onerror=()=>{clearTimeout(loadTimeout);reject(new Error("تعذر تحميل مكتبة تسجيل الدخول."));};
    document.head.appendChild(script);
   });
  }
  socialAuthClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:"pkce",storageKey:"wasel-social-auth-v1"}});
  return socialAuthClient;
 })();
 return socialAuthReady;
}
async function activateSocialSession(session){
 if(!session?.user?.id||session.user.is_anonymous===true){showAuthGate("يلزم تسجيل الدخول بحساب بريد إلكتروني أو Facebook.",true);return;}
 if(socialAppStarted){window.location.reload();return;}
 socialAuthSession=session;guestMode=false;
 // Sign in directly without a forced cinematic intro.
 const previousId=localStorage.getItem(ID_KEY);
 if(previousId&&previousId!==session.user.id)localStorage.setItem("wasel-legacy-chat-id-v1",previousId);
 myId=session.user.id;localStorage.setItem(ID_KEY,myId);
 headers.Authorization="Bearer "+session.access_token;
 window.seifIsOwner=myId===WASel_OWNER_AUTH_ID;
 const metadata=session.user.user_metadata||{};
 if(!currentName())localStorage.setItem(PROFILE_KEY,String(metadata.display_name||metadata.full_name||session.user.email?.split("@")[0]||"مستخدم").slice(0,30));
 hideAuthGate();socialAppStarted=true;
 try{await start();}catch(error){socialAppStarted=false;showAuthGate("تعذر تشغيل الحساب: "+(error.message||"حاول مرة أخرى."),true);}
}
async function logoutSocialAccount(){
 if(!socialAuthClient)return;
 if(!await waselConfirm("هل تريد تسجيل الخروج من حساب Wasel؟"))return;
 const {error}=await socialAuthClient.auth.signOut();
 if(error){status("تعذر تسجيل الخروج: "+error.message,true);return;}
 window.location.reload();
}
function setupSocialAuthUI(){
 if($("authForm").dataset.ready)return;$("authForm").dataset.ready="1";
 // Attach the submit handler before optional visual setup so a UI effect cannot leave the form with native page-reload behavior.
 $("authForm").addEventListener("submit",async e=>{
  e.preventDefault();const button=$("authSubmitButton");button.disabled=true;$("authStatus").textContent="جارٍ التحقق من بياناتك…";$("authStatus").classList.remove("is-error");
  try{
   const client=await loadSocialAuthClient(),email=$("authEmail").value.trim().toLowerCase(),password=$("authPassword").value,name=$("authDisplayName").value.trim();
   if(!email||!password)throw new Error("أدخل البريد الإلكتروني وكلمة المرور.");
   if(socialAuthMode==="signup"&&password.length<8)throw new Error("كلمة المرور الجديدة يجب أن تتكون من 8 أحرف على الأقل.");
   if(socialAuthMode==="signup"){
    if(name.length<2)throw new Error("اكتب اسماً من حرفين على الأقل.");
    const {data,error}=await client.auth.signUp({email,password,options:{data:{display_name:name},emailRedirectTo:authRedirectUrl()}});
    if(error)throw error;
    if(data.session){await activateSocialSession(data.session);}
    else{setSocialAuthMode("login");$("authStatus").textContent="تم إنشاء الحساب. افتح رسالة التأكيد التي أرسلناها إلى بريدك، ثم ارجع إلى Wasel وسجّل الدخول.";$("authStatus").classList.remove("is-error");}
   }else{
    const {data,error}=await client.auth.signInWithPassword({email,password});
    if(error)throw error;await activateSocialSession(data.session);
   }
  }catch(error){const code=error.code||error.name||"";let message=error.message||"تعذر تسجيل الدخول.";if(code==="invalid_credentials"||/invalid login credentials/i.test(message))message="البريد الإلكتروني أو كلمة المرور غير صحيحين. إذا لم تنشئ حساباً من قبل، اختر «أنشئ حساباً جديداً». وإذا نسيت كلمة المرور، استخدم رابط الاستعادة.";else if(code==="email_not_confirmed")message="لم يتم تأكيد بريدك الإلكتروني بعد. افتح رسالة التأكيد ثم حاول تسجيل الدخول.";else if(code==="user_already_exists")message="هذا البريد لديه حساب بالفعل. انتقل إلى تسجيل الدخول أو استعد كلمة المرور.";$("authStatus").textContent=message;$("authStatus").classList.add("is-error");}
  finally{button.disabled=false;}
 });

 if(!document.body.dataset.smokeEffects){document.body.dataset.smokeEffects="1";document.addEventListener("pointerdown",event=>{const button=event.target.closest("button,.social-primary,.auth-submit,.auth-facebook");if(!button||button.disabled||button.closest(".social-reels-stage"))return;const rect=button.getBoundingClientRect(),x=event.clientX||rect.left+rect.width/2,y=event.clientY||rect.top+rect.height/2,puff=document.createElement("span");puff.className="wasel-smoke-puff";puff.style.left=x+"px";puff.style.top=y+"px";document.body.append(puff);setTimeout(()=>puff.remove(),850);},{passive:true});}
 setSocialAuthMode("login");
 const guestButton=document.createElement("button");guestButton.type="button";guestButton.className="auth-facebook auth-guest-continue";guestButton.textContent="المتابعة كضيف";guestButton.addEventListener("click",enterGuestWasel);const authCard=$("authGate")?.querySelector(".auth-card");if(authCard&&!authCard.querySelector(".auth-guest-continue"))authCard.insertBefore(guestButton,$("authForgotPassword"));
 $("legacyAccessButton")?.addEventListener("click",enterLegacyWasel);
 $("authModeToggle").addEventListener("click",async()=>setSocialAuthMode(socialAuthMode==="login"?"signup":"login"));
 $("authForgotPassword").addEventListener("click",async()=>{const email=$("authEmail").value.trim().toLowerCase();if(!email){$("authStatus").textContent="اكتب بريدك الإلكتروني أولاً لاستعادة كلمة المرور.";$("authStatus").classList.add("is-error");$("authEmail").focus();return;}const button=$("authForgotPassword");button.disabled=true;$("authStatus").textContent="جارٍ إرسال رابط الاستعادة…";$("authStatus").classList.remove("is-error");try{const client=await loadSocialAuthClient();const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:authRedirectUrl()});if(error)throw error;$("authStatus").textContent="إذا كان البريد مسجلاً، فسيصلك رابط لإعادة تعيين كلمة المرور. افحص صندوق الوارد والرسائل غير المرغوب فيها.";}catch(error){$("authStatus").textContent=error.message||"تعذر إرسال رابط الاستعادة.";$("authStatus").classList.add("is-error");}finally{button.disabled=false;}});

 $("authFacebookButton").addEventListener("click",async()=>{
  const button=$("authFacebookButton");button.disabled=true;$("authStatus").textContent="جارٍ فتح Facebook…";
  try{const client=await loadSocialAuthClient();const {error}=await client.auth.signInWithOAuth({provider:"facebook",options:{redirectTo:authRedirectUrl(),scopes:"email"}});if(error)throw error;}
  catch(error){$("authStatus").textContent=error.message||"تعذر بدء تسجيل الدخول عبر Facebook. تحقق من إعداد المزود في Supabase."; $("authStatus").classList.add("is-error");button.disabled=false;}
 });
}
async async function bootWaselAccount(){
 // Keep the authentication/guest gate visible while Supabase Auth loads. Otherwise
 // the chat shell is visible but its controls remain disabled until start() runs.
 document.body.classList.add("auth-required");
 try{
  setupSocialAuthUI();
  const client=await loadSocialAuthClient();
  const {data,error}=await client.auth.getSession();if(error)throw error;
  client.auth.onAuthStateChange((event,session)=>{
   if(event==="PASSWORD_RECOVERY"&&session?.user){setTimeout(async()=>{const next=await waselPrompt("أدخل كلمة مرور جديدة من 8 أحرف على الأقل");if(!next)return;if(next.length<8){showWaselToast("كلمة المرور يجب أن تتكون من 8 أحرف على الأقل.");return;}try{const {error}=await client.auth.updateUser({password:next});if(error)throw error;showWaselToast("تم تحديث كلمة المرور. يمكنك الآن تسجيل الدخول بها.");}catch(error){showWaselToast(error.message||"تعذر تحديث كلمة المرور.");}},0);}
   if(session?.user&&!session.user.is_anonymous){socialAuthSession=session;headers.Authorization="Bearer "+session.access_token;}
   else if(event==="SIGNED_OUT"){
    socialAuthSession=null;socialAppStarted=false;delete headers.Authorization;
    window.location.reload();
   }
  });
  if(data.session?.user&&!data.session.user.is_anonymous)await activateSocialSession(data.session);
  else{if(data.session?.user?.is_anonymous)await client.auth.signOut();enterGuestWasel();}
 }catch(error){console.warn("Wasel auth unavailable; continuing in guest mode",error);enterGuestWasel();}
}
function socialReelUrl(path){return socialAuthClient.storage.from("reels").getPublicUrl(path).data.publicUrl;}
function renderSocialReels(){
 const root=$("socialReelsStage");if(!root)return;root.replaceChildren();
 if(!socialReelsCache.length){const empty=document.createElement("div");empty.className="social-reels-empty";const mark=document.createElement("span");mark.className="reels-play-mark";mark.textContent="▶";const title=document.createElement("h3");title.textContent="لا توجد مقاطع بعد";const note=document.createElement("p");note.textContent="انشر أول Reel ليظهر لجميع أعضاء Wasel.";const button=document.createElement("button");button.type="button";button.className="social-primary";button.textContent="إضافة أول مقطع";button.addEventListener("click",async()=>$("reelFileInput").click());empty.append(mark,title,note,button);root.append(empty);return;}
 socialReelsCache.forEach(reel=>{
  const card=document.createElement("article");card.className="social-reel-card";
  const video=document.createElement("video");video.src=socialReelUrl(reel.video_path);video.controls=true;video.playsInline=true;video.preload="metadata";video.setAttribute("aria-label","مقطع من "+reel.author_name);
  const meta=document.createElement("div");meta.className="social-reel-meta";const author=document.createElement("strong");author.textContent=reel.author_name||"مستخدم Wasel";const date=document.createElement("small");date.textContent=socialTime(new Date(reel.created_at).getTime());meta.append(author,date);
  const caption=document.createElement("p");caption.className="social-reel-caption";caption.textContent=reel.caption||"";
  const actions=document.createElement("div");actions.className="social-reel-actions";
  const like=document.createElement("button");like.type="button";const liked=reel.likes.some(x=>x.user_id===myId);like.className=liked?"liked":"";like.textContent=(liked?"♥ ":"♡ ")+reel.likes.length;like.addEventListener("click",async()=>{like.disabled=true;try{if(liked)await api("reel_likes?reel_id=eq."+reel.id+"&user_id=eq."+myId,{method:"DELETE"});else await api("reel_likes",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({reel_id:reel.id,user_id:myId})});await loadSocialReels();}catch(error){status("تعذر تسجيل الإعجاب: "+error.message,true);}finally{like.disabled=false;}});
  const comment=document.createElement("button");comment.type="button";comment.textContent="تعليقات "+reel.comments.length;comment.addEventListener("click",async()=>{const value=await waselPrompt("اكتب تعليقك على المقطع");if(!value?.trim())return;try{await api("reel_comments",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({reel_id:reel.id,user_id:myId,body:value.trim().slice(0,1000)})});await loadSocialReels();status("تم نشر تعليقك.");}catch(error){status("تعذر نشر التعليق: "+error.message,true);}});
  const share=document.createElement("button");share.type="button";share.textContent="مشاركة";share.addEventListener("click",async()=>{const url=video.src;try{if(navigator.share)await navigator.share({title:"Wasel Reel",text:reel.caption||"شاهد هذا المقطع على Wasel",url});else{await navigator.clipboard.writeText(url);status("تم نسخ رابط المقطع.");}}catch{}});
  actions.append(like,comment,share);
  if(reel.author_id===myId){const del=document.createElement("button");del.type="button";del.textContent="حذف";del.addEventListener("click",async()=>{if(!await waselConfirm("حذف هذا المقطع نهائياً؟"))return;try{await api("reels?id=eq."+reel.id,{method:"DELETE"});await socialAuthClient.storage.from("reels").remove([reel.video_path]);await loadSocialReels();status("تم حذف المقطع.");}catch(error){status("تعذر حذف المقطع: "+error.message,true);}});actions.append(del);}
  card.append(video,meta);if(reel.caption)card.append(caption);card.append(actions);root.append(card);
 });
}
async function loadSocialReels(){
 if(socialReelsLoading)return;if(!socialAuthSession?.user?.id)return;
 socialReelsLoading=true;const root=$("socialReelsStage");if(root&&!socialReelsLoaded){root.textContent="جارٍ تحميل المقاطع…";}
 try{
  const rows=await api("reels?select=id,author_id,caption,video_path,created_at&order=created_at.desc&limit=60");
  if(!rows.length){socialReelsCache=[];socialReelsLoaded=true;renderSocialReels();return;}
  const ids=[...new Set(rows.map(x=>x.author_id))],reelIds=rows.map(x=>x.id);
  const [profiles,likes,comments]=await Promise.all([
   api("profiles?select=id,display_name&id=in.("+ids.join(",")+")"),
   api("reel_likes?select=reel_id,user_id&reel_id=in.("+reelIds.join(",")+")"),
   api("reel_comments?select=reel_id&reel_id=in.("+reelIds.join(",")+")")
  ]);
  const names=new Map(profiles.map(p=>[p.id,p.display_name]));
  socialReelsCache=rows.map(r=>({...r,author_name:names.get(r.author_id)||"مستخدم Wasel",likes:likes.filter(x=>x.reel_id===r.id),comments:comments.filter(x=>x.reel_id===r.id)}));
  socialReelsLoaded=true;renderSocialReels();if(socialProfileTab==="reels"&&socialView==="profile")renderSocialProfile();
 }catch(error){socialReelsLoaded=false;if(root){root.textContent="تعذر تحميل المقاطع: "+error.message;}console.warn("Social reels load failed",error);}
 finally{socialReelsLoading=false;}
}
async function uploadSocialReel(event){
 const file=event.target.files?.[0];if(!file)return;
 if(!socialAuthSession?.user?.id){status("سجّل الدخول قبل رفع مقطع.",true);event.target.value="";return;}
 if(!["video/mp4","video/webm","video/quicktime"].includes(file.type)){status("الصيغ المدعومة: MP4 وWebM وMOV.",true);event.target.value="";return;}
 if(file.size>15*1024*1024){status("الحد الأقصى لحجم المقطع 15MB.",true);event.target.value="";return;}
 const button=$("addReelButton");button.disabled=true;status("جارٍ رفع المقطع…");
 const ext=file.type==="video/webm"?"webm":file.type==="video/quicktime"?"mov":"mp4",path=myId+"/"+Date.now()+"-"+createUuid()+"."+ext;
 try{
  const {error:uploadError}=await socialAuthClient.storage.from("reels").upload(path,file,{contentType:file.type,upsert:false});
  if(uploadError)throw uploadError;
  const caption=$("socialReelCaption").value.trim().slice(0,2200);
  try{await api("reels",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({author_id:myId,caption,video_path:path})});}
  catch(error){await socialAuthClient.storage.from("reels").remove([path]);throw error;}
  $("socialReelCaption").value="";socialReelsLoaded=false;await loadSocialReels();setSocialView("reels");status("تم نشر المقطع وأصبح متاحاً لجميع أعضاء Wasel.");
 }catch(error){status("تعذر نشر المقطع: "+(error.message||"حاول مرة أخرى."),true);}
 finally{button.disabled=false;event.target.value="";}
}
async function start(){
 const safeInit=async(label,fn)=>{try{return await fn();}catch(error){console.error("Wasel "+label+" initialization failed",error);status("تعذر تشغيل جزء من التطبيق ("+label+"): "+(error.message||"خطأ غير معروف"),true);return null;}};
 installGuestAccountButton();setTimeout(showFullscreenPrompt,15000);
 await loadPublicAppSettings();
 await safeInit("أدوات المالك",setupSeifOwnerTools);
 if(selectedId&&!canContact(selectedId)){selectedId=null;localStorage.removeItem(SELECTED_KEY);}
 await safeInit("التنقل",setupMobileNavigation);
 await safeInit("لوحة المفاتيح",setupMobileKeyboard);
 await safeInit("الواجهة الاجتماعية",setupWaselSocial);
 await safeInit("الخصوصية",installPrivacyControls);
 await safeInit("الرسائل غير المتصلة",installOfflineQueue);
 await safeInit("الأدوات الإضافية",setupExtras);
 await safeInit("الأزرار العائمة",installFloatingActions);
 ensureLocalAccount();setupAutoLock();
 applyTheme(localStorage.getItem(THEME_KEY)||"blue");applyMode(localStorage.getItem(MODE_KEY)||"dark",false);
 const name=currentName();$("nameSetup").hidden=Boolean(name);$("identity").textContent=name?"أهلاً، "+name:"لم تختر اسمًا بعد";$("setupNotice").hidden=true;$("setupNotice").textContent="";
 $("messageText").disabled=true;$("sendMessage").disabled=true;$("chatImage").disabled=true;
 renderPeople();
 // The directory is public: load existing people even before this guest chooses a display name.
 try{
  await loadPeople();
  if(!people.length){
   const root=$("people");
   if(root){root.replaceChildren();const empty=document.createElement("div");empty.className="empty";empty.textContent="لم تُرجع قاعدة البيانات أي أشخاص لهذا الحساب. تحقق من الجلسة وصلاحيات قراءة قائمة الأشخاص.";root.append(empty);}
  }
 }catch(error){
  console.error("Wasel people directory failed",error);
  const root=$("people");
  if(root){root.replaceChildren();const empty=document.createElement("div");empty.className="empty error";empty.textContent="تعذر تحميل الأشخاص: "+(error.message||"تحقق من الاتصال والصلاحيات.");root.append(empty);}
  status("تعذر تحميل الأشخاص: "+(error.message||"تحقق من الاتصال."),true);
 }
 if(name)refresh();
 setInterval(()=>{if(document.visibilityState==="visible"){lastBackgroundSync=Date.now();if(currentName())refresh();else loadPeople().catch(error=>console.warn("People refresh failed",error));}else if(Date.now()-lastBackgroundSync>=60000){lastBackgroundSync=Date.now();if(currentName())refresh();else loadPeople().catch(error=>console.warn("People refresh failed",error));}},12000);
}

const notificationsButton=$("notificationsButton");if(notificationsButton&&!notificationsButton.dataset.ready){notificationsButton.dataset.ready="1";notificationsButton.addEventListener("click",async()=>{if(("Notification"in window)&&Notification.permission==="granted"&&localStorage.getItem(NOTIFY_KEY)==="on"){localStorage.setItem(NOTIFY_KEY,"off");syncNotificationButton();status("تم إيقاف إشعارات الرسائل على هذا الجهاز.");return;}await enableNotifications();});syncNotificationButton();}
const manualRefreshButton=$("manualRefresh");if(manualRefreshButton&&!manualRefreshButton.dataset.ready){manualRefreshButton.dataset.ready="1";manualRefreshButton.addEventListener("click",async()=>{if(manualRefreshButton.disabled)return;manualRefreshButton.disabled=true;manualRefreshButton.setAttribute("aria-busy","true");manualRefreshButton.title="جارٍ تحديث التطبيق…";try{if("serviceWorker" in navigator){const regs=await navigator.serviceWorker.getRegistrations();await Promise.all(regs.map(reg=>reg.unregister()));}if("caches" in window){const keys=await caches.keys();await Promise.all(keys.map(key=>caches.delete(key)));}}catch(e){}const url=new URL(window.location.href);url.searchParams.set("refresh",String(Date.now()));window.location.replace(url.toString());});}
// Close pop-up menus and profile/settings dialogs when the user taps outside them.
document.addEventListener("click",function(event){
 const target=event.target;
 const closeMenu=(menuId,buttonId)=>{
  const menu=$(menuId),button=buttonId?$(buttonId):null;
  if(menu&&!menu.hidden&&!menu.contains(target)&&(!button||!button.contains(target))){
   menu.hidden=true;
   if(button)button.setAttribute("aria-expanded","false");
   if(button&&buttonId==="attachmentToggle")button.classList.remove("is-active");
  }
 };
 closeMenu("sidebarMenu","sidebarMenuButton");
 closeMenu("chatMenu","chatMenuButton");
 closeMenu("attachmentMenu","attachmentToggle");
 const emojiPanel=$("emojiPanel"),emojiButton=$("emojiPicker");
 if(emojiPanel&&!emojiPanel.contains(target)&&(!emojiButton||!emojiButton.contains(target))){
  emojiPanel.remove();
  emojiButton?.classList.remove("is-active");
 }
 ["profileModal","contactModal","imageViewer"].forEach(id=>{
  const overlay=$(id);
  if(overlay&&target===overlay){
   overlay.hidden=true;
   if(id==="imageViewer")$("imageViewerImage")?.removeAttribute("src");
  }
 });
});
document.addEventListener("keydown",function(event){
 if(event.key!=="Escape")return;
 ["sidebarMenu","chatMenu","attachmentMenu","profileModal","contactModal","imageViewer"].forEach(id=>{const el=$(id);if(el)el.hidden=true;});
 $("sidebarMenuButton")?.setAttribute("aria-expanded","false");
 $("chatMenuButton")?.setAttribute("aria-expanded","false");
 $("attachmentToggle")?.setAttribute("aria-expanded","false");
 $("attachmentToggle")?.classList.remove("is-active");
 $("emojiPanel")?.remove();
 $("emojiPicker")?.classList.remove("is-active");
 $("imageViewerImage")?.removeAttribute("src");
});
bootWaselAccount();

// Detect a newly published version and let the user reload when ready.
(function setupUpdatePrompt(){
 const notice=$("updateNotice"),reload=$("reloadForUpdate"),dismiss=$("dismissUpdate");
 if(!("serviceWorker" in navigator)||!notice||!reload)return;
 let waitingWorker=null;
 const showNotice=()=>{notice.hidden=false;};
 const checkRegistration=reg=>{
  if(reg.waiting&&navigator.serviceWorker.controller){waitingWorker=reg.waiting;showNotice();}
  reg.addEventListener("updatefound",async()=>{
   const worker=reg.installing;
   if(!worker)return;
   worker.addEventListener("statechange",async()=>{
    if(worker.state==="installed"&&navigator.serviceWorker.controller){waitingWorker=worker;showNotice();}
   });
  });
 };
 window.addEventListener("load",async()=>{
  try{
   const reg=await navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"});
   checkRegistration(reg);
   try{await reg.update();}catch(_){}
   window.setInterval(()=>{if(document.visibilityState==="visible")reg.update().catch(()=>{});},60000);
  }catch(_){}
 });
 navigator.serviceWorker.addEventListener("controllerchange",async()=>{
  if(!sessionStorage.getItem("seif-update-reload-once"))showNotice();
 });
 reload.addEventListener("click",async()=>{
  try{sessionStorage.setItem("seif-update-reload-once","1");}catch(_){}
  window.location.reload();
 });
 dismiss?.addEventListener("click",async()=>{notice.hidden=true;});
 try{if(sessionStorage.getItem("seif-update-reload-once"))sessionStorage.removeItem("seif-update-reload-once");}catch(_){}
})();

document.addEventListener("visibilitychange",async()=>{if(document.visibilityState==="visible"&&selectedId)loadMessages().catch(()=>{});});


// Unified downloads panel and PWA installation.
(function setupDownloadsPanel(){
  const openButton=document.getElementById("installAppButton");
  const panel=document.getElementById("downloadsModal");
  const closeButton=document.getElementById("downloadsClose");
  const pwaButton=document.getElementById("pwaInstallButton");
  if(!openButton||!panel)return;
  let installPrompt=null;
  const close=()=>{panel.hidden=true;document.body.classList.remove("downloads-open");};
  const open=()=>{panel.hidden=false;document.body.classList.add("downloads-open");};
  openButton.addEventListener("click",open);
  closeButton?.addEventListener("click",close);
  panel.addEventListener("click",event=>{if(event.target===panel)close();});
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!panel.hidden)close();});
  window.addEventListener("beforeinstallprompt",event=>{
    event.preventDefault();installPrompt=event;
    if(pwaButton){pwaButton.textContent="تثبيت التطبيق الآن";pwaButton.classList.add("is-install-ready");}
  });
  window.addEventListener("appinstalled",async()=>{installPrompt=null;if(pwaButton){pwaButton.textContent="تم تثبيت التطبيق";pwaButton.disabled=true;}});
  pwaButton?.addEventListener("click",async()=>{
    if(installPrompt){
      try{await installPrompt.prompt();const choice=await installPrompt.userChoice;if(choice?.outcome==="accepted"){pwaButton.textContent="تم تثبيت التطبيق";pwaButton.disabled=true;} }
      catch(_){showInstallHelp("auto");}
      finally{installPrompt=null;}
    }else showInstallHelp("auto");
  });
  panel.querySelectorAll("[data-install-help]").forEach(button=>{
    button.addEventListener("click",async()=>showInstallHelp(button.dataset.installHelp));
  });
  function showInstallHelp(kind){
    const ua=navigator.userAgent;
    if(kind==="ios"||(/iphone|ipad|ipod/i.test(ua)&&kind==="auto")){
      showWaselToast("على iPhone وiPad: افتح الموقع في Safari، اضغط مشاركة، ثم اختر «إضافة إلى الشاشة الرئيسية».");
    }else if(kind==="mac"||(/macintosh/i.test(ua)&&kind==="auto")){
      showWaselToast("على macOS: افتح الموقع في Safari واختر File ثم Add to Dock، أو استخدم خيار التثبيت من قائمة Chrome.");
    }else{
      showWaselToast("على الكمبيوتر: افتح الموقع في Chrome أو Edge، ثم اضغط أيقونة التثبيت في شريط العنوان أو اختر «تثبيت Seif Messages» من قائمة المتصفح.");
    }
  }
})();


// Account moderation: suspensions and appeals are stored server-side.
async function moderationRequest(payload, token = "") {
 const activeToken=token||socialAuthSession?.access_token||"";
 const response = await fetch(MODERATION_URL, {
  method:"POST",
  headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,...(activeToken?{"Authorization":"Bearer "+activeToken}:{})},
  body:JSON.stringify(payload)
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.error||"تعذر تنفيذ العملية.");
 return result;
}
function showSuspensionScreen(record) {
 if(!moderationOverlay){
  moderationOverlay=document.createElement("div");
  moderationOverlay.id="accountSuspendedOverlay";
  moderationOverlay.className="suspension-overlay";
  document.body.appendChild(moderationOverlay);
 }
 moderationOverlay.innerHTML="";
 const card=document.createElement("section");card.className="suspension-card";card.dir="rtl";
 const mark=document.createElement("div");mark.className="suspension-mark";mark.textContent="!";card.appendChild(mark);
 const eyebrow=document.createElement("span");eyebrow.className="suspension-eyebrow";eyebrow.textContent="SEIF MESSAGES · ACCOUNT REVIEW";card.appendChild(eyebrow);
 const title=document.createElement("h1");title.textContent="تم تعليق حسابك";card.appendChild(title);
 const intro=document.createElement("p");intro.textContent="تم إيقاف الوصول إلى حسابك مؤقتًا. إذا كنت ترى أن هذا القرار صدر بالخطأ، يمكنك شرح المشكلة وإرسال اعتراض للمراجعة.";card.appendChild(intro);
 const reason=document.createElement("div");reason.className="suspension-reason";reason.textContent="سبب التعليق: "+(record.suspension_reason||"مراجعة إدارية");card.appendChild(reason);if(record.suspension_type==="temporary"&&record.suspension_until){const until=document.createElement("p");until.className="suspension-foot";until.textContent="ينتهي الحظر المؤقت في: "+new Date(record.suspension_until).toLocaleString("ar-TN");card.appendChild(until);}
 if(record.appeal_text||record.appeal_submitted){
  const sent=document.createElement("div");sent.className="appeal-sent";
  const strong=document.createElement("strong");strong.textContent="تم استلام اعتراضك";sent.appendChild(strong);
  const p=document.createElement("p");p.textContent=record.appeal_text||"تم إرسال اعتراضك بنجاح. سيقوم المالك بمراجعته.";sent.appendChild(p);
  const small=document.createElement("small");small.textContent="سيبقى الحساب معلّقًا إلى أن يراجع المالك الاعتراض ويقرر رفع التعليق.";sent.appendChild(small);card.appendChild(sent);
 }else{
  const form=document.createElement("form");form.className="appeal-form";
  const label=document.createElement("label");label.textContent="اشرح المشكلة أو سبب اعتقادك أن التعليق غير صحيح";form.appendChild(label);
  const area=document.createElement("textarea");area.maxLength=2000;area.minLength=10;area.required=true;area.placeholder="اكتب شرحك هنا…";form.appendChild(area);
  const button=document.createElement("button");button.type="submit";button.textContent="إرسال الاعتراض";form.appendChild(button);
  const note=document.createElement("small");note.textContent="إرسال الاعتراض لا يرفع التعليق تلقائيًا؛ القرار النهائي بعد المراجعة.";form.appendChild(note);
  form.addEventListener("submit",async e=>{e.preventDefault();button.disabled=true;button.textContent="جارٍ الإرسال…";try{await moderationRequest({action:"appeal",user_id:myId,appeal_text:area.value});record.appeal_text=area.value.trim();showSuspensionScreen(record);}catch(err){showWaselToast(err.message||"تعذر إرسال الاعتراض.");button.disabled=false;button.textContent="إرسال الاعتراض";}});
  card.appendChild(form);
 }
 const foot=document.createElement("small");foot.className="suspension-foot";foot.textContent="لن تتمكن من استخدام المحادثات حتى يرفع المالك التعليق.";card.appendChild(foot);
 moderationOverlay.appendChild(card);moderationOverlay.hidden=false;
}
async function checkAccountModeration(force=false){
 if(!force&&Date.now()-moderationCheckedAt<20000&&moderationCache?.is_suspended){showSuspensionScreen(moderationCache);return true;}
 if(!force&&Date.now()-moderationCheckedAt<20000&&moderationCache===null)return false;
 try{
  const result=await moderationRequest({action:"status",user_id:myId});
  moderationCheckedAt=Date.now();moderationCache=result.moderation||null;
  if(moderationCache?.is_suspended){showSuspensionScreen(moderationCache);return true;}
  if(moderationOverlay)moderationOverlay.hidden=true;
  return false;
 }catch(error){console.warn("Account moderation check failed",error);return Boolean(moderationCache?.is_suspended);}
}
window.seifModerationAction=async(action,userId,extra={})=>{
 const client=await loadSeifOwnerClient();
 const {data:{session}}=await client.auth.getSession();
 if(!session?.access_token)throw new Error("جلسة المالك غير متاحة. أعد تسجيل الدخول إلى الحساب من Supabase ثم افتح التطبيق.");
 return moderationRequest({action,user_id:userId,...extra},session.access_token);
};
let seifOwnerClient=null,seifOwnerLoading=null;
async function loadSeifOwnerClient(){
 if(!socialAuthClient||!socialAuthSession?.access_token)throw new Error("جلسة الحساب غير متاحة. سجّل الدخول بحساب المالك أولاً.");
 seifOwnerClient=socialAuthClient;
 return seifOwnerClient;
}

function playFirstConversationBurst(){const root=$("people");if(!root)return;root.classList.remove("first-message-burst");void root.offsetWidth;root.classList.add("first-message-burst");setTimeout(()=>root.classList.remove("first-message-burst"),1150);}
function installFloatingActions(){
 if(document.getElementById("seifFloatingActions"))return;
 const wrap=document.createElement("div");wrap.id="seifFloatingActions";wrap.className="seif-floating-actions";
 const menu=document.createElement("div");menu.className="seif-floating-menu";menu.hidden=true;menu.setAttribute("aria-label","اختصارات سريعة");
 const actions=[
  ["message","mail","كتابة رسالة"],
  ["attach","paperclip","إرسال مرفق"],
  ["audio","phone","مكالمة صوتية"],
  ["video","video","مكالمة فيديو"],
  ["share","video","مشاركة الشاشة"],
  ["history","status","سجل المكالمات"],
  ["profile","edit","إعدادات الحساب"],
  ["theme","chevron","تبديل الوضع"]
 ];
 actions.forEach(([action,icon,label])=>{const b=document.createElement("button");b.type="button";b.className="seif-floating-action";b.dataset.fabAction=action;b.setAttribute("aria-label",label);b.title=label;b.innerHTML=uiIcon(icon)+"<span>"+label+"</span>";menu.appendChild(b);});
 const toggle=document.createElement("button");toggle.type="button";toggle.className="seif-floating-toggle";toggle.setAttribute("aria-label","فتح الاختصارات السريعة");toggle.setAttribute("aria-expanded","false");toggle.innerHTML='<svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
 toggle.addEventListener("click",async()=>{menu.hidden=!menu.hidden;toggle.setAttribute("aria-expanded",String(!menu.hidden));toggle.setAttribute("aria-label",menu.hidden?"فتح الاختصارات السريعة":"إغلاق الاختصارات السريعة");wrap.classList.toggle("is-open",!menu.hidden);});
 menu.addEventListener("click",e=>{const b=e.target.closest("[data-fab-action]");if(!b)return;menu.hidden=true;toggle.setAttribute("aria-expanded","false");toggle.setAttribute("aria-label","فتح الاختصارات السريعة");wrap.classList.remove("is-open");switch(b.dataset.fabAction){
  case "message":$("messageText")?.focus();break;
  case "attach":$("attachmentToggle")?.click();break;
  case "audio":$("voiceCall")?.click();break;
  case "video":$("videoCall")?.click();break;
  case "share":if(activeCallApi?.toggleScreenshare){activeCallApi.toggleScreenshare();}else{status("مشاركة الشاشة غير متاحة الآن. ابدأ مكالمة أولًا.",true);}break;
  case "history":openCallsHistory();break;
  case "admin":document.getElementById("seifAdminButton")?.click();break;
  case "profile":openProfile();break;
  case "theme":applyMode(document.documentElement.dataset.mode==="dark"?"light":"dark");break;
 }});
 document.addEventListener("click",e=>{if(!wrap.contains(e.target)){menu.hidden=true;toggle.setAttribute("aria-expanded","false");toggle.setAttribute("aria-label","فتح الاختصارات السريعة");wrap.classList.remove("is-open");}});
 wrap.append(menu,toggle);document.body.appendChild(wrap);
 if(!document.body.dataset.smokeEffects){document.body.dataset.smokeEffects="1";document.addEventListener("pointerdown",event=>{const button=event.target.closest("button,.social-primary,.auth-submit,.auth-facebook");if(!button||button.disabled||button.closest(".social-reels-stage"))return;const rect=button.getBoundingClientRect(),x=event.clientX||rect.left+rect.width/2,y=event.clientY||rect.top+rect.height/2,puff=document.createElement("span");puff.className="wasel-smoke-puff";puff.style.left=x+"px";puff.style.top=y+"px";document.body.append(puff);setTimeout(()=>puff.remove(),850);},{passive:true});}
}


function ownerGoldDeviceId(){let id=localStorage.getItem(OWNER_GOLD_DEVICE_KEY);if(!id){id=createUuid();localStorage.setItem(OWNER_GOLD_DEVICE_KEY,id);}return id;}
function applyOwnerGoldStyle(enabled){const existing=document.getElementById("seifOwnerGoldStyles");if(!enabled){existing?.remove();document.documentElement.removeAttribute("data-owner-gold");return;}document.documentElement.setAttribute("data-owner-gold","true");if(!existing){const link=document.createElement("link");link.id="seifOwnerGoldStyles";link.rel="stylesheet";link.href="./owner-gold.css?v=5";document.head.appendChild(link);}}
function syncOwnerGoldButton(button,registeredDeviceId,currentDeviceId){const active=registeredDeviceId===currentDeviceId;button.textContent=active?"إيقاف المظهر الذهبي عن هذا الجهاز":registeredDeviceId?"نقل المظهر الذهبي إلى هذا الجهاز":"تفعيل المظهر الذهبي على هذا الجهاز";button.setAttribute("aria-pressed",String(active));}
function createOwnerPanel(registeredGoldDeviceId=null){
 window.seifIsOwner=true;
 const ownerMenu=document.querySelector("#seifFloatingActions .seif-floating-menu");
 if(ownerMenu&&!ownerMenu.querySelector('[data-fab-action="admin"]')){const adminShortcut=document.createElement("button");adminShortcut.type="button";adminShortcut.className="seif-floating-action owner-floating-action";adminShortcut.dataset.fabAction="admin";adminShortcut.setAttribute("aria-label","لوحة تحكم المالك");adminShortcut.innerHTML=uiIcon("settings")+"<span>لوحة تحكم المالك</span>";ownerMenu.appendChild(adminShortcut);}
const currentGoldDeviceId=ownerGoldDeviceId();let activeGoldDeviceId=registeredGoldDeviceId||null;applyOwnerGoldStyle(activeGoldDeviceId===currentGoldDeviceId);const blockOption=document.querySelector('[data-menu-action="block"]');if(blockOption)blockOption.textContent="تعليق حساب هذا الشخص";
 const top=document.querySelector(".topright");if(!top||document.getElementById("seifAdminButton"))return;
 const button=document.createElement("button");button.id="seifAdminButton";button.className="seif-admin-button";button.type="button";button.title="لوحة الإدارة";button.innerHTML='<span aria-hidden="true">♛</span> الإدارة';top.prepend(button);
 const overlay=document.createElement("div");overlay.id="seifAdminOverlay";overlay.className="seif-admin-overlay";overlay.hidden=true;overlay.innerHTML='<section class="seif-admin-panel" dir="rtl" role="dialog" aria-modal="true"><header><div><span class="admin-kicker">SEIF MESSAGES · CONTROL CENTER</span><h2>لوحة الإدارة</h2><p>إدارة التعليقات ومراجعة اعتراضات المستخدمين</p></div><button type="button" class="admin-close" aria-label="إغلاق">×</button></header><div class="admin-user-tools"><h3>إدارة حساب يدوياً</h3><input id="ownerTargetName" type="text" placeholder="اسم المستخدم — يكفي الاسم للتعليق" autocomplete="off"><details class="admin-id-optional"><summary>لديك المعرّف؟ (اختياري)</summary><input id="ownerTargetUserId" type="text" placeholder="المعرّف الداخلي إن توفر" autocomplete="off"></details><textarea id="ownerSuspendReason" rows="2" maxlength="500" placeholder="سبب التعليق الذي سيظهر للمستخدم"></textarea><button id="ownerSuspendUser" type="button">تعليق هذا الحساب</button><small>اكتب الاسم كما يظهر في التطبيق. إذا تكرر الاسم ستظهر نتائج لاختيار الشخص الصحيح. المعرّف اختياري تماماً.</small></div><div class="admin-stats"><div><strong id="adminTotal">—</strong><span>إجمالي الحالات</span></div><div><strong id="adminPending">—</strong><span>اعتراضات تنتظر المراجعة</span></div></div><div class="admin-extra-tools"><h3>مركز إدارة التطبيق</h3><div class="admin-tabs"><button type="button" data-admin-tab="users">المستخدمون والتوثيق</button><button type="button" data-admin-tab="stats">الإحصائيات</button><button type="button" data-admin-tab="reports">البلاغات</button><button type="button" data-admin-tab="audit">سجل الإدارة</button><button type="button" data-admin-tab="settings">الإعلانات والدعم</button><button type="button" data-admin-tab="security">أمان التشفير</button></div><div id="adminExtraContent" class="admin-extra-content"><p>اختر قسمًا لعرض بياناته.</p></div></div><div id="adminModerationList" class="admin-moderation-list"><p>جارٍ تحميل الحالات…</p></div></section>';
 document.body.appendChild(overlay);
 const goldButton=document.createElement("button");goldButton.type="button";goldButton.className="admin-gold-toggle";syncOwnerGoldButton(goldButton,activeGoldDeviceId,currentGoldDeviceId);overlay.querySelector(".seif-admin-panel").insertBefore(goldButton,overlay.querySelector(".admin-stats"));
 const goldNote=document.createElement("small");goldNote.className="admin-gold-note";goldNote.textContent="المظهر الذهبي مرتبط بجهاز واحد فقط. عند نقله إلى جهاز آخر يتوقف تلقائياً على الجهاز السابق.";goldButton.after(goldNote);
 goldButton.addEventListener("click",async()=>{goldButton.disabled=true;try{const nextDeviceId=activeGoldDeviceId===currentGoldDeviceId?null:currentGoldDeviceId;const result=await seifOwnerClient.from("seif_admin_roles").update({gold_device_id:nextDeviceId}).eq("user_id","4ce247c3-6439-40b4-8de7-0130895f3e01").select("gold_device_id").maybeSingle();if(result.error)throw result.error;if(!result.data)throw new Error("لم يتم تحديث جهاز المظهر الذهبي.");activeGoldDeviceId=result.data.gold_device_id||null;applyOwnerGoldStyle(activeGoldDeviceId===currentGoldDeviceId);syncOwnerGoldButton(goldButton,activeGoldDeviceId,currentGoldDeviceId);window.seifModerationAction("gold_device_update","4ce247c3-6439-40b4-8de7-0130895f3e01",{device_action:activeGoldDeviceId===currentGoldDeviceId?"registered":"cleared"}).catch(()=>{});status(activeGoldDeviceId===currentGoldDeviceId?"تم تخصيص المظهر الذهبي لهذا الجهاز وحده.":"تم إيقاف المظهر الذهبي عن هذا الجهاز.");}catch(error){showWaselToast("تعذر تحديث جهاز المظهر الذهبي: "+(error.message||"خطأ غير معروف"));}finally{goldButton.disabled=false;}});
 if(!window.__seifGoldDeviceSync){window.__seifGoldDeviceSync=setInterval(async()=>{try{const result=await seifOwnerClient.from("seif_admin_roles").select("gold_device_id").eq("user_id","4ce247c3-6439-40b4-8de7-0130895f3e01").maybeSingle();if(!result.error){activeGoldDeviceId=result.data?.gold_device_id||null;applyOwnerGoldStyle(activeGoldDeviceId===currentGoldDeviceId);syncOwnerGoldButton(goldButton,activeGoldDeviceId,currentGoldDeviceId);}}catch(error){console.warn("Gold device sync failed",error);}},15000);}
 function openOwnerAccountPreview(item){
  let modal=document.getElementById("ownerAccountPreview");if(modal)modal.remove();
  modal=document.createElement("div");modal.id="ownerAccountPreview";modal.className="owner-preview-overlay";
  const card=document.createElement("section");card.className="owner-preview-card";card.dir="rtl";
  const head=document.createElement("header");const title=document.createElement("h3");title.textContent="معاينة حساب: "+(item.display_name||"مستخدم");const close=document.createElement("button");close.type="button";close.textContent="إغلاق";close.addEventListener("click",async()=>modal.remove());head.append(title,close);
  const note=document.createElement("p");note.className="owner-preview-note";note.textContent="وضع قراءة فقط — لا يتم الدخول بهوية المستخدم ولا يمكن إرسال رسائل أو تغيير بياناته. كل معاينة للرسائل أو البلاغات تُسجّل في سجل المالك.";
  const meta=document.createElement("div");meta.className="owner-preview-meta";meta.textContent="المعرّف: "+item.user_id+" · آخر ظهور: "+(item.last_seen?lastSeenLabel(item.last_seen):"غير معروف")+" · "+(item.is_hidden?"مخفي عن الجميع":"ظاهر للجميع");
  card.append(head,note,meta);modal.append(card);document.body.append(modal);modal.addEventListener("click",e=>{if(e.target===modal)modal.remove();});
  const controls=document.createElement("div");controls.className="owner-preview-controls";
  const globalHide=document.createElement("button");globalHide.type="button";globalHide.className="admin-visibility-button";globalHide.textContent=item.is_hidden?"إظهار الحساب للجميع":"إخفاء الحساب عن الجميع";
  globalHide.addEventListener("click",async()=>{if(item.user_id==="4ce247c3-6439-40b4-8de7-0130895f3e01"){showWaselToast("لا يمكن إخفاء حساب المالك.");return;}const next=!item.is_hidden;if(!await waselConfirm(next?"هل تريد إخفاء هذا الحساب عن جميع المستخدمين؟":"هل تريد إظهار هذا الحساب للجميع؟"))return;globalHide.disabled=true;try{await window.seifModerationAction("visibility_update",item.user_id,{hidden:next});item.is_hidden=next;meta.textContent="المعرّف: "+item.user_id+" · آخر ظهور: "+(item.last_seen?lastSeenLabel(item.last_seen):"غير معروف")+" · "+(next?"مخفي عن الجميع":"ظاهر للجميع");globalHide.textContent=next?"إظهار الحساب للجميع":"إخفاء الحساب عن الجميع";await loadPeople();await loadAdminTab("users");status(next?"تم إخفاء الحساب عن الجميع.":"تم إظهار الحساب للجميع.");}catch(error){showWaselToast(error.message||"تعذر تغيير ظهور الحساب.");}finally{globalHide.disabled=false;}});
  const selectiveHide=document.createElement("button");selectiveHide.type="button";selectiveHide.className="admin-visibility-button";selectiveHide.textContent="إخفاء عن مستخدم محدد";
  selectiveHide.addEventListener("click",async()=>{selectiveHide.disabled=true;try{const [current,peopleResult]=await Promise.all([window.seifModerationAction("visibility_rule_list",item.user_id),window.seifModerationAction("people_list","admin-people")]);const rules=current.items||[],candidates=(peopleResult.items||[]).filter(p=>p.user_id!==item.user_id&&p.user_id!=="4ce247c3-6439-40b4-8de7-0130895f3e01");if(!candidates.length)throw new Error("لا يوجد مستخدمون آخرون للاختيار.");const options=candidates.map((p,i)=>(i+1)+". "+(p.display_name||"مستخدم")+" — "+p.user_id.slice(0,8)+(rules.some(x=>x.viewer_user_id===p.user_id)?" [مخفي عنه]":"")).join("\n");const answer=await waselPrompt("اختر المستخدم الذي تريد إخفاء هذا الحساب عنه أو إظهاره له. اكتب الرقم:\n"+options,"1");if(answer===null)return;const index=Number(answer)-1;if(!Number.isInteger(index)||index<0||index>=candidates.length)throw new Error("اختيار غير صالح.");const viewer=candidates[index],already=rules.some(x=>x.viewer_user_id===viewer.user_id);await window.seifModerationAction("visibility_rule_update",item.user_id,{viewer_user_id:viewer.user_id,hidden:!already});await loadPeople();await loadAdminTab("users");status(already?"تم إظهار الحساب لهذا المستخدم.":"تم إخفاء الحساب عن المستخدم المحدد.");}catch(error){showWaselToast(error.message||"تعذر تعديل الإخفاء الانتقائي.");}finally{selectiveHide.disabled=false;}});
  controls.append(globalHide,selectiveHide);card.append(controls);
  const list=document.createElement("div");list.className="owner-preview-messages";list.textContent="جارٍ تحميل الرسائل…";card.append(list);
  const reportButton=document.createElement("button");reportButton.type="button";reportButton.className="owner-preview-reports";reportButton.textContent="عرض البلاغات المرتبطة بهذا الحساب";reportButton.addEventListener("click",async()=>{reportButton.disabled=true;list.textContent="جارٍ تحميل البلاغات…";try{const result=await window.seifModerationAction("account_reports_preview",item.user_id);list.replaceChildren();if(!result.items?.length){list.textContent="لا توجد بلاغات مرتبطة بهذا الحساب.";return;}result.items.forEach(r=>{const line=document.createElement("article");line.className="owner-preview-message";const who=document.createElement("strong");who.textContent=r.reporter_id===item.user_id?"بلاغ أرسله الحساب":"بلاغ ضد الحساب";const body=document.createElement("p");body.textContent=(r.reason||"بلاغ")+(r.details?" — "+r.details:"");const time=document.createElement("small");time.textContent=(r.status||"pending")+" · "+new Date(r.created_at).toLocaleString("ar-TN");line.append(who,body,time);list.append(line);});}catch(error){list.textContent=error.message||"تعذر تحميل البلاغات.";}finally{reportButton.disabled=false;}});card.insertBefore(reportButton,list);
  (async()=>{try{
   const result=await window.seifModerationAction("account_messages_preview",item.user_id);
   const rows=result.items||[];list.replaceChildren();if(!rows.length){list.textContent="لا توجد رسائل محفوظة لهذا الحساب.";return;}
   rows.forEach(m=>{const line=document.createElement("article");line.className="owner-preview-message";const who=document.createElement("strong");who.textContent=m.sender_id===item.user_id?"من الحساب":"إلى الحساب";const body=document.createElement("p");body.textContent=m.body||(m.image_data?"[رسالة تحتوي صورة]":m.audio_data?"[رسالة صوتية]":"[مرفق]");const time=document.createElement("small");time.textContent=new Date(m.created_at).toLocaleString("ar-TN");line.append(who,body,time);list.append(line);});
  }catch(error){list.textContent=error.message||"تعذر تحميل سجل الرسائل.";}})();
 }
 const suspendButton=overlay.querySelector("#ownerSuspendUser");
 suspendButton.addEventListener("click",async()=>{
  let targetId=overlay.querySelector("#ownerTargetUserId").value.trim();
  let targetName=overlay.querySelector("#ownerTargetName").value.trim();
  const reason=overlay.querySelector("#ownerSuspendReason").value.trim();
  if(!targetId&&!targetName){showWaselToast("اكتب اسم المستخدم؛ لا تحتاج إلى المعرّف.");return;}
  if(reason.length<3){showWaselToast("اكتب سببًا واضحًا للتعليق.");return;}
  suspendButton.disabled=true;
  try{
   if(!targetId){
    const rows=await api("wasel_chat_people?select=user_id,display_name,room_id&room_id=eq."+encodeURIComponent(ROOM)+"&limit=1000");
    const matches=rows.filter(p=>(p.display_name||"").trim().toLocaleLowerCase()===targetName.toLocaleLowerCase());
    if(!matches.length)throw new Error("لم نعثر على حساب بهذا الاسم. تأكد من كتابة الاسم كما يظهر في قائمة الأشخاص.");
    let chosen=matches[0];
    if(matches.length>1){
     const options=matches.map((p,i)=>(i+1)+". "+p.display_name+" — "+p.user_id.slice(0,8)).join("\n");
     const answer=await waselPrompt("يوجد أكثر من حساب بهذا الاسم. اختر الرقم الصحيح:\n"+options,"1");
     const index=Number(answer)-1;if(answer===null||!Number.isInteger(index)||index<0||index>=matches.length)throw new Error("لم يتم اختيار حساب صحيح.");
     chosen=matches[index];
    }
    targetId=chosen.user_id;targetName=chosen.display_name||targetName;
   }
   if(targetId==="4ce247c3-6439-40b4-8de7-0130895f3e01"){throw new Error("لا يمكن تعليق حساب المالك.");}
   if(!targetName){
    const rows=await api("wasel_chat_people?select=user_id,display_name&user_id=eq."+encodeURIComponent(targetId)+"&room_id=eq."+encodeURIComponent(ROOM)+"&limit=1");
    targetName=rows[0]?.display_name||"مستخدم";
   }
   if(!await waselConfirm("هل تريد تعليق حساب "+targetName+"؟"))return;
   await window.seifModerationAction("suspend",targetId,{display_name:targetName,reason});
   overlay.querySelector("#ownerTargetUserId").value="";overlay.querySelector("#ownerTargetName").value="";overlay.querySelector("#ownerSuspendReason").value="";
   status("تم تعليق الحساب على الخادم.");await loadAdminCases();
  }catch(error){showWaselToast(error.message||"تعذر تعليق الحساب.");}
  finally{suspendButton.disabled=false;}
 });
 const close=()=>overlay.hidden=true;overlay.querySelector(".admin-close").addEventListener("click",close);overlay.addEventListener("click",e=>{if(e.target===overlay)close();});button.addEventListener("click",async()=>{overlay.hidden=false;await loadAdminCases();await loadAdminTab("stats");});
 overlay.querySelectorAll("[data-admin-tab]").forEach(tab=>tab.addEventListener("click",async()=>loadAdminTab(tab.dataset.adminTab)));
 async function loadAdminTab(tab){
  const root=document.getElementById("adminExtraContent");root.textContent="جارٍ التحميل…";
  overlay.querySelectorAll("[data-admin-tab]").forEach(b=>b.classList.toggle("active",b.dataset.adminTab===tab));
  try{
   if(tab==="users"){
    const r=await window.seifModerationAction("people_list","admin-people"),items=r.items||[];root.replaceChildren();
    const info=document.createElement("small");info.className="admin-verify-note";info.textContent="شارة الثقة داخل Seif Messages فقط، ولا تعني تحققًا حكوميًا من الهوية.";root.append(info);
    const grant=document.createElement("section");grant.className="admin-verify-grant";
    const grantTitle=document.createElement("h4");grantTitle.textContent="منح التوثيق السريع";grant.append(grantTitle);
    const grantInput=document.createElement("input");grantInput.type="text";grantInput.maxLength=80;grantInput.placeholder="اكتب اسم المستخدم كما يظهر في التطبيق";grantInput.setAttribute("aria-label","اسم المستخدم لمنح التوثيق");
    const preview=document.createElement("div");preview.className="admin-verify-preview";
    const previewName=document.createElement("strong");previewName.textContent="اسم المستخدم";
    const previewBadge=document.createElement("span");previewBadge.className="seif-verified-badge is-gold";previewBadge.textContent="✦";previewBadge.title="توثيق ذهبي رسمي";
    preview.append(previewName,previewBadge);
    const choices=document.createElement("div");choices.className="admin-badge-choices";
    [["gold","توثيق ذهبي رسمي","توهج ذهبي دافئ"],["blue","توثيق أزرق / نيون","للمطورين والمبدعين"]].forEach(([value,labelText,hint])=>{const label=document.createElement("label");label.className="admin-badge-choice "+(value==="gold"?"gold-choice":"blue-choice");const radio=document.createElement("input");radio.type="radio";radio.name="adminBadgeType";radio.value=value;radio.checked=value==="gold";const copy=document.createElement("span");const title=document.createElement("strong");title.textContent=labelText;const small=document.createElement("small");small.textContent=hint;copy.append(title,small);label.append(radio,copy);choices.append(label);});
    const grantButton=document.createElement("button");grantButton.type="button";grantButton.className="admin-grant-button";grantButton.textContent="منح شارة التوثيق";
    const grantHint=document.createElement("small");grantHint.className="admin-grant-hint";grantHint.textContent="ستظهر الشارة بجانب الاسم في قائمة المحادثات بعد تحديث بيانات المستخدم.";
    const grantError=document.createElement("small");grantError.className="admin-grant-error";grantError.hidden=true;
    const syncPreview=()=>{previewName.textContent=grantInput.value.trim()||"اسم المستخدم";const kind=choices.querySelector('input[name="adminBadgeType"]:checked')?.value||"gold";previewBadge.className="seif-verified-badge "+(kind==="gold"?"is-gold":"is-blue");previewBadge.textContent=kind==="gold"?"✦":"✓";previewBadge.title=kind==="gold"?"توثيق ذهبي رسمي":"توثيق أزرق / نيون";};
    grantInput.addEventListener("input",syncPreview);choices.addEventListener("change",syncPreview);
    grantButton.addEventListener("click",async()=>{const targetName=grantInput.value.trim();const badgeType=choices.querySelector('input[name="adminBadgeType"]:checked')?.value||"gold";grantError.hidden=true;if(!targetName){grantError.textContent="اكتب اسم المستخدم أولاً.";grantError.hidden=false;grantInput.focus();return;}const matches=items.filter(p=>(p.display_name||"").trim().toLocaleLowerCase()===targetName.toLocaleLowerCase());if(!matches.length){grantError.textContent="لم نعثر على مستخدم بهذا الاسم. تأكد من كتابته كما يظهر في التطبيق.";grantError.hidden=false;return;}let chosen=matches[0];if(matches.length>1){const options=matches.map((p,i)=>(i+1)+". "+(p.display_name||"مستخدم")+" — "+p.user_id.slice(0,8)).join("\n");const answer=await waselPrompt("يوجد أكثر من حساب بهذا الاسم. اختر الرقم الصحيح:\n"+options,"1");const index=Number(answer)-1;if(answer===null||!Number.isInteger(index)||index<0||index>=matches.length)return;chosen=matches[index];}grantButton.disabled=true;try{await window.seifModerationAction("verify",chosen.user_id,{display_name:chosen.display_name||targetName,badge_type:badgeType});await loadPeople();await loadAdminTab("users");status(badgeType==="gold"?"تم منح التوثيق الذهبي.":"تم منح التوثيق الأزرق.");}catch(error){grantError.textContent=error.message||"تعذر منح التوثيق.";grantError.hidden=false;grantButton.disabled=false;}});
    grant.append(grantInput,preview,choices,grantButton,grantHint,grantError);root.append(grant);
    if(!items.length){const empty=document.createElement("p");empty.textContent="لا توجد حسابات مسجلة حتى الآن.";root.append(empty);return;}
    items.forEach(item=>{
     const card=document.createElement("article");card.className="admin-case";
     const head=document.createElement("div");head.className="admin-case-top";
     const name=document.createElement("strong");name.textContent=item.display_name||"مستخدم";
     const state=document.createElement("span");state.className="admin-status "+(item.is_verified?"active":"");state.textContent=item.is_hidden?"مخفي عن الجميع":item.is_verified?(item.badge_type==="gold"?"✦ توثيق ذهبي":"✓ توثيق أزرق"):"غير موثّق";head.append(name,state);card.append(head);
     const seen=document.createElement("small");seen.textContent="آخر ظهور: "+(item.last_seen?lastSeenLabel(item.last_seen):"غير معروف");card.append(seen);
     const actions=document.createElement("div");actions.className="admin-report-actions";
     const verify=document.createElement("button");verify.type="button";verify.textContent=item.is_verified?"إزالة شارة التوثيق":"توثيق الحساب ✓";
     verify.addEventListener("click",async()=>{verify.disabled=true;try{await window.seifModerationAction(item.is_verified?"unverify":"verify",item.user_id,{display_name:item.display_name,badge_type:item.badge_type||"blue"});await loadPeople();await loadAdminTab("users");}catch(e){showWaselToast(e.message);verify.disabled=false;}});
     const suspend=document.createElement("button");suspend.type="button";suspend.textContent="حظر مؤقت / دائم";
     suspend.addEventListener("click",async()=>{const reason=await waselPrompt("سبب الحظر:","مخالفة شروط الاستخدام");if(reason===null)return;const hours=await waselPrompt("مدة الحظر بالساعات. اكتب 0 للحظر الدائم:","24");if(hours===null)return;const n=Number(hours);if(!Number.isFinite(n)||n<0||n>8760){showWaselToast("أدخل عدد ساعات من 0 إلى 8760.");return;}if(!await waselConfirm("تأكيد حظر "+(item.display_name||"هذا المستخدم")+"؟"))return;suspend.disabled=true;try{await window.seifModerationAction("suspend",item.user_id,{display_name:item.display_name,reason,duration_hours:n});await loadAdminCases();await loadAdminTab("users");}catch(e){showWaselToast(e.message);suspend.disabled=false;}});
     const remove=document.createElement("button");remove.type="button";remove.textContent="حذف الحساب نهائيًا";remove.className="admin-danger-button";
     remove.addEventListener("click",async()=>{const confirmation=await waselPrompt("حذف حساب "+(item.display_name||"هذا المستخدم")+" نهائيًا؟\nاكتب حذف للتأكيد:");if(confirmation!=="حذف")return;if(!await waselConfirm("سيتم حذف ملف الحساب وجميع رسائله وسجل تعليقاته. لا يمكن التراجع. هل تتابع؟"))return;remove.disabled=true;try{await window.seifModerationAction("delete_account",item.user_id,{display_name:item.display_name});await loadAdminTab("users");await loadAdminCases();status("تم حذف الحساب وبيانات محادثاته.");}catch(e){showWaselToast(e.message||"تعذر حذف الحساب.");remove.disabled=false;}});
     const visibility=document.createElement("button");visibility.type="button";visibility.textContent=item.is_hidden?"إظهار للجميع":"إخفاء عن الجميع";visibility.className="admin-visibility-button";
     visibility.addEventListener("click",async()=>{visibility.disabled=true;try{const next=!item.is_hidden;await window.seifModerationAction("visibility_update",item.user_id,{hidden:next});await loadPeople();await loadAdminTab("users");status(next?"تم إخفاء المستخدم عن الجميع.":"أصبح المستخدم ظاهرًا للجميع.");}catch(e){showWaselToast(e.message||"تعذر تغيير ظهور المستخدم.");visibility.disabled=false;}});
     const selective=document.createElement("button");selective.type="button";selective.textContent="إخفاء عن مستخدم محدد";selective.className="admin-visibility-button";selective.addEventListener("click",async()=>{try{const current=await window.seifModerationAction("visibility_rule_list",item.user_id);const rules=current.items||[];const candidates=items.filter(p=>p.user_id!==item.user_id&&p.user_id!=="4ce247c3-6439-40b4-8de7-0130895f3e01");if(!candidates.length){showWaselToast("لا يوجد مستخدمون آخرون للاختيار.");return;}const options=candidates.map((p,i)=>(i+1)+". "+(p.display_name||"مستخدم")+" — "+p.user_id.slice(0,8)+(rules.some(x=>x.viewer_user_id===p.user_id)?" [مخفي عنه]":"")).join("\n");const answer=await waselPrompt("اختر المستخدم الذي تريد إخفاء هذا الحساب عنه. اكتب الرقم:\n"+options,"1");if(answer===null)return;const index=Number(answer)-1;if(!Number.isInteger(index)||index<0||index>=candidates.length)throw new Error("اختيار غير صالح.");const viewer=candidates[index],already=rules.some(x=>x.viewer_user_id===viewer.user_id);await window.seifModerationAction("visibility_rule_update",item.user_id,{viewer_user_id:viewer.user_id,hidden:!already});await loadAdminTab("users");status(already?"تم إظهار الحساب لهذا المستخدم.":"تم إخفاء الحساب عن المستخدم المحدد.");}catch(e){showWaselToast(e.message||"تعذر تعديل الإخفاء الانتقائي.");}});
     const preview=document.createElement("button");preview.type="button";preview.textContent="معاينة الحساب";preview.className="admin-preview-button";preview.addEventListener("click",async()=>openOwnerAccountPreview(item));
     actions.append(verify,suspend,remove,visibility,selective,preview);card.append(actions);root.append(card);
    });
   }else if(tab==="security"){
    root.replaceChildren();const h=document.createElement("strong");h.textContent="فحص حالة التشفير";root.append(h);
    const warning=document.createElement("p");warning.textContent="تنبيه مهم: النسخة الحالية لا تطبق تشفيرًا تامًا بين الطرفين (E2EE) على الرسائل؛ لا توجد مفاتيح E2EE يمكن اختبارها بعد. وجود HTTPS أو قفل المحادثة المحلي لا يعني أن الرسائل مشفرة من طرف إلى طرف.";root.append(warning);
    const details=document.createElement("small");details.textContent="لن نعرض مفاتيح سرية أو نطلب نسخها إلى لوحة الإدارة. يلزم تصميم بروتوكول تشفير ومراجعة أمنية قبل تفعيل هذه الميزة.";root.append(details);
    const identity=document.createElement("p");identity.textContent="الهوية واسترجاع الحساب: النسخة الحالية تعتمد معرّفًا محفوظًا في المتصفح، ولا تستخدم تسجيل دخول حقيقيًا للمستخدمين. لذلك لا يمكن ضمان استرجاع حساب مفقود أو الدخول إلى جلسة شخص آخر بأمان حتى نضيف تحققًا حقيقيًا عبر Supabase Auth وربط وسيلة استرداد.";root.append(identity);
    const privacy=document.createElement("p");privacy.textContent="الإخفاء الانتقائي الحالي يخفي الحساب من قائمة الشخص المحدد ويمنع فتحه من واجهة التطبيق فقط. لأن جداول الرسائل الحالية تسمح بالقراءة العامة عبر anon، لا يُعد ذلك حاجزًا أمنيًا ضد الوصول المباشر؛ يلزم ترحيل الرسائل إلى صلاحيات مرتبطة بهوية موثقة قبل اعتباره حماية كاملة.";root.append(privacy);
    }else if(tab==="stats"){
    const r=await window.seifModerationAction("stats","admin-stats"),v=r.stats||{};
    root.innerHTML='<div class="admin-stat-grid"><article><b>'+Number(v.registeredBrowserIds||0)+'</b><span>معرّفات أجهزة/متصفحات مسجلة</span></article><article><b>'+Number(v.messages||0)+'</b><span>الرسائل</span></article><article><b>'+Number(v.callLogEntries||0)+'</b><span>سجلات المكالمات</span></article><article><b>'+Number(v.pendingReports||0)+'</b><span>بلاغات تنتظر المراجعة</span></article><article><b>'+Number(v.suspendedIds||0)+'</b><span>معرّفات معلّقة</span></article></div><small>تنبيه: الأرقام الحالية تخص معرّفات المتصفح والبيانات الموجودة في النموذج الحالي، وليست عدد حسابات موثقة أو مستخدمين فريدين.</small>';
   }else if(tab==="reports"){
    const r=await window.seifModerationAction("reports_list","admin-reports"),items=r.items||[];const knownPeople=await api("wasel_chat_people?select=user_id,display_name&room_id=eq."+encodeURIComponent(ROOM)+"&limit=1000");const namesById=Object.fromEntries(knownPeople.map(person=>[person.user_id,person.display_name||"مستخدم"]));root.replaceChildren();
    if(!items.length){root.textContent="لا توجد بلاغات حتى الآن.";return;}
    items.forEach(item=>{const card=document.createElement("article");card.className="admin-case";const h=document.createElement("b");h.textContent=item.reason;const p=document.createElement("p");p.textContent="المبلّغ: "+(namesById[item.reporter_id]||"حساب غير ظاهر")+" · المبلّغ عنه: "+(namesById[item.reported_user_id]||"حساب غير ظاهر");const d=document.createElement("p");d.textContent=item.details||"لا توجد تفاصيل إضافية.";const st=document.createElement("small");st.textContent="الحالة: "+item.status+" · "+new Date(item.created_at).toLocaleString("ar-TN");card.append(h,p,d,st);const controls=document.createElement("div");controls.className="admin-report-actions";[["reviewing","قيد المراجعة"],["resolved","تم الحل"],["dismissed","رفض البلاغ"]].forEach(([v,label])=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.addEventListener("click",async()=>{b.disabled=true;try{await window.seifModerationAction("report_update","admin-report",{report_id:item.id,status:v});await loadAdminTab("reports");}catch(e){showWaselToast(e.message);b.disabled=false;}});controls.append(b);});card.append(controls);root.append(card);});
   }else if(tab==="audit"){
    const r=await window.seifModerationAction("audit_list","admin-audit"),items=r.items||[];root.replaceChildren();
    if(!items.length){root.textContent="لا توجد إجراءات مسجلة بعد.";return;}
    items.forEach(item=>{const p=document.createElement("p");p.className="admin-audit-row";p.textContent=item.action+" · "+(item.target_user_id||"إعداد عام")+" · "+new Date(item.created_at).toLocaleString("ar-TN");root.append(p);});
   }else if(tab==="settings"){
    const r=await window.seifModerationAction("settings_get","admin-settings"),items=r.items||[];root.replaceChildren();
    const existing=Object.fromEntries(items.map(x=>[x.setting_key,x.setting_value]));
    const section=document.createElement("section");section.className="admin-owner-settings";
    const heading=document.createElement("h4");heading.textContent="التحكم العام بالتطبيق";section.append(heading);
    const toggleRow=(title,key,defaultValue,hint)=>{const row=document.createElement("label");row.className="admin-setting-toggle";const copy=document.createElement("span");const strong=document.createElement("strong");strong.textContent=title;const small=document.createElement("small");small.textContent=hint;copy.append(strong,small);const input=document.createElement("input");input.type="checkbox";input.checked=existing[key]===undefined?defaultValue:existing[key]===true;row.append(copy,input);section.append(row);return input;};
    const maintenance=toggleRow("وضع الصيانة — إظهار تنبيه عام","maintenance_mode",false,"يعرض التنبيه للجميع؛ لا يمنع تسجيل الدخول أو إرسال الرسائل في هذه النسخة.");
    const reports=toggleRow("السماح بإرسال البلاغات","reports_enabled",true,"عند إيقافه يرفض الخادم البلاغات الجديدة، ولا يحذف البلاغات القديمة.");
    const label=document.createElement("label");label.textContent="رسالة التنبيه / الصيانة";const area=document.createElement("textarea");area.maxLength=500;area.placeholder="اكتب رسالة واضحة للمستخدمين…";area.value=typeof existing.maintenance_message==="string"?existing.maintenance_message:"";label.append(area);section.append(label);
    const saveCore=document.createElement("button");saveCore.type="button";saveCore.textContent="حفظ إعدادات التطبيق";saveCore.addEventListener("click",async()=>{saveCore.disabled=true;try{for(const [key,value] of [["maintenance_mode",maintenance.checked],["reports_enabled",reports.checked],["maintenance_message",area.value.trim()]])await window.seifModerationAction("settings_set","admin-setting",{setting_key:key,setting_value:value});showWaselToast("تم حفظ إعدادات التحكم العام.");}catch(e){showWaselToast(e.message||"تعذر حفظ الإعدادات.");}finally{saveCore.disabled=false;}});section.append(saveCore);root.append(section);
    const note=document.createElement("small");note.textContent="إيقاف البلاغات مطبّق من الخادم. وضع الصيانة هنا تنبيه عام فقط وليس إيقافًا كاملاً للخدمة.";root.append(note);
    const links=existing.support_links&&typeof existing.support_links==="object"?existing.support_links:{};
    const supportLabel=document.createElement("label");supportLabel.textContent="رابط الدعم الفني";const support=document.createElement("input");support.type="url";support.placeholder="https://…";support.value=links.support||"";supportLabel.append(support);root.append(supportLabel);
    const telegramLabel=document.createElement("label");telegramLabel.textContent="قناة تيليجرام";const telegram=document.createElement("input");telegram.type="url";telegram.placeholder="https://t.me/…";telegram.value=links.telegram||"";telegramLabel.append(telegram);root.append(telegramLabel);
    const saveLinks=document.createElement("button");saveLinks.type="button";saveLinks.textContent="حفظ روابط التواصل";saveLinks.addEventListener("click",async()=>{saveLinks.disabled=true;try{const valid=u=>!u||/^https:\/\//i.test(u);if(!valid(support.value.trim())||!valid(telegram.value.trim()))throw new Error("استخدم روابط HTTPS صحيحة.");await window.seifModerationAction("settings_set","admin-links",{setting_key:"support_links",setting_value:{support:support.value.trim(),telegram:telegram.value.trim()}});showWaselToast("تم حفظ روابط التواصل.");}catch(e){showWaselToast(e.message);}finally{saveLinks.disabled=false;}});root.append(saveLinks);
   }
  }catch(error){root.textContent=error.message||"تعذر تحميل هذا القسم.";}
 }
 async function loadAdminCases(){
  const root=document.getElementById("adminModerationList");root.textContent="جارٍ تحميل الحالات…";
  try{
   const result=await window.seifModerationAction("list","admin-list");
   const items=result.items||[];document.getElementById("adminTotal").textContent=String(items.length);
   document.getElementById("adminPending").textContent=String(items.filter(x=>x.is_suspended&&x.appeal_text).length);
   root.replaceChildren();
   if(!items.length){const empty=document.createElement("p");empty.className="admin-empty";empty.textContent="لا توجد حسابات معلّقة حاليًا.";root.appendChild(empty);return;}
   items.forEach(item=>{
    const article=document.createElement("article");article.className="admin-case";
    const topLine=document.createElement("div");topLine.className="admin-case-top";
    const name=document.createElement("strong");name.textContent=item.display_name||"مستخدم";topLine.appendChild(name);
    const badge=document.createElement("span");badge.className=item.is_suspended?"admin-status suspended":"admin-status active";badge.textContent=item.is_suspended?(item.suspension_type==="temporary"?"حظر مؤقت":"حظر دائم"):"غير محظور";topLine.appendChild(badge);if(item.is_verified){const verified=document.createElement("span");verified.className="admin-status active";verified.textContent="✓ موثّق";topLine.appendChild(verified);}article.appendChild(topLine);
    const id=document.createElement("code");id.textContent="ID: "+item.user_id;article.appendChild(id);
    const why=document.createElement("p");why.textContent="السبب: "+(item.suspension_reason||"—");article.appendChild(why);
    if(item.appeal_text){const appeal=document.createElement("div");appeal.className="admin-appeal";const heading=document.createElement("b");heading.textContent="شرح المستخدم:";const content=document.createElement("p");content.textContent=item.appeal_text;appeal.append(heading,content);article.appendChild(appeal);}
    if(item.is_suspended){const approve=document.createElement("button");approve.type="button";approve.className="admin-approve";approve.textContent="الموافقة ورفع الحظر";approve.addEventListener("click",async()=>{if(!await waselConfirm("هل توافق على رفع التعليق عن "+(item.display_name||"هذا الحساب")+"؟"))return;approve.disabled=true;try{await window.seifModerationAction("approve",item.user_id);await loadAdminCases();}catch(err){showWaselToast(err.message);approve.disabled=false;}});article.appendChild(approve);}
    root.appendChild(article);
   });
  }catch(error){root.textContent=error.message||"تعذر تحميل لوحة الإدارة.";}
 }
}
async function setupSeifOwnerTools(){
 try{
  const client=await loadSeifOwnerClient();
  const {data:userData,error:userError}=await client.auth.getUser();
  if(userError)throw userError;
  const ownerUser=userData?.user;
  if(!ownerUser||ownerUser.id!==WASel_OWNER_AUTH_ID){window.seifIsOwner=false;return;}
  const {data:role,error:roleError}=await client.from("seif_admin_roles").select("role,gold_device_id").eq("user_id",ownerUser.id).maybeSingle();
  if(roleError)throw roleError;
  if(role?.role!=="owner"){window.seifIsOwner=false;return;}
  window.seifIsOwner=true;
  createOwnerPanel(role.gold_device_id);
  await loadPeople();
  renderPeople();
  try{await window.seifModerationAction("verify",myId,{display_name:currentName()||"Seif"});}catch(verifyError){console.warn("Owner profile verification could not be synced",verifyError);}
 }catch(error){
  console.error("Owner authorization check failed",error);
  status("تعذر التحقق من صلاحيات المالك: "+(error.message||"أعد تسجيل الدخول بحساب المالك."),true);
 }
}

// SEIF MESSAGES: device preview, export/import, pinned messages and search navigation.
const BACKUP_ARCHIVE_KEY="seif-messages-imported-archive-v1";
const BACKUP_SETTING_KEYS=[PROFILE_KEY,PHOTO_KEY,SOUND_KEY,NOTIFY_KEY,BIO_KEY,FAVORITES_KEY,THEME_KEY,BG_KEY,MUTE_KEY,MODE_KEY,SELECTED_KEY];
function installEnhancementToolbar(){
 const settings=document.querySelector('.social-page[data-social-page="settings"] .social-settings-card');
 if(settings&&!document.getElementById("devicePreviewToggle")){
  const section=document.createElement("section");section.className="enhancement-settings-card";
  const heading=document.createElement("h3");heading.textContent="أدوات المحادثات والنسخ الاحتياطي";
  const note=document.createElement("p");note.textContent="معاينة واجهة الهاتف، وتصدير أو استيراد نسخة من بياناتك، وفتح الأرشيف المحلي.";
  const wrap=document.createElement("div");wrap.className="enhancement-tools";wrap.innerHTML='<button type="button" id="devicePreviewToggle" title="معاينة الهاتف">معاينة الهاتف</button><button type="button" id="exportChatBackup">تصدير نسخة</button><button type="button" id="importChatBackup">استيراد نسخة</button><button type="button" id="openBackupArchive" disabled>الأرشيف</button><input id="chatBackupFile" type="file" accept="application/json,.json" hidden>';
  section.append(heading,note,wrap);settings.append(section);
  $("devicePreviewToggle").addEventListener("click",async()=>{const on=!document.body.classList.contains("device-preview");document.body.classList.toggle("device-preview",on);$("devicePreviewToggle").textContent=on?"إغلاق معاينة الهاتف":"معاينة الهاتف";let bar=document.getElementById("devicePreviewStatus");if(on){if(!bar){bar=document.createElement("div");bar.id="devicePreviewStatus";bar.className="device-preview-status";document.querySelector(".topbar").after(bar);}const clock=()=>{const t=new Date();$("devicePreviewClock").textContent=t.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"});};bar.innerHTML='<span id="devicePreviewClock"></span><span>● ● ●</span><span id="devicePreviewBattery">▰</span>';clock();if(navigator.getBattery){navigator.getBattery().then(b=>{$("devicePreviewBattery").textContent=(b.charging?"⚡ ":"")+Math.round(b.level*100)+"%";}).catch(()=>{});} }else bar?.remove();});
  $("exportChatBackup").addEventListener("click",exportChatBackup);
  $("importChatBackup").addEventListener("click",async()=>$("chatBackupFile").click());
  $("openBackupArchive").disabled=!localStorage.getItem(BACKUP_ARCHIVE_KEY);$("openBackupArchive").addEventListener("click",showImportedArchive);
  $("chatBackupFile").addEventListener("change",async e=>{const file=e.target.files?.[0];if(file)await importChatBackup(file);e.target.value="";});
 }
 const menu=$("chatMenu"),search=$("messageSearchInput");if(menu&&search&&!$("messageSearchCount")){
  const nav=document.createElement("div");nav.className="message-search-nav";nav.innerHTML='<button type="button" id="messageSearchPrev" aria-label="النتيجة السابقة">السابق</button><span id="messageSearchCount">0 / 0</span><button type="button" id="messageSearchNext" aria-label="النتيجة التالية">التالي</button>';
  search.insertAdjacentElement("afterend",nav);$("messageSearchPrev").addEventListener("click",async()=>moveSearchResult(-1));$("messageSearchNext").addEventListener("click",async()=>moveSearchResult(1));
 }
}
async function exportChatBackup(){
 try{const all=await api("wasel_chat_messages?select=id,sender_id,sender_name,recipient_id,body,image_data,audio_data,created_at,reply_to,reactions,read_at,delivered_at,pinned_at,deleted_at,room_id&room_id=eq."+ROOM+"&or=(sender_id.eq."+encodeURIComponent(myId)+",recipient_id.eq."+encodeURIComponent(myId)+")&order=created_at.asc&limit=2000");
 const data={format:"seif-messages-backup",version:1,exported_at:new Date().toISOString(),settings:Object.fromEntries(BACKUP_SETTING_KEYS.filter(k=>localStorage.getItem(k)!==null).map(k=>[k,localStorage.getItem(k)])),conversation:{peer_id:selectedId,peer_name:people.find(p=>p.user_id===selectedId)?.display_name||"",messages:all.map(({id,room_id,...m})=>m)}};
 const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});if(blob.size>20*1024*1024){status("حجم النسخة أكبر من 20MB. صدّر نسخة أصغر أو قلّل الوسائط أولاً.",true);return;}
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="seif-messages-backup-"+new Date().toISOString().slice(0,10)+".json";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);status("تم تصدير "+all.length+" رسالة من جميع محادثاتك وإعداداتك.");
 }catch(error){status("تعذر تصدير المحادثات: "+error.message,true);}
}
function showImportedArchive(){const raw=localStorage.getItem(BACKUP_ARCHIVE_KEY);if(!raw){status("لا يوجد أرشيف مستورد على هذا الجهاز.");return;}try{const archive=JSON.parse(raw);let overlay=document.getElementById("backupArchiveOverlay");if(!overlay){overlay=document.createElement("div");overlay.id="backupArchiveOverlay";overlay.className="modal-overlay";overlay.innerHTML='<section class="modal-card backup-archive-card"><button type="button" class="modal-close" id="closeBackupArchive" aria-label="إغلاق">×</button><span class="eyebrow">نسخة محلية</span><h2>أرشيف المحادثات المستورد</h2><p id="backupArchiveMeta"></p><div id="backupArchiveList"></div></section>';document.body.append(overlay);$("closeBackupArchive").addEventListener("click",async()=>overlay.hidden=true);overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.hidden=true;});}const root=$("backupArchiveList");root.replaceChildren();$("backupArchiveMeta").textContent=(archive.peer_name||"محادثات محفوظة")+" · "+archive.messages.length+" رسالة · قراءة فقط";for(const m of archive.messages){const row=document.createElement("article");row.className="backup-archive-message "+(m.sender_id===myId?"mine":"");const who=document.createElement("strong");who.textContent=m.sender_id===myId?"أنت":m.sender_name||"مشارك";const body=document.createElement("p");body.textContent=m.deleted_at?"تم حذف الرسالة":m.body|| (m.image_data?"[صورة محفوظة]":m.audio_data?"[رسالة صوتية محفوظة]":"[رسالة]");const time=document.createElement("small");time.textContent=m.created_at?new Date(m.created_at).toLocaleString("ar-TN"):"";row.append(who,body,time);root.append(row);}overlay.hidden=false;}catch(e){status("تعذر فتح الأرشيف المحلي: "+e.message,true);}}
async function importChatBackup(file){
 if(file.size>20*1024*1024){status("ملف النسخة أكبر من 20MB.",true);return;}
 try{const data=JSON.parse(await file.text());if(data.format!=="seif-messages-backup"||!data.settings||!Array.isArray(data.conversation?.messages))throw new Error("صيغة النسخة غير صحيحة.");
  if(!await waselConfirm("سيتم استيراد إعدادات التطبيق وحفظ الرسائل المستوردة كأرشيف محلي للقراءة فقط، دون انتحال هوية المرسل أو إرسال رسائل نيابة عنه. متابعة؟"))return;
  for(const key of BACKUP_SETTING_KEYS){if(Object.prototype.hasOwnProperty.call(data.settings,key))localStorage.setItem(key,String(data.settings[key]));}
  const archive={peer_id:String(data.conversation.peer_id||""),peer_name:String(data.conversation.peer_name||""),exported_at:data.exported_at||"",messages:data.conversation.messages};localStorage.setItem(BACKUP_ARCHIVE_KEY,JSON.stringify(archive));if($("openBackupArchive"))$("openBackupArchive").disabled=false;
  applyTheme(localStorage.getItem(THEME_KEY)||"blue");applyMode(localStorage.getItem(MODE_KEY)||"dark",false);status("استوردنا الإعدادات وحفظنا "+archive.messages.length+" رسالة في أرشيف محلي للقراءة فقط.");showWaselToast("تم الاستيراد. يمكنك فتح الأرشيف من الإعدادات. لم يتم تغيير الرسائل النشطة على الخادم.");
 }catch(error){status("تعذر استيراد النسخة: "+error.message,true);}
}

const timeCapsuleTicker=setInterval(updateTimeCapsuleCountdowns,1000);
