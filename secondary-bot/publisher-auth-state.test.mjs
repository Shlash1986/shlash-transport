import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Exercise the exact loader selected by connect() without importing the live bot.
const source=await readFile(new URL('./index.js',import.meta.url),'utf8');
const ordered=source.includes('const {state,saveCreds}=await publisherAuthState.open(authDir);');
async function makeLoader(load,opts={}){
 if(!ordered)return {open:load}; // Original code path, for regression reproduction.
 const {createPublisherAuthState}=await import('./publisher-auth-state.mjs');
 return createPublisherAuthState(load,opts);
}
function gate(){let release;const promise=new Promise(r=>{release=r;});return {promise,release};}
test('reconnect waits for pending credential writes before reading the same directory',async()=>{
 const events=[],g=gate();let generation=0;
 const manager=await makeLoader(async()=>{const id=++generation;events.push('read'+id);return {state:{},saveCreds:async()=>{events.push('save'+id);await g.promise;events.push('done'+id);}};});
 const old=await manager.open('synthetic-a');const writing=old.saveCreds();
 await Promise.resolve();const next=manager.open('synthetic-a');
 await Promise.resolve();await Promise.resolve();
 const before=[...events];g.release();await Promise.all([writing,next]);
 assert.deepEqual(before,['read1','save1']);
 assert.deepEqual(events,['read1','save1','done1','read2']);
});
test('late credential events from a superseded socket cannot overwrite new state',async()=>{
 const events=[];let gen=0;const m=await makeLoader(async()=>{const id=++gen;return {state:{},saveCreds:async()=>events.push(id)};});
 const old=await m.open('synthetic-a');const fresh=await m.open('synthetic-a');
 await old.saveCreds();await fresh.saveCreds();assert.deepEqual(events,[2]);
});
test('same-directory credential updates serialize; other accounts remain independent',async()=>{
 const g=gate(),events=[];let count=0;
 const m=await makeLoader(async d=>({state:{},saveCreds:async()=>{const i=++count;events.push(d+i);if(d==='a'&&i===1)await g.promise;}}));
 const a=await m.open('a');const b=await m.open('b');
 const first=a.saveCreds(),second=a.saveCreds();
 await b.saveCreds();const before=[...events];g.release();await Promise.all([first,second]);
 assert.deepEqual(before,['a1','b2']);assert.deepEqual(events,['a1','b2','a3']);
});
test('write failure is observed and retried before next auth read',async()=>{
 let fail=true,reads=0,writes=0,reported=0;
 const m=await makeLoader(async()=>{reads++;return {state:{},saveCreds:async()=>{writes++;if(fail)throw Error('synthetic disk failure');}};},{onFailure:()=>reported++});
 const old=await m.open('a');await old.saveCreds();
 assert.equal(reported,1);assert.equal(reads,1);
 await assert.rejects(m.open('a'),/Pending credential save failed/);assert.equal(reads,1);
 fail=false;await m.open('a');assert.equal(reads,2);assert.equal(writes,3);assert.equal(reported,2);
});
test('successful later write clears previous failure; no duplicate save on reconnect',async()=>{
 let fail=true,writes=0;
 const m=await makeLoader(async()=>({state:{},saveCreds:async()=>{writes++;if(fail)throw Error('disk');}}));
 const old=await m.open('a');await old.saveCreds();fail=false;await old.saveCreds();await m.open('a');assert.equal(writes,2);
});
test('connect uses the ordered loader and handles credential events with its writer',()=>{
 assert(ordered);assert.match(source,/sock\.ev\.on\('creds\.update',saveCreds\)/);
});

test('reconnect drains accepted Signal key writes before loading the new socket',async()=>{
 const events=[],g=gate();let generation=0;
 const manager=await makeLoader(async()=>{
  const id=++generation;events.push('read'+id);
  return {state:{keys:{async get(){return {};},async set(){events.push('write'+id);await g.promise;events.push('done'+id);}}},saveCreds:async()=>{}};
 });
 const old=await manager.open('a');
 const writing=old.state.keys.set({session:{synthetic:{}}});
 await Promise.resolve();
 const next=manager.open('a');
 await Promise.resolve();await Promise.resolve();
 const before=[...events];g.release();
 await Promise.all([writing,next]);
 assert.deepEqual(before,['read1','write1']);
 assert.deepEqual(events,['read1','write1','done1','read2']);
});
test('superseded sockets cannot read or overwrite the new generation Signal keys',async()=>{
 const events=[];let generation=0;
 const manager=await makeLoader(async()=>{
  const id=++generation;
  return {state:{keys:{async get(){events.push('get'+id);return {synthetic:id};},async set(){events.push('set'+id);}}},saveCreds:async()=>{}};
 });
 const old=await manager.open('a');
 const fresh=await manager.open('a');
 await assert.rejects(old.state.keys.get('session',['synthetic']),/Superseded publisher auth key operation/);
 await assert.rejects(old.state.keys.set({session:{synthetic:null}}),/Superseded publisher auth key operation/);
 assert.deepEqual(await fresh.state.keys.get('session',['synthetic']),{synthetic:2});
 await fresh.state.keys.set({session:{synthetic:{}}});
 assert.deepEqual(events,['get2','set2']);
});
test('a failed Signal key operation propagates without blocking later auth operations or other directories',async()=>{
 const g=gate(),events=[];
 const manager=await makeLoader(async dir=>({state:{keys:{async get(){return {synthetic:dir};},async set(data){events.push(dir);if(data.fail){await g.promise;throw Error('synthetic write failure');}}}},saveCreds:async()=>{}}));
 const a=await manager.open('a'),b=await manager.open('b');
 const failure=a.state.keys.set({fail:true});
 const rejected=assert.rejects(failure,/synthetic write failure/);
 await b.state.keys.set({});
 assert.deepEqual(events,['a','b']);
 g.release();await rejected;
 await a.state.keys.set({});
 assert.deepEqual(await a.state.keys.get('session',['synthetic']),{synthetic:'a'});
 await manager.open('a');
 assert.deepEqual(events,['a','b','a']);
});
