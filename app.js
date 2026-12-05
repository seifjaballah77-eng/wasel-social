// Seif Messages — lightweight public-room chat prototype.
// This app uses browser-stored IDs, not authenticated accounts. Do not use for sensitive conversations.
const $ = id => document.getElementById(id);
const SUPABASE_URL = "https://qlcrvffejuscbftjotmp.supabase.co";
const SUPABASE_KEY = "sb_publishable_nY14ZzU_YiOfBrySQlBuFA_G-jg2VOc";
const ROOM = "wasel-friends", DOTS_ACCOUNT_ID="35c867e6-c445-4ae0-823a-c2cb474e3e7e", SEIF_ARABIC_ID="0d8637da-ad98-4b30-96a4-b6e0cd547c1b", ROUA_ID="846863e1-2e1d-48e8-82da-3860cbe83df3", PROFILE_KEY = "wasel-personal-name-v1", ID_KEY = "wasel-chat-user-id-v1";
const PHOTO_KEY = "wasel-chat-photo-v1", SOUND_KEY = "wasel-chat-sound-v1", NOTIFY_KEY = "wasel-chat-notify-v1", BIO_KEY = "wasel-chat-bio-v1", FAVORITES_KEY = "wasel-chat-favorites-v1", THEME_KEY = "wasel-chat-theme-v1", PIN_KEY = "wasel-chat-pins-v1", BG_KEY = "wasel-chat-backgrounds-v1", MUTE_KEY = "wasel-chat-muted-v1", MODE_KEY = "wasel-chat-mode-v1", SELECTED_KEY = "wasel-chat-selected-v1", CHAT_LOCKS_KEY="seif-chat-locks-v1", AUTO_LOCK_KEY="seif-auto-lock-minutes-v1", MASTER_PIN_KEY="seif-app-lock-pin-v1", GHOST_KEY="seif-ghost-mode-v1", ACCOUNTS_KEY="seif-local-accounts-v1", PENDING_QUEUE_KEY="seif-pending-messages-v1";
const API = SUPABASE_URL + "/rest/v1/";
let myId = localStorage.getItem(ID_KEY) || crypto.randomUUID();
localStorage.setItem(ID_KEY,myId);
let lastMessagesByUser={},people=[],selectedId=localStorage.getItem(SELECTED_KEY)||null,messages=[],unreadCounts={},lastSignature="",polling=false,replyTo=null,typingTimer=null,lastIncomingId=0,notifiedIds=new Set(),messageSearchTerm="";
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
function status(text,error=false){const node=$("callStatus");node.textContent=text;node.className="statusline"+(error?" error":"");if(!error&&text){clearTimeout(status._clearTimer);status._clearTimer=setTimeout(()=>{if(node.textContent===text)node.textContent="";},3500);}}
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
function timeLabel(value){const time=new Date(value).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",hourCycle:"h23"});return "\u2066"+time+"\u2069";}
function lastSeenLabel(value){const date=new Date(value);if(!Number.isFinite(date.getTime()))return "وقت غير معروف";const seconds=Math.max(0,Math.floor((Date.now()-date.getTime())/1000));const plural=(n,one,two,few,many)=>n===1?one:n===2?two:n>=3&&n<=10?few:many;if(seconds<60)return "منذ لحظات";if(seconds<3600){const n=Math.floor(seconds/60);return "منذ "+n+" "+plural(n,"دقيقة","دقيقتين","دقائق","دقيقة");}if(seconds<86400){const n=Math.floor(seconds/3600);return "منذ "+n+" "+plural(n,"ساعة","ساعتين","ساعات","ساعة");}if(seconds<30*86400){const n=Math.floor(seconds/86400);return "منذ "+n+" "+plural(n,"يوم","يومين","أيام","يوماً");}return "بتاريخ "+date.toLocaleDateString("ar-TN",{day:"numeric",month:"long",year:"numeric"});}function messagePreviewText(message){if(!message)return "رسالة";if(message.deleted_at)return "تم حذف الرسالة";const body=String(message.body||"");if(body.startsWith(CALL_LOG_PREFIX)){const bits=body.split("|");const kind=bits[1]==="video"?"فيديو":"صوتية";const outcome=bits[2]==="completed"?"مكتملة":bits[2]==="missed"?"فائتة":bits[2]==="declined"?"مرفوضة":"غير مكتملة";return "مكالمة "+kind+" · "+outcome;}if(message.audio_data)return "رسالة صوتية";if(message.image_data)return body||"صورة";return body.trim()||"رسالة";}
function escapeText(v){return String(v??"");}
function setConnectionState(state){
 const node=$("connectionState");if(!node)return;
 const labels={connecting:"جارٍ الاتصال…",online:"متصل",offline:"غير متصل بالإنترنت",service:"تعذر الوصول إلى الخدمة",ready:"جاهز للاتصال"};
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
 try{const preferences=JSON.parse(localStorage.getItem("seif-messages-settings-v1")||"{}");if(preferences.callRingtone===false)return;}catch(e){}
 const preset=localStorage.getItem(RINGTONE_KEY)||"classic";
 if(preset==="custom"){
  try{const clip=await getRingtoneClip();if(!clip?.blob)throw new Error("لم يتم حفظ مقطع مخصص بعد.");ringtoneObjectUrl=URL.createObjectURL(clip.blob);const audio=new Audio();audio.src=ringtoneObjectUrl;incomingRingtoneAudio=audio;audio.preload="auto";if(audio.readyState<1)await new Promise(resolve=>audio.addEventListener("loadedmetadata",resolve,{once:true}));audio.currentTime=clip.start||0;const finish=()=>{if(incomingRingtoneAudio!==audio)return;audio.currentTime=clip.start||0;audio.play().catch(()=>{});};audio.addEventListener("timeupdate",()=>{if(audio.currentTime>=(clip.end||clip.duration))finish();});audio.addEventListener("ended",finish);await audio.play();return;}catch(e){console.warn("Custom ringtone unavailable",e);localStorage.setItem(RINGTONE_KEY,"classic");}
 }
 try{ringAudioContext=new (window.AudioContext||window.webkitAudioContext)();await ringAudioContext.resume();playPresetRingtone(preset);}catch(e){console.warn("Ringtone unavailable",e);}
}
function ensureIncomingCallModal(){
 let overlay=$("incomingCallModal");if(overlay)return overlay;
 const style=document.createElement("style");style.id="seifIncomingCallStyles";style.textContent='.seif-incoming-call{z-index:245;padding:0;background:radial-gradient(ellipse at 50% 42%,rgba(17,105,157,.45),transparent 45%),linear-gradient(160deg,#0d2436,#08588a)}.seif-incoming-card{width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:calc(45px + env(safe-area-inset-top)) 24px calc(42px + env(safe-area-inset-bottom));color:#fff;background:transparent;text-align:center}.seif-incoming-brand{font-size:12px;font-weight:800;letter-spacing:.16em;color:#d7e9f4}.seif-incoming-avatar{width:clamp(150px,28vw,220px);height:clamp(150px,28vw,220px);border-radius:50%;overflow:hidden;display:grid;place-items:center;background:linear-gradient(145deg,#7d8a5a,#304b4d);border:4px solid #ffffff35;box-shadow:0 0 0 16px #ffffff0c,0 24px 80px #0005;font-size:58px;font-weight:800}.seif-incoming-avatar img{width:100%;height:100%;object-fit:cover}.seif-incoming-title{font-size:15px;color:#c6dce8}.seif-incoming-name{margin:9px 0;font-size:clamp(24px,5vw,34px)}.seif-incoming-note{font-size:14px;color:#d6e6ef}.seif-incoming-actions{display:flex;align-items:center;justify-content:center;gap:clamp(45px,18vw,130px);width:100%}.seif-incoming-action{width:76px;height:76px;border:0;border-radius:50%;display:grid;place-items:center;color:#fff;font:inherit;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 12px 32px #0004}.seif-incoming-action.accept{background:#16a879}.seif-incoming-action.decline{background:#b83b4a}.seif-incoming-action span{display:block;margin-top:3px}.seif-incoming-action:hover{filter:brightness(1.1);transform:translateY(-2px)}';
 document.head.appendChild(style);
 overlay=document.createElement("div");overlay.id="incomingCallModal";overlay.className="modal-overlay incoming-call-overlay seif-incoming-call";overlay.hidden=true;
 const card=document.createElement("section");card.className="incoming-call-card seif-incoming-card";card.setAttribute("role","dialog");card.setAttribute("aria-modal","true");
 const brand=document.createElement("div");brand.className="seif-incoming-brand";brand.textContent="SEIF MESSAGES";
 const main=document.createElement("div");main.className="seif-incoming-main";
 const title=document.createElement("div");title.id="incomingCallTitle";title.className="seif-incoming-title";title.textContent="مكالمة واردة";
 const avatar=document.createElement("div");avatar.id="incomingCallAvatar";avatar.className="seif-incoming-avatar";avatar.textContent="S";
 const name=document.createElement("h2");name.id="incomingCallName";name.className="seif-incoming-name";name.textContent="جهة اتصال";
 const note=document.createElement("p");note.id="incomingCallNote";note.className="seif-incoming-note";note.textContent="يتصل بك الآن…";
 main.append(title,avatar,name,note);
 const actions=document.createElement("div");actions.className="seif-incoming-actions";
 const decline=document.createElement("button");decline.type="button";decline.className="seif-incoming-action decline";decline.textContent="رفض";decline.addEventListener("click",()=>answerIncomingCall(false));
 const accept=document.createElement("button");accept.type="button";accept.className="seif-incoming-action accept";accept.textContent="قبول";accept.addEventListener("click",()=>answerIncomingCall(true));
 actions.append(decline,accept);card.append(brand,main,actions);overlay.append(card);document.body.append(overlay);return overlay;
}
function showIncomingCall(m,kind){
 if(activeCallInfo||incomingCallOffer||handledCallOffers.has(String(m.id)))return;
 const offerBits=(m.body||"").split("|");incomingCallOffer={id:m.id,callerId:m.sender_id,callerName:m.sender_name||"صديقك",kind,roomName:offerBits[4]||null,createdAt:m.created_at};
 const overlay=ensureIncomingCallModal();$("incomingCallTitle").textContent=kind==="video"?"مكالمة فيديو واردة":"مكالمة صوتية واردة";$("incomingCallName").textContent=m.sender_name||"صديقك";$("incomingCallNote").textContent=(m.sender_name||"صديقك")+" يتصل بك…";const person=people.find(p=>p.user_id===m.sender_id),avatar=$("incomingCallAvatar");avatar.replaceChildren();if(person?.avatar_data&&/^data:image\/(png|jpeg|webp|gif);base64,/i.test(person.avatar_data)){const img=document.createElement("img");img.src=person.avatar_data;img.alt="";avatar.append(img);}else avatar.textContent=initials(m.sender_name);
 overlay.hidden=false;try{const preferences=JSON.parse(localStorage.getItem("seif-messages-settings-v1")||"{}");if(preferences.callVibration&&navigator.vibrate)navigator.vibrate([320,160,320]);if(preferences.notifyCalls!==false&&"Notification" in window&&Notification.permission==="granted"&&document.visibilityState!=="visible")new Notification("مكالمة واردة على SEIF MESSAGES",{body:(m.sender_name||"صديقك")+" يتصل بك"});}catch(e){}startRingtone();status("مكالمة واردة من "+(m.sender_name||"صديقك"));
}
async function answerIncomingCall(accept){
 const offer=incomingCallOffer;if(!offer)return;
 incomingCallOffer=null;handledCallOffers.add(String(offer.id));stopRingtone();const overlay=$("incomingCallModal");if(overlay)overlay.hidden=true;
 try{
  const result=accept?"accepted":"declined";
  await api("wasel_chat_messages?id=eq."+encodeURIComponent(offer.id)+"&recipient_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({body:[CALL_OFFER_PREFIX,offer.kind,result,String(Date.now())].join("|")})});
 }catch(e){console.warn("Could not update call request",e);}
 if(accept){await selectPerson(offer.callerId);await startCall(offer.kind,true,offer.roomName,offer.id);}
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
function installCallExperienceStyles(){
 if(document.getElementById("seifCallExperienceStyles"))return;
 const style=document.createElement("style");style.id="seifCallExperienceStyles";
 style.textContent='.seif-call-overlay{position:fixed;inset:0;z-index:250;display:grid;place-items:center;padding:0;background:#061725;overflow:hidden}.seif-call-overlay[hidden]{display:none}.seif-call-card{position:relative;width:100%;height:100%;min-height:100dvh;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:calc(22px + env(safe-area-inset-top)) 22px calc(26px + env(safe-area-inset-bottom));color:#fff;background:radial-gradient(ellipse at 50% 43%,rgba(21,112,164,.48),transparent 42%),linear-gradient(160deg,#0d2436 0%,#0a3e61 52%,#08588a 100%)}.seif-call-overlay[data-kind="video"] .seif-call-card{background:#061725}.seif-call-top{position:relative;z-index:5;width:min(100%,780px);display:flex;align-items:center;justify-content:space-between;gap:14px}.seif-call-brand{font-size:12px;letter-spacing:.14em;font-weight:800;color:#d6eaf5}.seif-call-top button,.seif-call-select{border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.1);color:#fff;border-radius:999px;padding:9px 13px;font:inherit;font-size:12px;cursor:pointer;backdrop-filter:blur(14px)}.seif-call-main{position:relative;z-index:2;display:flex;flex:1;min-height:0;width:100%;align-items:center;justify-content:center;flex-direction:column;gap:16px;text-align:center}.seif-call-avatar{width:clamp(142px,25vw,218px);height:clamp(142px,25vw,218px);border-radius:50%;display:grid;place-items:center;overflow:hidden;background:linear-gradient(145deg,#7d8a5a,#304b4d);border:4px solid rgba(255,255,255,.2);box-shadow:0 0 0 13px rgba(255,255,255,.045),0 22px 80px rgba(0,0,0,.28);font-size:58px;font-weight:700;animation:seifCallPulse 3.2s ease-in-out infinite}.seif-call-avatar img{width:100%;height:100%;object-fit:cover}.seif-call-name{font-size:clamp(22px,4vw,30px);font-weight:700;margin:6px 0 0}.seif-call-state{font-size:15px;color:rgba(255,255,255,.82);letter-spacing:.02em}.seif-call-duration{font-size:13px;color:rgba(255,255,255,.65);font-variant-numeric:tabular-nums;min-height:20px}.seif-call-quality{font-size:11px;color:#c7dbe8}.seif-call-controls{position:relative;z-index:5;width:min(100%,620px);display:flex;align-items:flex-end;justify-content:center;gap:clamp(12px,4vw,34px);padding-bottom:8px}.seif-call-control{width:68px;height:68px;border:1px solid rgba(255,255,255,.14);border-radius:50%;background:rgba(255,255,255,.14);color:#fff;display:grid;place-items:center;gap:3px;cursor:pointer;transition:transform .15s ease,background-color .2s ease,box-shadow .2s ease;backdrop-filter:blur(16px)}.seif-call-control:hover{transform:translateY(-3px);background:rgba(255,255,255,.23)}.seif-call-control:active{transform:scale(.94)}.seif-call-control svg{width:23px;height:23px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.seif-call-control small{font-size:10px;white-space:nowrap}.seif-call-control.is-active{background:rgba(255,255,255,.3);border-color:rgba(255,255,255,.35)}.seif-call-control.end{width:76px;height:76px;background:#eae6e1;color:#b83b4a;border:0;box-shadow:0 8px 28px rgba(0,0,0,.2)}.seif-call-control.end:hover{background:#d4cfc7}.seif-call-video-stage{position:absolute;inset:0;z-index:1;background:#061725;display:none}.seif-call-video-stage .jitsi-mount{position:absolute;inset:0;width:100%;height:100%}.seif-call-video-stage iframe{width:100%!important;height:100%!important;border:0!important}.seif-call-overlay[data-kind="video"] .seif-call-video-stage{display:block}.seif-call-overlay[data-kind="video"] .seif-call-avatar{display:none}.seif-call-overlay[data-kind="video"] .seif-call-main{justify-content:flex-end;padding-bottom:120px;pointer-events:none}.seif-call-overlay[data-kind="video"] .seif-call-name,.seif-call-overlay[data-kind="video"] .seif-call-state,.seif-call-overlay[data-kind="video"] .seif-call-duration{background:rgba(4,16,26,.58);padding:5px 12px;border-radius:999px;backdrop-filter:blur(12px)}.seif-call-audio-mount{position:absolute!important;width:2px!important;height:2px!important;left:-10px!important;bottom:-10px!important;opacity:.001!important;pointer-events:none!important;overflow:hidden!important}.seif-call-audio-output{position:absolute;z-index:6;top:72px;right:50%;transform:translateX(50%);max-width:180px}.seif-call-audio-output select{max-width:180px}.seif-call-overlay.is-minimized{inset:auto 16px 16px auto;width:min(340px,calc(100vw - 32px));height:92px;min-height:0;padding:0;background:transparent;place-items:stretch}.seif-call-overlay.is-minimized .seif-call-card{min-height:0;height:92px;border-radius:20px;padding:10px 14px;flex-direction:row;justify-content:space-between;box-shadow:0 18px 60px #0008;border:1px solid #ffffff24}.seif-call-overlay.is-minimized .seif-call-top,.seif-call-overlay.is-minimized .seif-call-video-stage,.seif-call-overlay.is-minimized .seif-call-avatar,.seif-call-overlay.is-minimized .seif-call-audio-output{display:none}.seif-call-overlay.is-minimized .seif-call-controls{display:flex;position:absolute;left:10px;bottom:10px;width:auto;padding:0}.seif-call-overlay.is-minimized .seif-call-controls .seif-call-control:not(.seif-call-mini-expand){display:none}.seif-call-overlay.is-minimized .seif-call-mini-expand{display:grid;place-items:center;width:58px;height:58px;border-radius:50%;background:rgba(255,255,255,.18);color:#fff}.seif-call-overlay.is-minimized .seif-call-main{flex:1;min-width:0;display:flex;align-items:flex-start;justify-content:center;gap:2px;text-align:right}.seif-call-overlay.is-minimized .seif-call-name{font-size:14px;margin:0}.seif-call-overlay.is-minimized .seif-call-state{font-size:11px}.seif-call-overlay.is-minimized .seif-call-duration{display:none}.seif-call-overlay.is-minimized .seif-call-mini-expand{display:block}.seif-call-mini-expand{display:none}.seif-call-overlay button:focus-visible,.seif-call-overlay select:focus-visible{outline:3px solid #fff;outline-offset:3px}@keyframes seifCallPulse{0%,100%{box-shadow:0 0 0 10px rgba(255,255,255,.035),0 22px 80px rgba(0,0,0,.28)}50%{box-shadow:0 0 0 20px rgba(255,255,255,.07),0 22px 80px rgba(0,0,0,.28)}}@media(max-width:620px){.seif-call-card{padding-inline:18px}.seif-call-control{width:60px;height:60px}.seif-call-control.end{width:68px;height:68px}.seif-call-controls{gap:13px}.seif-call-audio-output{top:62px}}@media(prefers-reduced-motion:reduce){.seif-call-avatar{animation:none}}';
 document.head.appendChild(style);
}
function ensureCallModal(){
 let overlay=$("callModal");if(overlay)return overlay;
 installCallExperienceStyles();
 overlay=document.createElement("div");overlay.id="callModal";overlay.className="modal-overlay call-overlay seif-call-overlay";overlay.hidden=true;
 overlay.innerHTML='<section class="seif-call-card" role="dialog" aria-modal="true" aria-labelledby="callPeerName"><div class="seif-call-video-stage" id="callVideoStage"><div id="jitsiMount" class="jitsi-mount"></div></div><header class="seif-call-top"><button type="button" class="call-mini-toggle" data-call-action="mini" aria-label="تصغير نافذة المكالمة">تصغير</button><span class="seif-call-brand">SEIF MESSAGES</span><span id="callNetworkState" class="seif-call-quality">اتصال مشفّر عبر الخدمة</span></header><main class="seif-call-main"><div class="seif-call-avatar" id="callAvatar" aria-hidden="true">S</div><h2 class="seif-call-name" id="callPeerName">جهة الاتصال</h2><div class="seif-call-state" id="callModalNote" aria-live="polite">Calling</div><div class="seif-call-duration" id="callDuration">جارٍ الاتصال…</div></main><div class="seif-call-audio-output"><select id="callAudioOutput" class="seif-call-select" aria-label="اختيار مخرج الصوت"><option value="">مخرج الصوت الافتراضي</option></select></div><footer class="seif-call-controls"><button type="button" class="seif-call-control" data-call-action="mute" aria-pressed="false"><svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/></svg><small>كتم</small></button><button type="button" class="seif-call-control" data-call-action="camera" aria-pressed="false"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/></svg><small>الكاميرا</small></button><button type="button" class="seif-call-control" data-call-action="share"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4m-3-12 3-3 3 3m-3-3v8"/></svg><small>مشاركة</small></button><button type="button" class="seif-call-control end" data-call-action="end" aria-label="إنهاء المكالمة"><svg viewBox="0 0 24 24" style="transform:rotate(135deg)"><path d="M4 14c4-4 12-4 16 0l-2 4a1 1 0 0 1-1.2.5l-3-1a1 1 0 0 1-.7-.9V15a12 12 0 0 0-4.2 0v2.6a1 1 0 0 1-.7.9l-3 1A1 1 0 0 1 4 19z"/></svg><small>إنهاء</small></button><button type="button" class="seif-call-control seif-call-mini-expand" data-call-action="expand">تكبير</button></footer></section>';
 overlay.addEventListener("click",e=>{if(e.target===overlay)toggleMiniCall(true);});
 overlay.querySelectorAll("[data-call-action]").forEach(button=>button.addEventListener("click",()=>{
  const action=button.dataset.callAction;
  if(action==="end")endCall();
  else if(action==="mini")toggleMiniCall(true);
  else if(action==="expand")toggleMiniCall(false);
  else if(action==="mute"&&activeCallApi){try{activeCallApi.executeCommand("toggleAudio");button.classList.toggle("is-active");button.setAttribute("aria-pressed",String(button.classList.contains("is-active")));button.querySelector("small").textContent=button.classList.contains("is-active")?"تشغيل الميكروفون":"كتم";}catch(e){status("تعذر تغيير حالة الميكروفون.",true);}}
  else if(action==="camera"&&activeCallApi){try{activeCallApi.executeCommand("toggleVideo");button.classList.toggle("is-active");button.setAttribute("aria-pressed",String(button.classList.contains("is-active")));}catch(e){status("تعذر تغيير حالة الكاميرا.",true);}}
  else if(action==="share"&&activeCallApi){try{activeCallApi.executeCommand("toggleShareScreen");}catch(e){status("مشاركة الشاشة غير متاحة في هذا الجهاز.",true);}}
 }));
 $("callAudioOutput").addEventListener("change",e=>{if(!activeCallApi||!e.target.value)return;try{activeCallApi.executeCommand("setAudioOutputDevice",e.target.value);}catch(error){status("لا يدعم مزود المكالمة تغيير مخرج الصوت في هذا المتصفح.",true);}});
 $("callAudioOutput").hidden=true;
 return overlay;
}
function toggleMiniCall(force){
 const overlay=$("callModal");if(!overlay||!activeCallInfo)return;
 const minimized=typeof force==="boolean"?force:!overlay.classList.contains("is-minimized");
 overlay.classList.toggle("is-minimized",minimized);
 const button=overlay.querySelector(".call-mini-toggle");
 if(button){button.textContent=minimized?"تكبير":"تصغير";button.setAttribute("aria-label",minimized?"تكبير نافذة المكالمة":"تصغير نافذة المكالمة");}
}
function loadJitsiScript(){
 if(window.JitsiMeetExternalAPI)return Promise.resolve();
 if(callScriptPromise)return callScriptPromise;
 callScriptPromise=new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="https://meet.jit.si/external_api.js";script.async=true;script.onload=()=>window.JitsiMeetExternalAPI?resolve():reject(new Error("تعذر تحميل مكتبة الاتصال."));script.onerror=()=>reject(new Error("تعذر الوصول إلى خدمة الاتصال. تحقق من الإنترنت."));document.head.appendChild(script);});
 return callScriptPromise;
}
async function testCallConnection(kind){
 if(!navigator.mediaDevices?.getUserMedia){status("هذا المتصفح لا يدعم اختبار الميكروفون والكاميرا عبر اتصال آمن HTTPS.",true);return false;}
 let stream=null;
 try{
  status("جارٍ اختبار الميكروفون"+(kind==="video"?" والكاميرا":"")+" والاتصال…");
  stream=await navigator.mediaDevices.getUserMedia({audio:true,video:kind==="video"});
  const audioOk=stream.getAudioTracks().some(t=>t.readyState==="live");
  const videoOk=kind!=="video"||stream.getVideoTracks().some(t=>t.readyState==="live");
  await loadJitsiScript();
  stream.getTracks().forEach(t=>t.stop());stream=null;
  const summary="نتيجة الاختبار:\nالميكروفون: "+(audioOk?"جاهز":"غير متاح")+"\n"+(kind==="video"?"الكاميرا: "+(videoOk?"جاهزة":"غير متاحة")+"\n":"")+"خدمة الاتصال: تم تحميلها بنجاح.\n\nهل تريد بدء المكالمة؟";
  if(!audioOk||!videoOk){alert(summary);return false;}
  return confirm(summary);
 }catch(error){
  if(stream)stream.getTracks().forEach(t=>t.stop());
  const message=error?.name==="NotAllowedError"?"لم تسمح للمتصفح باستخدام الميكروفون أو الكاميرا.":error?.name==="NotFoundError"?"لم يتم العثور على جهاز صوت أو كاميرا مناسب.":("فشل الاختبار: "+(error.message||"خطأ غير معروف"));
  status(message,true);alert(message+"\nتحقق من أذونات الموقع والأجهزة ثم أعد المحاولة.");return false;
 }
}
async function startCall(kind,isIncoming=false,sharedRoomName=null,incomingOfferId=null){
 if(selectedId&&!canContact(selectedId)){contactRestrictionNotice();return;}
 if(!selectedId||selectedId===myId){status("اختر صديقًا من قائمة الأشخاص أولًا.",true);return;}
 const person=people.find(p=>p.user_id===selectedId);if(!person){status("لم يتم العثور على جهة الاتصال. حدّث قائمة الأشخاص أولًا.",true);return;}
 if(activeCallApi||activeCallInfo){status("هناك مكالمة جارية بالفعل.",true);return;}
 if(!isIncoming&&!await testCallConnection(kind)){status("تم إلغاء المكالمة قبل الاتصال.",true);return;}
 const peerId=selectedId,roomName=sharedRoomName||("seifmessages-"+[myId,peerId].sort().join("-")+"-"+crypto.randomUUID());
 let offerMessageId=incomingOfferId||null;
 if(!isIncoming){
  try{
   const inserted=await api("wasel_chat_messages",{method:"POST",headers:{"Prefer":"return=representation"},body:JSON.stringify({room_id:ROOM,sender_id:myId,sender_name:currentName()||"مستخدم",recipient_id:peerId,body:[CALL_OFFER_PREFIX,kind,"ringing",String(Date.now()),roomName].join("|"),image_data:null})});
   offerMessageId=inserted?.[0]?.id||null;
  }catch(e){status("تعذر إرسال طلب المكالمة: "+e.message,true);return;}
 }
 const overlay=ensureCallModal();overlay.hidden=false;overlay.classList.remove("is-minimized");overlay.dataset.kind=kind;
 const mount=$("jitsiMount");mount.replaceChildren();mount.className=kind==="audio"?"jitsi-mount seif-call-audio-mount":"jitsi-mount";
 $("callPeerName").textContent=person.display_name||"صديقك";
 $("callModalNote").textContent=isIncoming?"جارٍ الانضمام إلى المكالمة…":"Calling";
 $("callDuration").textContent=isIncoming?"جارٍ الاتصال…":"جارٍ رنين هاتف الطرف الآخر…";
 $("callNetworkState").textContent="جارٍ إعداد الاتصال";
 const avatar=$("callAvatar");avatar.hidden=false;avatar.replaceChildren();
 if(person.avatar_data&&/^data:image\/(png|jpeg|webp|gif);base64,/i.test(person.avatar_data)){const img=document.createElement("img");img.src=person.avatar_data;img.alt="";avatar.appendChild(img);}else avatar.textContent=initials(person.display_name);
 overlay.querySelector('[data-call-action="mute"]').classList.remove("is-active");
 overlay.querySelector('[data-call-action="mute"]').setAttribute("aria-pressed","false");
 overlay.querySelector('[data-call-action="mute"] small').textContent="كتم";
 const cameraButton=overlay.querySelector('[data-call-action="camera"]');cameraButton.classList.toggle("is-active",kind==="audio");cameraButton.setAttribute("aria-pressed",String(kind==="audio"));cameraButton.querySelector("small").textContent=kind==="audio"?"تشغيل الكاميرا":"إيقاف الكاميرا";
 status(isIncoming?"جارٍ الانضمام إلى المكالمة…":"تم إرسال طلب المكالمة؛ جارٍ الاتصال…");
 activeCallInfo={peerId,peerName:person.display_name||"صديقك",kind,roomName,offerMessageId,startedAt:Date.now(),joinedAt:0,peerJoined:false,saved:false,muted:false,cameraMuted:kind==="audio"};
 clearInterval(callSignalTimer);callSignalTimer=null;
 if(offerMessageId){
  callSignalTimer=setInterval(async()=>{
   const info=activeCallInfo;if(!info||info.offerMessageId!==offerMessageId)return;
   try{
    const rows=await api("wasel_chat_messages?select=body&id=eq."+encodeURIComponent(offerMessageId));
    const bits=(rows[0]?.body||"").split("|");
    if(bits[2]==="ended"){status("أنهى الطرف الآخر المكالمة.");await endCall(true);return;}
    if(bits[2]==="declined"||bits[2]==="missed"){status(bits[2]==="declined"?"رفض الطرف الآخر المكالمة.":"لم يتم الرد على المكالمة.",true);await endCall(true);return;}
    if(!info.peerJoined&&Date.now()-info.startedAt>45000){
     status("انتهت مهلة انتظار رد الطرف الآخر.",true);
     try{await api("wasel_chat_messages?id=eq."+encodeURIComponent(offerMessageId)+"&recipient_id=eq."+encodeURIComponent(peerId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({body:[CALL_OFFER_PREFIX,info.kind,"missed",String(Date.now())].join("|")})});}catch(e){}
     await endCall();
    }
   }catch(e){console.warn("Call signaling check failed",e);}
  },2500);
 }
 try{
  await loadJitsiScript();if(overlay.hidden||!activeCallInfo)return;
  activeCallApi=new window.JitsiMeetExternalAPI("meet.jit.si",{roomName,width:"100%",height:"100%",parentNode:mount,lang:"ar",userInfo:{displayName:currentName()||"مستخدم"},configOverwrite:{startWithAudioMuted:false,startWithVideoMuted:kind==="audio",prejoinConfig:{enabled:false},disableDeepLinking:true,p2p:{enabled:true},audioQuality:{stereo:false,opusMaxAverageBitrate:24000,enableOpusDtx:true},disableInviteFunctions:true,hideConferenceSubject:true},interfaceConfigOverwrite:{TOOLBAR_BUTTONS:[],SHOW_JITSI_WATERMARK:false,SHOW_WATERMARK_FOR_GUESTS:false,MOBILE_APP_PROMO:false,DISABLE_JOIN_LEAVE_NOTIFICATIONS:true}});
  activeCallApi.addListener("videoConferenceJoined",async()=>{
   if(!activeCallInfo)return;activeCallInfo.joinedAt=Date.now();
   $("callModalNote").textContent="Listening..";$("callDuration").textContent="00:00";$("callNetworkState").textContent="متصل";
   if(kind==="video")$("callAvatar").hidden=true;
   clearInterval(callClockTimer);callClockTimer=setInterval(()=>{if(activeCallInfo?.joinedAt)$("callDuration").textContent=formatCallDuration(Math.floor((Date.now()-activeCallInfo.joinedAt)/1000));},1000);
   const select=$("callAudioOutput");if(select&&navigator.mediaDevices?.enumerateDevices){try{const devices=await navigator.mediaDevices.enumerateDevices(),outputs=devices.filter(d=>d.kind==="audiooutput");select.replaceChildren(new Option("مخرج الصوت الافتراضي",""));outputs.forEach((d,i)=>select.add(new Option(d.label||("مخرج صوت "+(i+1)),d.deviceId)));select.hidden=outputs.length<2;}catch(e){select.hidden=true;}}
   status("أنت داخل المكالمة.");
  });
  activeCallApi.addListener("participantJoined",()=>{if(activeCallInfo)activeCallInfo.peerJoined=true;$("callModalNote").textContent="Listening..";$("callNetworkState").textContent="انضم الطرف الآخر";status("انضم الطرف الآخر إلى المكالمة.");});
  activeCallApi.addListener("participantLeft",()=>{if(activeCallInfo){status("غادر الطرف الآخر المكالمة.");endCall(true);}});
  activeCallApi.addListener("connectionInterrupted",()=>{$("callModalNote").textContent="Reconnecting…";$("callNetworkState").textContent="إعادة الاتصال";});
  activeCallApi.addListener("connectionRestored",()=>{$("callModalNote").textContent="Listening..";$("callNetworkState").textContent="متصل";});
  activeCallApi.addListener("connectionQualityChanged",event=>{$("callNetworkState").textContent=event?.connectionQuality==="good"?"اتصال جيد":event?.connectionQuality==="poor"?"اتصال ضعيف":"متصل";});
  activeCallApi.addListener("audioMuteStatusChanged",event=>{const button=overlay.querySelector('[data-call-action="mute"]');if(!button)return;const muted=!!event?.muted;button.classList.toggle("is-active",muted);button.setAttribute("aria-pressed",String(muted));button.querySelector("small").textContent=muted?"تشغيل الميكروفون":"كتم";if(activeCallInfo)activeCallInfo.muted=muted;});
  activeCallApi.addListener("videoMuteStatusChanged",event=>{const button=overlay.querySelector('[data-call-action="camera"]');if(!button)return;const muted=!!event?.muted;button.classList.toggle("is-active",muted);button.setAttribute("aria-pressed",String(muted));button.querySelector("small").textContent=muted?"تشغيل الكاميرا":"إيقاف الكاميرا";if(activeCallInfo)activeCallInfo.cameraMuted=muted;});
  activeCallApi.addListener("readyToClose",()=>endCall());
  activeCallApi.addListener("errorOccurred",e=>{status("حدث خطأ في الاتصال: "+(e?.message||"تحقق من صلاحيات الكاميرا والميكروفون."),true);$("callModalNote").textContent="Connection error";});
 }catch(e){status("تعذر بدء المكالمة: "+e.message,true);await endCall();}
}
async function endCall(remoteEnded=false){
 const info=activeCallInfo;activeCallInfo=null;clearInterval(callClockTimer);callClockTimer=null;clearInterval(callSignalTimer);callSignalTimer=null;
 if(info?.offerMessageId&&!remoteEnded){try{await api("wasel_chat_messages?id=eq."+encodeURIComponent(info.offerMessageId)+"&room_id=eq."+encodeURIComponent(ROOM),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({body:[CALL_OFFER_PREFIX,info.kind,"ended",String(Date.now())].join("|")})});}catch(error){console.warn("Could not notify the other participant that the call ended",error);}}
 const apiInstance=activeCallApi;activeCallApi=null;
 if(apiInstance){try{apiInstance.executeCommand("hangup");}catch(e){}try{apiInstance.dispose();}catch(e){}}
 const overlay=$("callModal");if(overlay){overlay.hidden=true;overlay.classList.remove("is-minimized");}const mount=$("jitsiMount");if(mount)mount.replaceChildren();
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
 const apiInstance=activeCallApi;activeCallApi=null;
 if(apiInstance){
  try{apiInstance.executeCommand("hangup");}catch(e){}
  try{apiInstance.dispose();}catch(e){}
 }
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
  const close=document.createElement("button");close.type="button";close.className="call-close";close.textContent="إغلاق";close.addEventListener("click",()=>overlay.hidden=true);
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
   details.append(title,sub);item.append(icon,details);item.addEventListener("click",()=>{overlay.hidden=true;selectPerson(peer);});list.append(item);
  }
 }catch(e){list.textContent="تعذّر تحميل سجل المكالمات. تحقق من صلاحيات قراءة الرسائل في Supabase.";}
}

