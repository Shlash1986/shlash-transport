import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('./index.js',import.meta.url),'utf8');
const api=vm.runInNewContext(source.split('import makeWASocket,')[0].replace(/^import .*;$/gm,'')+';({parse,trailer,weight})');
const contact='+963991898478';
for(const [raw,label] of [
 ['مطلوب بيك اب من حلب إلى حمص','بيك أب'],
 ['مطلوب فان من دمشق إلى حمص','فان'],
 ['مطلوب شاحنة صغيرة ٣٫٥ طن من دمشق إلى حمص','شاحنة صغيرة 3.5 طن'],
 ['مطلوب شاحنة متوسطة 7,5 طن من حلب إلى دمشق','شاحنة متوسطة 7.5 طن'],
 ['مطلوب شاحنة 12 طن من دمشق إلى حمص','شاحنة متوسطة 12 طن']
])test(raw,()=>{const p=api.parse(raw,contact);assert.equal(p.publishable,true,JSON.stringify(p));assert.equal(p.kind,'load');assert.equal(p.load.transport_scope,'local');assert.equal(p.load.required_trailer_type,label);assert.equal(p.load.weight_tons,null);});
test('explicit cargo weight remains distinct from vehicle capacity',()=>{assert.equal(api.weight('مطلوب شاحنة صغيرة 3.5 طن وزن البضاعة 2 طن'),2);assert.equal(api.weight('مطلوب شاحنة 7,5 طن وزن 5 طن'),5);assert.equal(api.weight('حمولة وزن 12 طن'),12);assert.equal(api.trailer('حمولة وزن 12 طن'),null);});
test('do not publish without a route or contact',()=>{assert.equal(api.parse('مطلوب بيك اب',contact).publishable,false);assert.equal(api.parse('مطلوب فان من حلب إلى حمص').publishable,false);});
test('Arabic conjunction فان alone is not a van',()=>assert.equal(api.trailer('فإن هذا الكلام صحيح'),null));
