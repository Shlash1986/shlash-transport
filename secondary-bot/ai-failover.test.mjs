import assert from 'node:assert/strict';
import test from 'node:test';
const keys=['AI_ENABLED','AI_PROVIDER','AI_FALLBACK_PROVIDER','GROQ_API_KEY','GROQ_MODEL','OPENAI_API_KEY','OPENAI_MODEL'];
let sequence=0;
async function runtime(env={}){
 for(const key of keys)delete process.env[key];
 Object.assign(process.env,{AI_ENABLED:'true',AI_PROVIDER:'groq',AI_FALLBACK_PROVIDER:'openai',GROQ_API_KEY:'mock-groq',OPENAI_API_KEY:'mock-openai',...env});
 return import('./ai-runtime.mjs?fallback='+sequence++);
}
const freight='مطلوب شاحنة من حمص إلى العقبة';
const value={publish:true,kind:'load',from_city:'حمص',to_city:'العقبة',from_country:'سوريا',to_country:'الأردن',cargo_type:null,vehicle_type:'شاحنة',weight_tons:null,trucks_required:1,confidence:0.95};
const success=()=>({ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]})});
for(const status of [429,503])test('fallback after primary '+status+' with independent keys and redaction',async()=>{
 const ai=await runtime();const calls=[];let deferred=null;
 const result=await ai.extractFreightAd(freight+' +963 999 123 456',{onDeferred:v=>deferred=v,fetchImpl:async(url,options)=>{
  calls.push(url);assert(!JSON.parse(options.body).messages[1].content.includes('999'));
  if(url.includes('groq')){assert.equal(options.headers.Authorization,'Bearer mock-groq');return {ok:false,status};}
  assert.equal(options.headers.Authorization,'Bearer mock-openai');return success();
 }});
 assert.deepEqual(result,value);assert.equal(calls.length,2);assert.equal(deferred,null);assert.equal(ai.getAIStatus().fallback.accepted,1);
});
test('both providers deferred retain an actionable retry',async()=>{
 const ai=await runtime();let deferred=null,calls=0;
 assert.equal(await ai.extractFreightAd(freight,{onDeferred:v=>deferred=v,fetchImpl:async()=>{calls++;return {ok:false,status:503};}}),null);
 assert.equal(calls,2);assert.equal(deferred.reason,'http_503');assert(deferred.retryAfterMs>=60000);
});
test('fallback rate cap prevents a second backup call in the same minute',async()=>{
 const ai=await runtime();let primary=0,backup=0,deferred=null;
 const fetchImpl=async url=>{if(url.includes('groq')){primary++;return {ok:false,status:429};}backup++;return success();};
 assert.deepEqual(await ai.extractFreightAd(freight,{fetchImpl}),value);
 assert.equal(await ai.extractFreightAd('مطلوب شاحنة من دمشق إلى بغداد',{fetchImpl,onDeferred:v=>deferred=v}),null);
 assert.equal(primary,1);assert.equal(backup,1);assert(deferred.retryAfterMs>0);
});
test('no backup without explicit opt in or key; no backup after rejected response',async()=>{
 for(const env of [{AI_FALLBACK_PROVIDER:''},{OPENAI_API_KEY:''},{AI_FALLBACK_PROVIDER:'groq'}]){
  const ai=await runtime(env);let calls=0;
  await ai.extractFreightAd(freight,{fetchImpl:async()=>{calls++;return {ok:false,status:503};}});assert.equal(calls,1);
 }
 const ai=await runtime();let calls=0;
 await ai.extractFreightAd(freight,{fetchImpl:async()=>{calls++;return {ok:true,json:async()=>({choices:[{finish_reason:'length'}]})};}});assert.equal(calls,1);
});
test('401 does not switch providers or discard deferred intake',async()=>{
 const ai=await runtime();let calls=0,deferred=null;
 await ai.extractFreightAd(freight,{onDeferred:v=>deferred=v,fetchImpl:async()=>{calls++;return {ok:false,status:401};}});
 assert.equal(calls,1);assert.equal(deferred.reason,'http_401');
});