const UI_ICON_PATHS={"chevron":"<path d=\"m7 10 5 5 5-5\"/>","status":"<circle cx=\"12\" cy=\"12\" r=\"8\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>","edit":"<path d=\"m14 5 5 5M4 20l4-.8L19 8a2 2 0 0 0-3-3L5 16Z\"/>","more":"<circle cx=\"12\" cy=\"5\" r=\"1\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/><circle cx=\"12\" cy=\"19\" r=\"1\"/>","search":"<circle cx=\"10\" cy=\"10\" r=\"7\"/><path d=\"m15 15 5 5\"/>","phone":"<path d=\"M7 3H5a2 2 0 0 0-2 2 16 16 0 0 0 14 14 2 2 0 0 0 2-2v-2l-5-2-2 2a12 12 0 0 1-5-5l2-2Z\"/>","video":"<rect x=\"3\" y=\"6\" width=\"13\" height=\"12\" rx=\"2\"/><path d=\"m16 10 5-3v10l-5-3\"/>","mail":"<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"m4 7 8 6 8-6\"/>","paperclip":"<path d=\"m8 12 7-7a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l8-8\"/>","image":"<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2\"/><circle cx=\"8\" cy=\"9\" r=\"1.5\"/><path d=\"m21 15-5-5L5 20\"/>","camera":"<path d=\"M4 7h3l2-3h6l2 3h3v13H4Z\"/><circle cx=\"12\" cy=\"13\" r=\"4\"/>","file":"<path d=\"M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6\"/>","music":"<path d=\"M9 18V5l12-2v13\"/><circle cx=\"6\" cy=\"18\" r=\"3\"/><circle cx=\"18\" cy=\"16\" r=\"3\"/>","pin":"<path d=\"m16 3 5 5-4 1-4 4 2 5-2 2-4-6-5-1 4-4 1-4Z\"/>","contact":"<circle cx=\"12\" cy=\"7\" r=\"4\"/><path d=\"M4 21a8 8 0 0 1 16 0\"/>","poll":"<path d=\"M4 19h16M6 16V9m6 7V4m6 12v-5\"/>","chat":"<path d=\"M20 11.5a7.5 7.5 0 0 1-8 7.5 8.6 8.6 0 0 1-3.7-.8L4 20l1.3-3.5A7.2 7.2 0 0 1 4 12c0-4.4 3.6-8 8-8s8 3.1 8 7.5Z\"/>","people":"<circle cx=\"9\" cy=\"8\" r=\"3.5\"/><path d=\"M2 20a7 7 0 0 1 14 0M16 5a3.5 3.5 0 0 1 0 7M18 14a5 5 0 0 1 4 5\"/>","settings":"<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19 15 21 16l-2 3-2-1-2 1v2h-4v-2l-2-1-2 1-2-3 2-1v-2l-2-1 2-3 2 1 2-1V7h4v2l2 1 2-1 2 3-2 1Z\"/>","send":"<path d=\"m22 2-7 20-4-9-9-4Z\"/><path d=\"M22 2 11 13\"/>","mic":"<rect x=\"9\" y=\"3\" width=\"6\" height=\"12\" rx=\"3\"/><path d=\"M5 11a7 7 0 0 0 14 0M12 18v3m-4 0h8\"/>","bell":"<path d=\"M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4\"/>","bellOff":"<path d=\"M18 8a6 6 0 0 0-11-3M6 8c0 7-3 7-3 9h14M10 21h4M3 3l18 18\"/>","star":"<path d=\"m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z\"/>","close":"<path d=\"m6 6 12 12M18 6 6 18\"/>","smile":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01\"/>","reply":"<path d=\"M9 14 4 9l5-5\"/><path d=\"M4 9h9a7 7 0 0 1 7 7v2\"/>","sun":"<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42\"/>"};
function uiIcon(name,cls="ui-icon"){const path=UI_ICON_PATHS[name];if(!path)return "";return '<svg class="'+cls+'" aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';}
function parseEmoji(root){if(root&&window.twemoji)window.twemoji.parse(root,{base:"https://cdn.jsdelivr.net/npm/twemoji@14.0.2/assets/",folder:"svg",ext:".svg"});}
function setupExtras(){
 const attach=$("attachmentToggle"),menu=$("attachmentMenu"),form=$("messageForm"),field=$("messageText");
 if(attach&&form&&field&&attach.parentElement!==form)form.insertBefore(attach,field);
 if(attach&&!attach.dataset.ready){attach.dataset.ready="1";attach.addEventListener("click",()=>{menu.hidden=!menu.hidden;attach.setAttribute("aria-expanded",String(!menu.hidden));attach.classList.toggle("is-active",!menu.hidden);});}
 [$("chatDocument"),$("chatAudio")].forEach(input=>input?.addEventListener("change",()=>{if(input.files?.[0])status("إرسال الملفات غير مفعّل بعد؛ نحتاج ربط Supabase Storage.",true);input.value="";}));
 $("cameraImage")?.addEventListener("change",e=>{if(e.target.files?.[0])sendImage(e.target.files[0]);e.target.value="";});
 menu?.querySelectorAll("[data-attachment]").forEach(b=>b.addEventListener("click",()=>{menu.hidden=true;if(b.dataset.attachment==="location")status("مشاركة الموقع غير مفعّلة بعد.");else if(b.dataset.attachment==="contact")status("مشاركة جهات الاتصال غير مفعّلة بعد.");else status("إنشاء استطلاع رأي يحتاج جداول خاصة في قاعدة البيانات.");}));
 document.querySelectorAll(".head-icon").forEach(b=>{if(b.dataset.ready)return;b.dataset.ready="1";b.addEventListener("click",()=>{if(b.id==="chatMenuButton"){const m=$("chatMenu");m.hidden=!m.hidden;b.setAttribute("aria-expanded",String(!m.hidden));return;}startCall(b.id==="videoCall"?"video":"audio");});});
 const callsButton=$("callsHistoryButton");if(callsButton&&!callsButton.dataset.ready){callsButton.dataset.ready="1";callsButton.addEventListener("click",openCallsHistory);}
 $("chatMenu")?.querySelectorAll("[data-menu-action]").forEach(b=>{if(b.dataset.ready)return;b.dataset.ready="1";b.addEventListener("click",()=>handleChatMenu(b.dataset.menuAction));});
 const tools=document.querySelector(".composer-tools");
 if(!$("emojiPicker")){
  const b=document.createElement("button");b.type="button";b.id="emojiPicker";b.className="attach-button emoji-trigger";b.innerHTML=uiIcon("smile");b.title="كل الإيموجيات";b.setAttribute("aria-label","فتح لوحة الإيموجي");
  b.addEventListener("click",()=>{let panel=$("emojiPanel");if(panel){panel.remove();b.classList.remove("is-active");return;}b.classList.add("is-active");panel=document.createElement("section");panel.id="emojiPanel";panel.className="emoji-panel emoji-picker-full";panel.setAttribute("aria-label","لوحة الإيموجي");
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
   const addEmoji=(emoji)=>{const x=document.createElement("button");x.type="button";x.className="emoji-choice";x.dataset.emoji=emoji;x.textContent=emoji;x.title=emoji;x.setAttribute("aria-label",emoji);x.addEventListener("click",()=>{const field=$("messageText");const start=field.selectionStart??field.value.length,end=field.selectionEnd??field.value.length;field.value=field.value.slice(0,start)+emoji+field.value.slice(end);field.setSelectionRange(start+emoji.length,start+emoji.length);field.dispatchEvent(new Event("input",{bubbles:true}));field.focus();});grid.appendChild(x);};
   const draw=(filter="",category=0)=>{grid.replaceChildren();const term=filter.trim().toLocaleLowerCase();const all=categories.flatMap(c=>c[1].split(" ").map(e=>e.trim()).filter(Boolean)).filter((e,i,a)=>a.indexOf(e)===i);const keywords=[{words:["ثلج","ثلجي","snow","برد","ice"],emojis:["❄️","☃️","⛄","🌨️","🥶"]},{words:["حيوان","حيوانات","حيوانات أليفة","animal","animals"],category:2},{words:["قلب","قلوب","حب","heart","hearts","love"],category:1},{words:["وجه","وجوه","ضحك","بكاء","وجه سعيد","face","faces","smile"],category:0},{words:["طقس","طبيعة","مطر","شمس","weather","nature","rain"],category:3},{words:["طعام","أكل","فاكهة","food","fruit"],category:4},{words:["رياضة","لعبة","ألعاب","sport","game"],category:5},{words:["سيارة","سفر","طائرة","travel","car"],category:6},{words:["رمز","رموز","علم","أعلام","symbol","flag"],category:7}];let list;if(term){const exact=keywords.find(k=>k.words.includes(term));if(exact)list=exact.emojis||categories[exact.category][1].split(" ").filter(Boolean);else list=all.filter(e=>e.includes(term));}else list=categories[category][1].split(" ").filter(Boolean);list.forEach(addEmoji);if(!list.length){const empty=document.createElement("p");empty.className="emoji-empty";empty.textContent="جرّب البحث عن: ثلج، حيوانات، قلوب، وجوه، طقس.";grid.appendChild(empty);}if(window.twemoji)window.twemoji.parse(grid,{base:"https://cdn.jsdelivr.net/npm/twemoji@14.0.2/assets/",folder:"svg",ext:".svg"});};
   categories.forEach((c,i)=>{const t=document.createElement("button");t.type="button";t.className="emoji-tab";t.textContent=c[0];t.addEventListener("click",()=>{tabs.querySelectorAll("button").forEach(n=>n.classList.toggle("active",n===t));search.value="";draw("",i);});tabs.appendChild(t);if(i===0)t.classList.add("active");});
   search.addEventListener("input",()=>{tabs.querySelectorAll("button").forEach(n=>n.classList.remove("active"));draw(search.value);});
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
 if(!currentName())return;
 if(localStorage.getItem(GHOST_KEY)==="on")return;const presence={user_id:myId,display_name:currentName(),room_id:ROOM,last_seen:new Date().toISOString()};if(currentPhoto())presence.avatar_data=currentPhoto();
 await api("wasel_chat_people?on_conflict=user_id",{method:"POST",headers:{"Prefer":"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(presence)});
}
async function loadPeople(){
 people=await api("wasel_chat_people?select=user_id,display_name,last_seen,room_id,avatar_data,is_typing,typing_to,is_verified,badge_type,is_hidden&room_id=eq."+ROOM+"&order=last_seen.desc&limit=300");if(!window.seifIsOwner){const hiddenForMe=new Set(window.seifHiddenFromViewer||[]);people=people.filter(p=>(!p.is_hidden||p.user_id===myId)&&(!hiddenForMe.has(p.user_id)||p.user_id===myId));}if(selectedId&&selectedId!==myId&&!window.seifIsOwner&&!people.some(p=>p.user_id===selectedId)){selectedId=null;localStorage.removeItem(SELECTED_KEY);messages=[];lastSignature="";renderMessages();}if(myId===DOTS_ACCOUNT_ID||myId===ROUA_ID)people=people.filter(p=>!((myId===DOTS_ACCOUNT_ID&&p.user_id===ROUA_ID)||(myId===ROUA_ID&&p.user_id===DOTS_ACCOUNT_ID)));
 try{const recent=await api("wasel_chat_messages?select=id,sender_id,recipient_id,body,image_data,created_at,read_at,delivered_at,deleted_at,room_id&room_id=eq."+ROOM+"&order=created_at.desc&limit=1000");lastMessagesByUser={};for(const m of recent){const other=m.sender_id===myId?m.recipient_id:m.sender_id;if(!other||other===myId||lastMessagesByUser[other])continue;lastMessagesByUser[other]=m;}}catch(e){console.warn("Last-message previews unavailable",e);lastMessagesByUser={};}
 // Render the people list before loading optional unread counters. A message-query
 // failure must never make the entire people directory disappear.
 unreadCounts={};
 renderPeople();updateChatSubtitle();
 try{
  const unread=await api("wasel_chat_messages?select=id,sender_id&recipient_id=eq."+encodeURIComponent(myId)+"&read_at=is.null&deleted_at=is.null&room_id=eq."+ROOM+"&limit=1000");
  unreadCounts={};for(const m of unread)unreadCounts[m.sender_id]=(unreadCounts[m.sender_id]||0)+1;
  renderPeople();
 }catch(error){console.warn("Unread counters unavailable; keeping people list visible",error);}
}
function renderPeople(){
 const root=$("people");root.replaceChildren();const query=$("peopleSearch").value.trim().toLocaleLowerCase(),now=Date.now(),favorites=JSON.parse(localStorage.getItem(FAVORITES_KEY)||"[]"),onlyFavorites=$("favoritesToggle")?.getAttribute("aria-pressed")==="true";
 const matches=people.filter(p=>(p.display_name||"").toLocaleLowerCase().includes(query)&&(!onlyFavorites||favorites.includes(p.user_id)));$("peopleCount").textContent=String(matches.length);
 if(!matches.length){const e=document.createElement("div");e.className="empty";e.textContent=query?"لا يوجد شخص بهذا الاسم. تأكد أن صديقك فتح الموقع وكتب اسمه.":"لا يوجد أشخاص بعد. افتح الموقع واكتب اسمك.";root.appendChild(e);}
 for(const p of matches){
  const isSeif=p.user_id===SEIF_ARABIC_ID;const online=now-new Date(p.last_seen).getTime()<90000,b=document.createElement("button");b.type="button";b.className="person"+(p.user_id===selectedId?" active":"")+(isSeif?" seif-owner-person":"");
  const av=document.createElement("span");av.className="avatar";if(p.avatar_data){const img=document.createElement("img");img.src=p.avatar_data;img.alt="";av.appendChild(img);}else av.textContent=initials(p.display_name);
  const meta=document.createElement("span");meta.className="personmeta";
  const top=document.createElement("span");top.className="person-topline";const strong=document.createElement("strong");strong.textContent=isSeif?"سيف":(p.display_name||"مستخدم")+(p.user_id===myId?" (أنت)":"");if(isSeif){strong.classList.add("seif-owner-name");}top.appendChild(strong);if(isSeif)addSeifCrown(top);if(p.is_verified){const verified=document.createElement("span");verified.className="seif-verified-badge "+(p.badge_type==="gold"?"is-gold":"is-blue");verified.textContent=p.badge_type==="gold"?"✦":"✓";verified.title=p.badge_type==="gold"?"توثيق ذهبي رسمي من إدارة Seif Messages":"توثيق أزرق من إدارة Seif Messages";verified.setAttribute("aria-label",verified.title);top.appendChild(verified);}
  const last=lastMessagesByUser[p.user_id];if(last){const tm=document.createElement("small");tm.className="person-time";tm.textContent=timeLabel(last.created_at);top.appendChild(tm);}
  const preview=document.createElement("span");preview.className="person-preview";const previewText=document.createElement("span");previewText.className="person-preview-text";
  if(last){previewText.textContent=messagePreviewText(last);if(last.sender_id===myId){const ticks=document.createElement("span");ticks.className="person-ticks";ticks.textContent=last.read_at?"✓✓":last.delivered_at?"✓✓":"✓";ticks.title=last.read_at?"تمت القراءة":last.delivered_at?"تم التسليم":"تم الإرسال";preview.appendChild(ticks);}}
  else previewText.textContent=p.user_id===myId?"ملاحظاتي":"ابدأ محادثة جديدة";
  preview.appendChild(previewText);meta.append(top,preview);
  const small=document.createElement("small");small.className="personstatus";const dot=document.createElement("i");dot.className="dot "+(online?"online":"offline");dot.setAttribute("aria-label",online?"متصل":"غير متصل");dot.title=online?"متصل الآن":"غير متصل";const label=document.createElement("span");label.className=online?"online":"offline";label.textContent=p.user_id!==myId&&p.is_typing&&p.typing_to===myId?"يكتب الآن…":online?"متصل الآن":"غير متصل · آخر ظهور: "+lastSeenLabel(p.last_seen);small.append(dot,label);meta.append(small);b.append(av,meta);
  if(unreadCounts[p.user_id]&&!(p.user_id===selectedId&&document.visibilityState==="visible")){const badge=document.createElement("span");badge.className="unread-badge";badge.textContent=unreadCounts[p.user_id]>99?"99+":String(unreadCounts[p.user_id]);badge.setAttribute("aria-label",unreadCounts[p.user_id]+" رسائل غير مقروءة");b.appendChild(badge);}
  b.addEventListener("click",()=>selectPerson(p.user_id));const star=document.createElement("button");star.type="button";star.className="favorite-star"+(favorites.includes(p.user_id)?" is-favorite":"");star.innerHTML=uiIcon("star");star.title=favorites.includes(p.user_id)?"إزالة من المفضّلين":"إضافة إلى المفضّلين";star.setAttribute("aria-label",star.title);star.addEventListener("click",e=>{e.stopPropagation();const list=JSON.parse(localStorage.getItem(FAVORITES_KEY)||"[]");const next=list.includes(p.user_id)?list.filter(x=>x!==p.user_id):[...list,p.user_id];localStorage.setItem(FAVORITES_KEY,JSON.stringify(next));renderPeople();});b.appendChild(star);root.appendChild(b);
 }
}
function updateChatSubtitle(){
 const subtitle=$("chatSubtitle");if(!subtitle)return;
 const p=people.find(x=>x.user_id===selectedId);
 if(!selectedId||!p){subtitle.textContent="رسائل وصور محفوظة على هذا الجهاز";subtitle.classList.remove("typing-now");return;}
 const typing=selectedId!==myId&&Boolean(p.is_typing)&&p.typing_to===myId;
 if(typing){subtitle.replaceChildren(document.createTextNode("يكتب الآن"));const dots=document.createElement("span");dots.className="typing-dots";for(let i=0;i<3;i++){const dot=document.createElement("i");dots.appendChild(dot);}subtitle.append(" ",dots);}
 else subtitle.textContent=Date.now()-new Date(p.last_seen).getTime()<90000?"متصل الآن":"آخر ظهور: "+lastSeenLabel(p.last_seen);
 subtitle.classList.toggle("typing-now",typing);
}
async function selectPerson(id){
 if(!canContact(id)){contactRestrictionNotice();return;}
 if(id!==myId&&!await unlockChatIfNeeded(id))return;selectedId=id;if(document.visibilityState==="visible"&&id!==myId){unreadCounts[id]=0;}localStorage.setItem(SELECTED_KEY,id);if(window.matchMedia("(max-width: 620px)").matches&&!document.body.classList.contains("mobile-chat-open")){history.pushState({seifChatView:true},"",location.href);mobileChatHistoryActive=true;}document.body.classList.add("mobile-chat-open");const chatPanel=document.querySelector(".chat");if(chatPanel){chatPanel.classList.remove("is-entering");requestAnimationFrame(()=>{chatPanel.classList.add("is-entering");chatPanel.addEventListener("animationend",()=>chatPanel.classList.remove("is-entering"),{once:true});});}document.querySelectorAll(".navitem").forEach(n=>n.classList.toggle("active",n.dataset.view==="people"));
 const p=people.find(x=>x.user_id===id);$("chatTitle").textContent=p?(id===myId?"ملاحظاتي":p.display_name):"المحادثة";updateChatSubtitle();
 applyChatBackground();const muteMap=JSON.parse(localStorage.getItem(MUTE_KEY)||"{}");$("muteChat").textContent=muteMap[id]?uiIcon("bellOff")+" إلغاء كتم المحادثة":uiIcon("bell")+" كتم المحادثة";$("chatAvatar").replaceChildren();if(p?.avatar_data){const img=document.createElement("img");img.src=p.avatar_data;img.alt="";$("chatAvatar").appendChild(img);}else $("chatAvatar").textContent=initials(p?.display_name||"S");
 $("messageText").disabled=!p||id===myId;$("sendMessage").disabled=!p||id===myId;$("chatImage").disabled=!p||id===myId;$("cameraImage").disabled=!p||id===myId;$("chatDocument").disabled=!p||id===myId;$("chatAudio").disabled=!p||id===myId;
 status(id===myId?"هذه مساحتك الشخصية. اختر صديقك لإرسال رسالة.":"المحادثة مع "+(p?.display_name||"صديقك"));renderPeople();lastSignature="";await loadMessages();
}
function clearReply(){replyTo=null;$("replyPreview").hidden=true;$("replyPreviewText").textContent="";}
function setReply(m){replyTo=m.id;$("replyPreview").hidden=false;$("replyPreviewText").textContent="رد على: "+(m.body||"صورة");$("messageText").focus();}
async function loadMessages(forceBottom=false){
 if(!selectedId)return;if(!canContact(selectedId)){selectedId=null;localStorage.removeItem(SELECTED_KEY);messages=[];lastSignature="";renderMessages();return;}
 const rows=await api("wasel_chat_messages?select=id,room_id,sender_id,sender_name,recipient_id,body,image_data,audio_data,view_once,viewed_at,created_at,read_at,delivered_at,reply_to,reactions,deleted_at&room_id=eq."+ROOM+"&order=created_at.asc&limit=500");
 const oldIncoming=new Set(messages.filter(m=>m.sender_id===selectedId).map(m=>String(m.id)));
 messages=rows.filter(m=>!(m.body||"").startsWith(CALL_OFFER_PREFIX)&&((m.sender_id===myId&&m.recipient_id===selectedId)||(m.sender_id===selectedId&&m.recipient_id===myId)));
 const incoming=messages.filter(m=>m.sender_id===selectedId&&m.recipient_id===myId&&!m.deleted_at);
 for(const m of incoming){if(!oldIncoming.has(String(m.id))&&lastIncomingId!==0&&!notifiedIds.has(String(m.id))){notifyIncoming(m);notifiedIds.add(String(m.id));}lastIncomingId=Math.max(lastIncomingId,Number(m.id)||0);}
 if(document.visibilityState==="visible"&&localStorage.getItem(GHOST_KEY)!=="on"){
  const undelivered=incoming.filter(m=>!m.delivered_at);if(undelivered.length){const now=new Date().toISOString();try{await api("wasel_chat_messages?id=in.("+undelivered.map(m=>m.id).join(",")+")&recipient_id=eq."+encodeURIComponent(myId)+"&delivered_at=is.null",{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({delivered_at:now})});messages=messages.map(m=>undelivered.some(x=>x.id===m.id)?{...m,delivered_at:now}:m);}catch(e){console.warn("Delivery status unavailable",e);}}
  const unread=incoming.filter(m=>!m.read_at);if(unread.length){const now=new Date().toISOString();try{await api("wasel_chat_messages?id=in.("+unread.map(m=>m.id).join(",")+")&recipient_id=eq."+encodeURIComponent(myId)+"&read_at=is.null",{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({read_at:now})});messages=messages.map(m=>unread.some(x=>x.id===m.id)?{...m,read_at:now}:m);if(selectedId&&document.visibilityState==="visible"){unreadCounts[selectedId]=0;renderPeople();}}catch(e){console.warn("Read receipts unavailable",e);}}
 }
 const sig=messages.map(m=>[m.id,m.read_at,m.delivered_at,m.deleted_at,JSON.stringify(m.reactions||{})].join(":")).join("|");if(sig!==lastSignature){lastSignature=sig;renderMessages(forceBottom);}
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
 play.addEventListener("click",()=>{if(audio.paused)audio.play().catch(()=>{});else audio.pause();});
 wave.addEventListener("click",e=>{if(!Number.isFinite(audio.duration)||!audio.duration)return;const r=wave.getBoundingClientRect();audio.currentTime=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*audio.duration;paint();});
 audio.addEventListener("timeupdate",paint);audio.addEventListener("play",paint);audio.addEventListener("pause",paint);audio.addEventListener("ended",()=>{audio.currentTime=0;paint();});audio.addEventListener("loadedmetadata",()=>{time.textContent=fmt(audio.duration);});
 speed.addEventListener("click",()=>{const rates=[1,1.25,1.5,2];const i=rates.indexOf(audio.playbackRate);audio.playbackRate=rates[(i+1)%rates.length];speed.textContent=String(audio.playbackRate).replace(/\.0$/,"")+"×";});
 wrap.append(play,wave,time,speed,audio);return wrap;
}
function renderMessages(forceBottom=false){
 const log=$("chatLog");
 const wasNearBottom=log.scrollHeight-log.scrollTop-log.clientHeight<72;
 const previousScrollTop=log.scrollTop;
 log.replaceChildren();
 if(!selectedId){const w=document.createElement("div");w.className="welcome";w.innerHTML='<div class="welcomeicon">'+uiIcon("mail")+'</div><h3>ابدأ محادثتك</h3><p>ابحث عن صديقك واختره من القائمة. يجب أن يفتح هو أيضًا الموقع ويكتب اسمه.</p>';log.appendChild(w);return;}
 if(!messages.length&&!pendingForSelected().length){const w=document.createElement("div");w.className="welcome";w.innerHTML='<div class="welcomeicon">'+uiIcon("mail")+'</div><h3>لا توجد رسائل بعد</h3><p>ابدأ المحادثة برسالة ترسلها لصديقك.</p>';log.appendChild(w);}
 const visibleMessages=messageSearchTerm?messages.filter(m=>(m.body||"").toLocaleLowerCase().includes(messageSearchTerm)):messages;
 if(messages.length&&!visibleMessages.length){const no=document.createElement("div");no.className="empty";no.textContent="لا توجد رسائل تطابق البحث.";log.appendChild(no);return;}
 const byId=new Map(messages.map(m=>[String(m.id),m]));
 let previousDay="";for(let messageIndex=0;messageIndex<visibleMessages.length;messageIndex++){const m=visibleMessages[messageIndex];
  const dayKey=new Date(m.created_at).toLocaleDateString("en-CA");if(dayKey!==previousDay){const divider=document.createElement("div");divider.className="day-divider";const today=new Date().toLocaleDateString("en-CA"),yesterday=new Date(Date.now()-86400000).toLocaleDateString("en-CA");divider.textContent=dayKey===today?"اليوم":dayKey===yesterday?"الأمس":new Date(m.created_at).toLocaleDateString("ar-TN",{year:"numeric",month:"long",day:"numeric"});log.appendChild(divider);previousDay=dayKey;}
  const prior=visibleMessages[messageIndex-1],next=visibleMessages[messageIndex+1],samePrior=!!prior&&prior.sender_id===m.sender_id&&new Date(prior.created_at).toLocaleDateString("en-CA")===dayKey,sameNext=!!next&&next.sender_id===m.sender_id&&new Date(next.created_at).toLocaleDateString("en-CA")===dayKey;
  const item=document.createElement("div");item.className="message-item "+(m.sender_id===myId?"mine":"theirs");const bubble=document.createElement("div");bubble.className="bubble "+(m.sender_id===myId?"mine ":"")+(m.deleted_at?"deleted ":"")+(samePrior?(sameNext?"group-middle":"group-last"):(sameNext?"group-first":"group-single"));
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
  else {if(m.audio_data){bubble.appendChild(createVoiceMessagePlayer(m.audio_data));}if(m.image_data){if(m.view_once&&m.viewed_at&&m.sender_id!==myId){const used=document.createElement("div");used.className="view-once-used";used.textContent="✓ تم فتح الصورة لمرة واحدة";bubble.appendChild(used);}else{const img=document.createElement("img");img.alt=m.view_once?"صورة للعرض مرة واحدة — اضغط للفتح":"صورة مرسلة — اضغط للتكبير";img.loading="lazy";img.src=m.image_data;img.style.maxWidth="100%";img.style.borderRadius="12px";img.tabIndex=0;img.role="button";img.addEventListener("click",()=>m.view_once&&m.sender_id!==myId?openViewOnceImage(m):openImageViewer(m.image_data));img.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();m.view_once&&m.sender_id!==myId?openViewOnceImage(m):openImageViewer(m.image_data);}});bubble.appendChild(img);}}if(m.body){const secretPrefix="!secret ";const secret=m.body.startsWith(secretPrefix);const body=document.createElement("div");body.className="formatted-message"+(secret?" secret-message":"");if(secret){body.tabIndex=0;body.setAttribute("role","button");body.setAttribute("aria-label","رسالة مخفية، اضغط لإظهارها");body.addEventListener("click",()=>{body.classList.toggle("is-revealed");body.setAttribute("aria-label",body.classList.contains("is-revealed")?"رسالة ظاهرة":"رسالة مخفية، اضغط لإظهارها");});body.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();body.click();}});}appendFormattedText(body,secret?m.body.slice(secretPrefix.length):m.body);parseEmoji(body);bubble.appendChild(body);}}
  if(!m.deleted_at&&!m.body?.trim()&&!m.image_data&&!m.audio_data){const unavailable=document.createElement("div");unavailable.className="formatted-message unavailable-message";unavailable.textContent="لا يوجد محتوى قابل للعرض لهذه الرسالة";bubble.appendChild(unavailable);}
  const reacts=document.createElement("div");reacts.className="reaction-row";const reactions=m.reactions&&typeof m.reactions==="object"?m.reactions:{};Object.entries(reactions).forEach(([emoji,ids])=>{const count=Array.isArray(ids)?ids.length:Number(ids)||0;if(count){const r=document.createElement("button");r.type="button";r.className="reaction-chip";r.textContent=emoji+" "+count;r.addEventListener("click",()=>toggleReaction(m,emoji));parseEmoji(r);reacts.appendChild(r);}});item.appendChild(bubble);item.appendChild(reacts);
  const actions=document.createElement("div");actions.className="message-actions";actions.hidden=false;const toggle=document.createElement("button");toggle.type="button";toggle.className="message-actions-toggle";toggle.innerHTML=uiIcon("chevron")+" خيارات";toggle.setAttribute("aria-expanded","false");toggle.addEventListener("click",()=>{actions.hidden=!actions.hidden;toggle.setAttribute("aria-expanded",String(!actions.hidden));});actions.appendChild(toggle);const pins=JSON.parse(localStorage.getItem(PIN_KEY)||"{}");const pinKey=String(selectedId||"") + ":" + String(m.id);const pin=document.createElement("button");pin.type="button";pin.innerHTML=uiIcon("pin")+" "+(pins[pinKey]?"مثبتة":"تثبيت");pin.addEventListener("click",()=>{const current=JSON.parse(localStorage.getItem(PIN_KEY)||"{}");if(current[pinKey])delete current[pinKey];else current[pinKey]=true;localStorage.setItem(PIN_KEY,JSON.stringify(current));renderMessages();});actions.appendChild(pin);const reply=document.createElement("button");reply.type="button";reply.innerHTML=uiIcon("reply")+" رد";reply.addEventListener("click",()=>{log.querySelectorAll(".bubble.is-highlighted").forEach(x=>x.classList.remove("is-highlighted"));bubble.classList.add("is-highlighted");setTimeout(()=>bubble.classList.remove("is-highlighted"),1800);setReply(m);});actions.appendChild(reply);const copy=document.createElement("button");copy.type="button";copy.textContent="نسخ";copy.addEventListener("click",()=>{if(navigator.clipboard?.writeText)navigator.clipboard.writeText(m.body||"").then(()=>status("تم نسخ الرسالة.")).catch(()=>status("تعذر نسخ الرسالة.",true));else status("النسخ غير مدعوم في هذا المتصفح.",true);});actions.appendChild(copy);
  for(const emoji of ["👍","❤️","😂","😮","😢","🙏"]){const react=document.createElement("button");react.type="button";react.textContent=emoji;react.setAttribute("aria-label","تفاعل "+emoji);parseEmoji(react);react.addEventListener("click",()=>toggleReaction(m,emoji));actions.appendChild(react);}const moreReact=document.createElement("button");moreReact.type="button";moreReact.innerHTML=uiIcon("star");moreReact.title="رمز آخر";moreReact.addEventListener("click",()=>{const choice=prompt("اكتب رمز الإيموجي الذي تريد التفاعل به:","✨");if(choice&&choice.trim())toggleReaction(m,choice.trim());});actions.appendChild(moreReact);
  let pressTimer=null,startX=0,startY=0;bubble.addEventListener("pointerdown",e=>{startX=e.clientX;startY=e.clientY;pressTimer=setTimeout(()=>{pressTimer=null;const choice=prompt("تفاعل مع الرسالة: 👍 ❤️ 😂 😮 😢 🙏 أو اكتب رمزًا آخر","❤️");if(choice&&choice.trim())toggleReaction(m,choice.trim());},650);});bubble.addEventListener("pointerup",e=>{if(pressTimer){clearTimeout(pressTimer);pressTimer=null;}const dx=e.clientX-startX,dy=e.clientY-startY;if(Math.abs(dx)>65&&Math.abs(dy)<45){log.querySelectorAll(".bubble.is-highlighted").forEach(x=>x.classList.remove("is-highlighted"));bubble.classList.add("is-highlighted");setTimeout(()=>bubble.classList.remove("is-highlighted"),1800);setReply(m);}});bubble.addEventListener("pointercancel",()=>{if(pressTimer)clearTimeout(pressTimer);});bubble.addEventListener("pointermove",e=>{if(Math.abs(e.clientX-startX)>15||Math.abs(e.clientY-startY)>15){if(pressTimer){clearTimeout(pressTimer);pressTimer=null;}}});
  if(m.sender_id===myId&&!m.deleted_at){if(m.body){const edit=document.createElement("button");edit.type="button";edit.textContent="تعديل";edit.addEventListener("click",()=>editMessage(m));actions.appendChild(edit);}const del=document.createElement("button");del.type="button";del.textContent="حذف";del.addEventListener("click",()=>deleteMessage(m));actions.appendChild(del);}item.appendChild(actions);
  if(pins[pinKey]){const pinned=document.createElement("small");pinned.className="pinned-label";pinned.innerHTML=uiIcon("pin")+" رسالة مثبتة على هذا الجهاز";bubble.appendChild(pinned);}const stamp=document.createElement("span");stamp.className="stamp";stamp.textContent=(m.sender_id===myId?"أنت":m.sender_name||"صديقك")+" · "+timeLabel(m.created_at);
  if(m.sender_id===myId){const receipt=document.createElement("span");receipt.className="read-receipt"+(m.read_at?" is-read":"");receipt.textContent=m.read_at?" ✓✓":m.delivered_at?" ✓✓":" ✓";receipt.title=m.read_at?"تمت القراءة":m.delivered_at?"تم التسليم":"تم الإرسال";stamp.appendChild(receipt);}
  bubble.appendChild(stamp);log.appendChild(item);
 }
 for(const item of pendingForSelected()){
  const bubble=document.createElement("div");bubble.className="bubble mine pending-bubble";
  const body=document.createElement("div");body.className="formatted-message";appendFormattedText(body,item.body);parseEmoji(body);bubble.appendChild(body);
  const stamp=document.createElement("span");stamp.className="stamp";stamp.textContent="معلّقة · لم تُرسل بعد";bubble.appendChild(stamp);
  const actions=document.createElement("div");actions.className="pending-actions";
  const retry=document.createElement("button");retry.type="button";retry.textContent="إعادة الإرسال";retry.disabled=!navigator.onLine;retry.addEventListener("click",()=>retryPendingMessage(item.id));actions.appendChild(retry);
  const edit=document.createElement("button");edit.type="button";edit.textContent="تعديل";edit.addEventListener("click",()=>{const value=prompt("عدّل الرسالة قبل إرسالها:",item.body);if(value===null)return;if(!value.trim()){status("اكتب نصًا أو احذف الرسالة المعلّقة.",true);return;}const q=readPendingQueue().map(x=>x.id===item.id?{...x,body:value.trim()}:x);localStorage.setItem(PENDING_QUEUE_KEY,JSON.stringify(q));renderMessages();updateOfflineBanner();});actions.appendChild(edit);
  const remove=document.createElement("button");remove.type="button";remove.textContent="حذف";remove.addEventListener("click",()=>{localStorage.setItem(PENDING_QUEUE_KEY,JSON.stringify(readPendingQueue().filter(x=>x.id!==item.id)));updateOfflineBanner();renderMessages();status("حُذفت الرسالة المعلّقة من هذا الجهاز.");});actions.appendChild(remove);bubble.appendChild(actions);log.appendChild(bubble);
 }
 if(forceBottom||wasNearBottom){requestAnimationFrame(()=>{log.scrollTop=log.scrollHeight;requestAnimationFrame(()=>{if(forceBottom||log.scrollHeight-log.scrollTop-log.clientHeight<120)log.scrollTop=log.scrollHeight;});});}else{log.scrollTop=previousScrollTop;}
 }
 async function toggleReaction(m,emoji){const old=m.reactions&&typeof m.reactions==="object"?{...m.reactions}:{};let ids=Array.isArray(old[emoji])?old[emoji].slice():[];ids=ids.includes(myId)?ids.filter(x=>x!==myId):[...ids,myId];if(ids.length)old[emoji]=ids;else delete old[emoji];try{await api("wasel_chat_messages?id=eq."+m.id+"&room_id=eq."+ROOM,{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({reactions:old})});m.reactions=old;lastSignature="";renderMessages();}catch(e){status("تعذر حفظ التفاعل. تحقق من تشغيل schema.sql.",true);}}
