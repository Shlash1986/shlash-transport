import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('./index.js',import.meta.url),'utf8');
const api=vm.runInNewContext(source.split('import makeWASocket,')[0].replace(/^import .*;$/gm,'')+';({inferCountry,canonicalPlace,parse})');
test('audited ports and place variants resolve to the right country',()=>{
 for(const [city,country] of [['جبيل السعودية','السعودية'],['جبيل لبنان','لبنان'],['الجبيل','السعودية'],['طبرجل','السعودية'],['توشكي','مصر'],['طربيل','العراق'],['امدرمان','السودان'],['JEDDAH','السعودية'],['Dammam','السعودية'],['مرفا اللاذقية','سوريا'],['ميناء جيزان','السعودية'],['السليل','السعودية'],['طواريج','العراق']])assert.equal(api.inferCountry(city),country,city);
 assert.equal(api.canonicalPlace('Dammam'),'الدمام');
 assert.equal(api.canonicalPlace('مرفا اللاذقية'),'مرفأ اللاذقية');
});