test('OpenAI 429 honors exhausted request reset without Retry-After',async()=>{
 const ai=await runtime({AI_PROVIDER:'openai',AI_FALLBACK_PROVIDER:''});
 let calls=0,deferred;
 const fetchImpl=async()=>{calls++;return {ok:false,status:429,headers:new Headers({'x-ratelimit-remaining-requests':'0','x-ratelimit-reset-requests':'6m0s'})};};
 assert.equal(await ai.extractFreightAd(freight,{fetchImpl,onDeferred:v=>deferred=v}),null);
 assert(deferred.retryAfterMs>=360000);
 await ai.extractFreightAd('مطلوب شاحنة من دمشق إلى بغداد',{fetchImpl,onDeferred:v=>deferred=v});
 assert.equal(calls,1);
});
test('successful OpenAI fallback honors exhausted project token reset immediately',async()=>{
 const ai=await runtime();
 let primary=0,backup=0,deferred;
 const fetchImpl=async url=>{
  if(url.includes('groq')){primary++;return {ok:false,status:429,headers:new Headers({'retry-after':'600'})};}
  backup++;return {...success(),headers:new Headers({'x-ratelimit-remaining-project-tokens':'0','x-ratelimit-reset-project-tokens':'5m'})};
 };
 assert.deepEqual(await ai.extractFreightAd(freight,{fetchImpl}),value);
 assert.equal(await ai.extractFreightAd('مطلوب شاحنة من دمشق إلى بغداد',{fetchImpl,onDeferred:v=>deferred=v}),null);
 assert.equal(primary,1);assert.equal(backup,1);
 assert.equal(deferred.reason,'provider_quota_deferred');
 assert(deferred.retryAfterMs>299000);
});
test('positive or invalid OpenAI quota headers do not impose an extra cooldown',async()=>{
 const ai=await runtime({AI_PROVIDER:'openai',AI_FALLBACK_PROVIDER:''});let calls=0;
 const fetchImpl=async()=>{calls++;return {...success(),headers:new Headers({'x-ratelimit-remaining-tokens':'1','x-ratelimit-reset-tokens':'6m','x-ratelimit-remaining-project-tokens':'','x-ratelimit-reset-project-tokens':'5m'})};};
 assert.deepEqual(await ai.extractFreightAd(freight,{fetchImpl}),value);
 assert.deepEqual(await ai.extractFreightAd('مطلوب شاحنة من دمشق إلى بغداد',{fetchImpl}),value);
 assert.equal(calls,2);
});

test('saturated providers skip repeated queue work but preserve cache, expiry and other jobs',async()=>{
 const ai=await runtime();
 const job=text=>({aiDeferred:true,singleAI:true,parserChecked:true,message:{message:{conversation:text}}});
 let calls=0;
 const options={fetchImpl:async()=>{calls++;return success();}};
 await ai.extractFreightAd(freight,options);
 await ai.extractFreightAd(freight+' تفاح',options);
 assert.equal(ai.canRetryAI(job(freight+' عنب')),true);
 await ai.extractFreightAd(freight+' موز',options);
 const pending=job(freight+' عنب');
 assert.equal(Array.from({length:200},()=>pending).filter(j=>ai.canRetryAI(j)).length,0);
 assert.equal(ai.canRetryAI(job(freight)),true);
 assert.equal(ai.canRetryAI(job(freight+' موز')),true);
 assert.equal(ai.canRetryAI({...pending,singleAI:false}),true);
 assert.equal(ai.canRetryAI({...pending,parserChecked:false}),true);
 assert.equal(ai.canRetryAI({}),true);
 assert.equal(ai.canRetryAI(pending,Date.now()+61000),true);
 assert.equal(calls,3);
});

test('multipart retries wait for capacity, while cached parts and mixed failures remain actionable',async()=>{
 const ai=await runtime();
 const job={aiDeferred:true,parserChecked:true,singleAI:false};
 let calls=0;
 const options={fetchImpl:async()=>{calls++;return success();}};
 for(const suffix of [' تفاح',' موز',' عنب'])await ai.extractFreightAd(freight+suffix,options);
 const parts=[freight+' قمح',freight+' أرز'];
 const track=(j,p,failed=false)=>ai.trackDeferredParts(j,p,failed);
 track(job,parts);
 assert.equal(ai.canRetryAI(job),false);
 assert.equal(ai.canRetryAI(job,Date.now()+61000),true);
 assert.equal(ai.canRetryAI({...job}),true); // restart: re-evaluate once
 assert.equal(JSON.stringify(job).includes('قمح'),false);
 const cached={...job};track(cached,[...parts,freight+' عنب']);
 assert.equal(ai.canRetryAI(cached),true);
 const mixed={...job};track(mixed,parts,true);
 assert.equal(ai.canRetryAI(mixed),true);
 assert.equal(calls,3);
});