async function editMessage(m){
 const next=prompt("عدّل نص الرسالة:",m.body||"");if(next===null)return;const body=next.trim();if(!body){status("لا يمكن حفظ رسالة فارغة؛ احذفها بدلًا من ذلك.",true);return;}if(body.length>2000){status("الحد الأقصى 2000 حرف.",true);return;}try{await api("wasel_chat_messages?id=eq."+m.id+"&sender_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({body})});m.body=body;lastSignature="";status("تم تحديث نص الرسالة.");await loadMessages();}catch(e){status("تعذر تعديل الرسالة؛ تحقق من صلاحيات UPDATE في Supabase. "+e.message,true);}
}
function handleChatMenu(action){
 $("chatMenu").hidden=true;$("chatMenuButton").setAttribute("aria-expanded","false");
 if(action==="mute"){return;}if(action==="contact"){openContactProfile();return;}
 if(action==="media"){const imgs=messages.filter(m=>m.image_data&&!m.deleted_at);if(!imgs.length){status("لا توجد صور في هذه المحادثة بعد.");return;}openImageViewer(imgs[0].image_data);return;}
 if(action==="search"){$("chatMenu").hidden=false;$("chatMenuButton").setAttribute("aria-expanded","true");$("messageSearchInput").focus();$("messageSearchInput").scrollIntoView({block:"nearest"});return;}
 if(action==="clear"){if(!confirm("مسح عرض هذه المحادثة؟ لن نحذف الرسائل من قاعدة البيانات."))return;messages=[];lastSignature="";renderMessages();status("تم مسح عرض الرسائل الحالي فقط؛ الرسائل ما زالت على الخادم.");return;}
 if(action==="report"){if(!selectedId)return;const reason=prompt("اختر سبب البلاغ أو اكتبه (مثل إساءة أو انتحال أو إزعاج):","إساءة أو سلوك مخالف");if(reason===null)return;const details=prompt("تفاصيل إضافية (اختياري):","")||"";moderationRequest({action:"report",user_id:myId,reported_user_id:selectedId,reason:reason.trim(),details}).then(()=>status("تم إرسال البلاغ إلى إدارة التطبيق.")).catch(e=>status(e.message||"تعذر إرسال البلاغ.",true));return;}
 if(action==="block"){if(!selectedId)return;if(window.seifIsOwner){const target=people.find(p=>p.user_id===selectedId);const reason=prompt("سبب تعليق الحساب (سيظهر للمستخدم):","مخالفة شروط الاستخدام");if(reason===null)return;if(!confirm("سيتم تعليق حساب "+(target?.display_name||"هذا الشخص")+" على الخادم. هل تريد المتابعة؟"))return;window.seifModerationAction("suspend",selectedId,{reason,display_name:target?.display_name||"مستخدم"}).then(()=>status("تم تعليق الحساب على الخادم.")).catch(e=>status(e.message||"تعذر تعليق الحساب.",true));}else{const blocked=JSON.parse(localStorage.getItem("wasel-blocked-v1")||"[]");const next=blocked.includes(selectedId)?blocked.filter(x=>x!==selectedId):[...blocked,selectedId];localStorage.setItem("wasel-blocked-v1",JSON.stringify(next));status(next.includes(selectedId)?"تم حظر الشخص على هذا الجهاز فقط.":"تم إلغاء الحظر.");}return;}
}
function buildShareUrl(kind,id){
 const url=new URL(location.href);url.searchParams.delete("refresh");url.searchParams.delete("user");url.searchParams.delete("chat");url.searchParams.set(kind,id);return url.toString();
}
async function shareAppLink(kind,id,label){
 const url=buildShareUrl(kind,id);
 try{
  if(navigator.share){await navigator.share({title:"Seif Messages",text:label,url});status("تم فتح نافذة مشاركة الرابط.");}
  else if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(url);status("تم نسخ الرابط الخاص.");}
  else{window.prompt("انسخ الرابط التالي:",url);}
 }catch(e){if(e.name!=="AbortError")status("تعذرت مشاركة الرابط تلقائيًا؛ يمكنك نسخه من النافذة.",true);}
}
async function shareConversationLink(peerId){
 const url=new URL(location.href);url.searchParams.delete("refresh");url.searchParams.delete("user");url.searchParams.delete("chat");url.searchParams.delete("with");url.searchParams.set("chat",myId);url.searchParams.set("with",peerId);
 try{
  if(navigator.share){await navigator.share({title:"Seif Messages",text:"رابط هذه المحادثة على Seif Messages",url:url.toString()});status("تم فتح نافذة مشاركة رابط المحادثة.");}
  else if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(url.toString());status("تم نسخ رابط المحادثة.");}
  else{window.prompt("انسخ رابط المحادثة:",url.toString());}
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
 if(p.avatar_data){const img=document.createElement("img");img.src=p.avatar_data;img.alt="";avatar.appendChild(img);}else avatar.textContent=initials(p.display_name);
 const name=document.createElement("h2");name.textContent=p.user_id===SEIF_ARABIC_ID?"سيف":p.display_name||"جهة اتصال";if(p.user_id===SEIF_ARABIC_ID){name.classList.add("seif-owner-name");addSeifCrown(name);}
 const online=Date.now()-new Date(p.last_seen).getTime()<90000;const state=document.createElement("p");state.textContent=online?"متصل الآن":"آخر ظهور: "+lastSeenLabel(p.last_seen);
 const share=document.createElement("button");share.type="button";share.className="primary-button share-link-button";share.textContent="مشاركة رابط الملف الشخصي";
 share.addEventListener("click",()=>shareAppLink("user",p.user_id,"افتح ملفي على Seif Messages"));
 const chatShare=document.createElement("button");chatShare.type="button";chatShare.className="secondary-button share-link-button";chatShare.textContent="مشاركة رابط المحادثة";
 chatShare.addEventListener("click",()=>shareConversationLink(p.user_id));
 root.append(avatar,name,state,share,chatShare);$("contactBio").textContent=p.user_id===myId?(localStorage.getItem(BIO_KEY)||""):"";$("contactModal").hidden=false;
}
function openImageViewer(src){$("imageViewerImage").src=src;$("imageViewer").hidden=false;}
async function openViewOnceImage(m){if(m.viewed_at||!m.image_data){status("تم فتح هذه الصورة من قبل.");return;}openImageViewer(m.image_data);try{const stamp=new Date().toISOString();await api("wasel_chat_messages?id=eq."+m.id+"&recipient_id=eq."+encodeURIComponent(myId)+"&viewed_at=is.null",{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({viewed_at:stamp,image_data:null,body:"تم فتح الصورة مرة واحدة"})});m.viewed_at=stamp;m.image_data=null;m.body="تم فتح الصورة مرة واحدة";status("تم فتح الصورة وحذف ملفها من سجل المحادثة.");await loadMessages();}catch(e){closeImageViewer();status("تعذر تسجيل فتح الصورة مرة واحدة. تحقق من تشغيل schema.sql المحدّث.",true);}}
function applyChatBackground(){
 const all=JSON.parse(localStorage.getItem(BG_KEY)||"{}");
 const saved=selectedId?all[selectedId]||"classic":"classic";
 const log=$("chatLog"),picker=$("chatBackground"),note=$("wallpaperNote");
 log.style.backgroundImage="";log.style.backgroundSize="";log.style.backgroundPosition="";
 ["--wall-bubble-sent","--wall-bubble-received","--wall-text","--wall-stamp"].forEach(k=>log.style.removeProperty(k));
 if(saved&&typeof saved==="object"&&saved.type==="custom"&&saved.data){
  log.dataset.background="custom";log.style.backgroundColor=saved.dark?"#101820":"#e8e6e2";
  log.style.backgroundImage="linear-gradient(rgba(0,0,0,.08),rgba(0,0,0,.08)),url('"+saved.data+"')";
  log.style.backgroundSize="cover";log.style.backgroundPosition="center";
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
 button.addEventListener("click",()=>shareAppLink("user",myId,"أضفني إلى Seif Messages"));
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
 else{commit();window.setTimeout(()=>{root.classList.remove("theme-switching");root.style.removeProperty("--theme-origin-x");root.style.removeProperty("--theme-origin-y");button?.classList.remove("theme-toggle-animating");},720);}
}
async function saveProfilePhoto(file){if(!file)return;if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>100*1024){$("profileError").textContent="اختر صورة JPG أو PNG أو WEBP بحجم لا يتجاوز 100KB.";$("profileError").hidden=false;return;}const reader=new FileReader();reader.onload=async()=>{localStorage.setItem(PHOTO_KEY,String(reader.result));$("profileAvatarPreview").replaceChildren();const img=document.createElement("img");img.src=String(reader.result);img.alt="صورتك الشخصية";$("profileAvatarPreview").appendChild(img);try{await api("wasel_chat_people?user_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({avatar_data:String(reader.result)})});await loadPeople();}catch(e){status("الصورة محفوظة على هذا الجهاز، لكن لم يتأكد حفظها على الخادم: "+e.message,true);}};reader.readAsDataURL(file);}
async function deleteMessage(m){if(!confirm("حذف هذه الرسالة من المحادثة؟"))return;try{await api("wasel_chat_messages?id=eq."+m.id+"&sender_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({deleted_at:new Date().toISOString(),})});status("تم وضع علامة الحذف على الرسالة.");await loadMessages();}catch(e){status("تعذر حذف الرسالة. تحقق من تحديث قاعدة البيانات.",true);}}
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
 const queue=readPendingQueue();const item={id:crypto.randomUUID(),sender_id:myId,sender_name:currentName(),recipient_id:recipientId,body,reply_to:quotedId||null,created_at:new Date().toISOString(),pending:true};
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
 window.addEventListener("offline",()=>{setConnectionState("offline");updateOfflineBanner();});
 window.addEventListener("online",()=>{setConnectionState("connecting");updateOfflineBanner();retryAllPending().catch(()=>{});refresh().catch(()=>{});});
 window.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")refresh().catch(()=>{});});
}
async function sendText(){
 const field=$("messageText"),body=field.value.trim();if(!body||!selectedId||selectedId===myId)return;if(!canContact(selectedId)){contactRestrictionNotice();return;}
 const recipientId=selectedId,quotedId=replyTo;
 if(!navigator.onLine){queueTextMessage(body,recipientId,quotedId);field.value="";field.dispatchEvent(new Event("input",{bubbles:true}));clearReply();await setTyping(false);status("حُفظت الرسالة على هذا الجهاز وستحتاج إلى الإرسال عند عودة الإنترنت.");field.focus();return;}
 try{await api("wasel_chat_messages",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({room_id:ROOM,sender_id:myId,sender_name:currentName(),recipient_id:recipientId,body,image_data:null,reply_to:quotedId})});field.value="";field.dispatchEvent(new Event("input",{bubbles:true}));clearReply();await setTyping(false);playSound();await loadMessages(true);field.focus();}
 catch(e){if(e instanceof TypeError||!navigator.onLine){queueTextMessage(body,recipientId,quotedId);field.value="";field.dispatchEvent(new Event("input",{bubbles:true}));clearReply();status("انقطع الاتصال؛ حُفظت الرسالة محليًا لإعادة المحاولة.",true);}else status("تعذر إرسال الرسالة. شغّل schema.sql المحدّث في Supabase. "+e.message,true);}
}
async function sendImage(file){
 if(!file||!selectedId||selectedId===myId)return;if(!canContact(selectedId)){contactRestrictionNotice();return;}if(!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type)){status("اختر صورة JPG أو PNG أو WEBP أو GIF.",true);return;}if(file.size>350*1024){status("اختر صورة أصغر من 350KB حتى يمكن إرسالها.",true);return;}const viewOnce=confirm("هل تريد إرسال هذه الصورة للعرض مرة واحدة فقط؟\\nموافق = عرض مرة واحدة، إلغاء = صورة عادية.");
 const reader=new FileReader();reader.onload=async()=>{try{await api("wasel_chat_messages",{method:"POST",headers:{"Prefer":"return=minimal"},body:JSON.stringify({room_id:ROOM,sender_id:myId,sender_name:currentName(),recipient_id:selectedId,body:"",image_data:reader.result,view_once:viewOnce,reply_to:replyTo})});clearReply();await loadMessages(true);}catch(e){status("تعذر إرسال الصورة. شغّل schema.sql المحدّث في Supabase.",true);}};reader.onerror=()=>status("تعذر قراءة الصورة.",true);reader.readAsDataURL(file);
}
async function setTyping(on){if(localStorage.getItem(GHOST_KEY)==="on"||!currentName()||!selectedId||selectedId===myId)return;try{await api("wasel_chat_people?user_id=eq."+encodeURIComponent(myId),{method:"PATCH",headers:{"Prefer":"return=minimal"},body:JSON.stringify({is_typing:on,typing_to:on?selectedId:null,last_seen:new Date().toISOString()})});}catch(e){}}
function enableMobileSwipeNavigation(){let startX=0,startY=0;const chat=$("chatLog");chat.addEventListener("touchstart",e=>{if(!e.touches||e.touches.length!==1)return;startX=e.touches[0].clientX;startY=e.touches[0].clientY;},{passive:true});chat.addEventListener("touchend",e=>{if(!e.changedTouches||!e.changedTouches.length)return;const dx=e.changedTouches[0].clientX-startX,dy=e.changedTouches[0].clientY-startY;if(window.matchMedia("(max-width: 620px)").matches&&document.body.classList.contains("mobile-chat-open")&&dx>100&&Math.abs(dy)<65){mobileBack();}},{passive:true});}enableMobileSwipeNavigation();
let mobileChatHistoryActive=false;
function mobileBack(fromPopState=false){if(!fromPopState&&mobileChatHistoryActive){history.back();return;}mobileChatHistoryActive=false;document.body.classList.remove("mobile-chat-open");document.querySelectorAll(".navitem").forEach(n=>n.classList.toggle("active",n.dataset.view==="people"));}
window.addEventListener("popstate",()=>{if(mobileChatHistoryActive){mobileBack(true);}});
$("mobileBack").addEventListener("click",mobileBack);
$("statusShortcut").addEventListener("click",()=>status("ميزة الحالات اليومية لم تُفعّل بعد."));
$("newChatShortcut").addEventListener("click",()=>{const first=$("people").querySelector(".person");if(first)first.click();else status("لا يوجد أشخاص بعد. اطلب من صديقك فتح الموقع وكتابة اسمه.");});
$("sidebarMenuButton").addEventListener("click",()=>{const menu=$("sidebarMenu");menu.hidden=!menu.hidden;$("sidebarMenuButton").setAttribute("aria-expanded",String(!menu.hidden));});
$("sidebarProfile").addEventListener("click",()=>{$("sidebarMenu").hidden=true;window.openSettingsHub?.();});
$("sidebarAccount")?.addEventListener("click",()=>{$("sidebarMenu").hidden=true;openProfile();});
$("sidebarFavorites").addEventListener("click",()=>{$("sidebarMenu").hidden=true;$("favoritesToggle").click();});
$("sidebarTheme").addEventListener("click",()=>{$("sidebarMenu").hidden=true;applyMode(document.documentElement.dataset.mode==="dark"?"light":"dark");});
document.addEventListener("click",e=>{if(!$("sidebarMenu").hidden&&!$("sidebarMenu").contains(e.target)&&e.target!==$("sidebarMenuButton")){$("sidebarMenu").hidden=true;$("sidebarMenuButton").setAttribute("aria-expanded","false");}});
$("profileOpen")?.addEventListener("click",openProfile);$("editName").addEventListener("click",openProfile);$("chatBackground").addEventListener("change",e=>{const all=JSON.parse(localStorage.getItem(BG_KEY)||"{}");if(selectedId){all[selectedId]=e.target.value==="custom"&&all[selectedId]?.type==="custom"?all[selectedId]:(e.target.value==="custom"?"classic":e.target.value);localStorage.setItem(BG_KEY,JSON.stringify(all));}applyChatBackground();});$("wallpaperImage").addEventListener("change",e=>{const file=e.target.files&&e.target.files[0];e.target.value="";if(!file)return;if(!selectedId){status("اختر محادثة أولًا لتخصيص خلفيتها.",true);return;}if(!["image/jpeg","image/png","image/webp"].includes(file.type)){status("اختر صورة JPG أو PNG أو WEBP.",true);return;}if(file.size>12*1024*1024){status("حجم الصورة كبير؛ اختر صورة أصغر من 12MB.",true);return;}const reader=new FileReader();reader.onerror=()=>status("تعذر قراءة الصورة المختارة.",true);reader.onload=()=>{const img=new Image();img.onerror=()=>status("تعذر فتح الصورة.",true);img.onload=()=>{try{const max=1600,scale=Math.min(1,max/Math.max(img.width,img.height)),canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(img,0,0,canvas.width,canvas.height);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;let total=0,count=0;const step=Math.max(4,Math.floor(pixels.length/12000/4)*4);for(let i=0;i<pixels.length;i+=step){total+=(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2])/255;count++;}const dark=count?total/count<.48:false,data=canvas.toDataURL("image/jpeg",.78),all=JSON.parse(localStorage.getItem(BG_KEY)||"{}");all[selectedId]={type:"custom",data,dark};localStorage.setItem(BG_KEY,JSON.stringify(all));applyChatBackground();status("تم تطبيق الخلفية الخاصة وتنسيق ألوان الفقاعات تلقائيًا.");}catch(err){status("تعذر تجهيز الصورة؛ جرّب صورة أصغر.",true);}};img.src=String(reader.result);};reader.readAsDataURL(file);});$("muteChat").addEventListener("click",()=>{const all=JSON.parse(localStorage.getItem(MUTE_KEY)||"{}");if(!selectedId)return;all[selectedId]=!all[selectedId];localStorage.setItem(MUTE_KEY,JSON.stringify(all));$("muteChat").innerHTML=uiIcon(all[selectedId]?"bellOff":"bell")+" "+(all[selectedId]?"إلغاء كتم المحادثة":"كتم المحادثة");status(all[selectedId]?"تم كتم إشعارات هذه المحادثة على هذا الجهاز":"تم إلغاء كتم المحادثة");});$("profileClose").addEventListener("click",()=>$("profileModal").hidden=true);$("contactClose").addEventListener("click",()=>$("contactModal").hidden=true);$("chatAvatarButton").addEventListener("click",openContactProfile);$("contactMessageSearch").addEventListener("click",()=>{$("contactModal").hidden=true;const term=prompt("اكتب كلمة للبحث في المحادثة:");if(term){const found=messages.find(m=>(m.body||"").toLowerCase().includes(term.toLowerCase()));status(found?"تم العثور على رسالة مطابقة.":"لا توجد رسالة مطابقة.");}});$("themeModeToggle").addEventListener("click",()=>applyMode(document.documentElement.dataset.mode==="dark"?"light":"dark"));$("messageSearchInput").addEventListener("input",e=>{messageSearchTerm=e.target.value.trim().toLocaleLowerCase();renderMessages();});$("imageViewerClose").addEventListener("click",closeImageViewer);$("imageViewer").addEventListener("click",e=>{if(e.target===$("imageViewer"))closeImageViewer();});$("profilePhotoInput").addEventListener("change",e=>{if(e.target.files?.[0])saveProfilePhoto(e.target.files[0]);e.target.value="";});$("favoritesToggle").addEventListener("click",()=>{const active=$("favoritesToggle").getAttribute("aria-pressed")!=="true";$("favoritesToggle").setAttribute("aria-pressed",String(active));$("favoritesToggle").innerHTML=uiIcon("star")+" "+(active?"عرض الكل":"المفضّلون");renderPeople();});$("themeSelect").addEventListener("change",e=>applyTheme(e.target.value));document.querySelectorAll("[data-theme-choice]").forEach(card=>card.addEventListener("click",()=>applyTheme(card.dataset.themeChoice)));
document.querySelectorAll(".navitem").forEach(b=>b.addEventListener("click",()=>{const v=b.dataset.view;document.querySelectorAll(".navitem").forEach(n=>n.classList.toggle("active",n===b));if(v==="settings"){window.openSettingsHub?.();return;}if(v==="people"||v==="chats"){document.body.classList.remove("mobile-chat-open");if(v==="chats"){$("peopleSearch").value="";renderPeople();}else $("peopleSearch").focus({preventScroll:true});}}));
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
async function refresh(){if(polling)return;if(!navigator.onLine){setConnectionState("offline");updateOfflineBanner();return;}if(!currentName()){setConnectionState("ready");return;}polling=true;setConnectionState("connecting");try{if(await checkAccountModeration())return;try{await savePresence();}catch(presenceError){console.warn("Presence update failed; continuing to load people",presenceError);}await loadPeople();await handleSharedLink();await pollIncoming();if(selectedId)await loadMessages();setConnectionState("online");}catch(e){setConnectionState(e instanceof TypeError||!navigator.onLine?"service":"online");status(!navigator.onLine?"انقطع اتصال الإنترنت. ستتم إعادة المحاولة تلقائيًا.":e instanceof TypeError?"تعذر الوصول إلى خدمة التطبيق. تحقق من اتصالك ثم حاول مجددًا.":"تعذر تحديث البيانات: "+e.message,true);}finally{polling=false;}}
$("peopleSearch")?.addEventListener("input",renderPeople);
$("deleteAccountButton").addEventListener("click",async()=>{
 if(!currentName()){status("لا يوجد حساب نشط لحذفه.",true);return;}
 if(!confirm("هل تريد حذف حسابك «"+currentName()+"» من قائمة الأشخاص؟\n\nسيُحذف ملفك من قائمة الأشخاص وإعدادات الهوية من هذا المتصفح. قد تبقى الرسائل القديمة في قاعدة البيانات."))return;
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
  alert(before.length?"تم حذف ملف الحساب من الخادم وهذا الجهاز. ستعود إلى شاشة إدخال الاسم.":"لم يكن ملف الحساب موجودًا على الخادم؛ أزلنا الهوية المحفوظة على هذا الجهاز.");
  location.reload();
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
  audio.addEventListener("timeupdate",()=>{if(ringtonePreviewAudio===audio&&audio.currentTime>=clip.end)stopRingtonePreview();});
  audio.addEventListener("ended",()=>{if(ringtonePreviewAudio===audio)stopRingtonePreview();});
  await audio.play();setRingtoneStatus("تستمع الآن إلى الجزء المحدد.");
 }catch(error){setRingtoneStatus(error.message||"تعذرت تجربة النغمة.",true);}
});
$("stopRingtonePreview").addEventListener("click",()=>{clearTimeout(ringtonePreviewTimer);stopRingtonePreview();stopRingtone();setRingtoneStatus("تم إيقاف التجربة.");});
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
  voiceRecorder.onstop=()=>{const blob=new Blob(voiceChunks,{type:voiceRecorder.mimeType||"audio/webm"});stream.getTracks().forEach(t=>t.stop());voiceRecorder=null;$("sendMessage").classList.remove("recording");$("sendIcon").innerHTML=uiIcon("mic");if(Date.now()-voiceStartedAt<500){status("سجّل لمدة ثانية على الأقل قبل الإرسال.",true);return;}sendVoiceBlob(blob);};
  voiceRecorder.start();$("sendMessage").classList.add("recording");$("sendIcon").textContent="■";status("جارٍ التسجيل… اضغط زر التسجيل مرة أخرى للإرسال. الحد الأقصى 45 ثانية.");
  setTimeout(()=>{if(voiceRecorder&&voiceRecorder.state==="recording"){status("انتهت مدة التسجيل القصوى.");voiceRecorder.stop();$("sendMessage").classList.remove("recording");}},45000);
 }catch(e){status("لم نتمكن من تشغيل الميكروفون. اسمح للموقع باستخدام الميكروفون ثم أعد المحاولة.",true);}
}

$("messageForm").addEventListener("submit",e=>{e.preventDefault();if(!$("messageText").value.trim()){toggleVoiceRecording();return;}if(voiceRecorder&&voiceRecorder.state==="recording"){status("أوقف التسجيل أولًا.",true);return;}sendText();});
$("chatImage").addEventListener("change",e=>{const f=e.target.files&&e.target.files[0];if(f)sendImage(f);e.target.value="";});
$("messageText").addEventListener("input",()=>{const hasText=Boolean($("messageText").value.trim());$("sendMessage").classList.toggle("has-text",hasText);$("sendIcon").innerHTML=uiIcon(hasText?"send":"mic");$("sendMessage").setAttribute("aria-label",hasText?"إرسال الرسالة":"بدء أو إنهاء تسجيل رسالة صوتية");setTyping(true);clearTimeout(typingTimer);typingTimer=setTimeout(()=>setTyping(false),1800);});
$("messageText").addEventListener("blur",()=>setTyping(false));

function isGiantEmoji(text){const value=String(text||"").trim();if(!value)return false;const segments=typeof Intl.Segmenter==="function"?[...new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(value)].map(x=>x.segment):Array.from(value);if(segments.length<1||segments.length>3)return false;return segments.every(g=>/^(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:[\u{1F3FB}-\u{1F3FF}])?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F)?(?:[\u{1F3FB}-\u{1F3FF}])?)*|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)$/u.test(g));}
async function pinHash(pin){const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(pin));return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,"0")).join("");}
async function unlockChatIfNeeded(id){const locks=JSON.parse(localStorage.getItem(CHAT_LOCKS_KEY)||"{}");if(!locks[id])return true;const code=prompt("هذه المحادثة مقفلة. أدخل الرمز السري:");if(code===null)return false;if(await pinHash(code)!==locks[id]){status("الرمز غير صحيح؛ بقيت المحادثة مقفلة.",true);return false;}return true;}
async function setChatLock(){if(!selectedId||selectedId===myId){status("اختر محادثة صديق أولًا.",true);return;}const locks=JSON.parse(localStorage.getItem(CHAT_LOCKS_KEY)||"{}");if(locks[selectedId]){const old=prompt("أدخل الرمز الحالي لإلغاء قفل المحادثة:");if(old===null)return;if(await pinHash(old)!==locks[selectedId]){status("الرمز غير صحيح.",true);return;}delete locks[selectedId];localStorage.setItem(CHAT_LOCKS_KEY,JSON.stringify(locks));status("تم إلغاء قفل المحادثة على هذا الجهاز.");return;}const pin=prompt("أنشئ رمزًا رقميًا من 4 أرقام على الأقل:");if(pin===null)return;if(!/^\d{4,12}$/.test(pin)){status("استخدم 4 إلى 12 رقمًا فقط.",true);return;}const confirmPin=prompt("أعد كتابة الرمز للتأكيد:");if(pin!==confirmPin){status("الرمزان غير متطابقين.",true);return;}locks[selectedId]=await pinHash(pin);localStorage.setItem(CHAT_LOCKS_KEY,JSON.stringify(locks));status("قُفلت المحادثة على هذا الجهاز فقط.");}
function ensureLocalAccount(){const list=JSON.parse(localStorage.getItem(ACCOUNTS_KEY)||"[]");if(currentName()&&!list.some(a=>a.id===myId)){list.push({id:myId,name:currentName()});localStorage.setItem(ACCOUNTS_KEY,JSON.stringify(list));}}
function switchLocalAccount(){let list=JSON.parse(localStorage.getItem(ACCOUNTS_KEY)||"[]");if(currentName()&&!list.some(a=>a.id===myId))list.push({id:myId,name:currentName()});const action=prompt("الحسابات المحفوظة:\n"+(list.map((a,i)=>(i+1)+". "+a.name).join("\n")||"لا توجد حسابات")+"\n\nاكتب رقم حساب للتبديل إليه، أو + لإضافة حساب جديد:");if(action===null)return;if(action.trim()==="+"){const name=prompt("اسم الحساب الجديد:");if(!name||name.trim().length<2)return;myId=crypto.randomUUID();localStorage.setItem(ID_KEY,myId);localStorage.setItem(PROFILE_KEY,name.trim().slice(0,30));list.push({id:myId,name:name.trim().slice(0,30)});}else{const n=Number(action)-1;if(!Number.isInteger(n)||n<0||n>=list.length){status("لم يتم اختيار حساب صحيح.",true);return;}myId=list[n].id;localStorage.setItem(ID_KEY,myId);localStorage.setItem(PROFILE_KEY,list[n].name);}localStorage.setItem(ACCOUNTS_KEY,JSON.stringify(list));selectedId=null;localStorage.removeItem(SELECTED_KEY);messages=[];lastSignature="";$("identity").textContent="أهلاً، "+currentName();$("messageText").disabled=true;$("sendMessage").disabled=true;$("chatImage").disabled=true;$("nameSetup").hidden=true;renderMessages();renderPeople();refresh();status("تم التبديل محليًا إلى "+currentName()+".");}
let autoLockTimer=null,autoLockOverlay=null,autoLockListenersReady=false;
function setupAutoLock(){const reset=()=>{clearTimeout(autoLockTimer);const mins=Number(localStorage.getItem(AUTO_LOCK_KEY)||0);if(mins>0&&localStorage.getItem(MASTER_PIN_KEY))autoLockTimer=setTimeout(showAppLock,mins*60000);};if(!autoLockListenersReady){["pointerdown","keydown","touchstart","mousemove"].forEach(ev=>document.addEventListener(ev,reset,{passive:true}));document.addEventListener("visibilitychange",reset);autoLockListenersReady=true;}reset();}
function showAppLock(){if(autoLockOverlay){autoLockOverlay.hidden=false;return;}const overlay=document.createElement("div");overlay.className="modal-overlay app-lock-overlay";const card=document.createElement("section");card.className="modal-card";const title=document.createElement("h2");title.textContent="التطبيق مقفل";const note=document.createElement("p");note.textContent="أدخل رمز التطبيق للمتابعة.";const passwordWrap=document.createElement("div");passwordWrap.className="app-lock-password-wrap";const input=document.createElement("input");input.type="password";input.inputMode="numeric";input.autocomplete="current-password";input.placeholder="رمز المرور";input.setAttribute("aria-label","رمز المرور");const reveal=document.createElement("button");reveal.type="button";reveal.className="app-lock-reveal";reveal.textContent="إظهار";reveal.setAttribute("aria-label","إظهار رمز المرور");reveal.setAttribute("aria-pressed","false");reveal.addEventListener("click",()=>{const visible=input.type==="password";input.type=visible?"text":"password";reveal.textContent=visible?"إخفاء":"إظهار";reveal.setAttribute("aria-label",visible?"إخفاء رمز المرور":"إظهار رمز المرور");reveal.setAttribute("aria-pressed",String(visible));input.focus();});passwordWrap.append(input,reveal);const btn=document.createElement("button");btn.className="primary-button";btn.textContent="فتح التطبيق";const err=document.createElement("p");err.className="nameerror";err.hidden=true;const unlock=async()=>{if(await pinHash(input.value)===localStorage.getItem(MASTER_PIN_KEY)){overlay.hidden=true;input.value="";err.hidden=true;setupAutoLock();}else{err.textContent="الرمز غير صحيح.";err.hidden=false;input.value="";input.focus();}};btn.addEventListener("click",unlock);input.addEventListener("keydown",e=>{if(e.key==="Enter")unlock();});card.append(title,note,passwordWrap,err,btn);overlay.appendChild(card);document.body.appendChild(overlay);autoLockOverlay=overlay;input.focus();}
async function configureAutoLock(){const existing=localStorage.getItem(MASTER_PIN_KEY)||"";const code=prompt(existing?"أدخل رمز التطبيق الحالي لتغيير الإعدادات، أو اكتب إزالة لحذفه:":"أنشئ رمزًا رئيسيًا للتطبيق (4 أرقام على الأقل):");if(code===null)return;if(existing&&code==="إزالة"){localStorage.removeItem(MASTER_PIN_KEY);localStorage.setItem(AUTO_LOCK_KEY,"0");status("تم إيقاف قفل التطبيق التلقائي.");return;}if(existing&&code!=="إزالة"&&await pinHash(code)!==existing){status("الرمز الحالي غير صحيح.",true);return;}const pin=existing||prompt("أكد رمز التطبيق الجديد:");if(!existing&&(!/^\d{4,12}$/.test(code)||code!==pin)){status("استخدم رمزًا رقميًا من 4 إلى 12 رقمًا متطابقًا.",true);return;}if(!existing)localStorage.setItem(MASTER_PIN_KEY,await pinHash(code));const mins=prompt("القفل بعد كم دقيقة من عدم النشاط؟ اكتب 1 أو 5 أو 15 أو 30:","5");if(!["1","5","15","30"].includes(mins||"")){status("لم يتغير المؤقت.",true);return;}localStorage.setItem(AUTO_LOCK_KEY,mins);setupAutoLock();status("تم إعداد القفل التلقائي بعد "+mins+" دقيقة.");}
function installPrivacyControls(){const menu=$("sidebarMenu");if(!menu||menu.dataset.privacyReady)return;menu.dataset.privacyReady="1";const add=(id,label,fn)=>{const b=document.createElement("button");b.id=id;b.type="button";b.textContent=label;b.addEventListener("click",()=>{menu.hidden=true;fn();});menu.appendChild(b);};add("quickAccountSwitch","تبديل الحسابات",switchLocalAccount);add("autoLockSetup","قفل التطبيق التلقائي",configureAutoLock);add("ghostModeToggle",localStorage.getItem(GHOST_KEY)==="on"?"إيقاف وضع التخفي":"تفعيل وضع التخفي",()=>{const on=localStorage.getItem(GHOST_KEY)!=="on";localStorage.setItem(GHOST_KEY,on?"on":"off");$("ghostModeToggle").textContent=on?"إيقاف وضع التخفي":"تفعيل وضع التخفي";status(on?"تم تفعيل التخفي على هذا الجهاز؛ لن تُحدّث حالة الاتصال أو القراءة.":"تم إيقاف وضع التخفي.");});const chatMenu=$("chatMenu");if(chatMenu&&!chatMenu.querySelector("#chatLockToggle")){const b=document.createElement("button");b.id="chatLockToggle";b.type="button";b.textContent="قفل هذه المحادثة برمز";b.addEventListener("click",()=>{chatMenu.hidden=true;setChatLock();});chatMenu.appendChild(b);}}


