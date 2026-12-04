import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const parser=readFileSync(new URL('./index.js',import.meta.url),'utf8')
  .split('import makeWASocket,')[0].replace(/^import .*;$/gm,'');
const {parse, readyPlainDispatch}=vm.runInNewContext(parser+';({parse,readyPlainDispatch})');
const contact='+963900000001';

test('a definite dual vehicle request keeps both trucks on a validated route',()=>{
  for(const vehicle of ['البرادين','الستارتين','السيارتين','برادين']){
    const text='مطلوب '+vehicle+' من باب الهوى إلى دبي\n'+contact;
    const result=parse(text);
    assert.equal(result.kind,'load');
    assert.equal(result.publishable,true,vehicle);
    assert.equal(result.load.from_city,'باب الهوى');
    assert.equal(result.load.to_city,'دبي');
    assert.equal(result.load.trucks_required,2,vehicle);
    assert.equal(result.load.notes,text);
    assert(readyPlainDispatch(text));
  }
});

test('missing contact and equipment sale do not become publishable',()=>{
  assert.equal(readyPlainDispatch('مطلوب البرادين من باب الهوى إلى دبي'),false);
  assert.equal(readyPlainDispatch('البرادين للبيع من باب الهوى إلى دبي\n'+contact),false);
  assert.equal(readyPlainDispatch('مطلوب الرادين من باب الهوى إلى دبي\n'+contact),false);
});

test('vehicle quantities in the cargo notes are not added to the requested count',()=>{
  const text='مطلوب براد من باب الهوى إلى دبي\nالحمولة قطع غيار للسيارتين\n'+contact;
  assert.equal(parse(text).load.trucks_required,1);
});
