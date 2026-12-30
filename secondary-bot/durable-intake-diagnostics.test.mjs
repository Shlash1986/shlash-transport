import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const loggerSource=await readFile(new URL('./safe-logging.mjs',import.meta.url),'utf8');
const storeSource=await readFile(new URL('./delivery-store.mjs',import.meta.url),'utf8');

test('real Baileys logger argument shape emits only an allowlisted decryption subtype',()=>{
 const seen=[];
 const fakeConsole={info(){},log(){},warn(){},error:(...a)=>seen.push(a.join(' '))};
 const code=loggerSource.replaceAll('export ','')+'\nglobalThis.logUnderTest=socketLogger;';
 const ctx=vm.createContext({console:fakeConsole});vm.runInContext(code,ctx);
 const secret='123456789@private.invalid';
 const cases=[
  ['No SenderKey record '+secret,'missing_sender_key'],
  ['No session record '+secret,'missing_session'],
  ['Bad MAC '+secret,'integrity_check_failed'],
  ['Key used already or never filled '+secret,'stale_or_replayed_key'],
  ['Invalid pre-key '+secret,'prekey_error'],
  ['unclassified '+secret,'unknown']
 ];
 for(const [message,label] of cases){
  ctx.logUnderTest.error({key:{remoteJid:secret},err:{message,stack:secret}},'failed to decrypt message');
  assert.equal(seen.at(-1),'WhatsApp error failed to decrypt message category='+label);
 }
 ctx.logUnderTest.error('connection warning');
 assert.equal(seen.at(-1),'WhatsApp error connection warning');
 assert.ok(seen.every(s=>!s.includes(secret)));
});

test('ENOSPC preserves the last durable snapshot and does not acknowledge the write',async()=>{
 const snapshot='/fake/store'; const files=new Map();let simulateFull=false;
 const fs={
  readFile:async path=>{if(!files.has(path))throw Object.assign(Error('missing'),{code:'ENOENT'});return files.get(path);},
  writeFile:async(path,val)=>{if(simulateFull)throw Object.assign(Error('full'),{code:'ENOSPC'});files.set(path,Buffer.from(val));},
  rename:async(from,to)=>{files.set(to,files.get(from));files.delete(from);},
  rm:async path=>{files.delete(path);},
  lstat:async path=>({size:files.get(path).length}),
  statfs:async()=>null,opendir:async()=>{throw Error('unused');}
 };
 const code=storeSource.replace(/^import .+;$/gm,'').replaceAll('export ','')+'\nglobalThis.deliveryUnderTest=createDeliveryStore;';
 const ctx=vm.createContext({...fs,promisify:x=>x,gzip:async x=>Buffer.from(x),gunzip:async x=>x,constants:{},dirname:()=>'/fake',setInterval:()=>({unref(){}})});
 vm.runInContext(code,ctx);
 const store=await ctx.deliveryUnderTest(snapshot,()=>1_000_000);
 await store.put('outbox','ad',{at:1_000_000,status:'pending',text:'intake '.repeat(400)});
 const original=Buffer.from(files.get(snapshot));
 simulateFull=true;
 await assert.rejects(store.remove('outbox','ad'),{code:'ENOSPC'});
 assert.deepEqual(files.get(snapshot),original);
 assert.ok(!files.has(snapshot+'.tmp'));
 simulateFull=false;
 await store.save();
 assert.deepEqual(JSON.parse(files.get(snapshot).toString()).outbox,{});
});
