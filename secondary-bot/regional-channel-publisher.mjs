// Optional secondary destinations. The main WhatsApp and group-relay workflows do not await this worker.
const normalize=(value)=>String(value??'').normalize('NFKC').toLowerCase()
 .replace(/[\u064B-\u065F\u0670ـ]/g,'').replace(/[إأآٱ]/g,'ا').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
const aliases=(items)=>new Set(items.map(normalize));
const GCC=aliases(['السعودية','المملكة العربية السعودية','الإمارات','الإمارات العربية المتحدة','الكويت','قطر','البحرين','عمان','سلطنة عمان','SA','SAU','Saudi Arabia','AE','ARE','UAE','United Arab Emirates','KW','KWT','Kuwait','QA','QAT','Qatar','BH','BHR','Bahrain','OM','OMN','Oman']);
const REGIONAL=aliases(['سوريا','سورية','الجمهورية العربية السورية','العراق','جمهورية العراق','الأردن','المملكة الأردنية الهاشمية','لبنان','الجمهورية اللبنانية','SY','SYR','Syria','IQ','IRQ','Iraq','JO','JOR','Jordan','LB','LBN','Lebanon']);
const ID=/^\d+@newsletter$/;
const AREAS=['gulf','regional'];
const DAY_MS=24*60*60*1000;
const ACCESS_MS=5*60*1000;

export function freightDestinations(parsed){
 if(parsed?.kind!=='load')return [];
 const countries=[parsed.load?.from_country,parsed.load?.to_country].map(normalize);
 return [['gulf',GCC],['regional',REGIONAL]].filter(([,set])=>countries.some(c=>set.has(c))).map(([key])=>key);
}

export function createRegionalPublisher({mode,activationAt,invites,openStore,getOutbox,isConnected,primaryIds,definitelyUnsent,now=Date.now,report=()=>{}}){
 const enabled=mode==='check'||mode==='on';
 const cutoff=Date.parse(activationAt??'');
 let socket,tickPromise,store,access=null,lastCheck=0;
 const knownIds=new Set();
 const emit=(event,area,detail)=>report(event,area,detail);
 function bind(sock){
  if(socket!==sock){socket=sock;access=null;lastCheck=0;}
 }
 function plan(parsed,text,jobAt){
  if(mode!=='on'||!Number.isFinite(cutoff)||now()<cutoff||!Number.isFinite(jobAt)||jobAt<cutoff)return null;
  const targets=freightDestinations(parsed);
  return targets.length?{targets,text}:null;
 }
 async function refresh(sock){
  const next={};
  if(!ID.test(primaryIds()[1]??''))return null;
  const reserved=new Set(primaryIds());
  const lookedUp=await Promise.all(AREAS.map(async area=>{
   try{
    const code=invites[area];
    const meta=await sock.newsletterMetadata('invite',code);
    const id=String(meta?.id??'');
    let role=String(meta?.viewer_metadata?.role??'').toUpperCase();
    if(ID.test(id)&&!reserved.has(id)&&!['OWNER','ADMIN'].includes(role)){
     const accountMeta=await sock.newsletterMetadata('jid',id).catch(()=>null);
     if(accountMeta?.id===id)role=String(accountMeta.viewer_metadata?.role??role).toUpperCase();
    }
    const wrongInvite=Boolean(meta?.thread_metadata?.invite&&meta.thread_metadata.invite!==code);
    return {area,id,role,wrongInvite};
   }catch{return {area,id:'',role:'',wrongInvite:false};}
  }));
  if(socket!==sock||!isConnected(sock))return null;
  for(const {area,id,role,wrongInvite} of lookedUp){
   if(ID.test(id)&&!reserved.has(id))knownIds.add(id);
   if(!ID.test(id)||wrongInvite||reserved.has(id)||lookedUp.filter(item=>item.id===id).length>1){
    emit('access',area,'unverified');continue;
   }
   if(!['OWNER','ADMIN'].includes(role)){emit('access',area,role||'unknown');continue;}
   next[area]={id,role};
   emit('access',area,role);
  }
  return next;
 }
 async function run(sock){
  if(!enabled||!sock||!isConnected(sock))return;
  if(!access||now()-lastCheck>=ACCESS_MS){
   access=await refresh(sock);lastCheck=now();
  }
  if(mode!=='on'||socket!==sock||!access||!Object.keys(access).length)return;
  store??=await openStore();
  let attempted=0;
  for(const [adId,job] of Object.entries(getOutbox())){
   if(!job?.regionalPlan?.targets?.length||!['receipt','sent'].includes(job.status)||!job.messageId||job.at<cutoff||job.at<=now()-DAY_MS)continue;
   for(const area of job.regionalPlan.targets){
    const target=access[area];
    if(!target||attempted>=10||socket!==sock||!isConnected(sock)||primaryIds().includes(target.id))continue;
    const key=area+':'+adId;
    const previous=store.data.outbox[key];
    if(previous&&previous.status!=='pending')continue;
    const tries=(previous?.tries??0)+1;
    if(tries>3||previous?.retryAt>now())continue;
    attempted++;
    const entry={status:'sending',at:job.at,tries};
    await store.put('outbox',key,entry);
    if(socket!==sock||!isConnected(sock)){
     await store.put('outbox',key,{...entry,status:'pending',tries:tries-1});continue;
    }
    let sent;
    try{sent=await sock.sendMessage(target.id,{text:job.regionalPlan.text,linkPreview:null});}
    catch(error){
     if(definitelyUnsent(error)){
      await store.put('outbox',key,{...entry,status:'pending',retryAt:now()+30_000*tries});
      emit('deferred',area,'not_sent');
     }else emit('uncertain',area,'no_retry');
     continue;
    }
    if(!sent?.key?.id){emit('uncertain',area,'no_retry');continue;}
    await store.put('outbox',key,{...entry,status:'sent',messageId:sent.key.id});
    emit('sent',area,'receipt');
   }
  }
 }
 function tick(){
  if(!tickPromise){const sock=socket;tickPromise=run(sock).catch(()=>emit('error','worker','deferred')).finally(()=>{tickPromise=null;});}
  return tickPromise;
 }
 return {enabled,bind,tick,plan,ownIds:()=>[...knownIds]};
}
