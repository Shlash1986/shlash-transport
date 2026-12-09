import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createFreightGroupSignals} from './freight-group-signals.mjs';
const source=fs.readFileSync(new URL('./index.js',import.meta.url),'utf8');
const parse=vm.runInNewContext(source.split('import makeWASocket,')[0].replace(/^import .*;$/gm,'')+';parse');
function setup(options={}){
 let t=Date.parse('2026-12-09T12:00Z');
 const signals=createFreightGroupSignals({parse,groupId:'synthetic-group@g.us',now:()=>t,...options});
 const post=(id,text,{who='synthetic-a',jid='synthetic-group@g.us',reply,fromMe=false,stamp=t,other}={})=>
  signals.observe({jid,id,text,stamp,m:{key:{participant:who,fromMe},message:{extendedTextMessage:{text,contextInfo:reply?{stanzaId:reply,...(other?{remoteJid:other}:{})}:null}}}});
 return {signals,post,advance:min=>{t+=min*60000;}};
}
const ad='مطلوب ستارة من حلب إلى حمص';
test('a new request or replay is not evidence that there is a gap',()=>{
 const {signals,post,advance}=setup();post('a',ad);advance(60);post('a',ad);
 assert.equal(signals.snapshot().tracked,1);assert.equal(signals.snapshot().repeatedWithoutObservedResolution,0);
});
test('repost separated by time is unconfirmed, not a proven failure',()=>{
 const {signals,post,advance}=setup();post('a',ad);advance(10);post('b',ad);
 assert.equal(signals.snapshot().repeatedWithoutObservedResolution,0);
 advance(60);post('c',ad);
 assert.equal(signals.snapshot().tracked,1);assert.equal(signals.snapshot().repeatedWithoutObservedResolution,1);
});
test('only same requester tied to original message can update confirmed evidence',()=>{
 const {signals,post,advance}=setup();post('a',ad);advance(60);
 post('b','لسا ما لقينا',{reply:'a',who:'synthetic-other'});
 post('c','لسا ما لقينا',{reply:'a',other:'another@g.us'});
 post('d','لسا ما لقينا؟',{reply:'a'});
 assert.equal(signals.snapshot().explicitlyStillSeeking,0);
 post('e','يا شباب لسا ما لقينا',{reply:'a'});
 assert.equal(signals.snapshot().explicitlyStillSeeking,1);
 post('f','هل تم الاتفاق',{reply:'a'});
 post('g','ما تم الاتفاق',{reply:'a'});
 assert.equal(signals.snapshot().explicitlyClosed,0);
 post('h','تم تأمين الشاحنة، شكرا',{reply:'a'});
 assert.equal(signals.snapshot().explicitlyClosed,1);
 assert.equal(signals.snapshot().explicitlyStillSeeking,0);
});
test('ignores private, channel, own, stale and non-freight messages',()=>{
 const {signals,post}=setup();
 post('a',ad,{jid:'synthetic@s.whatsapp.net'});post('b',ad,{jid:'synthetic@newsletter'});post('group',ad,{jid:'unapproved@g.us'});post('c',ad,{fromMe:true});post('d',ad,{stamp:1});
 post('e','مطلوب شاحنة للبيع من حلب إلى حمص');post('f','مطلوب سائق للعمل من حلب إلى حمص');
 post('g','ستارة متاحة من حلب إلى حمص');post('h','مطلوب ستارة');
 assert.equal(signals.snapshot().tracked,0);
});
test('only grouped routes across three separate senders; no IDs or message text in report',()=>{
 const {signals,post,advance}=setup();
 for(let i=0;i<3;i++){post('a'+i,ad,{who:'synthetic-'+i});}
 advance(90);
 for(let i=0;i<2;i++){post('b'+i,ad,{who:'synthetic-'+i});}
 assert.deepEqual(signals.snapshot().recurringRoutes,[]);
 post('b2',ad,{who:'synthetic-2'});
 assert.deepEqual(signals.snapshot().recurringRoutes,[{route:'حلب → حمص | ستارة',observations:3}]);
 assert.doesNotMatch(JSON.stringify(signals.snapshot()),/synthetic|مطلوب|@g\.us/);
});
test('observations expire after 72h and do not send or modify messages',()=>{
 const {signals,post,advance}=setup();post('a',ad);advance(73*60);
 assert.equal(signals.snapshot().tracked,0);
});

test('pilot excludes history and stops accepting after the authorized window',()=>{
 const since=Date.parse('2026-12-09T12:00Z');
 const {signals,post,advance}=setup({since,until:since+60*60000});
 post('prior',ad,{stamp:since-1});
 assert.equal(signals.snapshot().tracked,0);
 post('new',ad);advance(61);post('expired',ad,{who:'another'});
 assert.equal(signals.snapshot().tracked,1);
});
