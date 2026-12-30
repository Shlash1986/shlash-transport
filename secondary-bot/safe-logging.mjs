// libsignal logs entire SessionEntry objects, including private ratchet keys.
// Filter only those diagnostics; retain real decryption and connection errors.
export function installSafeLogging(target=console){
 const noisy=/^(?:Closing session:|Opening session:|Removing old closed session:|Session already closed|Closing open session in favor of incoming prekey bundle|Decrypted message with closed session\.)/;
 const originals={};
 for(const level of ['info','log','warn','error']){
  originals[level]=target[level];
  target[level]=function(...args){
   if(typeof args[0]==='string'&&noisy.test(args[0]))return;
   const safe=args.map(arg=>arg&&typeof arg==='object'&&('currentRatchet' in arg||'privKey' in arg||'rootKey' in arg)?'[session redacted]':arg);
   return originals[level].apply(target,safe);
  };
 }
 return ()=>{for(const level of Object.keys(originals))target[level]=originals[level];};
}
installSafeLogging();

// Baileys emits { key, err } with this exact message. Read only the
// error's message to select a fixed category; never log it or the key.
function decryptClass(args){
 const message=args.find(arg=>arg&&typeof arg==='object'&&typeof arg.err?.message==='string')?.err.message??'';
 if(/no (?:sender key|senderkey)|sender.?key (?:not found|missing)|no session record.*sender/i.test(message))return 'missing_sender_key';
 if(/no session (?:found|record|available)|session (?:not found|missing)|no open session/i.test(message))return 'missing_session';
 if(/bad mac|invalid mac|authentication tag/i.test(message))return 'integrity_check_failed';
 if(/key used already|too old|old counter|duplicate message|counter.*(?:invalid|past)/i.test(message))return 'stale_or_replayed_key';
 if(/prekey|pre-key/i.test(message))return 'prekey_error';
 return 'unknown';
}

// Baileys supports the Pino logger interface. Keep warn/error as single lines,
// and do not serialize arbitrary protocol objects containing session material.
export const socketLogger={level:'warn',child(){return this;},trace(){},debug(){},info(){},
 warn(...args){console.warn('WhatsApp warning',...args.filter(x=>typeof x==='string').map(x=>x.slice(0,300)));},
 error(...args){
  if(args.some(arg=>arg==='failed to decrypt message')){
   console.error('WhatsApp error failed to decrypt message', 'category='+decryptClass(args));
   return;
  }
  console.error('WhatsApp error',...args.filter(x=>typeof x==='string').map(x=>x.slice(0,300)));
 },
 fatal(...args){this.error(...args);}
};
