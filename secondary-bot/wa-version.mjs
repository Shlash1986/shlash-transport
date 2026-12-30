// Resolve the protocol version using the installed client's supported helpers.
// Cache a valid response; never modify credentials or make version requests on every retry.
export function makeVersionResolver(client,{now=Date.now,timeoutMs=7000,cacheMs=15*60*1000,schedule=setTimeout,cancel=clearTimeout,newController=()=>new AbortController()}={}){
 let cached=null,expires=0,pending=null;
 const valid=v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647)&&v[0]>0&&v[2]>0;
 return async function resolve(){
  if(now()<expires)return cached;
  if(pending)return pending;
  pending=Promise.resolve().then(async()=>{
   try{
    for(const name of ['fetchLatestWaWebVersion','fetchLatestBaileysVersion']){
     const helper=client[name];if(typeof helper!=='function')continue;
     let timer;const controller=newController();
     try{
      const result=await Promise.race([Promise.resolve().then(()=>helper({signal:controller.signal})),new Promise(resolve=>{timer=schedule(()=>{controller.abort();resolve(null);},timeoutMs);})]);
      if(result?.isLatest===true&&valid(result.version)){cached=result.version.slice();expires=now()+cacheMs;return cached;}
     }catch{}finally{cancel(timer);}
    }
    cached=null;expires=now()+60000;return null;
   }finally{pending=null;}
  });
  return pending;
 };
}