function setupMobileNavigation(){
 const nav=document.querySelector(".mobile-nav");if(!nav||nav.dataset.ready)return;nav.dataset.ready="1";
 nav.querySelectorAll(".navitem").forEach(button=>button.addEventListener("click",()=>{
  nav.querySelectorAll(".navitem").forEach(n=>n.classList.toggle("active",n===button));
  if(button.dataset.view==="people"){document.body.classList.remove("mobile-chat-open");$("peopleSearch").blur();}
  if(button.dataset.view==="settings"){window.openSettingsHub?.();}
 }));
}
function setupMobileKeyboard(){
 const field=$("messageText"),log=$("chatLog");if(!field||field.dataset.keyboardReady)return;field.dataset.keyboardReady="1";
 const updateHeight=()=>{if(window.visualViewport&&window.innerWidth<=620){document.documentElement.style.setProperty("--visual-height",Math.round(window.visualViewport.height)+"px");}};
 const scrollToLatest=()=>{requestAnimationFrame(()=>{updateHeight();log.scrollTop=log.scrollHeight;});};
 field.addEventListener("focus",()=>{document.body.classList.add("keyboard-open");scrollToLatest();setTimeout(scrollToLatest,180);setTimeout(scrollToLatest,360);});
 field.addEventListener("blur",()=>document.body.classList.remove("keyboard-open"));
 field.addEventListener("input",()=>{field.style.height="auto";field.style.height=Math.min(field.scrollHeight,100)+"px";});
 if(window.visualViewport){window.visualViewport.addEventListener("resize",()=>{updateHeight();if(document.activeElement===field)scrollToLatest();});window.visualViewport.addEventListener("scroll",updateHeight);}
 window.addEventListener("orientationchange",updateHeight);updateHeight();
}

