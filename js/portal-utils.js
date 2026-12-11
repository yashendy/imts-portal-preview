export const stateLabels = {draft:'مسودة',submitted:'عند المشرف',returned_teacher:'راجع للمعلم',supervisor_approved:'عند المدير',returned_supervisor:'راجع للمشرف',director_approved:'معتمد، لم يُنشر بعد'};
export const roles = {admin:'المدير / الإدارة',supervisor:'المشرف',teacher:'المعلم',parent:'ولي الأمر'};
export function normalizeDigits(s){return s.replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/٫/g,'.');}
export function scoreInput(raw,max){
  const s=normalizeDigits(raw.trim());
  if(s==='') return null;
  if(s==='غ') return {outcome:'absent', mark:null};
  if(!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(s)||Number(s)>Number(max)) throw new Error(`الدرجة لازم تكون من صفر إلى ${max}، أو حرف غ للغياب.`);
  return {outcome:'marked',mark:Number(s)};
}
// Parse a wall-clock choice in the explicit school zone, independently of device settings.
export function scheduledIso(wallTime,timeZone){
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(wallTime)) throw new Error('اختار تاريخ وساعة للنشر.');
  const wall=Date.parse(`${wallTime}:00Z`);
  const f=new Intl.DateTimeFormat('en-GB',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const matches=[];
  for(let offset=-12*60;offset<=14*60;offset+=15){
    const t=wall-offset*60000;
    const p=Object.fromEntries(f.formatToParts(t).map(({type,value})=>[type,value]));
    if(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`===wallTime) matches.push(t);
  }
  if(matches.length!==1) throw new Error('الساعة دي مش موجودة أو مكررة بسبب تغيير التوقيت. اختار ساعة تانية.');
  return new Date(matches[0]).toISOString();
}
