import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('./index.js',import.meta.url),'utf8');
// Load the pure parser only, never boot WhatsApp or access live contacts.
const start=src.indexOf('const ARABIC_DIGITS'),end=src.indexOf('// Presentation only:');
assert(start>=0&&end>start);
const parse=new Function(src.slice(start,end)+'\nreturn parse;')();
const cases=[["معرة مصرين للموصل","السلام عليكم يا شباب لازمني ارفليه او سطحه تحمل بصل 34 طون من معرت مصرين الى الموصل الاجار 1400 تخليص ربيعه الجاهز يتوصل معانا\n+963900000000"],["برج العرب الخرطوم","بسم الله الرحمن الرحيم\nمكلوب عربيه جوانب تحميل من برج العرب الي الخرطوم\n٣٨ طن التحميل جاهز الي جاهز يكلمني\n+201000000000"],["بنها الرياض","مطلوب براد الرياض\n🍊🍊🍊🍊🍊🍊🍋🍋🍋\nمن بنها. +201000000000"],["origin missing","مطلوب براد الرياض\nمشكل\n+201000000000"],["ambiguous","مطلوب براد الرياض\nمطلوب براد قطر\nمن بنها. +201000000000"],["unclear labels","مطلوب 20 شاحنة\nمن: الدقم\nإلى: روما 2\n+96890000000"],["labeled valid","مطلوب 2 براد\nمن: حلب\nإلى: دبي\n+963900000000"],["sale","مطلوب براد الرياض للبيع\nمن بنها. +201000000000"],["old regular","مطلوب براد من حمص إلى دبي\n+963900000000"],["old transit","مطلوب سطحه من حمص الى الموصل طريق ربيعة\n+963900000000"]];
const expected=[["معرة مصرين","الموصل"],["برج العرب","الخرطوم"],["بنها","الرياض"],null,null,null,["حلب","دبي"],null,["حمص","دبي"],["حمص","الموصل"]];
for(let i=0;i<cases.length;i++){const [name,text]=cases[i];test(name,()=>{const result=parse(text);const e=expected[i];if(e){assert.equal(result.publishable,true);assert.deepEqual([result.load.from_city,result.load.to_city],e);}else assert.equal(result.publishable,false);});}
