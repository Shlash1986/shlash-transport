import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDeliveryStore} from './delivery-store.mjs';

async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'delivery-failure-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const path=join(dir,'delivery.json'),now=()=>Date.parse('2026-12-14T20:00:00Z');
 const store=await createDeliveryStore(path,now);
 return {path,store,now,block:()=>mkdir(path+'.tmp'),unblock:()=>rm(path+'.tmp',{recursive:true})};
}
test('failure to persist sending leaves pending advertisement retryable',async t=>{
 const {path,store,now,block,unblock}=await fixture(t);
 const job={status:'pending',at:now(),next:0};
 await store.put('outbox','ad',job);
 await block();
 await assert.rejects(store.put('outbox','ad',{...job,status:'sending'}));
 assert.equal(store.data.outbox.ad.status,'pending');
 await unblock();
 assert.equal((await createDeliveryStore(path,now)).data.outbox.ad.status,'pending');
 await store.put('outbox','ad',{...job,status:'sending'});
 assert.equal((await createDeliveryStore(path,now)).data.outbox.ad.status,'sending');
});
test('failed inbox write is not mistaken for durable intake',async t=>{
 const {path,store,now,block,unblock}=await fixture(t);
 const job={message:{messageTimestamp:now()/1000,message:{conversation:'test freight'}},next:0};
 await block();
 await assert.rejects(store.put('retries','msg',job));
 assert.equal(store.data.retries.msg,undefined);
 await unblock();
 await store.put('retries','msg',job);
 assert.deepEqual((await createDeliveryStore(path,now)).data.retries.msg,job);
});
test('failed removal preserves last durable job and concurrent writes remain ordered',async t=>{
 const {path,store,now,block,unblock}=await fixture(t);
 const job={message:{messageTimestamp:now()/1000},next:0};
 await store.put('retries','a',job);
 await block();
 await assert.rejects(store.remove('retries','a'));
 assert.deepEqual(store.data.retries.a,job);
 await unblock();
 await Promise.all([store.put('retries','b',job),store.remove('retries','a'),store.put('retries','c',job)]);
 assert.deepEqual(Object.keys(store.data.retries).sort(),['b','c']);
 assert.deepEqual(Object.keys((await createDeliveryStore(path,now)).data.retries).sort(),['b','c']);
});

test('uncertain send remains guarded if storing its receipt fails',async t=>{
 const {path,store,now,block,unblock}=await fixture(t);
 const job={status:'sending',at:now(),next:0};
 await store.put('outbox','ad',job);
 await block();
 await assert.rejects(store.put('outbox','ad',{...job,status:'receipt',messageId:'synthetic'}));
 assert.equal(store.data.outbox.ad.status,'sending');
 await unblock();
 assert.equal((await createDeliveryStore(path,now)).data.outbox.ad.status,'sending');
});
test('retention and completed timestamps stay unchanged',async t=>{
 const {path,store,now}=await fixture(t);
 await store.put('retries','expired',{message:{messageTimestamp:now()/1000-3600}});
 assert.equal(store.data.retries.expired,undefined);
 const job={status:'sent',at:now()};
 await store.put('outbox','ad',job);
 assert.equal(store.data.outbox.ad.completedAt,now());
 assert.deepEqual((await createDeliveryStore(path,now)).data.outbox.ad,store.data.outbox.ad);
});
