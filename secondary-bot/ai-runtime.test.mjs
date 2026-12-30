import assert from 'node:assert/strict';
import test from 'node:test';
const keys=['AI_ENABLED','AI_PROVIDER','GROQ_API_KEY','GROQ_MODEL','OPENAI_API_KEY','OPENAI_MODEL'];
let sequence=0;
async function runtime(env={}){
 for(const key of keys)delete process.env[key];
 Object.assign(process.env,{AI_ENABLED:'true',...env});
 return import('./ai-runtime.mjs?case='+sequence++);
}
const freight='مطلوب شاحنة من حمص إلى العقبة';
const result={publish:true,kind:'load',from_city:'حمص',to_city:'العقبة',from_country:'سوريا',to_country:'الأردن',cargo_type:null,vehicle_type:'شاحنة',weight_tons:null,trucks_required:1,confidence:0.95};
const response=(value=result,finish='stop',refusal=null)=>({ok:true,json:async()=>({choices:[{finish_reason:finish,message:{content:JSON.stringify(value),refusal}}]})});
const groq={GROQ_API_KEY:'groq-test-key-not-real'};
let unexpectedRequests=0;
const noFetch=async()=>{unexpectedRequests++;throw Error('Unexpected network request');};

test('missing key, disabled AI, non-freight and invalid provider make no requests',async()=>{
 let ai=await runtime();
 assert.equal(ai.getAIStatus().status,'not_configured');assert.equal(ai.getAIStatus().provider,'groq');
 assert.equal(await ai.extractFreightAd(freight,{fetchImpl:noFetch}),null);
 ai=await runtime({...groq,AI_ENABLED:'false'});
 assert.equal(await ai.extractFreightAd(freight,{fetchImpl:noFetch}),null);assert.equal(ai.getAIStatus().status,'disabled');
 ai=await runtime(groq);assert.equal(await ai.extractFreightAd('السلام عليكم',{fetchImpl:noFetch}),null);
 ai=await runtime({...groq,AI_PROVIDER:'https://untrusted.example'});
 assert.equal(await ai.extractFreightAd(freight,{fetchImpl:noFetch}),null);assert.equal(ai.getAIStatus().status,'invalid_provider');
 assert.equal(unexpectedRequests,0);
});

test('Groq uses its own key, supported model and strict schema',async()=>{
 const ai=await runtime(groq);let called=false;
 assert.equal(ai.getAIStatus().status,'configured_unverified');
 assert.deepEqual(await ai.extractFreightAd(freight,{fetchImpl:async(url,options)=>{
  called=true;assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(options.headers.Authorization,'Bearer '+groq.GROQ_API_KEY);assert(options.signal instanceof AbortSignal);
  const body=JSON.parse(options.body);
  assert.equal(body.model,'openai/gpt-oss-120b');assert.equal(body.reasoning_effort,'low');
  assert.equal(body.max_completion_tokens,2048);assert(!('store' in body));assert(!('max_tokens' in body));
  assert.equal(body.response_format.json_schema.strict,true);
  const schema=body.response_format.json_schema.schema;
  assert.equal(schema.additionalProperties,false);assert.deepEqual(schema.required,Object.keys(schema.properties));
  assert(!('contact_phone' in schema.properties));return response();
 }}),result);
 assert(called);assert.equal(ai.getAIStatus().status,'ready');assert.equal(ai.getAIStatus().accepted,1);
 assert(!JSON.stringify(ai.getAIStatus()).includes(groq.GROQ_API_KEY));
});

test('phone numbers, contact links and emails are removed from provider input',async()=>{
 const ai=await runtime(groq);
 assert.deepEqual(await ai.extractFreightAd(freight+' 24 طن +963 999 123 456 ٠٩٩٩١٢٣٤٥٦ person@example.test https://wa.me/963999123456',{fetchImpl:async(url,options)=>{
  const text=JSON.parse(options.body).messages[1].content;
  assert(text.includes('24 طن'));assert(text.includes('حمص'));assert(text.includes('العقبة'));
  assert(!text.includes('999'));assert(!text.includes('٠٩٩٩'));assert(!text.includes('person@'));assert(!text.includes('wa.me'));
  return response();
 }}),result);
});

test('existing OpenAI installations preserve endpoint and request options',async()=>{
 const ai=await runtime({OPENAI_API_KEY:'openai-test-key',OPENAI_MODEL:'gpt-4o-mini'});
 assert.equal(ai.getAIStatus().provider,'openai');
 assert.deepEqual(await ai.extractFreightAd(freight,{fetchImpl:async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/chat/completions');
  assert.equal(options.headers.Authorization,'Bearer openai-test-key');
  const body=JSON.parse(options.body);assert.equal(body.model,'gpt-4o-mini');assert.equal(body.store,false);assert.equal(body.max_tokens,800);
  assert(!('reasoning_effort' in body));return response();
 }}),result);
});

