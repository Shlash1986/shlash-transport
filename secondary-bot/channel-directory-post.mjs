import {readFile,writeFile,rename} from 'node:fs/promises';

const INTERVAL=3*60*60*1000;
const START='🚛 تابع حمولات شاحنات الشرق حسب منطقتك:';
const PLAY='https://play.google.com/store/apps/details?id=com.trucklink.mena';
const LEVANT='https://whatsapp.com/channel/0029VbEHGmgHAdNXnIStzD1K';
const GULF='https://whatsapp.com/channel/0029Vb9hR3OGpLHKbwrkko0E';
export const DIRECTORY_POST=[START,
 '🇸🇾🇮🇶🇯🇴🇱🇧 حمولات سوريا والعراق والأردن ولبنان، داخل هالدول ومن وإليها:\n'+LEVANT,
 '🚚 حمولات الخليج، داخل الخليج ومن وإليه:\n'+GULF,
 '📲 حمّل تطبيق شاحنات الشرق من Google Play:\n'+PLAY
].join('\n\n');

export function isDirectoryPost(text){
 const value=String(text??'').trim();
 return value.startsWith(START)&&[PLAY,LEVANT,GULF].every(url=>value.includes(url));
}
const identity=(id)=>String(id??'').split('@')[0].split(':')[0];
export async function verifyOfficialGroup(sock,id){
 const group=await sock.groupMetadata(id);
 if(group?.id!==id||group.isCommunity)return false;
 const self=new Set([sock.user?.id,sock.user?.lid].filter(Boolean).map(identity));
 const member=(group.participants??[]).find(p=>[p.id,p.lid,p.jid,p.phoneNumber].some(id=>self.has(identity(id))));
 return !!member&&(!group.announce||!!member.admin);
}
export function createDirectoryPublisher({path,primary,group,isCurrent,getSocket,
 now=Date.now,report=()=>{},read=readFile,write=writeFile,move=rename}){
 let running,state;
 const checkAfter={channel:0,group:0};
 async function run(){
  const sock=getSocket();
  if(!sock||!isCurrent(sock))return;
  if(!state){
   try{const parsed=JSON.parse(await read(path,'utf8'));
    if(parsed?.version!==1||!parsed.last||typeof parsed.last!=='object'||Array.isArray(parsed.last)||
       Object.entries(parsed.last).some(([k,v])=>!['channel','group'].includes(k)||!Number.isFinite(v)||v<0))throw Error('invalid state');
    state=parsed;
   }catch(error){if(error.code!=='ENOENT')throw error;state={version:1,last:{}};}
  }
  for(const area of ['channel','group']){
   if(!isCurrent(sock))return;
   const at=now();
   if((state.last[area]!==undefined&&at-state.last[area]<INTERVAL)||at<checkAfter[area])continue;
   const target=area==='channel'?primary():group;
   if(area==='channel'&&!/^\d+@newsletter$/.test(target??''))continue;
   if(area==='group'&&!/^\d+(?:-\d+)?@g\.us$/.test(target??''))continue;
   let allowed=false;
   try{
    if(area==='group')allowed=await verifyOfficialGroup(sock,target);
    else{
     const meta=await sock.newsletterMetadata('jid',target);
     allowed=meta?.id===target&&['OWNER','ADMIN'].includes(meta.viewer_metadata?.role);
    }
   }catch{/* Read access can be retried without sending. */}
   if(!allowed){checkAfter[area]=now()+5*60*1000;report(area,'permission_unverified');continue;}
   if(!isCurrent(sock))return;
   // Persist before touching WhatsApp. Even an uncertain result cannot trigger a duplicate on restart.
   const next={version:1,last:{...state.last,[area]:now()}};
   await write(path+'.tmp',JSON.stringify(next),{mode:0o600});
   await move(path+'.tmp',path);
   state=next;
   if(!isCurrent(sock)){report(area,'connection_changed');continue;}
   let sent;
   try{sent=await sock.sendMessage(target,{text:DIRECTORY_POST,linkPreview:null});}
   catch{report(area,'send_unconfirmed');continue;}
   report(area,sent?.key?.id?'receipt':'send_unconfirmed');
  }
 }
 return {tick(){
  if(!running)running=run().catch(()=>report('worker','state_error')).finally(()=>{running=null;});
  return running;
 }};
}
