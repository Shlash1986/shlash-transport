import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('low-space scan cannot delay durable recovery and scan errors are contained',async()=>{
 const src=await readFile(new URL('./delivery-store.mjs',import.meta.url),'utf8');
 const body=src.slice(src.indexOf('  const disk='),src.indexOf('  try{\n   const bytes=await readFile(path)'));
 const run=Function('statfs','dirname','opendir','console','path','return (async()=>{'+body+'})()');
 let reject, warnings=0;
 const stalled=new Promise((_,no)=>{reject=no});
 const work=run(async()=>({bavail:1,bsize:1}),x=>x,()=>stalled,{info(){},warn(){warnings++}},'/data/test');
 const ready=await Promise.race([work.then(()=>true),new Promise(resolve=>setImmediate(()=>resolve(false)))]);
 reject(Error('synthetic scan failure'));await work;await new Promise(resolve=>setImmediate(resolve));
 assert.equal(ready,true);assert.equal(warnings,1);
});
