import {createClient} from './supabase-client.js';
import {SUPABASE_CONFIG as cfg} from './db-config.js';
import {stateLabels,roles,normalizeDigits,scoreInput,scheduledIso} from './portal-utils.js';

const sb=createClient(cfg.url,cfg.publishableKey,{auth:{detectSessionInUrl:false}});
const root=document.querySelector('#app'), nav=document.querySelector('#nav'), route=document.body.dataset.route;
const routeByRole={admin:'admin.html',supervisor:'supervisor.html',teacher:'teacher.html',parent:'index.html'};
const notice=node('p',{class:'notice',role:'status','aria-live':'polite'});
const unauth='تسجيل الدخول مطلوب. استخدم الحساب اللي المعهد جهّزه لك.';
function node(tag,attrs={},...parts){
  const n=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)){
    if(v===false||v==null)continue;
    if(k==='class')n.className=v;
    else if(k.slice(0,2)==='on'&&typeof v==='function')n.addEventListener(k.slice(2),v);
    else if(k==='checked')n.checked=v;
    else n.setAttribute(k,v===true?'':String(v));
  }
  for(const p of parts.flat(Infinity)) if(p!==null&&p!==undefined)n.append(p instanceof Node?p:document.createTextNode(String(p)));
  return n;
}
function addNotice(s,error=false){notice.textContent=s;notice.classList.toggle('error',error);}
function main(title,...content){root.classList.remove('narrow');root.replaceChildren(node('h1',{},title),node('p',{class:'banner no-print'},'نسخة تجريبية. ممنوع إدخال بيانات طلاب حقيقية.'),notice,...content);}
function hint(s){return node('p',{class:'hint'},s);}
function panel(title,...children){return node('section',{class:'panel'},node('h2',{},title),...children);}
function row(...children){return node('div',{class:'toolbar no-print'},...children);}
function action(title,callback,secondary=false){return node('button',{type:'button',class:secondary?'secondary':null,onclick:async e=>{
 const b=e.currentTarget;b.disabled=true;addNotice('جاري التنفيذ...');try{await callback();}catch(err){addNotice(err?.message||'التنفيذ ما كملش.',true);}finally{b.disabled=false;}
}},title);}
function label(txt,control){return node('label',{},txt,control);}
function input(name,props={}){return node('input',{name,required:true,...props});}
function pick(name,rows,getLabel=x=>x.name,placeholder='اختار...'){
 return node('select',{name,required:true},node('option',{value:''},placeholder),rows.map(r=>node('option',{value:r.id??r[0]},getLabel(r))));
}
function form(children,callback,title='حفظ'){
 const f=node('form',{class:'formgrid no-print'},children,node('button',{type:'submit'},title));
 f.addEventListener('submit',async ev=>{ev.preventDefault();const b=f.querySelector('button[type=submit]');b.disabled=true;addNotice('جاري التنفيذ...');try{await callback(new FormData(f));}catch(e){addNotice(e?.message||'التنفيذ ما كملش.',true);}finally{b.disabled=false;}});
 return f;
}
function table(headers,rows){return node('div',{class:'scroll',tabindex:0},node('table',{},node('thead',{},node('tr',{},headers.map(x=>node('th',{scope:'col'},x)))),node('tbody',{},rows.map(r=>node('tr',{},r.map(c=>node('td',{},c)))))));}
async function unwrap(q){const {data,error}=await q;if(error)throw new Error(error.message);return data;}
async function list(t,columns='*',filter=(_)=>_,order='id'){
 const all=[];
 for(let i=0;i<20000;i+=500){const data=await unwrap(filter(sb.from(`imts_${t}`).select(columns)).order(order).range(i,i+499));all.push(...data);if(data.length<500)return all;}
 throw new Error('عدد السجلات أكبر من حجم العرض. اختار فترة أو كشف أصغر.');
}
const rpc=(n,p)=>unwrap(sb.rpc(`imts_${n}`,p));
const insert=(t,p)=>unwrap(sb.from(`imts_${t}`).insert(p));
const by=(arr,id)=>arr.find(x=>x.id===id);
const str=(fd,key)=>String(fd.get(key)??'').trim();
let profile=null;

