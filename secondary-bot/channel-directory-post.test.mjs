import test from 'node:test';
import assert from 'node:assert/strict';
import {createDirectoryPublisher,DIRECTORY_POST,isDirectoryPost} from './channel-directory-post.mjs';

const H=60*60*1000;
const channel='1@newsletter',group='2@g.us';
function fixture({disk={},fail=false,role='OWNER',member=true}={}){
 let time=10*H;
 const sends=[],events=[];
 const sock={user:{id:'3:2@s.whatsapp.net'},
  newsletterMetadata:async()=>({id:channel,viewer_metadata:{role}}),
  groupMetadata:async()=>({id:group,announce:true,participants:member?[{id:'3@s.whatsapp.net',admin:'admin'}]:[]}),
  sendMessage:async(id,message)=>{sends.push([id,message.text]);if(fail)throw Error('unknown outcome');return {key:{id:'ack'}};}
 };
 const pub=createDirectoryPublisher({path:'test',group,primary:()=>channel,getSocket:()=>sock,isCurrent:s=>s===sock,
  now:()=>time,report:(...args)=>events.push(args),
  read:async p=>{if(disk[p]===undefined)throw Object.assign(Error(),{code:'ENOENT'});return disk[p];},
  write:async(p,v)=>{disk[p]=v;},move:async(from,to)=>{disk[to]=disk[from];delete disk[from];}
 });
 return {pub,sends,events,disk,advance:ms=>time+=ms};
}
test('one identical approved post per destination every three hours, not on concurrent ticks',async()=>{
 const x=fixture();await Promise.all([x.pub.tick(),x.pub.tick()]);
 assert.deepEqual(x.sends,[[channel,DIRECTORY_POST],[group,DIRECTORY_POST]]);
 x.advance(3*H-1);await x.pub.tick();assert.equal(x.sends.length,2);
 x.advance(1);await x.pub.tick();assert.equal(x.sends.length,4);
 assert.equal(isDirectoryPost(DIRECTORY_POST),true);
 assert.equal(isDirectoryPost(DIRECTORY_POST.replace('com.trucklink.mena','com.example')),false);
});
test('does not send if membership or publishing role fails to verify',async()=>{
 const x=fixture({role:'SUBSCRIBER',member:false});await x.pub.tick();
 assert.deepEqual(x.sends,[]);assert.deepEqual(x.events,[['channel','permission_unverified'],['group','permission_unverified']]);
});
test('restart and uncertain outcomes do not duplicate, even if a tick is late',async()=>{
 const x=fixture({fail:true});await x.pub.tick();
 const y=fixture({disk:x.disk});await y.pub.tick();assert.equal(y.sends.length,0);
 y.advance(24*H);await y.pub.tick();assert.equal(y.sends.length,2);
});
test('invalid saved state fails closed',async()=>{
 const x=fixture({disk:{test:'not json'}});await x.pub.tick();
 assert.equal(x.sends.length,0);assert.deepEqual(x.events,[['worker','state_error']]);
});
