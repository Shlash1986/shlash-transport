import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('./index.js',import.meta.url),'utf8');

function fixture({failCount=0,candidateSession=false}={}){
 const socket={},different={},pending=[],calls=[],reconnectTimers=new Map();
 const ctx=vm.createContext({
  reconnectTimers,reconnectAttempts:new Map(),authDir:'/mock',candidate:candidateSession,
  activeSocket:candidateSession?different:socket,pendingSocket:candidateSession?socket:null,sock:socket,
  status:'disconnected',replacementStatus:'reconnecting',openedAt:0,waiting:candidateSession,selected:!candidateSession,
  code:500,DisconnectReason:{loggedOut:401}, console:{log(){},error(){}},
  setTimeout(callback,delay){const timer={callback,delay};pending.push(timer);return timer;},
  async connect(dir,candidate){calls.push([dir,candidate]);if(calls.length<=failCount)throw Error('simulated setup failure');}
 });
 const start=source.indexOf('    if((selected||waiting)&&code!==DisconnectReason.loggedOut');
 const stop=source.indexOf('\n   }\n });',start);
 assert.ok(start>=0&&stop>start);
 return {ctx,pending,calls,reconnectTimers,start:()=>vm.runInContext(source.slice(start,stop),ctx)};
}

test('reconnect retries transient setup failures with increasing bounded delay, then stops on success',async()=>{
 const f=fixture({failCount:8});
 f.start();f.start();
 assert.equal(f.pending.length,1);
 for(let i=0;i<9;i++)await f.pending[i].callback();
 assert.deepEqual(f.pending.map(t=>t.delay),[7000,14000,28000,56000,112000,224000,300000,300000,300000]);
 assert.equal(f.calls.length,9);assert.equal(f.reconnectTimers.size,0);
});

test('a replaced active account or pending candidate is not revived by stale retry',async()=>{
 for(const candidateSession of [false,true]){
  const f=fixture({candidateSession,failCount:1});
  f.start();await f.pending[0].callback();
  f.ctx.activeSocket={};f.ctx.pendingSocket=null;
  await f.pending[1].callback();
  assert.equal(f.calls.length,1);assert.equal(f.reconnectTimers.size,0);
 }
});

test('logged out session is not retried',()=>{
 const f=fixture();f.ctx.code=401;f.start();assert.equal(f.pending.length,0);
});