function setupNav(){
 nav.replaceChildren(node('a',{href:'index.html'},'بوابة أولياء الأمور'),node('a',{href:'verify.html'},'مطابقة شهادة'));
 if(!profile){nav.append(node('a',{href:'login.html'},'تسجيل الدخول'));return;}
 if(profile.role!=='parent')nav.append(node('a',{href:routeByRole[profile.role]},roles[profile.role]));
 nav.append(action('حسابي',account,true));
 nav.append(action('خروج',async()=>{await unwrap(sb.auth.signOut({scope:'local'}));location.replace('login.html');},true));
}
async function account(){
 const { user }=await unwrap(sb.auth.getUser());
 const email=user?.email||'';
 const back=action('ارجع للوحة',()=>location.assign(routeByRole[profile.role]),true);
 main('حسابي',panel('البريد المستخدم للدخول',node('p',{},node('bdi',{dir:'ltr'},email)),
  hint(email.endsWith('.invalid')?'العنوان التجريبي ده مش صندوق بريد. اطلب من المدير ينقل الحساب لبريدك الحقيقي قبل ما تستخدمه للاسترجاع.':'تغيير البريد يتطلب تأكيد الرسائل. كلم مدير المعهد لو مش قادر تفتح البريد القديم.')),
  panel('تغيير كلمة المرور',hint('اختار كلمة مرور جديدة خاصة بيك، ١٢ حرف على الأقل. ما تشاركهاش مع أي حد.'),
  form([label('كلمة مرور جديدة',input('new_password',{type:'password',autocomplete:'new-password',minlength:12,maxlength:72})),label('أكد كلمة المرور',input('repeat_password',{type:'password',autocomplete:'new-password',minlength:12,maxlength:72}))],async fd=>{
   const next=String(fd.get('new_password')||'');if(next.length<12||next!==fd.get('repeat_password'))throw new Error('اكتب نفس كلمة المرور مرتين، ١٢ حرف على الأقل.');
   await unwrap(sb.auth.updateUser({password:next}));document.querySelector('#app form')?.reset();addNotice('تم تغيير كلمة المرور.');
  },'حفظ كلمة المرور')),
  email.endsWith('.invalid')?null:panel('تغيير البريد',form([label('البريد الجديد',input('new_email',{type:'email',autocomplete:'email',dir:'ltr'}))],async fd=>{
   await unwrap(sb.auth.updateUser({email:str(fd,'new_email')},{emailRedirectTo:new URL('login.html',location.href).href}));addNotice('اتبع رسائل التأكيد لإكمال تغيير البريد.');
  },'اطلب تغيير البريد')),row(back));
}
function login(){
 main('تسجيل الدخول',panel('حساب المعهد',hint('الحسابات بيجهزها المعهد. التسجيل من الصفحة دي مش متاح.'),
 form([label('البريد الإلكتروني',input('email',{type:'email',dir:'ltr',autocomplete:'username'})),label('كلمة المرور',input('password',{type:'password',autocomplete:'current-password'}))],async fd=>{
   const {error}=await sb.auth.signInWithPassword({email:str(fd,'email'),password:fd.get('password')});
   if(error)throw new Error('البريد أو كلمة المرور غير صحيحة، أو الحساب لسه مش متفعّل.');
   await boot();
 },'دخول')));root.classList.add('narrow');
}
function titleFor(sh,d){const c=by(d.classes,sh.class_id),cs=by(d.classSubjects,sh.class_subject_id),g=by(d.grades,c?.grade_id);return [by(d.exams,sh.exam_id)?.name,g?.name,c?.name,cs?.label_ar||by(d.subjects,cs?.subject_id)?.name_ar].filter(Boolean).join(' • ')||'كشف درجات';}
async function structure(){const [exams,classes,grades,subjects,classSubjects]=await Promise.all([list('exams'),list('classes'),list('grades'),list('subjects'),list('class_subjects')]);return {exams,classes,grades,subjects,classSubjects};}