let lastBackgroundSync=Date.now();
async function start(){await loadPublicAppSettings();if(selectedId&&!canContact(selectedId)){selectedId=null;localStorage.removeItem(SELECTED_KEY);}setupMobileNavigation();setupMobileKeyboard();installPrivacyControls();installOfflineQueue();setupExtras();installFloatingActions();ensureLocalAccount();setupAutoLock();applyTheme(localStorage.getItem(THEME_KEY)||"blue");applyMode(localStorage.getItem(MODE_KEY)||"dark",false);const name=currentName();$("nameSetup").hidden=Boolean(name);$("identity").textContent=name?"أهلاً، "+name:"لم تختر اسمًا بعد";$("setupNotice").hidden=true;$("setupNotice").textContent=""; $("messageText").disabled=true;$("sendMessage").disabled=true;$("chatImage").disabled=true;renderPeople();if(name)refresh();setInterval(()=>{if(document.visibilityState==="visible"){lastBackgroundSync=Date.now();refresh();}else if(Date.now()-lastBackgroundSync>=30000){lastBackgroundSync=Date.now();refresh();}},5000);}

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
start();

// Detect a newly published version and let the user reload when ready.
(function setupUpdatePrompt(){
 const notice=$("updateNotice"),reload=$("reloadForUpdate"),dismiss=$("dismissUpdate");
 if(!("serviceWorker" in navigator)||!notice||!reload)return;
 let waitingWorker=null;
 const showNotice=()=>{notice.hidden=false;};
 const checkRegistration=reg=>{
  if(reg.waiting&&navigator.serviceWorker.controller){waitingWorker=reg.waiting;showNotice();}
  reg.addEventListener("updatefound",()=>{
   const worker=reg.installing;
   if(!worker)return;
   worker.addEventListener("statechange",()=>{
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
 navigator.serviceWorker.addEventListener("controllerchange",()=>{
  if(!sessionStorage.getItem("seif-update-reload-once"))showNotice();
 });
 reload.addEventListener("click",()=>{
  try{sessionStorage.setItem("seif-update-reload-once","1");}catch(_){}
  window.location.reload();
 });
 dismiss?.addEventListener("click",()=>{notice.hidden=true;});
 try{if(sessionStorage.getItem("seif-update-reload-once"))sessionStorage.removeItem("seif-update-reload-once");}catch(_){}
})();

document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&selectedId)loadMessages().catch(()=>{});});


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
  window.addEventListener("appinstalled",()=>{installPrompt=null;if(pwaButton){pwaButton.textContent="تم تثبيت التطبيق";pwaButton.disabled=true;}});
  pwaButton?.addEventListener("click",async()=>{
    if(installPrompt){
      try{await installPrompt.prompt();const choice=await installPrompt.userChoice;if(choice?.outcome==="accepted"){pwaButton.textContent="تم تثبيت التطبيق";pwaButton.disabled=true;} }
      catch(_){showInstallHelp("auto");}
      finally{installPrompt=null;}
    }else showInstallHelp("auto");
  });
  panel.querySelectorAll("[data-install-help]").forEach(button=>{
    button.addEventListener("click",()=>showInstallHelp(button.dataset.installHelp));
  });
  function showInstallHelp(kind){
    const ua=navigator.userAgent;
    if(kind==="ios"||(/iphone|ipad|ipod/i.test(ua)&&kind==="auto")){
      window.alert("على iPhone وiPad: افتح الموقع في Safari، اضغط مشاركة، ثم اختر «إضافة إلى الشاشة الرئيسية».");
    }else if(kind==="mac"||(/macintosh/i.test(ua)&&kind==="auto")){
      window.alert("على macOS: افتح الموقع في Safari واختر File ثم Add to Dock، أو استخدم خيار التثبيت من قائمة Chrome.");
    }else{
      window.alert("على الكمبيوتر: افتح الموقع في Chrome أو Edge، ثم اضغط أيقونة التثبيت في شريط العنوان أو اختر «تثبيت Seif Messages» من قائمة المتصفح.");
    }
  }
})();


