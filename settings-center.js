/* Seif Messages settings center — local preferences and working shortcuts. */
(function(){
 const PREFS_KEY="seif-messages-settings-v1";
 const defaults={
  privacyLastSeen:"nobody",privacyPhoto:"everyone",privacyAbout:"everyone",privacyStatus:"contacts",readReceipts:true,
  disappearingMessages:"off",groupPrivacy:"everyone",callPrivacy:"contacts",blockUnknown:false,linkPreviews:false,
  chatTheme:"system",chatWallpaper:"classic",mediaQuality:"high",autoDownload:"wifi",spellcheck:true,emojiReplace:false,enterToSend:true,autoPlayMedia:true,
  notifyMessages:true,notifyGroups:true,notifyStatus:true,notifyCalls:true,notifyPreviews:true,outgoingSounds:false,backgroundSync:true,
  callRingtone:true,callVibration:false,protectCallIp:false
 };
 let prefs=readPrefs(),activePage="privacy",overlay=null,main=null;
 function readPrefs(){try{return Object.assign({},defaults,JSON.parse(localStorage.getItem(PREFS_KEY)||"{}"));}catch(e){return {...defaults};}}
 function savePrefs(){localStorage.setItem(PREFS_KEY,JSON.stringify(prefs));}
 function el(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
 const pages={
  privacy:{title:"الخصوصية",description:"تحكم في المعلومات التي تشاركها وكيفية التواصل معك.",groups:[
   {title:"من يستطيع رؤية معلوماتي الشخصية",items:[
    {label:"آخر ظهور ومتصل الآن",desc:"حدد من يمكنه معرفة وقت نشاطك.",key:"privacyLastSeen",type:"select",options:[["everyone","الجميع"],["contacts","جهات اتصالي"],["nobody","لا أحد"]]},
    {label:"صورة الملف الشخصي",key:"privacyPhoto",type:"select",options:[["everyone","الجميع"],["contacts","جهات اتصالي"],["nobody","لا أحد"]]},
    {label:"حول",key:"privacyAbout",type:"select",options:[["everyone","الجميع"],["contacts","جهات اتصالي"],["nobody","لا أحد"]]},
    {label:"الحالة",key:"privacyStatus",type:"select",options:[["everyone","الجميع"],["contacts","جهات اتصالي"],["nobody","لا أحد"]]},
    {label:"مؤشرات قراءة الرسائل",desc:"اعرض تأكيد قراءة الرسائل.",key:"readReceipts",type:"toggle"}
   ]},
   {title:"الرسائل ذاتية الاختفاء",items:[
    {label:"مؤقت الرسائل التلقائي",desc:"التفضيل الافتراضي للمحادثات الجديدة.",key:"disappearingMessages",type:"select",options:[["off","متوقفة"],["24h","بعد 24 ساعة"],["7d","بعد 7 أيام"],["90d","بعد 90 يومًا"]]},
    {label:"المجموعات",key:"groupPrivacy",type:"select",options:[["everyone","الجميع"],["contacts","جهات اتصالي"],["nobody","لا أحد"]]},
    {label:"المكالمات",key:"callPrivacy",type:"select",options:[["everyone","الجميع"],["contacts","جهات اتصالي"],["nobody","لا أحد"]]},
    {label:"قفل التطبيق",desc:"استخدم قفل التطبيق الموجود لحماية فتح التطبيق على هذا الجهاز.",type:"action",action:"lock"}
   ]},
   {title:"إعدادات متقدمة",items:[
    {label:"حظر الرسائل الواردة من حسابات مجهولة",desc:"تفضيل محلي؛ يحتاج إلى تطبيق خادمي حتى يمنع وصول الرسائل فعليًا.",key:"blockUnknown",type:"toggle"},
    {label:"حماية عنوان IP خلال المكالمات",desc:"غير مفعّلة بعد. تتطلب خادم TURN وسياسة ترحيل إجبارية قبل اعتبار عنوان IP محميًا.",key:"protectCallIp",type:"toggle",disabled:true},
    {label:"إيقاف تشغيل معاينات الروابط",desc:"احفظ تفضيل إخفاء معاينات الروابط.",key:"linkPreviews",type:"toggle"}
   ]}
  ]},
  chats:{title:"الدردشات",description:"خصص مظهر المحادثات وطريقة الكتابة وتنزيل الوسائط.",groups:[
   {title:"عرض",items:[
    {label:"السمة",desc:"الوضع الافتراضي للنظام أو اختيار يدوي.",key:"chatTheme",type:"select",options:[["system","الوضع الافتراضي للنظام"],["light","فاتح"],["dark","داكن"]]},
    {label:"السمة الافتراضية للدردشة",key:"chatWallpaper",type:"select",options:[["classic","كلاسيكي هادئ"],["dark","داكن"],["ocean","أزرق محيطي"],["aurora","شفق متحرك"]]}
   ]},
   {title:"إعدادات الدردشة",items:[
    {label:"جودة تحميل الوسائط",key:"mediaQuality",type:"select",options:[["data","توفير البيانات"],["standard","قياسي"],["high","جودة عالية"]]},
    {label:"جودة التنزيل التلقائي",key:"autoDownload",type:"select",options:[["never","عدم التنزيل تلقائيًا"],["wifi","عند استخدام Wi-Fi"],["always","دائمًا"]]},
    {label:"تدقيق إملائي",desc:"تدقيق إملائي أثناء الكتابة.",key:"spellcheck",type:"toggle"},
    {label:"استبدال نص برمز تعبيري",desc:"تفضيل محفوظ؛ يحتاج إلى ربطه بمحرر الرسائل.",key:"emojiReplace",type:"toggle"},
    {label:"مفتاح Enter للإرسال",desc:"استخدم Enter لإرسال الرسالة عند تفعيل هذا الخيار.",key:"enterToSend",type:"toggle"},
    {label:"تشغيل الصور المتحركة تلقائيًا",desc:"تفضيل تشغيل GIF والوسائط المتحركة.",key:"autoPlayMedia",type:"toggle"}
   ]}
  ]},
  notifications:{title:"الإشعارات",description:"اختر التنبيهات التي تريد استقبالها على هذا الجهاز.",groups:[
   {title:"أنواع الإشعارات",items:[
    {label:"الرسائل",desc:"إشعارات الرسائل الفردية.",key:"notifyMessages",type:"toggle"},
    {label:"المجموعات",desc:"إشعارات رسائل المجموعات.",key:"notifyGroups",type:"toggle"},
    {label:"الحالة",desc:"إشعارات تحديثات الحالة.",key:"notifyStatus",type:"toggle"},
    {label:"المكالمات",desc:"إشعارات المكالمات الواردة والفائتة.",key:"notifyCalls",type:"toggle"}
   ]},
   {title:"خيارات إضافية",items:[
    {label:"عرض المعاينات",desc:"معاينة نص الرسالة في إشعارات المتصفح.",key:"notifyPreviews",type:"toggle"},
    {label:"تشغيل أصوات للرسائل الصادرة",key:"outgoingSounds",type:"toggle"},
    {label:"مزامنة الخلفية",desc:"تعتمد على دعم المتصفح وإعدادات الطاقة.",key:"backgroundSync",type:"toggle"},
    {label:"إرسال إشعار تجريبي",desc:"اختبر إذن الإشعارات على هذا الجهاز.",type:"action",action:"test-notification"}
   ]}
  ]},
  calls:{title:"المكالمات",description:"إعدادات الصوت والفيديو وسلوك الاتصال.",groups:[
   {title:"الصوت والتنبيهات",items:[
    {label:"نغمة المكالمات الواردة",desc:"استخدم النغمة المحفوظة في إعدادات الملف الشخصي.",key:"callRingtone",type:"toggle"},
    {label:"الاهتزاز",desc:"يعمل فقط على الأجهزة والمتصفحات التي تدعم الاهتزاز.",key:"callVibration",type:"toggle"},
    {label:"سجل المكالمات",desc:"افتح سجل المكالمات المحفوظ في المحادثات.",type:"action",action:"history"}
   ]},
   {title:"جودة الاتصال والخصوصية",items:[
    {label:"حماية عنوان IP خلال المكالمات",desc:"غير متاحة قبل إعداد TURN relay إجباري على الخادم. لن نعرضها كحماية فعالة الآن.",key:"protectCallIp",type:"toggle",disabled:true},
    {label:"اختبار الميكروفون والكاميرا",desc:"ابدأ مكالمة اختبارية من داخل محادثة بعد اختيار جهة اتصال.",type:"action",action:"devices"}
   ]}
  ]},
  shortcuts:{title:"اختصارات لوحة المفاتيح",description:"الاختصارات التالية تعمل في نسخة الويب على الكمبيوتر.",groups:[
   {title:"التنقل والمحادثات",items:[
    {label:"بحث داخل المحادثة",type:"shortcut",keys:["Ctrl","Shift","F"]},
    {label:"محادثة جديدة / اختيار شخص",type:"shortcut",keys:["Ctrl","Alt","N"]},
    {label:"الدردشة السابقة",type:"shortcut",keys:["Ctrl","Alt","Shift","["]},
    {label:"الدردشة التالية",type:"shortcut",keys:["Ctrl","Alt","Shift","]"]},
    {label:"كتم المحادثة الحالية",type:"shortcut",keys:["Ctrl","Alt","Shift","M"]},
    {label:"سجل المكالمات",type:"shortcut",keys:["Ctrl","Alt","H"]},
    {label:"الإعدادات",type:"shortcut",keys:["Ctrl","Alt",","]},
    {label:"لوحة الرموز التعبيرية",type:"shortcut",keys:["Ctrl","Alt","E"]},
    {label:"إغلاق النافذة أو العودة",type:"shortcut",keys:["Escape"]}
   ]}
  ]}
 };
 function ensure(){
  if(overlay)return;
  const style=document.createElement("link");style.rel="stylesheet";style.href="settings-center.css";document.head.appendChild(style);
  overlay=el("div","settings-hub-overlay");overlay.id="settingsHub";overlay.hidden=true;
  const panel=el("section","settings-hub-panel");panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");panel.setAttribute("aria-labelledby","settingsHubTitle");
  const head=el("header","settings-hub-head");const brand=el("div","settings-hub-brand");brand.append(el("span","settings-hub-mark","S"),el("div","", "SEIF MESSAGES"));
  const title=el("h2","","الإعدادات");title.id="settingsHubTitle";
  const close=el("button","settings-hub-close","×");close.type="button";close.setAttribute("aria-label","إغلاق");close.addEventListener("click",closeHub);
  head.append(brand,title,close);
  const body=el("div","settings-hub-body"),nav=el("nav","settings-hub-nav");nav.setAttribute("aria-label","أقسام الإعدادات");
  [["privacy","الخصوصية"],["chats","الدردشات"],["notifications","الإشعارات"],["calls","المكالمات"],["shortcuts","اختصارات لوحة المفاتيح"]].forEach(([key,label])=>{const b=el("button","settings-nav-item",label);b.type="button";b.dataset.page=key;b.addEventListener("click",()=>render(key));nav.appendChild(b);});
  main=el("main","settings-hub-content");body.append(nav,main);panel.append(head,body);overlay.append(panel);
  overlay.addEventListener("click",e=>{if(e.target===overlay)closeHub();});document.body.append(overlay);
 }
 function controlRow(item){
  const row=el("div","settings-pref-row"),copy=el("div","settings-pref-copy"),label=el("strong","",item.label);copy.append(label);
  if(item.desc)copy.append(el("small","",item.desc));
  row.append(copy);
  if(item.type==="toggle"){
   const input=el("input","settings-switch");input.type="checkbox";input.checked=!!prefs[item.key];input.disabled=!!item.disabled;input.setAttribute("aria-label",item.label);input.addEventListener("change",()=>savePref(item.key,input.checked));row.append(input);
  }else if(item.type==="select"){
   const select=el("select","settings-select");select.setAttribute("aria-label",item.label);item.options.forEach(([value,label])=>select.add(new Option(label,value)));select.value=prefs[item.key]??item.options[0][0];select.addEventListener("change",()=>savePref(item.key,select.value));row.append(select);
  }else if(item.type==="shortcut"){
   const keys=el("div","settings-keycaps");item.keys.forEach(k=>keys.append(el("kbd","",k)));row.append(keys);
  }else if(item.type==="action"){
   const button=el("button","settings-action",item.action==="test-notification"?"إرسال":item.action==="history"?"فتح السجل":item.action==="lock"?"إعداد القفل":item.action==="devices"?"طريقة الاختبار":"فتح");button.type="button";button.addEventListener("click",()=>runAction(item.action));row.append(button);
  }
  return row;
 }
 function render(page){
  if(!pages[page])return;activePage=page;ensure();prefs=readPrefs();
  overlay.querySelectorAll(".settings-nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
  main.replaceChildren();const spec=pages[page];main.append(el("h2","settings-page-title",spec.title),el("p","settings-page-description",spec.description));
  spec.groups.forEach(group=>{const section=el("section","settings-pref-group");section.append(el("h3","",group.title));group.items.forEach(item=>section.append(controlRow(item)));main.append(section);});
  if(page==="privacy"){const note=el("p","settings-security-note","ملاحظة: خيارات الرؤية والحظر هنا تُحفظ كتفضيلات محلية. لن نعتبرها حماية فعلية على جميع الأجهزة قبل ربطها بسياسات الخادم.");main.append(note);renderBlockedContacts();}
  if(page==="calls"){main.append(el("p","settings-security-note","المكالمات الحالية تعمل عبر Jitsi. حماية عنوان IP تحتاج TURN relay مُدارًا من الخادم؛ التبديل معطّل حتى لا يعطيك إحساسًا زائفًا بالحماية."));}
  if(page==="shortcuts"){main.append(el("p","settings-security-note","الاختصارات أعلاه هي الاختصارات المنفّذة حاليًا. سيتم إضافة أرشفة الدردشات والمجموعات والملصقات عند توفر هذه الوظائف داخل التطبيق."));}
 }
 function renderBlockedContacts(){
  const list=(()=>{try{return JSON.parse(localStorage.getItem("wasel-blocked-v1")||"[]");}catch(e){return [];}})();
  const section=el("section","settings-pref-group"),title=el("h3","","جهات الاتصال المحظورة");section.append(title);
  if(!list.length)section.append(el("p","settings-muted","لا توجد جهات اتصال محظورة على هذا الجهاز."));
  else list.forEach(id=>section.append(el("div","settings-blocked-item",String(id).slice(0,8)+"…")));
  main.append(section);
 }
 function savePref(key,value){
  prefs[key]=value;savePrefs();
  if(key==="spellcheck"){const input=document.getElementById("messageText");if(input)input.spellcheck=!!value;}
  if(key==="notifyMessages"||key==="notifyGroups"||key==="notifyStatus"||key==="notifyCalls"){
   localStorage.setItem("wasel-chat-notify-v1",(prefs.notifyMessages||prefs.notifyGroups||prefs.notifyStatus||prefs.notifyCalls)?"on":"off");
  }
  if(key==="outgoingSounds")localStorage.setItem("wasel-chat-sound-v1",value?"on":"off");
  if(key==="chatTheme"&&typeof window.applyMode==="function"){const mode=value==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):value;window.applyMode(mode);}
  const status=document.getElementById("callStatus");if(status)status.textContent="تم حفظ الإعداد.";
 }
 async function runAction(action){
  if(action==="test-notification"){
   if(!("Notification" in window)){alert("هذا المتصفح لا يدعم إشعارات النظام.");return;}
   let permission=Notification.permission;if(permission==="default")permission=await Notification.requestPermission();
   if(permission==="granted"){new Notification("SEIF MESSAGES",{body:"هذا إشعار تجريبي. الإشعارات تعمل على هذا الجهاز."});}
   else alert("لم يتم السماح بالإشعارات. فعّلها من إعدادات المتصفح.");
  }else if(action==="history"){if(typeof window.openCallsHistory==="function")window.openCallsHistory();else document.querySelector('[data-fab-action="history"]')?.click();}
  else if(action==="lock"){document.querySelector('[data-lock-action]')?.click();alert("يمكنك ضبط قفل التطبيق من إعدادات الحساب إذا كانت الميزة مفعّلة.");}
  else if(action==="devices"){alert("افتح محادثة مع شخص، ثم اضغط زر المكالمة الصوتية أو الفيديو. سيطلب المتصفح إذن الميكروفون أو الكاميرا.");}
 }
 function closeHub(){if(overlay)overlay.hidden=true;}
 window.openSettingsHub=function(){ensure();prefs=readPrefs();const message=document.getElementById("messageText");if(message)message.spellcheck=!!prefs.spellcheck;const notify=document.getElementById("notifySetting");if(notify)notify.checked=!!(prefs.notifyMessages||prefs.notifyGroups||prefs.notifyStatus||prefs.notifyCalls);overlay.hidden=false;render(activePage);};
 window.closeSettingsHub=closeHub;
 document.addEventListener("keydown",event=>{
  if(event.target&&event.target.id==="messageText"&&event.key==="Enter"&&!event.shiftKey&&prefs.enterToSend===false){event.preventDefault();return;}
  if(event.key==="Escape"){if(overlay&&!overlay.hidden){closeHub();event.preventDefault();return;}if(typeof window.mobileBack==="function"&&document.body.classList.contains("mobile-chat-open")){window.mobileBack();return;}}
  if(event.target&&/INPUT|TEXTAREA|SELECT/.test(event.target.tagName))return;
  const ctrl=event.ctrlKey||event.metaKey,alt=event.altKey,shift=event.shiftKey;
  if(ctrl&&shift&&event.code==="KeyF"){const menu=document.getElementById("chatMenu"),input=document.getElementById("messageSearchInput");if(menu&&input){menu.hidden=false;input.focus();event.preventDefault();}}
  else if(ctrl&&alt&&event.code==="KeyN"){document.getElementById("newChatShortcut")?.click();event.preventDefault();}
  else if(ctrl&&alt&&event.code==="Comma"){window.openSettingsHub();event.preventDefault();}
  else if(ctrl&&alt&&event.code==="KeyE"){document.getElementById("emojiPicker")?.click();event.preventDefault();}
  else if(ctrl&&alt&&shift&&event.code==="KeyM"){
   try{if(typeof selectedId!=="undefined"&&selectedId){const map=JSON.parse(localStorage.getItem("wasel-chat-muted-v1")||"{}");map[selectedId]=!map[selectedId];localStorage.setItem("wasel-chat-muted-v1",JSON.stringify(map));const button=document.getElementById("muteChat");if(button)button.textContent=map[selectedId]?"إلغاء كتم المحادثة":"كتم الإشعارات";}}catch(e){}event.preventDefault();
  }else if(ctrl&&alt&&event.code==="KeyH"){document.querySelector('[data-fab-action="history"]')?.click();event.preventDefault();}
  else if(ctrl&&alt&&shift&&(event.code==="BracketLeft"||event.code==="BracketRight")){
   try{if(typeof people!=="undefined"&&typeof selectedId!=="undefined"&&people.length){const index=people.findIndex(p=>p.user_id===selectedId),step=event.code==="BracketRight"?1:-1,next=people[(Math.max(0,index)+step+people.length)%people.length];if(next&&typeof selectPerson==="function")selectPerson(next.user_id);}}catch(e){}event.preventDefault();
  }
 });
})();