async function readSheet(sh,d){
 const [enrs,students,scores,history]=await Promise.all([
  list('enrollments','id,student_id,seat_number',q=>q.eq('class_id',sh.class_id).eq('active',true)),list('students'),
  list('scores','enrollment_id,mark,outcome',q=>q.eq('sheet_id',sh.id),'enrollment_id'),list('history','action,note,happened_at',q=>q.eq('sheet_id',sh.id),'happened_at')]);
 const max=by(d.classSubjects,sh.class_subject_id)?.max_mark;
 const seat=new Intl.Collator('ar',{numeric:true});
 const editable=profile.role==='teacher'&&['draft','returned_teacher'].includes(sh.state);
 const entries=enrs.sort((a,b)=>seat.compare(a.seat_number,b.seat_number)).map(e=>{
  const r=scores.find(s=>s.enrollment_id===e.id), old=r?.outcome==='absent'?'غ':String(r?.mark??'');
  const field=editable?input('score',{required:false,value:old,inputmode:'text',dir:'auto',maxlength:8,'aria-label':`درجة رقم جلوس ${e.seat_number}`}):null;
  return {e,r,old,field};
 });
 const view=panel(titleFor(sh,d),node('p',{class:'tag'},stateLabels[sh.state]||sh.state),
  hint(`الدرجة الكبرى: ${max??'غير محددة'}. الخانة الفاضية درجة ناقصة، ٠ درجة صفر، وغ تعني غياب.`),
  table(['رقم الجلوس','الطالب','الدرجة'],entries.map(({e,old,field})=>[e.seat_number,by(students,e.student_id)?.full_name||'',field||old||'ناقص'])),
  history.some(h=>h.note)?node('details',{},node('summary',{},'ملاحظات المراجعة'),node('ul',{class:'list'},history.filter(h=>h.note).map(h=>node('li',{},h.note)))):null);
 async function refresh(){await roleHome();}
 async function move(a,n=null){await rpc('transition_sheet',{p_sheet:sh.id,p_action:a,p_note:n});await refresh();addNotice('تم تحديث حالة الكشف.');}
 if(editable){
  async function save(){
   const pending=[];
   for(const r of entries){const value=normalizeDigits(r.field.value.trim());if(value===r.old)continue;
    const next=scoreInput(value,max)||{outcome:'clear',mark:null};pending.push({enrollment_id:r.e.id,...next});}
   if(pending.length)await rpc('save_scores',{p_sheet:sh.id,p_rows:pending});
   return pending.length;
  }
  view.append(row(action('حفظ الدرجات',async()=>{const n=await save();await refresh();addNotice(`تم حفظ ${n} تعديل.`);}),action('حفظ وإرسال للمشرف',async()=>{if(!window.confirm('تبعت الكشف للمشرف؟ التعديل هيتقفل لحد ما يرجع لك.'))return addNotice('لم يتم الإرسال.');await save();await move('submit');},true)));
 }
 if(profile.role==='supervisor'&&['submitted','returned_supervisor'].includes(sh.state)){
  view.append(row(action('اعتماد ورفع للمدير',()=>move('approve_review'))),form([label('سبب الرجوع',input('reason',{maxlength:2000}))],fd=>move('return_to_teacher',str(fd,'reason')),'رجّع للمعلم'));
 }
 if(profile.role==='admin'&&sh.state==='supervisor_approved')view.append(row(action('اعتماد نهائي بدون نشر',()=>move('approve_final'))));
 if(profile.role==='admin'&&['director_approved','supervisor_approved'].includes(sh.state))view.append(form([label('سبب الرجوع',input('reason',{maxlength:2000}))],fd=>move('return_to_supervisor',str(fd,'reason')),'رجّع للمشرف'));
 return view;
}
function sheetList(d,sheets){
 const choose=pick('sheet',sheets,x=>`${stateLabels[x.state]||x.state} | ${titleFor(x,d)}`);
 const slot=node('div');
 choose.addEventListener('change',async()=>{
   const id=choose.value;slot.replaceChildren();if(!id)return;
   addNotice('جاري تحميل الكشف...');
   try{const result=await readSheet(by(sheets,id),d);if(choose.value===id){slot.replaceChildren(result);addNotice('');}}
   catch(e){addNotice(e.message,true);}
 });
 return panel('كشوف الدرجات',sheets.length?label('اختار كشف',choose):hint('مفيش كشوف متاحة لحسابك حاليًا.'),slot);
}
function idValues(fd,keys){return Object.fromEntries(keys.map(k=>[k,str(fd,k)]));}
function optionRows(dict){return Object.entries(dict);}
async function catalog(d){
 const [years,students,profiles,enrollments,teacherAssignments,supervisorAssignments,guardians,examClasses]=await Promise.all([
  list('years'),list('students'),list('profiles','user_id,display_name,role,active',q=>q,'user_id'),list('enrollments'),
  list('teacher_assignments','*',q=>q,'user_id'),list('supervisor_assignments','*',q=>q,'user_id'),
  list('guardians','*',q=>q,'user_id'),list('exam_classes','*',q=>q,'exam_id')]);
 const users=role=>profiles.filter(p=>p.role===role&&p.active).map(p=>({id:p.user_id,name:p.display_name}));
 const getYear=id=>by(years,id)?.name||'';
 const gradeLabel=x=>`${x.name} | ${getYear(x.year_id)}`;
 const classLabel=x=>`${by(d.grades,x.grade_id)?.name||''} / ${x.name} / ${x.program==='arabic'?'عربي':'لغات'} | ${getYear(x.year_id)}`;
 const csLabel=x=>`${by(d.subjects,x.subject_id)?.name_ar||''} | ${classLabel(by(d.classes,x.class_id))}`;
 const y=()=>label('السنة الدراسية',pick('year_id',years));
 const g=(name='grade_id')=>label('الصف',pick(name,d.grades,gradeLabel));
 const c=()=>label('الفصل',pick('class_id',d.classes,classLabel));
 const st=()=>label('الطالب',pick('student_id',students,x=>x.full_name));
 const exam=()=>label('الاختبار',pick('exam_id',d.exams,x=>`${x.name} | ${getYear(x.year_id)}`));
 const text=(l,k,p={})=>label(l,input(k,{maxlength:120,...p}));
 const save=async(t,values)=>{await insert(t,values);await roleHome();document.querySelector('#catalog')?.setAttribute('open','');addNotice('اتحفظ.');};
 const edit=(name,parts,fn,submit='إضافة')=>node('details',{},node('summary',{},name),form(parts,fn,submit));
 const permissionsNote=hint('إنشاء حسابات الدخول وكلمات المرور من Authentication في Supabase. هنا بنحدد دور الحساب ونطاقه باستخدام الـ UID.');
 const details=node('details',{id:'catalog'},node('summary',{},'إعداد السنوات والفصول والحسابات'),permissionsNote,
  edit('سنة دراسية',[text('اسم السنة','name')],fd=>save('years',idValues(fd,['name']))),
  edit('صف',[y(),text('اسم الصف','name'),text('كود ثابت','code')],fd=>save('grades',idValues(fd,['year_id','name','code']))),
  edit('فصل',[g(),text('اسم الفصل','name'),label('القسم',pick('program',[['arabic','عربي'],['languages','لغات']],x=>x[1]))],fd=>{
   const grade=by(d.grades,str(fd,'grade_id'));return save('classes',{...idValues(fd,['grade_id','name','program']),year_id:grade.year_id});}),
  edit('مادة',[text('الاسم بالعربي','name_ar'),text('الاسم لقسم اللغات','name_languages',{required:false}),text('كود ثابت','code')],fd=>save('subjects',idValues(fd,['name_ar','name_languages','code']))),
  edit('مادة في فصل وحدودها',[c(),label('المادة',pick('subject_id',d.subjects,x=>x.name_ar)),text('الدرجة الكبرى','max_mark',{type:'number',min:.01,max:999999,step:.01}),text('درجة النجاح','pass_mark',{type:'number',min:0,max:999999,step:.01}),label('تدخل في المجموع',input('counts',{type:'checkbox',required:false,checked:true}))],fd=>{
   const cls=by(d.classes,str(fd,'class_id'));return save('class_subjects',{...idValues(fd,['class_id','subject_id']),year_id:cls.year_id,max_mark:Number(fd.get('max_mark')),pass_mark:Number(fd.get('pass_mark')),counts_in_total:fd.has('counts')});}),
  edit('طالب تجريبي جديد',[text('اسم وهمي','full_name')],fd=>save('students',idValues(fd,['full_name']))),
  edit('تسجيل طالب في فصل',[st(),c(),text('رقم الجلوس','seat_number',{dir:'ltr'})],fd=>{
   const cls=by(d.classes,str(fd,'class_id'));return save('enrollments',{...idValues(fd,['student_id','class_id']),seat_number:normalizeDigits(str(fd,'seat_number')),year_id:cls.year_id});}),
  edit('اختبار',[y(),text('اسم الاختبار','name'),text('الفصل الدراسي','term')],fd=>save('exams',idValues(fd,['year_id','name','term']))),
  edit('إضافة فصل لاختبار',[exam(),c()],fd=>{
   const cls=by(d.classes,str(fd,'class_id'));return save('exam_classes',{...idValues(fd,['exam_id','class_id']),year_id:cls.year_id});}),
  edit('تعريف حساب بعد إنشائه في Supabase',[text('رقم الحساب UID','user_id',{dir:'ltr',maxlength:36}),text('الاسم للعرض','display_name'),label('الدور',pick('role',optionRows(roles),x=>x[1]))],fd=>save('profiles',idValues(fd,['user_id','display_name','role']))),
  edit('إسناد مادة وفصل لمعلم',[label('المعلم',pick('user_id',users('teacher'))),label('المادة والفصل',pick('class_subject_id',d.classSubjects,csLabel))],fd=>save('teacher_assignments',idValues(fd,['user_id','class_subject_id']))),
  edit('إسناد صف لمشرف',[label('المشرف',pick('user_id',users('supervisor'))),g()],fd=>save('supervisor_assignments',idValues(fd,['user_id','grade_id']))),
  edit('ربط طالب بولي أمر بعد التحقق',[label('ولي الأمر',pick('user_id',users('parent'))),st()],fd=>save('guardians',idValues(fd,['user_id','student_id']))));
 const profileName=id=>profiles.find(x=>x.user_id===id)?.display_name||'حساب غير نشط';
 const removeAsync=async(t,f)=>{if(!confirm('تأكيد إلغاء الإسناد أو الربط؟'))return addNotice('لم يتم التغيير.');await unwrap(f(sb.from(`imts_${t}`).delete()));await roleHome();document.querySelector('#catalog')?.setAttribute('open','');addNotice('تم الإلغاء.');};
 details.append(node('details',{},node('summary',{},'الإسنادات والروابط الحالية'),
  table(['النوع','الحساب','النطاق','التحكم'],[
   ...teacherAssignments.map(a=>['معلم',profileName(a.user_id),csLabel(by(d.classSubjects,a.class_subject_id)),action('إلغاء',()=>removeAsync('teacher_assignments',q=>q.eq('user_id',a.user_id).eq('class_subject_id',a.class_subject_id)),true)]),
   ...supervisorAssignments.map(a=>['مشرف',profileName(a.user_id),gradeLabel(by(d.grades,a.grade_id)),action('إلغاء',()=>removeAsync('supervisor_assignments',q=>q.eq('user_id',a.user_id).eq('grade_id',a.grade_id)),true)]),
   ...guardians.map(a=>['ولي أمر',profileName(a.user_id),by(students,a.student_id)?.full_name,action('إلغاء',()=>removeAsync('guardians',q=>q.eq('user_id',a.user_id).eq('student_id',a.student_id)),true)])]),
  hint(`${enrollments.length} تسجيل طالب، ${examClasses.length} فصل مربوط باختبار.`)));
 return details;
}
async function publishPanel(d){
 const [rel,z]=await Promise.all([list('releases'),unwrap(sb.from('imts_settings').select('value').eq('key','school_timezone').maybeSingle())]);
 const schoolZone=typeof z?.value==='string'?z.value:null;
 const formatTime=t=>new Intl.DateTimeFormat('ar',{dateStyle:'medium',timeStyle:'short',timeZone:schoolZone||'UTC'}).format(new Date(t));
 const exams=()=>label('الاختبار',pick('exam',d.exams,x=>`${x.name} | ${x.term}`));
 async function done(msg){await roleHome();addNotice(msg);}
 const pub=async(fd,when=null)=>{
  const ex=by(d.exams,str(fd,'exam'));
  const msg=when?`جدولة نشر ${ex.name} في ${formatTime(when)} (${schoolZone})؟`:`نشر نتائج ${ex.name} دلوقتي للأهالي؟`;
  if(!confirm(msg))return addNotice('لم يتم النشر.');
  await rpc('publish_exam',{p_exam:ex.id,p_publish_at:when});
  await done(when?'تمت جدولة النشر.':'تم نشر النتائج.');
 };
 const zone=input('zone',{placeholder:'Africa/Cairo',dir:'ltr',value:schoolZone||'',maxlength:80});
 const releaseRows=rel.sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(x=>{
  const pending=!x.cancelled_at&&Date.parse(x.publish_at)>Date.now();
  return [by(d.exams,x.exam_id)?.name,x.version,formatTime(x.publish_at),x.cancelled_at?'ملغي':pending?'مجدول':'حل موعد إتاحته',pending?form([label('سبب الإلغاء',input('reason',{maxlength:2000}))],async fd=>{await rpc('cancel_release',{p_release:x.id,p_note:str(fd,'reason')});await done('تم إلغاء النشر المجدول.');},'إلغاء'):null];
 });
 return panel('تجهيز الاختبارات والنشر',
  form([exams()],async fd=>{const n=await rpc('prepare_sheets',{p_exam:str(fd,'exam')});await done(`اتعمل ${n} كشف جديد.`);},'تجهيز كشوف الاختبار'),
  node('hr'),hint('الاعتماد النهائي للكشوف لا ينشر النتائج. اختار الاختبار وانشره فورًا أو حدد له موعدًا.'),
  form([exams()],fd=>pub(fd),'انشر الآن'),
  form([label('المنطقة الزمنية للمعهد',zone)],async fd=>{const value=str(fd,'zone');try{new Intl.DateTimeFormat('ar',{timeZone:value}).format();}catch{throw new Error('اكتب اسم منطقة IANA صالح زي Africa/Cairo.');}await unwrap(sb.from('imts_settings').upsert({key:'school_timezone',value}));await done('تم حفظ توقيت المعهد.');},'حفظ التوقيت'),
  schoolZone?form([exams(),label(`يوم وساعة النشر (${schoolZone})`,input('date',{type:'datetime-local'}))],fd=>pub(fd,scheduledIso(str(fd,'date'),schoolZone)),'جدولة النشر'):hint('حدد توقيت المعهد الأول لتفعيل الجدولة.'),
  rel.length?table(['الاختبار','النسخة',`الموعد (${schoolZone||'UTC'})`,'الحالة','التحكم'],releaseRows):hint('مفيش نتائج منشورة أو مجدولة.'));
}
async function roleHome(){
 if(profile.role==='parent')return parentHome();
 const [d,sheets]=await Promise.all([structure(),list('sheets')]);
 let visible=sheets;
 if(profile.role==='supervisor')visible=sheets.filter(s=>['submitted','returned_supervisor','supervisor_approved','director_approved'].includes(s.state));
 const intro={admin:'الاعتماد النهائي منفصل عن نشر النتيجة.',supervisor:'راجع كشوف الصفوف المسندة ليك. تقدر ترجعها بملاحظة أو ترفعها للمدير.',teacher:'اختار كشف من فصولك وموادك. احفظ الدرجات، وبعدين ابعته للمشرف.'};
 const extra=profile.role==='admin'?await Promise.all([publishPanel(d),catalog(d)]):profile.role==='supervisor'?await Promise.all([supervisorCatalog(d),supervisorReports(d,sheets)]):[];
 main(roles[profile.role],hint(intro[profile.role]),sheetList(d,visible),...extra);
}
function resultView(result){
 const r=result.result;
 const mark=s=>s.outcome==='absent'?'غائب':s.outcome==='marked'?s.mark:'غير متاح';
 return node('section',{class:'panel result'},node('h2',{},r.exam,' • ',node('bdi',{dir:'ltr'},r.year)),
  node('p',{},r.student_name,' • ',r.grade,' / ',r.class,' • رقم الجلوس: ',r.seat_number),
  table(['المادة','الدرجة','الدرجة الكبرى'],r.subjects.map(s=>[r.program==='languages'?(s.name_languages||s.name_ar):s.name_ar,mark(s),s.max])),
  node('p',{},node('strong',{},`المجموع: ${r.total} من ${r.maximum}`)),
  node('p',{},'معرّف المطابقة: ',node('bdi',{class:'uid'},result.certificate_id)),
  row(node('a',{href:`verify.html?certificate=${encodeURIComponent(result.certificate_id)}`},'مطابقة نتيجة الشهادة'),action('طباعة أو حفظ PDF',()=>{window.print();addNotice('');},true)));
}
async function parentHome(){
 const [children,results]=await Promise.all([list('students'),list('published_results','release_id,student_id,certificate_id,result',q=>q,'certificate_id')]);
 const slots=node('div');
 const b=children.map(child=>node('section',{class:'panel'},node('h2',{},child.full_name),
  results.some(r=>r.student_id===child.id)?node('ul',{class:'list'},results.filter(r=>r.student_id===child.id).sort((a,b)=>b.result.publish_at.localeCompare(a.result.publish_at)).map(r=>node('li',{},action(`${r.result.exam} | \u2066${r.result.year}\u2069`,()=>{slots.replaceChildren(resultView(r));slots.scrollIntoView({block:'start'});addNotice('');},true)))):hint('مفيش نتائج منشورة للطالب ده دلوقتي.')));
 main('نتائج أولادي',children.length?node('div',{class:'card-grid no-print'},b):hint('مفيش طلاب مرتبطين بحسابك. كلم إدارة المعهد.'),slots);
}
async function verify(){
 const slot=node('div');
 const request=new URLSearchParams(location.search).get('certificate')||'';
 const ref=input('certificate',{dir:'ltr',maxlength:36,value:request,autocomplete:'off'});
 async function check(id){
  slot.replaceChildren();
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)){addNotice('معرّف المطابقة مش صحيح.',true);return;}
  const result=await unwrap(sb.from('imts_published_results').select('release_id,student_id,certificate_id,result').eq('certificate_id',id).maybeSingle());
  if(!result){addNotice('مش لقينا نتيجة متاحة للمعرّف ده في حسابك.',true);return;}slot.replaceChildren(resultView(result));addNotice('النتيجة مطابقة لسجل المعهد المتاح لحسابك.');
 }
 main('مطابقة نتيجة الشهادة',panel('مطابقة من داخل الحساب',hint('مفيش استعلام عام عن بيانات الطلاب. لازم تدخل بحساب مخوّل وتستخدم معرّف المطابقة المطبوع.'),form([label('معرّف المطابقة',ref)],fd=>check(str(fd,'certificate')),'تحقق')),slot);
 if(request)await check(request);
}
async function boot(){
 root.setAttribute('aria-busy','true');
 try{
  const {session}=await unwrap(sb.auth.getSession());
  profile=session?await unwrap(sb.from('imts_profiles').select('display_name,role,active').eq('user_id',session.user.id).eq('active',true).maybeSingle()):null;
  setupNav();
  if(!session){if(route==='login')return login();main(route==='verify'?'مطابقة شهادة':'بوابة النتائج',panel('تسجيل دخول',hint(unauth),node('a',{href:'login.html'},'افتح صفحة الدخول')));return;}
  if(!profile){main('الحساب مش متفعّل',hint('كلم المعهد علشان يحدد صلاحية الحساب.'),row(action('خروج',async()=>{await unwrap(sb.auth.signOut({scope:'local'}));location.replace('login.html');},true)));return;}
  if(route==='verify'){
   if(!['parent','admin'].includes(profile.role)){main('الصفحة غير متاحة',node('a',{href:routeByRole[profile.role]},'ارجع للوحة العمل'));return;}
   return await verify();
  }
  if(routeByRole[profile.role]!==location.pathname.split('/').pop()&&!(route==='index'&&profile.role==='parent')){
   location.replace(routeByRole[profile.role]);return;
  }
  await roleHome();
 } catch(e){main('تعذر فتح البوابة',hint('جرّب تاني، ولو المشكلة مستمرة كلم إدارة المعهد.'));addNotice(e.message,true);}
 finally{root.setAttribute('aria-busy','false');}
}
boot();

