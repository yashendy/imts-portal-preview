// Excel import/export for rosters and score sheets. Column detection mirrors the
// sheets staff already use with the old portal (keyword matching, Arabic or English).
import {normalizeDigits,scoreInput} from './portal-utils.js';

export const SUBJECT_KEYWORDS={
 arabic:['arabic','عربي','عربية'],math:['math','رياضيات'],english:['english','إنجليزي','انجليزي'],
 science:['science','علوم'],social:['social','دراسات'],religion:['religion','دين'],
 technology:['technology','تكنولوجيا','حاسب','ict'],highlevel:['highlevel','رفيعة','مستوى'],skills:['skills','مهارات']
};
const SEAT_KEYWORDS=['رقم الجلوس','جلوس','seat','رقم','id'];
const NAME_KEYWORDS=['اسم الطالب','الطالب','اسم','name'];
const GENERIC_SCORE_KEYWORDS=['الدرجة','درجة','درجات','score','mark'];

function findKey(columns,keywords,exclude=new Set()){
 for(const w of keywords){
  const hit=columns.find(k=>!exclude.has(k)&&k.toLowerCase().includes(w.toLowerCase()));
  if(hit)return hit;
 }
 return null;
}
const cell=v=>v===null||v===undefined?'':String(v).trim();
const blankRow=r=>Object.values(r).every(v=>cell(v)==='');

// Parse a roster sheet: a seat column and a student-name column, anything else is ignored.
export function parseRoster(rows){
 if(!rows.length)return{fatal:'الملف فاضي أو مفيهوش صفوف.'};
 const cols=Object.keys(rows[0]);
 const seatKey=findKey(cols,SEAT_KEYWORDS),nameKey=findKey(cols,NAME_KEYWORDS,new Set(seatKey?[seatKey]:[]));
 if(!seatKey||!nameKey)return{fatal:'الملف لازم يحتوي عمود لرقم الجلوس وعمود لاسم الطالب.'};
 const ok=[],errors=[],seen=new Set();
 rows.forEach((row,i)=>{
  const line=i+2;
  if(blankRow(row))return;
  const seat=normalizeDigits(cell(row[seatKey])),name=cell(row[nameKey]);
  if(!seat)errors.push({line,msg:'رقم الجلوس فارغ.'});
  else if(seat.length>40)errors.push({line,msg:`رقم الجلوس طويل جدا: ${seat}`});
  else if(seen.has(seat))errors.push({line,msg:`رقم الجلوس ${seat} متكرر في الملف.`});
  if(!name)errors.push({line,msg:'اسم الطالب فارغ.'});
  else if(name.length>200)errors.push({line,msg:'اسم الطالب طويل جدا.'});
  if(seat&&name&&seat.length<=40&&name.length<=200&&!seen.has(seat)){seen.add(seat);ok.push({line,seat,name});}
 });
 if(!ok.length&&!errors.length)return{fatal:'الملف فاضي أو مفيهوش صفوف.'};
 return{ok,errors,seatKey,nameKey};
}

// Parse a score sheet for one subject: a seat column plus one score column matched by
// the subject's keywords (or a generic "الدرجة/score" column). 'غ' means absent.
export function parseScores(rows,{max,subject={},knownSeats}){
 if(!rows.length)return{fatal:'الملف فاضي أو مفيهوش صفوف.'};
 const cols=Object.keys(rows[0]);
 const seatKey=findKey(cols,SEAT_KEYWORDS);
 if(!seatKey)return{fatal:'الملف لازم يحتوي عمود لرقم الجلوس.'};
 const used=new Set([seatKey]);
 const code=(subject.code||'').toLowerCase();
 const codeKeys=Object.keys(SUBJECT_KEYWORDS).filter(k=>code===k||code.includes(k));
 const subjectWords=[...new Set([...codeKeys.flatMap(k=>SUBJECT_KEYWORDS[k]),subject.name_ar,subject.name_languages].filter(Boolean))];
 const scoreKey=findKey(cols,subjectWords,used)||findKey(cols,GENERIC_SCORE_KEYWORDS,used);
 if(!scoreKey)return{fatal:'الملف لازم يحتوي عمود لدرجة المادة دي (مثلاً «الدرجة» أو اسم المادة).'};
 const ok=[],errors=[];let skipped=0;
 rows.forEach((row,i)=>{
  const line=i+2;
  if(blankRow(row))return;
  const seat=normalizeDigits(cell(row[seatKey])),raw=cell(row[scoreKey]);
  if(!seat){errors.push({line,msg:'رقم الجلوس فارغ.'});return;}
  if(!knownSeats.has(seat)){errors.push({line,msg:`رقم الجلوس ${seat} مش موجود في الفصل ده.`});return;}
  if(raw===''){skipped++;return;}
  if(['غ','غائب'].includes(raw)){ok.push({line,seat,outcome:'absent',mark:null});return;}
  try{
   const parsed=scoreInput(raw,max);
   if(!parsed){skipped++;return;}
   ok.push({line,seat,...parsed});
  }catch(e){errors.push({line,msg:`درجة غير صالحة «${raw}»: لازم تكون من صفر إلى ${max} أو غ للغياب.`});}
 });
 return{ok,errors,skipped,seatKey,scoreKey};
}

// --- Browser-only helpers below (SheetJS is loaded on demand; CSP allows self-hosted scripts only).
let xlsxPromise=null;
export function loadXlsx(){
 if(typeof document==='undefined')throw new Error('Excel support needs a browser.');
 if(!xlsxPromise)xlsxPromise=new Promise((resolve,reject)=>{
  if(window.XLSX)return resolve(window.XLSX);
  const s=document.createElement('script');
  s.src='js/vendor/xlsx.full.min.js';
  s.onload=()=>window.XLSX?resolve(window.XLSX):reject(new Error('مكتبة Excel ما اتحمّلتش.'));
  s.onerror=()=>reject(new Error('مكتبة Excel ما اتحمّلتش.'));
  document.head.append(s);
 });
 return xlsxPromise;
}
export async function readExcelRows(file){
 const XLSX=await loadXlsx();
 const wb=XLSX.read(new Uint8Array(await file.arrayBuffer()),{type:'array'});
 const ws=wb.Sheets[wb.SheetNames[0]];
 if(!ws)throw new Error('الملف فاضي أو مفيهوش أوراق.');
 return XLSX.utils.sheet_to_json(ws,{defval:''});
}
export async function downloadSheet(filename,sheetName,aoa){
 const XLSX=await loadXlsx();
 const ws=XLSX.utils.aoa_to_sheet(aoa);
 ws['!cols']=aoa[0].map((_,i)=>({wch:Math.max(14,...aoa.map(r=>String(r[i]??'').length+4))}));
 const wb=XLSX.utils.book_new();
 wb.Workbook={Views:[{RTL:true}]};
 XLSX.utils.book_append_sheet(wb,ws,sheetName);
 XLSX.writeFile(wb,filename);
}
export function pickExcelFile(onFile){
 const f=document.createElement('input');
 f.type='file';f.accept='.xlsx,.xls';f.hidden=true;
 f.addEventListener('change',()=>{if(f.files[0])onFile(f.files[0]);f.remove();});
 document.body.append(f);f.click();
}