test('explicit Groq selection never uses or falls back to OpenAI credentials',async()=>{
 let ai=await runtime({AI_PROVIDER:'groq',OPENAI_API_KEY:'openai-test-key'});
 assert.equal(ai.getAIStatus().status,'not_configured');
 assert.equal(await ai.extractFreightAd(freight,{fetchImpl:noFetch}),null);
 assert.equal(unexpectedRequests,0);
 ai=await runtime({...groq,AI_PROVIDER:'groq',OPENAI_API_KEY:'openai-test-key'});
 const urls=[];
 assert.equal(await ai.extractFreightAd(freight,{fetchImpl:async(url,options)=>{
  urls.push(url);assert.equal(options.headers.Authorization,'Bearer '+groq.GROQ_API_KEY);return {ok:false,status:503};
 }}),null);
 assert.deepEqual(urls,['https://api.groq.com/openai/v1/chat/completions']);assert.equal(ai.getAIStatus().status,'http_503');
});

test('cache prevents repeated inference and separates models',async()=>{
 const ai=await runtime(groq);let calls=0;
 const fetchImpl=async()=>{calls++;return response();};
 await ai.extractFreightAd(freight,{fetchImpl});await ai.extractFreightAd(freight,{fetchImpl});assert.equal(calls,1);
 process.env.GROQ_MODEL='openai/gpt-oss-20b';
 await ai.extractFreightAd(freight,{fetchImpl});assert.equal(calls,2);
});

test('429 respects retry-after without retrying or switching providers',async()=>{
 const ai=await runtime(groq),clock=Date.now;let now=clock();Date.now=()=>now;
 let calls=0;const fetchImpl=async()=>{calls++;return calls===1?{ok:false,status:429,headers:{get:()=> '120'}}:response();};
 try{
  assert.equal(await ai.extractFreightAd(freight,{fetchImpl}),null);
  now+=61000;assert.equal(await ai.extractFreightAd(freight,{fetchImpl}),null);assert.equal(calls,1);
  now+=60000;assert.deepEqual(await ai.extractFreightAd(freight,{fetchImpl}),result);assert.equal(calls,2);
 }finally{Date.now=clock;}
});

test('Groq burst cap returns control after two uncached requests',async()=>{
 const ai=await runtime(groq);let calls=0;const fetchImpl=async()=>{calls++;return response();};
 await ai.extractFreightAd(freight+' أ',{fetchImpl});await ai.extractFreightAd(freight+' ب',{fetchImpl});
 assert.equal(await ai.extractFreightAd(freight+' ج',{fetchImpl}),null);assert.equal(calls,2);
 assert.equal(ai.getAIStatus().status,'rate_limited');assert.equal(ai.getAIStatus().requests,2);
});

test('refusal, truncation, malformed fields and network failures fail closed',async()=>{
 for(const fetchImpl of [
  async()=>response(result,'stop','refused'),async()=>response(result,'length'),
  async()=>response({publish:true}),async()=>response({...result,confidence:1.5}),
  async()=>response({...result,trucks_required:'2'}),async()=>response({...result,from_country:'invented'}),
  async()=>response({...result,contact_phone:'invented'}),async()=>response({...result,weight_tons:-5}),
  async()=>({ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:'invalid JSON'}}]})}),
  async()=>{throw Error('timeout');},async()=>({ok:false,status:401})
 ]){
  const ai=await runtime(groq);assert.equal(await ai.extractFreightAd(freight,{fetchImpl}),null);assert.equal(ai.getAIStatus().accepted,0);
 }
});

test('available trucks may have no destination',async()=>{
 const ai=await runtime(groq),truck={...result,kind:'truck_available',to_city:null,to_country:null};
 assert.deepEqual(await ai.extractFreightAd('شاحنة فاضية بحمص',{fetchImpl:async()=>response(truck)}),truck);
});

test('transient AI limits expose retry timing while permanent failures do not queue retries',async()=>{
 let ai=await runtime(groq);const deferred=[];
 const options={fetchImpl:async()=>response(),onDeferred:reason=>deferred.push(reason)};
 await ai.extractFreightAd(freight+' 1',options);await ai.extractFreightAd(freight+' 2',options);
 assert.equal(await ai.extractFreightAd(freight+' 3',options),null);
 assert.equal(deferred[0].reason,'rate_limited');assert(deferred[0].retryAfterMs>0);
 ai=await runtime(groq);deferred.length=0;
 const limited={fetchImpl:async()=>({ok:false,status:429,headers:{get:()=> '120'}}),onDeferred:reason=>deferred.push(reason)};
 await ai.extractFreightAd(freight,limited);await ai.extractFreightAd(freight,limited);
 assert.equal(deferred.length,2);assert(deferred.every(d=>d.reason==='http_429'&&d.retryAfterMs>110000));
 for(const fetchImpl of [async()=>({ok:false,status:400}),async()=>({ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:'bad json'}}]})})]){
  ai=await runtime(groq);deferred.length=0;
  assert.equal(await ai.extractFreightAd(freight,{fetchImpl,onDeferred:reason=>deferred.push(reason)}),null);
  assert.equal(deferred.length,0);
 }
});

