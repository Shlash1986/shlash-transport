// Optional, in-memory observation. Never sends messages or stores their text.
import { createHmac, randomBytes } from 'node:crypto';
const HOUR=3600000, TTL=72*HOUR, MAX=6000, MIN_REPEAT=45*60000;
const norm=(s)=>String(s||'').slice(0,800).replace(/[ـ\u064B-\u065F\u0670]/g,'').replace(/[إأآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
const word=(s)=>new RegExp('(?:^|[^\\p{L}])(?:'+s+')(?=$|[^\\p{L}])','u');
const ask=word('مطلوب|بدنا|بدي|يلزمنا|يلزمني|لازمنا|نحتاج|نريد|بحاجه');
const vehicle=word('سياره|شاحنه|براد|برادات|ستاره|ستارات|سطحه|سطحات|تريلا|فان|بيك اب|دينا|لوبد|نقل');
const ongoing=word('لسا ما لقينا|لسه ما لقينا|لسا ما تامنت|لسه ما تامنت|ما حدا امن|للان ما لقينا|الطلب لسا قائم|الطلب لسه قائم');
const resolved=word('تم التامين|تم تامين الشاحنه|تم تامين السياره|تامينت الشاحنه|لقينا شاحنه|تم الاتفاق|تم الحجز|تم الغاء الطلب|الغينا الطلب');
const negation=word('لم يتم|ما تم|ما لقينا|لم نجد|اذا تم|هل تم|ما تامنت|اذا لقينا');
const excluded=word('للبيع|للشراء|للايجار|سائق للعمل|وظيفه');
const hubs=new Map(['دمشق','حلب','حمص','حماة','طرطوس','اللاذقية','إدلب','درعا','الرقة','الحسكة','دير الزور','باب الهوى','بغداد','أربيل','بيروت','عمّان','الرياض','دبي','مرسين'].map(x=>[norm(x),x]));
const types=new Map(['ستارة','براد','سطحة','فان','بيك أب','دينا','لوبد','شاحنة صغيرة 3.5 طن','شاحنة متوسطة 7.5 طن','شاحنة متوسطة 12 طن'].map(x=>[norm(x),x]));
const city=(s)=>hubs.get(norm(s))||(norm(s)==='الشام'?'دمشق':null);
const replyId=(m)=>{for(let i=0;m&&i<6;i++){const context=m.extendedTextMessage?.contextInfo||m.imageMessage?.contextInfo||m.videoMessage?.contextInfo||m.documentMessage?.contextInfo;if(context?.remoteJid)return null; if(context?.stanzaId)return context.stanzaId;m=m.ephemeralMessage?.message;}return null;};
export function createFreightGroupSignals({parse, groupId, since=0, until=Infinity, now=Date.now}){
 const salt=randomBytes(32), seen=new Map(), byMessage=new Map(), entries=new Map();
 const key=(...v)=>createHmac('sha256',salt).update(JSON.stringify(v)).digest('hex');
 const save=(map,k,v)=>{map.set(k,v);if(map.size>MAX)map.delete(map.keys().next().value);};
 let lastSweep=0, observedMessages=0;
 function sweep(t){if(t-lastSweep<5*60000)return;lastSweep=t;for(const [k,v] of seen)if(t-v>TTL)seen.delete(k);for(const [k,v] of byMessage)if(t-v.at>TTL)byMessage.delete(k);for(const [k,v] of entries)if(t-v.first>TTL)entries.delete(k);}
 function observe({m,jid,id,text,stamp}){
  const t=now();
  if(!groupId?.endsWith('@g.us')||jid!==groupId||t>=until||stamp<since||m.key?.fromMe||!Number.isFinite(stamp)||stamp>t+60000||stamp<t-TTL||!id||id.length>160)return;
  const who=m.key?.participantAlt||m.key?.participant;
  if(!who||typeof who!=='string'||who.length>160)return;
  const body=norm(text); if(!body)return;
  const thread=key(jid,id), author=key(who); sweep(t);
  if(seen.has(thread))return;
  save(seen,thread,t); observedMessages++;
  const replied=replyId(m.message);
  if(replied&&typeof replied==='string'&&replied.length<=160){
   const ref=byMessage.get(key(jid,replied)), entry=ref&&entries.get(ref.entry);
   if(entry&&entry.author===author&&stamp>=entry.first&&stamp>=entry.updated){
    if(ongoing.test(body)&&!/[?؟]/u.test(body)&&!entry.closed){entry.explicit=true;entry.updated=stamp;}
    else if(resolved.test(body)&&!negation.test(body)&&!/[?؟]/u.test(body)){entry.closed=true;entry.updated=stamp;}
    return;
   }
  }
  if(!ask.test(body)||!vehicle.test(body)||excluded.test(body)||resolved.test(body))return;
  const parsed=parse(String(text).slice(0,800));
  const l=parsed?.load;
  const from=city(l?.from_city), to=city(l?.to_city);
  if(parsed?.kind!=='load'||!from||!to||from===to||!l.from_country||!l.to_country)return;
  const signature=key(author,from,to,body);
  let entry=entries.get(signature);
  if(!entry){
   entry={author,first:stamp,updated:stamp,from,to,truck:types.get(norm(l.required_trailer_type))||'أخرى',explicit:false,repeated:false,closed:false};
   save(entries,signature,entry);
  }else if(!entry.closed&&stamp-entry.first>=MIN_REPEAT){entry.repeated=true;entry.updated=Math.max(entry.updated,stamp);}
  save(byMessage,thread,{entry:signature,at:t});
 }
 function snapshot(){
  const t=now();sweep(t);
  const totals={tracked:0,repeatedWithoutObservedResolution:0,explicitlyStillSeeking:0,explicitlyClosed:0};
  const lanes=new Map();
  for(const entry of entries.values()){
   if(t-entry.first>TTL)continue;
   totals.tracked++;
   if(entry.closed){totals.explicitlyClosed++;continue;}
   if(entry.explicit)totals.explicitlyStillSeeking++;
   if(entry.repeated&&!entry.explicit)totals.repeatedWithoutObservedResolution++;
   if(!entry.repeated&&!entry.explicit)continue;
   const lane=entry.from+' → '+entry.to+' | '+entry.truck;
   if(!lanes.has(lane))lanes.set(lane,{authors:new Set(),count:0});
   const data=lanes.get(lane);data.authors.add(entry.author);data.count++;
  }
  const recurringRoutes=[...lanes].filter(([,v])=>v.authors.size>=3).sort((a,b)=>b[1].count-a[1].count||a[0].localeCompare(b[0])).slice(0,8).map(([route,v])=>({route,observations:v.count}));
  return {windowHours:72,observedMessages,...totals,recurringRoutes};
 }
 return {observe,snapshot};
}
