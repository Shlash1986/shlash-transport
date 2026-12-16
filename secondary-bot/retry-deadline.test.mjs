import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('./index.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf('function retryReady('),source.indexOf('function readyPlainDispatch('));
const {retryReady,aiRetryDeadline}=Function('readyPlainDispatch',helpers+'return {retryReady,aiRetryDeadline}')(()=>true);
const job={aiDeferred:true,parserChecked:true,next:100000};
test('mixed message cannot bypass a fresh cooldown on either path',()=>{
 assert.match(source,/!retryReady\(previousRetry,originalText\)/);
 assert.match(source,/filter\(\(\[,job\]\)=>retryReady\(job,/);
 assert.match(source,/aiDeferred:true,parserChecked:true,next:aiRetryDeadline/);
 assert.equal(retryReady(job,'mixed',99999),false);
 assert.equal(retryReady(job,'mixed',100000),true);
});
test('legacy parser recovery remains available',()=>assert.equal(retryReady({...job,parserChecked:false},'plain',0),true));
test('ordinary retry waits',()=>assert.equal(retryReady({next:500},'plain',0),false));
test('later part cannot shorten first deadline',()=>assert.equal(aiRetryDeadline(job,1000,0),100000));
test('invalid delay remains retryable',()=>assert.ok(aiRetryDeadline({},undefined,0)>=60000));
test('long wait respected',()=>assert.ok(aiRetryDeadline(job,120000,0)>=120000));