// Account moderation: suspensions and appeals are stored server-side.
async function moderationRequest(payload, token = "") {
 const response = await fetch(MODERATION_URL, {
  method:"POST",
  headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,...(token?{"Authorization":"Bearer "+token}:{})},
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
  form.addEventListener("submit",async e=>{e.preventDefault();button.disabled=true;button.textContent="جارٍ الإرسال…";try{await moderationRequest({action:"appeal",user_id:myId,appeal_text:area.value});record.appeal_text=area.value.trim();showSuspensionScreen(record);}catch(err){alert(err.message||"تعذر إرسال الاعتراض.");button.disabled=false;button.textContent="إرسال الاعتراض";}});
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
 if(seifOwnerClient)return seifOwnerClient;if(seifOwnerLoading)return seifOwnerLoading;
 seifOwnerLoading=new Promise((resolve,reject)=>{
  if(window.supabase?.createClient){resolve();return;}
  const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/dist/umd/supabase.js";script.crossOrigin="anonymous";
  script.onload=()=>window.supabase?.createClient?resolve():reject(new Error("تعذر تحميل مكتبة الإدارة."));
  script.onerror=()=>reject(new Error("تعذر تحميل مكتبة الإدارة."));document.head.append(script);
 }).then(()=>{
  seifOwnerClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:"seif-owner-auth-v1"}});
  return seifOwnerClient;
 });return seifOwnerLoading;
}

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
 toggle.addEventListener("click",()=>{menu.hidden=!menu.hidden;toggle.setAttribute("aria-expanded",String(!menu.hidden));toggle.setAttribute("aria-label",menu.hidden?"فتح الاختصارات السريعة":"إغلاق الاختصارات السريعة");wrap.classList.toggle("is-open",!menu.hidden);});
 menu.addEventListener("click",e=>{const b=e.target.closest("[data-fab-action]");if(!b)return;menu.hidden=true;toggle.setAttribute("aria-expanded","false");toggle.setAttribute("aria-label","فتح الاختصارات السريعة");wrap.classList.remove("is-open");switch(b.dataset.fabAction){
  case "message":$("messageText")?.focus();break;
  case "attach":$("attachmentToggle")?.click();break;
  case "audio":$("voiceCall")?.click();break;
  case "video":$("videoCall")?.click();break;
  case "share":if(activeCallApi){activeCallApi.executeCommand("toggleShareScreen");}else{status("ابدأ مكالمة أولًا ثم استخدم مشاركة الشاشة.",true);}break;
  case "history":openCallsHistory();break;
  case "admin":document.getElementById("seifAdminButton")?.click();break;
  case "profile":openProfile();break;
  case "theme":applyMode(document.documentElement.dataset.mode==="dark"?"light":"dark");break;
 }});
 document.addEventListener("click",e=>{if(!wrap.contains(e.target)){menu.hidden=true;toggle.setAttribute("aria-expanded","false");toggle.setAttribute("aria-label","فتح الاختصارات السريعة");wrap.classList.remove("is-open");}});
 wrap.append(menu,toggle);document.body.appendChild(wrap);
}