test('provider overload cooldown also defers other candidates and uses Retry-After',async()=>{
 const ai=await runtime(groq),clock=Date.now;let now=clock();Date.now=()=>now;
 let calls=0;const deferred=[];
 const options={fetchImpl:async()=>++calls===1?{ok:false,status:503,headers:new Headers({'Retry-After':'120'})}:response(),onDeferred:d=>deferred.push(d)};
 try{
  assert.equal(await ai.extractFreightAd(freight,options),null);
  now+=61000;
  assert.equal(await ai.extractFreightAd(freight+' براد',options),null);
  assert.equal(calls,1);
  assert.deepEqual(deferred,[{reason:'http_503',retryAfterMs:120000},{reason:'http_503',retryAfterMs:59000}]);
  now+=59000;
  assert.deepEqual(await ai.extractFreightAd(freight,options),result);
  assert.equal(calls,2);
 }finally{Date.now=clock;}
});

test('repeated short 429 hints do not defeat exponential backoff',async()=>{
 const ai=await runtime(groq),clock=Date.now;let now=clock();Date.now=()=>now;
 let calls=0;const deferred=[];
 const options={fetchImpl:async()=>{calls++;return {ok:false,status:429,headers:new Headers({'Retry-After':'1'})};},onDeferred:d=>deferred.push(d)};
 try{
  await ai.extractFreightAd(freight,options);
  now+=60000;await ai.extractFreightAd(freight,options);
  now+=60000;await ai.extractFreightAd(freight,options);
  assert.equal(calls,2);
  assert.deepEqual(deferred.map(({retryAfterMs})=>retryAfterMs),[60000,120000,60000]);
 }finally{Date.now=clock;}
});

test('Groq runs at most one network request at a time',async()=>{
 const ai=await runtime(groq);let release,calls=0;const deferred=[];
 const fetchImpl=async()=>{calls++;return new Promise(resolve=>{release=resolve;});};
 const pending=ai.extractFreightAd(freight,{fetchImpl});
 try{
  assert.equal(await ai.extractFreightAd(freight+' براد',{fetchImpl,onDeferred:d=>deferred.push(d)}),null);
  assert.equal(calls,1);
  assert.equal(deferred[0].reason,'rate_limited');
 }finally{release(response());}
 assert.deepEqual(await pending,result);
});

test('401 preserves the intake record for administrative recovery',async()=>{
 const ai=await runtime(groq);const deferred=[];
 assert.equal(await ai.extractFreightAd(freight,{fetchImpl:async()=>({ok:false,status:401}),onDeferred:d=>deferred.push(d)}),null);
 assert.deepEqual(deferred,[{reason:'http_401',retryAfterMs:300000}]);
});

test('positive but inadequate Groq token headroom delays a queued candidate before any API call',async()=>{
 const ai=await runtime(groq),clock=Date.now;let now=clock();Date.now=()=>now;
 const deferred=[];let calls=0;
 const options={fetchImpl:async()=>++calls===1?{...response(),headers:new Headers({
  'x-ratelimit-remaining-tokens':'1200','x-ratelimit-limit-tokens':'8000','x-ratelimit-reset-tokens':'7.66s'
 })}:response(),onDeferred:d=>deferred.push(d)};
 try{
  assert.deepEqual(await ai.extractFreightAd(freight,options),result);
  assert.deepEqual(await ai.extractFreightAd(freight,options),result); // cache does not consume quota
  now+=2000;
  assert.equal(await ai.extractFreightAd(freight+' براد',options),null);
  assert.equal(calls,1);
  assert.deepEqual(deferred,[{reason:'provider_token_headroom',retryAfterMs:5660}]);
  assert.equal(ai.getAIStatus().providerQuotaDeferrals,1);
  now+=5660;
  assert.deepEqual(await ai.extractFreightAd(freight+' براد',options),result);
  assert.equal(calls,2);
 }finally{Date.now=clock;}
});

test('ample Groq token headroom and invalid token headers do not impose extra waits',async()=>{
 for(const headers of [
  {'x-ratelimit-remaining-tokens':'7300','x-ratelimit-limit-tokens':'8000','x-ratelimit-reset-tokens':'15s'},
  {'x-ratelimit-remaining-tokens':'1200','x-ratelimit-reset-tokens':'not a duration'},
  {'x-ratelimit-remaining-tokens':'1200','x-ratelimit-limit-tokens':'1200','x-ratelimit-reset-tokens':'15s'}
 ]){
  const ai=await runtime(groq);let calls=0;
  const options={fetchImpl:async()=>{calls++;return {...response(),headers:new Headers(headers)};}};
  assert.deepEqual(await ai.extractFreightAd(freight,options),result);
  assert.deepEqual(await ai.extractFreightAd(freight+' براد',options),result);
  assert.equal(calls,2);
 }
});