async function supervisorCatalog(d){
 const [teachers,assignments,students,enrollments]=await Promise.all([
  rpc('supervisor_teacher_names',{}),list('teacher_assignments','*',q=>q,'user_id'),list('students'),list('enrollments','*',q=>q.eq('active',true))]);
 const className=x=>x?`${by(d.grades,x.grade_id)?.name||''} / ${x.name} / ${x.program==='arabic'?'عربي':'لغات'}`:'فصل غير متاح';
 const name=x=>x.label_ar||by(d.subjects,x.subject_id)?.name_ar||'';
 const subjectName=x=>`${name(x)} | ${className(by(d.classes,x.class_id))}`;
 const c=()=>label('الفصل',pick('class_id',d.classes,className));
 const t=(title,key,props={})=>label(title,input(key,{maxlength:120,...props}));
 async function after(msg){await roleHome();document.querySelector('#supervisor-catalog')?.setAttribute('open','');addNotice(msg);}
 const subjectFields=(item={})=>[t('اسم المادة بالعربي','ar',{value:item.label_ar||by(d.subjects,item.subject_id)?.name_ar||''}),
   t('اسم لقسم اللغات','languages',{required:false,value:item.label_languages||by(d.subjects,item.subject_id)?.name_languages||''}),
   t('الدرجة الكبرى','max',{value:item.max_mark,type:'number',min:.01,max:999999,step:.01}),
   t('درجة النجاح','pass',{value:item.pass_mark,type:'number',min:0,max:999999,step:.01}),
   label('تدخل في المجموع',input('counts',{type:'checkbox',required:false,checked:item.counts_in_total??true}))];
 async function saveSubject(fd,classId,id=null){await rpc('supervisor_subject',{p_class:classId,p_class_subject:id,p_ar:str(fd,'ar'),p_languages:str(fd,'languages'),p_max:Number(fd.get('max')),p_pass:Number(fd.get('pass')),p_counts:fd.has('counts')});await after('تم حفظ مادة الفصل.');}
 const studentFields=(name='',seat='')=>[t('اسم الطالب','full_name',{value:name}),t('رقم الجلوس','seat_number',{dir:'ltr',maxlength:40,value:seat})];
 async function saveStudent(fd,classId,id=null){await rpc('supervisor_student',{p_class:classId,p_enrollment:id,p_name:str(fd,'full_name'),p_seat:normalizeDigits(str(fd,'seat_number'))});await after('تم حفظ تسجيل الطالب.');}
 function pickForm(title,values,text,draw){
  const sel=pick('select_item',values,text),slot=node('div');
  sel.addEventListener('change',()=>{const item=by(values,sel.value);slot.replaceChildren(...(item?[draw(item)]:[]));});
  return node('details',{},node('summary',{},title),label('اختار...',sel),slot);
 }
 const teach=pick('teacher_id',teachers.map(x=>({id:x.user_id,name:x.display_name})));
 teach.required=false;
 const teacherId=t('أو UID لمعلم جهزه المدير','teacher_uid',{required:false,dir:'ltr',maxlength:36});
 return node('details',{id:'supervisor-catalog'},node('summary',{},'إدارة الصفوف المسندة لي'),
  node('details',{},node('summary',{},'إسناد الفصول والمواد للمعلمين'),hint('الحساب نفسه لازم يكون مسجّل كمعلم عن طريق المدير. إلغاء إسناد هنا ما يلغيش إسناد المعلم في صفوف تانية.'),
   form([label('معلم سبق إسناده في صفوفك',teach),teacherId,label('المادة والفصل',pick('class_subject',d.classSubjects,subjectName))],async fd=>{
    const id=str(fd,'teacher_uid')||str(fd,'teacher_id'); if(!id)throw new Error('اختار معلّم أو اكتب الـ UID.');
    await rpc('supervisor_assign',{p_teacher:id,p_class_subject:str(fd,'class_subject'),p_active:true});await after('تم الإسناد.');
   },'إسناد'),
   assignments.length?table(['المعلم','المادة والفصل','التحكم'],assignments.map(a=>[teachers.find(t=>t.user_id===a.user_id)?.display_name||'معلم غير نشط',subjectName(by(d.classSubjects,a.class_subject_id)),
    action('إلغاء',async()=>{if(!confirm('إلغاء إسناد المعلم للمادة والفصل ده؟'))return addNotice('لم يتم التغيير.');await rpc('supervisor_assign',{p_teacher:a.user_id,p_class_subject:a.class_subject_id,p_active:false});await after('تم إلغاء الإسناد.');},true)])):hint('مفيش إسنادات في صفوفك لسه.')),
  node('details',{},node('summary',{},'إضافة مادة لفصل'),hint('المادة الجديدة بتتبع الفصل ده فقط. لو عندك اختبار حالي، اطلب من المدير يجهّز كشوفه بعد الإضافة.'),form([c(),...subjectFields()],fd=>saveSubject(fd,str(fd,'class_id')),'إضافة مادة')),
  pickForm('تعديل مادة وحدود الدرجات',d.classSubjects,subjectName,item=>form(subjectFields(item),fd=>saveSubject(fd,item.class_id,item.id))),
  node('details',{},node('summary',{},'تسجيل طالب جديد'),hint('في النسخة التجريبية استخدم اسم وبيانات وهمية بس.'),form([c(),...studentFields()],fd=>saveStudent(fd,str(fd,'class_id')),'تسجيل')),
  pickForm('تعديل اسم طالب أو رقم جلوسه',enrollments,x=>`${by(students,x.student_id)?.full_name||''} | ${x.seat_number} | ${className(by(d.classes,x.class_id))}`,item=>form(studentFields(by(students,item.student_id)?.full_name,item.seat_number),fd=>saveStudent(fd,item.class_id,item.id))));
}
async function supervisorReports(d,sheets){
 const select=pick('report_exam',d.exams,x=>`${x.name} | ${x.term}`),output=node('div');
 return panel('متابعة أداء الصفوف',hint('ملخص حسب الاختبار والمواد اللي راجعها المشرف أو اعتمدها المدير. الرصد الناقص لا يتحسب صفر. الإنذار للمراجعة، مش حكم نهائي على الطالب.'),
  form([label('الاختبار',select)],async fd=>{
   const examId=str(fd,'report_exam'),valid=sheets.filter(s=>s.exam_id===examId&&['supervisor_approved','director_approved'].includes(s.state));
   const [students,enrollments]=await Promise.all([list('students'),list('enrollments','*',q=>q.eq('active',true))]);
   const perSheet=await Promise.all(valid.map(sh=>list('scores','enrollment_id,mark,outcome',q=>q.eq('sheet_id',sh.id),'enrollment_id')));
   const perStudent=new Map(), summaries=[];
   valid.forEach((sh,i)=>{
    const cs=by(d.classSubjects,sh.class_subject_id), sc=perSheet[i], roster=enrollments.filter(e=>e.class_id===sh.class_id), byEnrollment=new Map(sc.map(s=>[s.enrollment_id,s]));
    if(!cs)return;
    let abs=0, low=0, missing=0, sum=0, present=0;
    const subject=cs.label_ar||by(d.subjects,cs.subject_id)?.name_ar;
    roster.forEach(e=>{
     const mark=byEnrollment.get(e.id);
     if(!mark){missing++;return;}
     const isAbsent=mark.outcome==='absent';
     if(isAbsent)abs++;
     else {present++;sum+=Number(mark.mark);if(Number(mark.mark)<Number(cs.pass_mark))low++;}
     if(isAbsent||Number(mark.mark)<Number(cs.pass_mark)){
       const line=perStudent.get(e.id)||{e,flags:[]};line.flags.push(`${subject} (${isAbsent?'غياب':'أقل من درجة النجاح'})`);perStudent.set(e.id,line);
     }
    });
    summaries.push([titleFor(sh,d),roster.length,present?`${(sum/present).toFixed(1)} / ${cs.max_mark}`:'غير متاح',low,abs,missing]);
   });
   output.replaceChildren(summaries.length?table(['الكشف','عدد الطلاب','متوسط الحاضرين','تحت النجاح','غياب','ناقص'],summaries):hint('مفيش كشوف راجعها المشرف أو اعتمدها المدير للاختبار ده.'),
    perStudent.size?table(['الطالب','رقم الجلوس','أسباب تنبيه المتابعة'],Array.from(perStudent.values(),x=>[by(students,x.e.student_id)?.full_name,x.e.seat_number,x.flags.join('، ')])):hint('مفيش تنبيهات في الكشوف المختارة.'));
   addNotice('تم تحديث التقرير.');
  },'عرض التقرير'),output);
                                                                                                                                           }
