import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL")!,anonKey=Deno.env.get("SUPABASE_ANON_KEY")!,serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const adminDb=createClient(url,serviceKey,{auth:{persistSession:false}});
 let body:Record<string,unknown>;try{body=await req.json();}catch{return json({error:"Invalid JSON"},400);}
 const action=String(body.action||""),userId=String(body.user_id||"").trim();
 if(!userId||userId.length<8||userId.length>100)return json({error:"معرّف الحساب غير صالح."},400);

 if(action==="report"){
  const {data:reportSetting}=await adminDb.from("seif_app_settings").select("setting_value").eq("setting_key","reports_enabled").maybeSingle();
  if(reportSetting?.setting_value===false)return json({error:"إرسال البلاغات متوقف مؤقتًا من إدارة التطبيق."},403);
  const target=String(body.reported_user_id||"").trim(),reason=String(body.reason||"").trim(),details=String(body.details||"").trim();
  if(target.length<8||target.length>100||target===userId)return json({error:"بيانات البلاغ غير صالحة."},400);
  if(reason.length<3||reason.length>120||details.length>2000)return json({error:"تحقق من سبب البلاغ والتفاصيل."},400);
  const since=new Date(Date.now()-24*60*60*1000).toISOString();
  const {count}=await adminDb.from("wasel_user_reports").select("id",{count:"exact",head:true}).eq("reporter_id",userId).eq("reported_user_id",target).gte("created_at",since);
  if((count||0)>=3)return json({error:"وصلت إلى الحد اليومي للبلاغات على هذا المستخدم."},429);
  const {count:dailyCount}=await adminDb.from("wasel_user_reports").select("id",{count:"exact",head:true}).eq("reporter_id",userId).gte("created_at",since);
  if((dailyCount||0)>=10)return json({error:"وصلت إلى الحد اليومي لإرسال البلاغات. إذا كانت هناك حالة طارئة تواصل مع الدعم مباشرة."},429);
  const {error}=await adminDb.from("wasel_user_reports").insert({reporter_id:userId,reported_user_id:target,reason,details:details||null});
  if(error)return json({error:"تعذر إرسال البلاغ."},500);
  return json({ok:true});
 }
 if(action==="public_settings"){
  const {data:settings,error}=await adminDb.from("seif_app_settings").select("setting_key,setting_value").in("setting_key",["maintenance_message","maintenance_mode","reports_enabled","support_links"]);
  if(error)return json({error:"تعذر تحميل إعدادات التطبيق."},500);
  const values=Object.fromEntries((settings||[]).map(x=>[x.setting_key,x.setting_value]));
  const {data:hiddenRules,error:hiddenError}=await adminDb.from("wasel_user_visibility_rules").select("hidden_user_id").eq("viewer_user_id",userId);
  if(hiddenError)return json({error:"تعذر تحميل إعدادات الخصوصية."},500);
  const maintenance=values.maintenance_mode===true;
  const message=typeof values.maintenance_message==="string"?values.maintenance_message:"";
  return json({announcement:maintenance?(message||"التطبيق في وضع الصيانة؛ قد تتأثر بعض الخدمات."):"",supportLinks:values.support_links||{},reportsEnabled:values.reports_enabled!==false,hiddenUserIds:(hiddenRules||[]).map(x=>x.hidden_user_id)});
 }
 if(action==="status"){
  const {data,error}=await adminDb.from("wasel_account_moderation").select("user_id,is_suspended,suspension_reason,appeal_at,suspension_until,suspension_type").eq("user_id",userId).maybeSingle();
  if(error)return json({error:"تعذر التحقق من حالة الحساب."},500);
  if(data?.is_suspended&&data.suspension_until&&new Date(data.suspension_until).getTime()<=Date.now()){
   await adminDb.from("wasel_account_moderation").update({is_suspended:false,resolved_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("user_id",userId);
   data.is_suspended=false;
  }
  return json({moderation:data?{...data,appeal_submitted:Boolean(data.appeal_at)}:null});
 }
 if(action==="appeal"){
  const appeal=String(body.appeal_text||"").trim();
  if(appeal.length<10||appeal.length>2000)return json({error:"اكتب شرحًا من 10 إلى 2000 حرف."},400);
  const {data:current,error:readError}=await adminDb.from("wasel_account_moderation").select("is_suspended,appeal_at").eq("user_id",userId).maybeSingle();
  if(readError)return json({error:"تعذر التحقق من حالة التعليق."},500);
  if(!current?.is_suspended)return json({error:"هذا الحساب غير معلّق."},409);
  if(current.appeal_at)return json({error:"سبق أن أرسلت اعتراضًا. انتظر مراجعته."},409);
  const {error}=await adminDb.from("wasel_account_moderation").update({appeal_text:appeal,appeal_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("user_id",userId).eq("is_suspended",true).is("appeal_at",null);
  if(error)return json({error:"تعذر إرسال الاعتراض."},500);
  return json({ok:true,message:"وصل اعتراضك وسيبقى الحساب معلّقًا حتى مراجعته."});
 }
 const authorization=req.headers.get("Authorization")||"",token=authorization.replace(/^Bearer\s+/i,"");
 if(!token||token===anonKey)return json({error:"يلزم التحقق من جلسة المالك."},401);
 const authClient=createClient(url,anonKey,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:authData,error:authError}=await authClient.auth.getUser(token);
 if(authError||authData.user?.id!=="4ce247c3-6439-40b4-8de7-0130895f3e01"||authData.user?.is_anonymous===true)return json({error:"يلزم تسجيل دخول المالك بحساب موثّق غير مجهول."},403);
 const {data:role,error:roleError}=await adminDb.from("seif_admin_roles").select("role").eq("user_id",authData.user.id).maybeSingle();
 if(roleError||role?.role!=="owner")return json({error:"صلاحية المالك غير مؤكدة."},403);

 const writeAudit=async(event:string,target:string|null,details:Record<string,unknown>={})=>{
  const {error}=await adminDb.from("seif_admin_audit_log").insert({actor_user_id:authData.user!.id,action:event,target_user_id:target,details});
  if(error)console.error("audit write failed",error.message);
 };
 if(action==="account_messages_preview"){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId))return json({error:"معرّف الحساب غير صالح."},400);
  if(userId==="4ce247c3-6439-40b4-8de7-0130895f3e01")return json({error:"لا يمكن معاينة سجل حساب المالك بهذه الأداة."},403);
  const {data:target,error:targetError}=await adminDb.from("wasel_chat_people").select("user_id,display_name").eq("user_id",userId).eq("room_id","wasel-friends").maybeSingle();
  if(targetError)return json({error:"تعذر التحقق من الحساب."},500);
  if(!target)return json({error:"الحساب غير موجود."},404);
  const {data,error}=await adminDb.from("wasel_chat_messages").select("id,sender_id,sender_name,recipient_id,body,created_at,image_data,audio_data,room_id").eq("room_id","wasel-friends").or("sender_id.eq."+userId+",recipient_id.eq."+userId).order("created_at",{ascending:false}).limit(200);
  if(error)return json({error:"تعذر تحميل سجل الرسائل."},500);
  const items=(data||[]).reverse();
  await writeAudit("account_messages_preview",userId,{message_count:items.length,read_only:true});
  return json({items,read_only:true,account:{user_id:target.user_id,display_name:target.display_name}});
 }
 if(action==="account_reports_preview"){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId))return json({error:"معرّف الحساب غير صالح."},400);
  if(userId==="4ce247c3-6439-40b4-8de7-0130895f3e01")return json({error:"لا يمكن عرض بلاغات حساب المالك بهذه الأداة."},403);
  const {data,error}=await adminDb.from("wasel_user_reports").select("id,reporter_id,reported_user_id,reason,details,status,created_at,updated_at,admin_note").or("reporter_id.eq."+userId+",reported_user_id.eq."+userId).order("created_at",{ascending:false}).limit(100);
  if(error)return json({error:"تعذر تحميل البلاغات المرتبطة بالحساب."},500);
  await writeAudit("account_reports_preview",userId,{report_count:(data||[]).length,read_only:true});
  return json({items:data||[],read_only:true});
 }
 if(action==="stats"){
  const [peopleCount,messagesCount,callCount,reportCount,moderationCount]=await Promise.all([
   adminDb.from("wasel_chat_people").select("user_id",{count:"exact",head:true}),
   adminDb.from("wasel_chat_messages").select("id",{count:"exact",head:true}),
   adminDb.from("wasel_chat_messages").select("id",{count:"exact",head:true}).like("body","[[SEIF_CALL_LOG]]%"),
   adminDb.from("wasel_user_reports").select("id",{count:"exact",head:true}).eq("status","pending"),
   adminDb.from("wasel_account_moderation").select("user_id",{count:"exact",head:true}).eq("is_suspended",true)
  ]);
  if(peopleCount.error||messagesCount.error||callCount.error||reportCount.error||moderationCount.error)return json({error:"تعذر تحميل الإحصائيات."},500);
  return json({stats:{registeredBrowserIds:peopleCount.count||0,messages:messagesCount.count||0,callLogEntries:callCount.count||0,pendingReports:reportCount.count||0,suspendedIds:moderationCount.count||0}});
 }
 if(action==="reports_list"){
  const {data,error}=await adminDb.from("wasel_user_reports").select("*").order("created_at",{ascending:false}).limit(300);
  if(error)return json({error:"تعذر تحميل البلاغات."},500);
  return json({items:data||[]});
 }
 if(action==="report_update"){
  const reportId=String(body.report_id||"").trim(),statusValue=String(body.status||""),note=String(body.admin_note||"").trim().slice(0,1000);
  if(!reportId||!["reviewing","resolved","dismissed"].includes(statusValue))return json({error:"بيانات تحديث البلاغ غير صالحة."},400);
  const {data,error}=await adminDb.from("wasel_user_reports").update({status:statusValue,admin_note:note||null,updated_at:new Date().toISOString(),resolved_at:statusValue==="resolved"||statusValue==="dismissed"?new Date().toISOString():null}).eq("id",reportId).select("id,reported_user_id,status").maybeSingle();
  if(error||!data)return json({error:"تعذر تحديث البلاغ."},500);
  await writeAudit("report_"+statusValue,data.reported_user_id,{report_id:reportId,admin_note:note});
  return json({ok:true});
 }
 if(action==="audit_list"){
  const {data,error}=await adminDb.from("seif_admin_audit_log").select("id,actor_user_id,action,target_user_id,details,created_at").order("created_at",{ascending:false}).limit(100);
  if(error)return json({error:"تعذر تحميل سجل الإدارة."},500);
  return json({items:data||[]});
 }
 if(action==="settings_get"){
  const {data,error}=await adminDb.from("seif_app_settings").select("setting_key,setting_value,updated_at").order("setting_key");
  if(error)return json({error:"تعذر تحميل إعدادات التطبيق."},500);
  return json({items:data||[]});
 }
 if(action==="settings_set"){
  const key=String(body.setting_key||"").trim(),value=body.setting_value;
  if(!/^[a-z0-9_]{2,80}$/.test(key)||value===undefined)return json({error:"قيمة الإعداد غير صالحة."},400);
  const {error}=await adminDb.from("seif_app_settings").upsert({setting_key:key,setting_value:value,updated_by:authData.user!.id,updated_at:new Date().toISOString()},{onConflict:"setting_key"});
  if(error)return json({error:"تعذر حفظ الإعداد."},500);
  await writeAudit("setting_updated",null,{setting_key:key});
  return json({ok:true});
 }
 if(action==="gold_device_update"){await writeAudit("gold_device_"+String(body.device_action||"updated"),userId,{});return json({ok:true});}
 if(action==="list"){
  const {data,error}=await adminDb.from("wasel_account_moderation").select("*").order("updated_at",{ascending:false}).limit(300);
  if(error)return json({error:"تعذر تحميل قائمة التعليقات."},500);
  const ids=(data||[]).map(x=>x.user_id);
  const {data:verified}=ids.length?await adminDb.from("wasel_user_verifications").select("user_id,verified_at,badge_type").in("user_id",ids):{data:[]};
  const verifiedById=new Map((verified||[]).map(x=>[x.user_id,x.badge_type||"blue"]));
  return json({items:(data||[]).map(x=>({...x,is_hidden:Boolean(x.is_hidden),is_verified:verifiedById.has(x.user_id),badge_type:verifiedById.get(x.user_id)||null}))});
 }
 if(action==="verify"){
  const name=String(body.display_name||"مستخدم").trim().slice(0,80)||"مستخدم";
  const badgeType=String(body.badge_type||"blue");
  if(!["gold","blue"].includes(badgeType))return json({error:"نوع شارة التوثيق غير صالح."},400);
  const {error}=await adminDb.from("wasel_user_verifications").upsert({user_id:userId,display_name:name,badge_type:badgeType,verified_by:authData.user!.id,verified_at:new Date().toISOString()},{onConflict:"user_id"});
  if(error)return json({error:"تعذر توثيق الحساب."},500);
  const {error:personError}=await adminDb.from("wasel_chat_people").update({is_verified:true,badge_type:badgeType}).eq("user_id",userId);
  if(personError)return json({error:"تم تسجيل التوثيق لكن تعذر تحديث شارة الحساب."},500);
  await writeAudit("account_verified",userId,{display_name:name,badge_type:badgeType});
  return json({ok:true,verified:true,badge_type:badgeType});
 }
 if(action==="unverify"){
  const {error}=await adminDb.from("wasel_user_verifications").delete().eq("user_id",userId);
  if(error)return json({error:"تعذر إزالة التوثيق."},500);
  await adminDb.from("wasel_chat_people").update({is_verified:false,badge_type:"blue"}).eq("user_id",userId);
  await writeAudit("account_unverified",userId,{});
  return json({ok:true,verified:false});
 }
 if(action==="visibility_update"){
  const hidden=body.hidden===true;
  if(userId==="4ce247c3-6439-40b4-8de7-0130895f3e01")return json({error:"لا يمكن إخفاء حساب المالك."},403);
  const {data,error}=await adminDb.from("wasel_chat_people").update({is_hidden:hidden}).eq("user_id",userId).select("user_id,is_hidden").maybeSingle();
  if(error||!data)return json({error:"تعذر تحديث ظهور الحساب. تأكد أن ترحيل is_hidden مطبق."},500);
  await writeAudit(hidden?"account_hidden_globally":"account_unhidden_globally",userId,{is_hidden:hidden});
  return json({ok:true,is_hidden:Boolean(data.is_hidden)});
 }
 if(action==="visibility_rule_list"){
  const {data,error}=await adminDb.from("wasel_user_visibility_rules").select("viewer_user_id,created_at").eq("hidden_user_id",userId).order("created_at",{ascending:false}).limit(500);
  if(error)return json({error:"تعذر تحميل قواعد الإخفاء."},500);
  return json({items:data||[]});
 }
 if(action==="visibility_rule_update"){
  const viewer=String(body.viewer_user_id||"").trim(),hidden=body.hidden===true;
  if(userId==="4ce247c3-6439-40b4-8de7-0130895f3e01"||viewer==="4ce247c3-6439-40b4-8de7-0130895f3e01")return json({error:"لا يمكن تطبيق إخفاء انتقائي على حساب المالك."},403);
  if(viewer.length<8||viewer.length>100||viewer===userId)return json({error:"معرّف المستخدم المستهدف غير صالح."},400);
  const {data:viewerExists,error:viewerError}=await adminDb.from("wasel_chat_people").select("user_id").eq("user_id",viewer).maybeSingle();
  if(viewerError||!viewerExists)return json({error:"المستخدم الذي اخترته غير موجود."},404);
  if(hidden){
   const {error}=await adminDb.from("wasel_user_visibility_rules").upsert({hidden_user_id:userId,viewer_user_id:viewer,created_by:authData.user!.id},{onConflict:"hidden_user_id,viewer_user_id"});
   if(error)return json({error:"تعذر حفظ قاعدة الإخفاء."},500);
  }else{
   const {error}=await adminDb.from("wasel_user_visibility_rules").delete().eq("hidden_user_id",userId).eq("viewer_user_id",viewer);
   if(error)return json({error:"تعذر إزالة قاعدة الإخفاء."},500);
  }
  await writeAudit(hidden?"account_hidden_for_user":"account_unhidden_for_user",userId,{viewer_user_id:viewer});
  return json({ok:true,hidden,viewer_user_id:viewer});
 }
 if(action==="people_list"){
  const {data,error}=await adminDb.from("wasel_chat_people").select("user_id,display_name,last_seen,is_hidden").order("last_seen",{ascending:false}).limit(500);
  if(error)return json({error:"تعذر تحميل قائمة المستخدمين."},500);
  const ids=(data||[]).map(x=>x.user_id);
  const {data:verified}=ids.length?await adminDb.from("wasel_user_verifications").select("user_id,badge_type").in("user_id",ids):{data:[]};
  const verifiedById=new Map((verified||[]).map(x=>[x.user_id,x.badge_type||"blue"]));
  return json({items:(data||[]).map(x=>({...x,is_verified:verifiedById.has(x.user_id),badge_type:verifiedById.get(x.user_id)||null}))});
 }
 if(action==="suspend"){
  const reason=String(body.reason||"مخالفة شروط الاستخدام").trim().slice(0,300),name=String(body.display_name||"مستخدم").trim().slice(0,30)||"مستخدم";
  const durationHours=Math.max(0,Math.min(8760,Number(body.duration_hours)||0));
  const until=durationHours?new Date(Date.now()+durationHours*3600000).toISOString():null;
  const {error}=await adminDb.from("wasel_account_moderation").upsert({user_id:userId,display_name:name,is_suspended:true,suspension_reason:reason,appeal_text:null,appeal_at:null,suspended_at:new Date().toISOString(),resolved_at:null,suspension_type:until?"temporary":"permanent",suspension_until:until,updated_at:new Date().toISOString()},{onConflict:"user_id"});
  if(error)return json({error:"تعذر تعليق الحساب."},500);
  await writeAudit("account_suspended",userId,{reason,display_name:name,duration_hours:durationHours,suspension_until:until});
  return json({ok:true,suspension_until:until});
 }
 if(action==="approve"){
  const {error}=await adminDb.from("wasel_account_moderation").update({is_suspended:false,suspension_until:null,resolved_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("user_id",userId);
  if(error)return json({error:"تعذر رفع التعليق."},500);
  await writeAudit("account_unsuspended",userId,{});
  return json({ok:true});
 }
 if(action==="delete_account"){
  const ownerId=authData.user!.id;
  if(userId===ownerId||userId==="4ce247c3-6439-40b4-8de7-0130895f3e01")return json({error:"حماية حساب المالك: لا يمكن حذفه."},403);
  const {data:target}=await adminDb.from("wasel_chat_people").select("user_id,display_name").eq("user_id",userId).maybeSingle();
  if(!target)return json({error:"الحساب غير موجود."},404);
  const [messagesDelete,peopleDelete,moderationDelete,verificationDelete]=await Promise.all([
   adminDb.from("wasel_chat_messages").delete().or("sender_id.eq."+userId+",recipient_id.eq."+userId),
   adminDb.from("wasel_chat_people").delete().eq("user_id",userId),
   adminDb.from("wasel_account_moderation").delete().eq("user_id",userId),
   adminDb.from("wasel_user_verifications").delete().eq("user_id",userId)
  ]);
  const failure=[messagesDelete,peopleDelete,moderationDelete,verificationDelete].find(x=>x.error);
  if(failure)return json({error:"تعذر إكمال حذف الحساب بالكامل. راجع سجل الخادم قبل إعادة المحاولة."},500);
  await writeAudit("account_deleted",userId,{display_name:target.display_name||"مستخدم",messages_removed:true});
  return json({ok:true,deleted:true});
 }
 return json({error:"عملية غير معروفة."},400);
});