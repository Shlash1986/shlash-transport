// Keep credential persistence ordered across reconnects, independently per auth directory.
// Use the original Baileys reader/writer; no credentials are inspected, reset or deleted.
export function createPublisherAuthState(loadAuthState,{onFailure=()=>{}}={}){
 const slots=new Map();
 function report(){try{onFailure();}catch{}}
 function queue(slot,operation){
  const task=slot.tail.then(operation);
  slot.tail=task.catch(()=>{});
  return task;
 }
 return {
  open(authDir){
   let slot=slots.get(authDir);
   if(!slot){slot={tail:Promise.resolve(),generation:0,failedSave:null};slots.set(authDir,slot);}
   const generation=++slot.generation;
   return queue(slot,async()=>{
    // Retry an unpersisted credential update before reading the same directory.
    // If storage is still failing, let the existing reconnect backoff retry setup.
    if(slot.failedSave){
     try{await slot.failedSave();slot.failedSave=null;}
     catch{report();throw new Error('Pending credential save failed');}
    }
    const {state,saveCreds}=await loadAuthState(authDir);
    if(slot.generation!==generation)throw new Error('Superseded auth state read');
    return {state,saveCreds(){
     if(slot.generation!==generation)return Promise.resolve();
     // EventEmitter does not await listeners; consume rejection here, remember
     // the original writer, and keep later credential events actionable.
     return queue(slot,async()=>{
      try{await saveCreds();slot.failedSave=null;}
      catch{slot.failedSave=saveCreds;report();}
     });
    }};
   });
  }
 };
}
