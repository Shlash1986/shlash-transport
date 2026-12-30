import test from 'node:test';
import assert from 'node:assert/strict';
import {freightDestinations,createRegionalPublisher} from './regional-channel-publisher.mjs';
const parsed=(from_country,to_country,kind='load')=>({kind,load:{from_country,to_country}});
test('routes 6 Gulf and 4 regional countries using either endpoint, once per region',()=>{
 for(const c of ['السعودية','الإمارات','الكويت','قطر','البحرين','سلطنة عمان'])assert.deepEqual(freightDestinations(parsed('مصر',c)),['gulf']);
 for(const c of ['سورية','العراق','الأردن','لبنان'])assert.deepEqual(freightDestinations(parsed(c,'مصر')),['regional']);
 assert.deepEqual(freightDestinations(parsed('سوريا','السعودية')),['gulf','regional']);
 assert.deepEqual(freightDestinations(parsed('الإمارات','السعودية')),['gulf']);
 assert.deepEqual(freightDestinations(parsed('مصر','تركيا')),[]);
 assert.deepEqual(freightDestinations(parsed('حلب السعودية','أخرى')),[]);
 assert.deepEqual(freightDestinations(parsed('السعودية','سوريا','truck_available')),[]);
});
function fixture({mode='on',shared,metadata={},sendProblem}={}){
 let time=Date.parse('2026-12-11T14:00:00Z');
 let online=true, sends=[], logs=[], outbox={}, saved=shared??{};
 const base='1@newsletter';
 const sock={
  newsletterMetadata:async(type,code)=>{
   if(type==='jid')return {id:code};
   assert.equal(type,'invite');
   return metadata[code]??{id:(code==='G'?'2':'3')+'@newsletter',thread_metadata:{invite:code},viewer_metadata:{role:'OWNER'}};
  },
  sendMessage:async(id,body)=>{
   sends.push([id,body.text]);
   if(sendProblem)throw Error(sendProblem);
   return {key:{id:'ack'}};
  }
 };
 const publisher=createRegionalPublisher({mode,activationAt:new Date(time).toISOString(),
  invites:{gulf:'G',regional:'R'},primaryIds:()=>[base,base,''],getOutbox:()=>outbox,now:()=>time,
  openStore:async()=>({data:{outbox:saved},put:async(bucket,key,entry)=>{saved[key]=entry;}}),
  isConnected:s=>s===sock&&online,definitelyUnsent:e=>e.message==='offline',report:(...args)=>logs.push(args)});
 publisher.bind(sock);
 const queue=(ad,p,status='receipt')=>outbox[ad]={status,at:time,messageId:'main-ack',regionalPlan:publisher.plan(p,'main text',time)};
 return {publisher,sends,saved,logs,queue,go:ms=>time+=ms,online:value=>online=value};
}
test('only confirmed fresh main receipts are copied, and restart does not duplicate',async()=>{
 const x=fixture();x.queue('one',parsed('سوريا','قطر'));x.queue('none',parsed('سوريا','قطر'),'sending');
 await x.publisher.tick();await x.publisher.tick();
 assert.deepEqual(x.sends,[['2@newsletter','main text'],['3@newsletter','main text']]);
 assert.deepEqual(x.publisher.ownIds(),['2@newsletter','3@newsletter']);
 const y=fixture({shared:x.saved});y.queue('one',parsed('سوريا','قطر'));await y.publisher.tick();assert.deepEqual(y.sends,[]);
});
test('check mode verifies the active account but never queues or sends; cutoff excludes backlog',async()=>{
 const x=fixture({mode:'check'});x.queue('one',parsed('سوريا','قطر'));
 await x.publisher.tick();assert.equal(x.logs.filter(x=>x[2]==='OWNER').length,2);assert.deepEqual(x.sends,[]);
 const y=fixture();assert.equal(y.publisher.plan(parsed('سوريا','قطر'),'old',Date.parse('2026-12-11T13:59:59Z')),null);
});
test('wrong role, same destination, primary destination and mismatched invite never send',async()=>{
 for(const [g,r] of [['1','1'],['2','2']]){
  const x=fixture({metadata:{G:{id:g+'@newsletter',viewer_metadata:{role:'OWNER'}},R:{id:r+'@newsletter',viewer_metadata:{role:'OWNER'}}}});
  x.queue('one',parsed('سوريا','قطر'));await x.publisher.tick();assert.deepEqual(x.sends,[]);
 }
 const x=fixture({metadata:{G:{id:'2@newsletter',viewer_metadata:{role:'SUBSCRIBER'}},R:{id:'3@newsletter',thread_metadata:{invite:'not-R'},viewer_metadata:{role:'OWNER'}}}});
 x.queue('one',parsed('سوريا','قطر'));await x.publisher.tick();assert.deepEqual(x.sends,[]);
});
test('known-unsent retries with pacing; uncertain sends are not repeated after restart',async()=>{
 const a=fixture({sendProblem:'offline'});a.queue('one',parsed('مصر','قطر'));await a.publisher.tick();await a.publisher.tick();assert.equal(a.sends.length,1);
 a.go(31_000);await a.publisher.tick();assert.equal(a.sends.length,2);
 const b=fixture({sendProblem:'uncertain'});b.queue('one',parsed('مصر','قطر'));await b.publisher.tick();
 const c=fixture({shared:b.saved});c.queue('one',parsed('مصر','قطر'));await c.publisher.tick();assert.deepEqual(c.sends,[]);
});

test('role can come from the authenticated ID lookup when the invite response omits it',async()=>{
 const out={},sent=[];const sock={newsletterMetadata:async(type,key)=>type==='invite'?{id:(key==='G'?'2':'3')+'@newsletter'}:{id:key,viewer_metadata:{role:'OWNER'}},sendMessage:async id=>{sent.push(id);return {key:{id:'ok'}};}};
 const p=createRegionalPublisher({mode:'on',activationAt:'2026-12-11T00:00:00Z',now:()=>Date.parse('2026-12-11T14:00:00Z'),invites:{gulf:'G',regional:'R'},primaryIds:()=>['1@newsletter','1@newsletter'],isConnected:()=>true,getOutbox:()=>out,openStore:async()=>({data:{outbox:{}},put:async()=>{}})});
 const at=Date.parse('2026-12-11T14:00:00Z');out.A={status:'receipt',messageId:'main',at,regionalPlan:p.plan(parsed('سوريا','قطر'),'example',at)};
 p.bind(sock);await p.tick();assert.deepEqual(sent,['2@newsletter','3@newsletter']);
});
