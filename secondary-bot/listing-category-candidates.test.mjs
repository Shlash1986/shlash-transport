import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyListingCandidate as classify,smallVehicleLabel as vehicle} from './listing-category-candidates.mjs';
const cases=[
 ['مطلوب سائق شاحنة للعمل في حلب','job','opportunity_type','driver_wanted'],
 ['سائق يبحث عن عمل في دمشق','job','opportunity_type','driver_available'],
 ['شوفير عم دور على شغل بالسعودية','job','opportunity_type','driver_available'],
 ['ابحث عن شاحنة للعمل عليها','job','opportunity_type','driver_available'],
 ['مطلوب معاون سائق في العراق','job','opportunity_type','companion_driver'],
 ['مكتب تخليص جمركي في نصيب','service','service_type','customs_clearance'],
 ['مكتب شحن بري في دمشق','service','service_type','transport_office'],
 ['بنشرجي متنقل في حلب','service','service_type','tire_mobile'],
 ['ورشة ميكانيك شاحنات في حمص','service','service_type','mechanic_shop'],
 ['ميكانيكي متنقل في بغداد','service','service_type','mechanic_mobile'],
 ['ورشة حدادة ولحام في دمشق','service','service_type','welding'],
 ['كهربائي شاحنات في الرياض','service','service_type','electric'],
 ['خدمة سحب شاحنات في إدلب','service','service_type','lifting_service'],
 ['مطلوب شاحنة صغيرة ٣٫٥ طن من دمشق الى حمص','small_vehicle_candidate','vehicle','شاحنة صغيرة 3.5 طن'],
 ['دينا متوفرة في حلب','small_vehicle_candidate','vehicle','دينا'],
 ['مطلوب بيك اب من حلب الى حمص','small_vehicle_candidate','vehicle','بيك أب']
];
for(const [input,kind,key,value] of cases)test(input,()=>{const result=classify(input);assert.equal(result?.kind,kind);assert.equal(result?.[key],value);assert.equal(result?.requiresReview,true);});
test('service request is not a service provider',()=>assert.equal(classify('مطلوب ميكانيكي في دمشق')?.kind,'service_request'));
test('unrelated truck freight and sales are not jobs or services',()=>{assert.equal(classify('مطلوب شاحنة من حمص الى بغداد'),null);assert.equal(classify('دينا للبيع'),null);});
test('mixed freight and service requires review',()=>assert.equal(classify('مطلوب شاحنة من حمص الى بغداد مكتب تخليص جمركي في بغداد')?.kind,'ambiguous'));
test('cargo weight is not vehicle capacity',()=>{assert.equal(vehicle('مطلوب شاحنة تحمل بضاعة وزن 12 طن'),null);assert.equal(vehicle('شاحنة 13.5 طن'),null);assert.equal(vehicle('بيك اب حمولة 3.5 طن'),'بيك أب');assert.equal(vehicle('شاحنة متوسطة ۷٫۵ طن'),'شاحنة متوسطة 7.5 طن');});
