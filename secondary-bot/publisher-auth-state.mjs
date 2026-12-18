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
    // Signal sessions and sender keys also share the same directory. Drain
    // operations accepted by the previous socket before loading a new one,
    // and reject late operations rather than silently writing stale keys.
    function runKeyOperation(operation){
     if(slot.generation!==generation)return Promise.reject(new Error('Superseded publisher auth key operation'));
     return queue(slot,operation);
    }
    const keys=state.keys;
    const guardedState=keys?{...state,keys:{
     ...keys,
     get(...args){return runKeyOperation(()=>keys.get(...args));},
     set(...args){return runKeyOperation(()=>keys.set(...args));}
    }}:state;
    return {state:guardedState,saveCreds(){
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