function ownerGoldDeviceId(){let id=localStorage.getItem(OWNER_GOLD_DEVICE_KEY);if(!id){id=crypto.randomUUID();localStorage.setItem(OWNER_GOLD_DEVICE_KEY,id);}return id;}
function applyOwnerGoldStyle(enabled){const existing=document.getElementById("seifOwnerGoldStyles");if(!enabled){existing?.remove();document.documentElement.removeAttribute("data-owner-gold");return;}document.documentElement.setAttribute("data-owner-gold","true");if(!existing){const link=document.createElement("link");link.id="seifOwnerGoldStyles";link.rel="stylesheet";link.href="./owner-gold.css?v=5";document.head.appendChild(link);}}
function syncOwnerGoldButton(button,registeredDeviceId,currentDeviceId){const active=registeredDeviceId===currentDeviceId;button.textContent=active?"إيقاف المظهر الذهبي عن هذا الجهاز":registeredDeviceId?"نقل المظهر الذهبي إلى هذا الجهاز":"تفعيل المظهر الذهبي على هذا الجهاز";button.setAttribute("aria-pressed",String(active));}
function createOwnerPanel(registeredGoldDeviceId=null){
 window.seifIsOwner=true;
 const ownerMenu=document.querySelector("#seifFloatingActions .seif-floating-menu");
 if(ownerMenu&&!ownerMenu.querySelector('[data-fab-action="admin"]')){const adminShortcut=document.createElement("button");adminShortcut.type="button";adminShortcut.className="seif-floating-action owner-floating-action";adminShortcut.dataset.fabAction="admin";adminShortcut.setAttribute("aria-label","لوحة تحكم المالك");adminShortcut.innerHTML=uiIcon("settings")+"<span>لوحة تحكم المالك</span>";ownerMenu.appendChild(adminShortcut);}
const currentGoldDeviceId=ownerGoldDeviceId();let activeGoldDeviceId=registeredGoldDeviceId||null;applyOwnerGoldStyle(activeGoldDeviceId===currentGoldDeviceId);const blockOption=document.querySelector('[data-menu-action="block"]');if(blockOption)blockOption.textContent="تعليق حساب هذا الشخص";
 const top=document.querySelector(".topright");if(!top||document.getElementById("seifAdminButton"))return;
 const button=document.createElement("button");button.id="seifAdminButton";button.className="seif-admin-button";button.type="button";button.title="لوحة الإدارة";button.innerHTML='<span aria-hidden="true">♛</span> الإدارة';top.prepend(button);
 const overlay=document.createElement("div");overlay.id="seifAdminOverlay";overlay.className="seif-admin-overlay";overlay.hidden=true;overlay.innerHTML='<section class="seif-admin-panel" dir="rtl" role="dialog" aria-modal="true"><header><div><span class="admin-kicker">SEIF MESSAGES · CONTROL CENTER</span><h2>لوحة الإدارة</h2><p>إدارة التعليقات ومراجعة اعتراضات المستخدمين</p></div><button type="button" class="admin-close" aria-label="إغلاق">×</button></header><div class="admin-user-tools"><h3>إدارة حساب يدويًا</h3><input id="ownerTargetName" type="text" placeholder="اسم المستخدم — يكفي الاسم للتعليق" autocomplete="off"><details class="admin-id-optional"><summary>لديك المعرّف؟ (اختياري)</summary><input id="ownerTargetUserId" type="text" placeholder="المعرّف الداخلي إن توفر" autocomplete="off"></details><textarea id="ownerSuspendReason" rows="2" maxlength="500" placeholder="سبب التعليق الذي سيظهر للمستخدم"></textarea><button id="ownerSuspendUser" type="button">تعليق هذا الحساب</button><small>اكتب الاسم كما يظهر في التطبيق. إذا تكرر الاسم ستختار الشخص الصحيح من النتائج. المعرّف اختياري تمامًا.</small></div><div class="admin-stats"><div><strong id="adminTotal">—</strong><span>إجمالي الحالات</span></div><div><strong id="adminPending">—</strong><span>اعتراضات تنتظر المراجعة</span></div></div><div class="admin-extra-tools"><h3>مركز إدارة التطبيق</h3><div class="admin-tabs"><button type="button" data-admin-tab="users">المستخدمون والتوثيق</button><button type="button" data-admin-tab="stats">الإحصائيات</button><button type="button" data-admin-tab="reports">البلاغات</button><button type="button" data-admin-tab="audit">سجل الإدارة</button><button type="button" data-admin-tab="settings">الإعلانات والدعم</button><button type="button" data-admin-tab="security">أمان التشفير</button></div><div id="adminExtraContent" class="admin-extra-content"><p>اختر قسمًا لعرض بياناته.</p></div></div><div id="adminModerationList" class="admin-moderation-list"><p>جارٍ تحميل الحالات…</p></div></section>';
 document.body.appendChild(overlay);
 const goldButton=document.createElement("button");goldButton.type="button";goldButton.className="admin-gold-toggle";syncOwnerGoldButton(goldButton,activeGoldDeviceId,currentGoldDeviceId);overlay.querySelector(".seif-admin-panel").insertBefore(goldButton,overlay.querySelector(".admin-stats"));
 const goldNote=document.createElement("small");goldNote.className="admin-gold-note";goldNote.textContent="المظهر الذهبي مرتبط بجهاز واحد فقط. عند نقله إلى جهاز آخر يتوقف تلقائيًا على الجهاز السابق.";goldButton.after(goldNote);
 goldButton.addEventListener("click",async()=>{goldButton.disabled=true;try{const nextDeviceId=activeGoldDeviceId===currentGoldDeviceId?null:currentGoldDeviceId;const result=await seifOwnerClient.from("seif_admin_roles").update({gold_device_id:nextDeviceId}).eq("user_id","4ce247c3-6439-40b4-8de7-0130895f3e01").select("gold_device_id").maybeSingle();if(result.error)throw result.error;if(!result.data)throw new Error("لم يتم تحديث جهاز المظهر الذهبي.");activeGoldDeviceId=result.data.gold_device_id||null;applyOwnerGoldStyle(activeGoldDeviceId===currentGoldDeviceId);syncOwnerGoldButton(goldButton,activeGoldDeviceId,currentGoldDeviceId);window.seifModerationAction("gold_device_update","4ce247c3-6439-40b4-8de7-0130895f3e01",{device_action:activeGoldDeviceId===currentGoldDeviceId?"registered":"cleared"}).catch(()=>{});status(activeGoldDeviceId===currentGoldDeviceId?"تم تخصيص المظهر الذهبي لهذا الجهاز وحده.":"تم إيقاف المظهر الذهبي عن هذا الجهاز.");}catch(error){alert("تعذر تحديث جهاز المظهر الذهبي: "+(error.message||"خطأ غير معروف"));}finally{goldButton.disabled=false;}});
 if(!window.__seifGoldDeviceSync){window.__seifGoldDeviceSync=setInterval(async()=>{try{const result=await seifOwnerClient.from("seif_admin_roles").select("gold_device_id").eq("user_id","4ce247c3-6439-40b4-8de7-0130895f3e01").maybeSingle();if(!result.error){activeGoldDeviceId=result.data?.gold_device_id||null;applyOwnerGoldStyle(activeGoldDeviceId===currentGoldDeviceId);syncOwnerGoldButton(goldButton,activeGoldDeviceId,currentGoldDeviceId);}}catch(error){console.warn("Gold device sync failed",error);}},15000);}
 function openOwnerAccountPreview(item){
  let modal=document.getElementById("ownerAccountPreview");if(modal)modal.remove();
  modal=document.createElement("div");modal.id="ownerAccountPreview";modal.className="owner-preview-overlay";
  const card=document.createElement("section");card.className="owner-preview-card";card.dir="rtl";
  const head=document.createElement("header");const title=document.createElement("h3");title.textContent="معاينة حساب: "+(item.display_name||"مستخدم");const close=document.createElement("button");close.type="button";close.textContent="إغلاق";close.addEventListener("click",()=>modal.remove());head.append(title,close);
  const note=document.createElement("p");note.className="owner-preview-note";note.textContent="وضع قراءة فقط — لا يتم الدخول بهوية المستخدم ولا يمكن إرسال رسائل أو تغيير بياناته. كل معاينة للرسائل أو البلاغات تُسجّل في سجل المالك.";
  const meta=document.createElement("div");meta.className="owner-preview-meta";meta.textContent="المعرّف: "+item.user_id+" · آخر ظهور: "+(item.last_seen?lastSeenLabel(item.last_seen):"غير معروف")+" · "+(item.is_hidden?"مخفي عن الجميع":"ظاهر للجميع");
  card.append(head,note,meta);modal.append(card);document.body.append(modal);modal.addEventListener("click",e=>{if(e.target===modal)modal.remove();});
  const controls=document.createElement("div");controls.className="owner-preview-controls";
  const globalHide=document.createElement("button");globalHide.type="button";globalHide.className="admin-visibility-button";globalHide.textContent=item.is_hidden?"إظهار الحساب للجميع":"إخفاء الحساب عن الجميع";
  globalHide.addEventListener("click",async()=>{if(item.user_id==="4ce247c3-6439-40b4-8de7-0130895f3e01"){alert("لا يمكن إخفاء حساب المالك.");return;}const next=!item.is_hidden;if(!confirm(next?"هل تريد إخفاء هذا الحساب عن جميع المستخدمين؟":"هل تريد إظهار هذا الحساب للجميع؟"))return;globalHide.disabled=true;try{await window.seifModerationAction("visibility_update",item.user_id,{hidden:next});item.is_hidden=next;meta.textContent="المعرّف: "+item.user_id+" · آخر ظهور: "+(item.last_seen?lastSeenLabel(item.last_seen):"غير معروف")+" · "+(next?"مخفي عن الجميع":"ظاهر للجميع");globalHide.textContent=next?"إظهار الحساب للجميع":"إخفاء الحساب عن الجميع";await loadPeople();await loadAdminTab("users");status(next?"تم إخفاء الحساب عن الجميع.":"تم إظهار الحساب للجميع.");}catch(error){alert(error.message||"تعذر تغيير ظهور الحساب.");}finally{globalHide.disabled=false;}});
  const selectiveHide=document.createElement("button");selectiveHide.type="button";selectiveHide.className="admin-visibility-button";selectiveHide.textContent="إخفاء عن مستخدم محدد";
  selectiveHide.addEventListener("click",async()=>{selectiveHide.disabled=true;try{const [current,peopleResult]=await Promise.all([window.seifModerationAction("visibility_rule_list",item.user_id),window.seifModerationAction("people_list","admin-people")]);const rules=current.items||[],candidates=(peopleResult.items||[]).filter(p=>p.user_id!==item.user_id&&p.user_id!=="4ce247c3-6439-40b4-8de7-0130895f3e01");if(!candidates.length)throw new Error("لا يوجد مستخدمون آخرون للاختيار.");const options=candidates.map((p,i)=>(i+1)+". "+(p.display_name||"مستخدم")+" — "+p.user_id.slice(0,8)+(rules.some(x=>x.viewer_user_id===p.user_id)?" [مخفي عنه]":"")).join("\n");const answer=prompt("اختر المستخدم الذي تريد إخفاء هذا الحساب عنه أو إظهاره له. اكتب الرقم:\n"+options,"1");if(answer===null)return;const index=Number(answer)-1;if(!Number.isInteger(index)||index<0||index>=candidates.length)throw new Error("اختيار غير صالح.");const viewer=candidates[index],already=rules.some(x=>x.viewer_user_id===viewer.user_id);await window.seifModerationAction("visibility_rule_update",item.user_id,{viewer_user_id:viewer.user_id,hidden:!already});await loadPeople();await loadAdminTab("users");status(already?"تم إظهار الحساب لهذا المستخدم.":"تم إخفاء الحساب عن المستخدم المحدد.");}catch(error){alert(error.message||"تعذر تعديل الإخفاء الانتقائي.");}finally{selectiveHide.disabled=false;}});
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
  if(!targetId&&!targetName){alert("اكتب اسم المستخدم؛ لا تحتاج إلى المعرّف.");return;}
  if(reason.length<3){alert("اكتب سببًا واضحًا للتعليق.");return;}
  suspendButton.disabled=true;
  try{
   if(!targetId){
    const rows=await api("wasel_chat_people?select=user_id,display_name,room_id&room_id=eq."+encodeURIComponent(ROOM)+"&limit=1000");
    const matches=rows.filter(p=>(p.display_name||"").trim().toLocaleLowerCase()===targetName.toLocaleLowerCase());
    if(!matches.length)throw new Error("لم نعثر على حساب بهذا الاسم. تأكد من كتابة الاسم كما يظهر في قائمة الأشخاص.");
    let chosen=matches[0];
    if(matches.length>1){
     const options=matches.map((p,i)=>(i+1)+". "+p.display_name+" — "+p.user_id.slice(0,8)).join("\n");
     const answer=prompt("يوجد أكثر من حساب بهذا الاسم. اختر الرقم الصحيح:\n"+options,"1");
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
   if(!confirm("هل تريد تعليق حساب "+targetName+"؟"))return;
   await window.seifModerationAction("suspend",targetId,{display_name:targetName,reason});
   overlay.querySelector("#ownerTargetUserId").value="";overlay.querySelector("#ownerTargetName").value="";overlay.querySelector("#ownerSuspendReason").value="";
   status("تم تعليق الحساب على الخادم.");await loadAdminCases();
  }catch(error){alert(error.message||"تعذر تعليق الحساب.");}
  finally{suspendButton.disabled=false;}
 });
 const close=()=>overlay.hidden=true;overlay.querySelector(".admin-close").addEventListener("click",close);overlay.addEventListener("click",e=>{if(e.target===overlay)close();});button.addEventListener("click",async()=>{overlay.hidden=false;await loadAdminCases();await loadAdminTab("stats");});
 overlay.querySelectorAll("[data-admin-tab]").forEach(tab=>tab.addEventListener("click",()=>loadAdminTab(tab.dataset.adminTab)));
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
    grantButton.addEventListener("click",async()=>{const targetName=grantInput.value.trim();const badgeType=choices.querySelector('input[name="adminBadgeType"]:checked')?.value||"gold";grantError.hidden=true;if(!targetName){grantError.textContent="اكتب اسم المستخدم أولاً.";grantError.hidden=false;grantInput.focus();return;}const matches=items.filter(p=>(p.display_name||"").trim().toLocaleLowerCase()===targetName.toLocaleLowerCase());if(!matches.length){grantError.textContent="لم نعثر على مستخدم بهذا الاسم. تأكد من كتابته كما يظهر في التطبيق.";grantError.hidden=false;return;}let chosen=matches[0];if(matches.length>1){const options=matches.map((p,i)=>(i+1)+". "+(p.display_name||"مستخدم")+" — "+p.user_id.slice(0,8)).join("\n");const answer=prompt("يوجد أكثر من حساب بهذا الاسم. اختر الرقم الصحيح:\n"+options,"1");const index=Number(answer)-1;if(answer===null||!Number.isInteger(index)||index<0||index>=matches.length)return;chosen=matches[index];}grantButton.disabled=true;try{await window.seifModerationAction("verify",chosen.user_id,{display_name:chosen.display_name||targetName,badge_type:badgeType});await loadPeople();await loadAdminTab("users");status(badgeType==="gold"?"تم منح التوثيق الذهبي.":"تم منح التوثيق الأزرق.");}catch(error){grantError.textContent=error.message||"تعذر منح التوثيق.";grantError.hidden=false;grantButton.disabled=false;}});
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
     verify.addEventListener("click",async()=>{verify.disabled=true;try{await window.seifModerationAction(item.is_verified?"unverify":"verify",item.user_id,{display_name:item.display_name,badge_type:item.badge_type||"blue"});await loadPeople();await loadAdminTab("users");}catch(e){alert(e.message);verify.disabled=false;}});
     const suspend=document.createElement("button");suspend.type="button";suspend.textContent="حظر مؤقت / دائم";
     suspend.addEventListener("click",async()=>{const reason=prompt("سبب الحظر:","مخالفة شروط الاستخدام");if(reason===null)return;const hours=prompt("مدة الحظر بالساعات. اكتب 0 للحظر الدائم:","24");if(hours===null)return;const n=Number(hours);if(!Number.isFinite(n)||n<0||n>8760){alert("أدخل عدد ساعات من 0 إلى 8760.");return;}if(!confirm("تأكيد حظر "+(item.display_name||"هذا المستخدم")+"؟"))return;suspend.disabled=true;try{await window.seifModerationAction("suspend",item.user_id,{display_name:item.display_name,reason,duration_hours:n});await loadAdminCases();await loadAdminTab("users");}catch(e){alert(e.message);suspend.disabled=false;}});
     const remove=document.createElement("button");remove.type="button";remove.textContent="حذف الحساب نهائيًا";remove.className="admin-danger-button";
     remove.addEventListener("click",async()=>{const confirmation=prompt("حذف حساب "+(item.display_name||"هذا المستخدم")+" نهائيًا؟\nاكتب حذف للتأكيد:");if(confirmation!=="حذف")return;if(!confirm("سيتم حذف ملف الحساب وجميع رسائله وسجل تعليقاته. لا يمكن التراجع. هل تتابع؟"))return;remove.disabled=true;try{await window.seifModerationAction("delete_account",item.user_id,{display_name:item.display_name});await loadAdminTab("users");await loadAdminCases();status("تم حذف الحساب وبيانات محادثاته.");}catch(e){alert(e.message||"تعذر حذف الحساب.");remove.disabled=false;}});
     const visibility=document.createElement("button");visibility.type="button";visibility.textContent=item.is_hidden?"إظهار للجميع":"إخفاء عن الجميع";visibility.className="admin-visibility-button";
     visibility.addEventListener("click",async()=>{visibility.disabled=true;try{const next=!item.is_hidden;await window.seifModerationAction("visibility_update",item.user_id,{hidden:next});await loadPeople();await loadAdminTab("users");status(next?"تم إخفاء المستخدم عن الجميع.":"أصبح المستخدم ظاهرًا للجميع.");}catch(e){alert(e.message||"تعذر تغيير ظهور المستخدم.");visibility.disabled=false;}});
     const selective=document.createElement("button");selective.type="button";selective.textContent="إخفاء عن مستخدم محدد";selective.className="admin-visibility-button";selective.addEventListener("click",async()=>{try{const current=await window.seifModerationAction("visibility_rule_list",item.user_id);const rules=current.items||[];const candidates=items.filter(p=>p.user_id!==item.user_id&&p.user_id!=="4ce247c3-6439-40b4-8de7-0130895f3e01");if(!candidates.length){alert("لا يوجد مستخدمون آخرون للاختيار.");return;}const options=candidates.map((p,i)=>(i+1)+". "+(p.display_name||"مستخدم")+" — "+p.user_id.slice(0,8)+(rules.some(x=>x.viewer_user_id===p.user_id)?" [مخفي عنه]":"")).join("\n");const answer=prompt("اختر المستخدم الذي تريد إخفاء هذا الحساب عنه. اكتب الرقم:\n"+options,"1");if(answer===null)return;const index=Number(answer)-1;if(!Number.isInteger(index)||index<0||index>=candidates.length)throw new Error("اختيار غير صالح.");const viewer=candidates[index],already=rules.some(x=>x.viewer_user_id===viewer.user_id);await window.seifModerationAction("visibility_rule_update",item.user_id,{viewer_user_id:viewer.user_id,hidden:!already});await loadAdminTab("users");status(already?"تم إظهار الحساب لهذا المستخدم.":"تم إخفاء الحساب عن المستخدم المحدد.");}catch(e){alert(e.message||"تعذر تعديل الإخفاء الانتقائي.");}});
     const preview=document.createElement("button");preview.type="button";preview.textContent="معاينة الحساب";preview.className="admin-preview-button";preview.addEventListener("click",()=>openOwnerAccountPreview(item));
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
    items.forEach(item=>{const card=document.createElement("article");card.className="admin-case";const h=document.createElement("b");h.textContent=item.reason;const p=document.createElement("p");p.textContent="المبلّغ: "+(namesById[item.reporter_id]||"حساب غير ظاهر")+" · المبلّغ عنه: "+(namesById[item.reported_user_id]||"حساب غير ظاهر");const d=document.createElement("p");d.textContent=item.details||"لا توجد تفاصيل إضافية.";const st=document.createElement("small");st.textContent="الحالة: "+item.status+" · "+new Date(item.created_at).toLocaleString("ar-TN");card.append(h,p,d,st);const controls=document.createElement("div");controls.className="admin-report-actions";[["reviewing","قيد المراجعة"],["resolved","تم الحل"],["dismissed","رفض البلاغ"]].forEach(([v,label])=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.addEventListener("click",async()=>{b.disabled=true;try{await window.seifModerationAction("report_update","admin-report",{report_id:item.id,status:v});await loadAdminTab("reports");}catch(e){alert(e.message);b.disabled=false;}});controls.append(b);});card.append(controls);root.append(card);});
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
    const saveCore=document.createElement("button");saveCore.type="button";saveCore.textContent="حفظ إعدادات التطبيق";saveCore.addEventListener("click",async()=>{saveCore.disabled=true;try{for(const [key,value] of [["maintenance_mode",maintenance.checked],["reports_enabled",reports.checked],["maintenance_message",area.value.trim()]])await window.seifModerationAction("settings_set","admin-setting",{setting_key:key,setting_value:value});alert("تم حفظ إعدادات التحكم العام.");}catch(e){alert(e.message||"تعذر حفظ الإعدادات.");}finally{saveCore.disabled=false;}});section.append(saveCore);root.append(section);
    const note=document.createElement("small");note.textContent="إيقاف البلاغات مطبّق من الخادم. وضع الصيانة هنا تنبيه عام فقط وليس إيقافًا كاملاً للخدمة.";root.append(note);
    const links=existing.support_links&&typeof existing.support_links==="object"?existing.support_links:{};
    const supportLabel=document.createElement("label");supportLabel.textContent="رابط الدعم الفني";const support=document.createElement("input");support.type="url";support.placeholder="https://…";support.value=links.support||"";supportLabel.append(support);root.append(supportLabel);
    const telegramLabel=document.createElement("label");telegramLabel.textContent="قناة تيليجرام";const telegram=document.createElement("input");telegram.type="url";telegram.placeholder="https://t.me/…";telegram.value=links.telegram||"";telegramLabel.append(telegram);root.append(telegramLabel);
    const saveLinks=document.createElement("button");saveLinks.type="button";saveLinks.textContent="حفظ روابط التواصل";saveLinks.addEventListener("click",async()=>{saveLinks.disabled=true;try{const valid=u=>!u||/^https:\/\//i.test(u);if(!valid(support.value.trim())||!valid(telegram.value.trim()))throw new Error("استخدم روابط HTTPS صحيحة.");await window.seifModerationAction("settings_set","admin-links",{setting_key:"support_links",setting_value:{support:support.value.trim(),telegram:telegram.value.trim()}});alert("تم حفظ روابط التواصل.");}catch(e){alert(e.message);}finally{saveLinks.disabled=false;}});root.append(saveLinks);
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
    if(item.is_suspended){const approve=document.createElement("button");approve.type="button";approve.className="admin-approve";approve.textContent="الموافقة ورفع الحظر";approve.addEventListener("click",async()=>{if(!confirm("هل توافق على رفع التعليق عن "+(item.display_name||"هذا الحساب")+"؟"))return;approve.disabled=true;try{await window.seifModerationAction("approve",item.user_id);await loadAdminCases();}catch(err){alert(err.message);approve.disabled=false;}});article.appendChild(approve);}
    root.appendChild(article);
   });
  }catch(error){root.textContent=error.message||"تعذر تحميل لوحة الإدارة.";}
 }
}
(async function setupSeifOwnerTools(){
 try{
  const client=await loadSeifOwnerClient();const {data:{session}}=await client.auth.getSession();
  if(!session?.user||session.user.id!=="4ce247c3-6439-40b4-8de7-0130895f3e01")return;
  const {data:role,error}=await client.from("seif_admin_roles").select("role,gold_device_id").eq("user_id",session.user.id).maybeSingle();
  if(error||role?.role!=="owner")return;
  window.seifIsOwner=true;
  createOwnerPanel(role.gold_device_id);
  await loadPeople();
  try{await window.seifModerationAction("verify",myId,{display_name:currentName()||"Seif"});}catch(verifyError){console.warn("Owner profile verification could not be synced",verifyError);}
 }catch(error){console.warn("Owner panel is not available",error);}
})();
