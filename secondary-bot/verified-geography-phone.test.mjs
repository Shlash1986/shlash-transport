import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('./index.js',import.meta.url),'utf8');
const api=vm.runInNewContext(source.split('import makeWASocket,')[0].replace(/^import .*;$/gm,'')+';({parse,inferCountry,normalizeContact,validateAIParse})');
test('recognizes major freight hubs in all 19 supported country dictionaries',()=>{
 for(const [city,country] of [['سفاجا','مصر'],['العاشر من رمضان','مصر'],['درعا','سوريا'],['الرياض','السعودية'],['جبل علي','الإمارات'],['بغداد','العراق'],['إربد','الأردن'],['بيروت','لبنان'],['مسقط','عُمان'],['الجهراء','الكويت'],['الدوحة','قطر'],['المنامة','البحرين'],['مرسين','تركيا'],['عدن','اليمن'],['بنغازي','ليبيا'],['بورتسودان','السودان'],['رام الله','فلسطين'],['الدار البيضاء','المغرب'],['وهران','الجزائر'],['صفاقس','تونس']])assert.equal(api.inferCountry(city),country,city);
 assert.equal(api.inferCountry('شيء مجهول'),null);
});
test('Safaga is in Egypt; ferry mentions alone are not endpoints',()=>{
 const contact='+201012345678';
 const p=api.parse('مطلوب براد من الجبيل إلى سفاجا',contact);
 assert.equal(p.publishable,true);assert.equal(p.load.to_country,'مصر');
 const q=api.parse('مطلوب براد من سفاجا إلى قطر',contact);
 assert.equal(q.load.from_country,'مصر');
 const r=api.parse('مطلوب براد من حلب إلى بغداد طريق سفاجا',contact);
 assert.equal(r.load.to_city,'بغداد');
 assert.equal(api.parse('مطلوب براد دبي حمل ناشف طريق سفاجا',contact).publishable,false);
});
test('telephone country never inferred from route; ambiguous local numbers require evidence',()=>{
 for(const [raw,fallback,country,expected] of [
 ['01012345678',null,'الإمارات','+201012345678'],
 ['٠١٠١٢٣٤٥٦٧٨',null,'السعودية','+201012345678'],
 ['0501234567',null,'الإمارات',null],
 ['0501234567','+971501234567','السعودية','+971501234567'],
 ['00966501234567',null,'مصر','+966501234567'],
 ['+971501234567',null,'مصر','+971501234567'],
 ['12345',null,'مصر',null]
 ])assert.equal(api.normalizeContact(raw,fallback,country),expected);
});
