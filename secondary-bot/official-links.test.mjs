import test from 'node:test';
import assert from 'node:assert/strict';
import {RELAY_LINKS,cleanFreightLinks,formatGroupRelay,isRelayText} from './channel-group-relay.mjs';
test('official links remain exact and idempotent',()=>{const body='مطلوب براد من حلب إلى جدة';const out=formatGroupRelay(body);for(const link of Object.values(RELAY_LINKS))assert.equal(out.split(link).length,2);assert.equal(formatGroupRelay(out),out);assert(isRelayText(out));});
test('allow only our Play package and retain legacy relay detection',()=>{assert.equal(cleanFreightLinks(RELAY_LINKS.app+'&utm_source=x'),RELAY_LINKS.app);assert.equal(cleanFreightLinks('https://play.google.com/store/apps/details?id=another.app'),'');assert(isRelayText(RELAY_LINKS.site+'\n'+RELAY_LINKS.channel+'\nhttps://chat.whatsapp.com/ENfU2aCppVa545mZW7W5Y3'));});
