// Regional first, GCC next, with time-based promotion of waiting work.
// Keep arrival order within each priority and resolve a batch only after all its jobs.
export function createPriorityMessageQueue({handleBatch,priority,onError=()=>{},now=()=>Date.now()}){
 const waiting=[];let running=false,sequence=0;
 async function drain(){
  try{
   while(waiting.length){
    const at=now();const rank=j=>Math.max(0,j.rank-Math.floor(Math.max(0,at-j.enqueuedAt)/120000));
    waiting.sort((a,b)=>rank(a)-rank(b)||a.sequence-b.sequence);
    const job=waiting.shift();
    try{if(await handleBatch({type:job.type,messages:[job.message]})===false)job.batch.ok=false;}
    catch(error){job.batch.ok=false;onError(error);}
    finally{if(--job.batch.remaining===0)job.batch.resolve(job.batch.ok);}
   }
  }finally{running=false;}
 }
 return ({messages=[],type})=>new Promise(resolve=>{
  if(!messages.length){resolve(true);return;}
  const batch={remaining:messages.length,ok:true,resolve};
  for(const message of messages)waiting.push({message,type,rank:priority(message),enqueuedAt:now(),sequence:sequence++,batch});
  if(!running){running=true;queueMicrotask(drain);}
 });
}
