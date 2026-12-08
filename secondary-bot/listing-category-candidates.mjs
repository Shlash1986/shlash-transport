// Pure classification only. Never infer consent, location, licence, business name or phone.
// Non-freight candidates must use their own authorized publication path.
const normalize = raw => String(raw??'').toLowerCase().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0)).replace(/[إأآ]/g,'ا').replace(/ى/g,'ي').replace(/[ـ\u064b-\u065f\u0670]/g,'').replace(/[٫،]/g,'.').replace(/\s+/g,' ').trim();
const jobRules=[
 ['companion_driver',/(?:مطلوب|نحتاج|بدنا)\s+(?:معاون\s+سائق|سائق\s+مرافق|مساعد\s+سائق)/u],
 ['driver_wanted',/(?:مطلوب|نحتاج|بدنا|يلزمنا|نوظف)\s+(?:سائق|شوفير|سواق)(?=$|[\s:،.])/u],
 ['driver_available',/(?:سائق|شوفير|سواق).{0,55}(?:يبحث عن عمل|ابحث عن عمل|بحث عن عمل|بدور علي شغل|عم دور علي شغل|بدي اشتغل|بدور علي شاحن[ةه]|يبحث عن شاحن[ةه]|ابحث عن شاحن[ةه]|مستعد للعمل|متوفر للعمل|بحتاج شغل)|(?:ابحث عن|بدور علي|عم دور علي)\s+شاحن[ةه]\s+(?:للعمل عليها|اشتغل عليها)/u],
];
const serviceRules=[
 ['customs_clearance',/(?:مكتب\s+(?:للتخليص|تخليص)|مخلص\s+جمركي|خدمات\s+التخليص\s+الجمركي|نقدم\s+خدمات\s+التخليص|نقوم\s+بالتخليص)/u],
 ['transport_office',/(?:مكتب\s+(?:شحن|نقل)|شركة\s+شحن)\s*(?:بري|دولي|في|ب|:)/u],
 ['tire_shop',/(?:محل|ورشة|مركز|خدمة)\s+(?:بنشر|بنشرجي|اطارات|تصليح\s+اطارات)|(?:بنشرجي|بنشر)\s+(?:متنقل|متوفر|في|ب)|(?:بنشرجي|بنشر)\s+24\s+ساع[ةه]/u],
 ['mechanic_shop',/(?:ورشة|كراج|مركز|خدمة)\s+(?:ميكانيك|ميكانيكي|صيان[ةه]\s+شاحنات)|ميكانيكي\s+(?:متنقل|متوفر|في|ب)/u],
 ['electric',/(?:كهربائي\s+شاحنات|كهرباء\s+شاحنات|ورشة\s+كهرباء)/u],
 ['welding',/(?:ورشة\s+(?:حداد[ةه]|لحام)|حداد\s+شاحنات|لحام\s+شاحنات|حداد\s+متنقل)/u],
 ['lifting_service',/(?:خدمة\s+(?:سحب\s+شاحنات|انقاذ\s+شاحنات)|سطح[ةه]\s+(?:للانقاذ|لسحب\s+الشاحنات))/u]
];
const sale=/(?:للبيع|مطلوب\s+شراء|للايجار|مطلوب\s+استيجار)/u;
const request=/(?:مطلوب|ابحث عن|وين|مين بيعرف|بحاج[ةه] الى|بدي رقم|اريد رقم)\s+(?:مكتب|مخلص|ميكانيكي|بنشرجي|بنشر|كهربائي|حداد|ورشة|كراج|سطح[ةه])/u;
const freight=/(?:مطلوب\s+(?:شاحن[ةه]|سيار[ةه]|دينا|براد|بيك\s*اب)|تحميل\s+من|حمول[ةه]\s+من|نقل\s+من)/u;
export function smallVehicleLabel(raw){
 const n=normalize(raw);
 // Do not infer vehicle capacity from cargo weight, or assume a pickup's tonnage.
 const capacity=n.match(/(?:شاحن[ةه]|سيار[ةه]|دينا|فان|بيك\s*اب|انتر)\s+(?:(?:صغير[ةه]|متوسط[ةه]|حمولتها|سعتها|وزنها)\s+)?(3\.5|7\.5|12)\s*(?:طن|t\b)(?![\p{L}\d])/u);
 if(capacity)return 'شاحنة '+(capacity[1]==='3.5'?'صغيرة ':'متوسطة ')+capacity[1]+' طن';
 if(/(?:^|[^\p{L}])(?:بيك\s*اب|pickup)(?=$|[^\p{L}])/u.test(n))return 'بيك أب';
 if(/(?:^|[^\p{L}])(?:فان|van)(?=$|[^\p{L}])/u.test(n))return 'فان';
 if(/(?:^|[^\p{L}])(?:دينا|دين[ةه])(?=$|[^\p{L}])/u.test(n))return 'دينا';
 return null;
}
export function classifyListingCandidate(raw){
 const n=normalize(raw);
 if(!n||sale.test(n))return null;
 const jobs=jobRules.filter(([,re])=>re.test(n));
 if(jobs.length===1)return {kind:'job',opportunity_type:jobs[0][0],requiresReview:true};
 if(jobs.length>1)return {kind:'ambiguous',requiresReview:true};
 if(request.test(n))return {kind:'service_request',requiresReview:true};
 const services=serviceRules.filter(([,re])=>re.test(n));
 // Ambiguous messages mentioning more than one offer or an explicit freight dispatch
 // must not be automatically routed to a service directory.
 if(services.length>1||services.length&&freight.test(n))return {kind:'ambiguous',requiresReview:true};
 if(services.length===1){
  let service_type=services[0][0];
  if(/متنقل/u.test(n)){if(service_type==='tire_shop')service_type='tire_mobile';if(service_type==='mechanic_shop')service_type='mechanic_mobile';}
  return {kind:'service',service_type,requiresReview:true};
 }
 const vehicle=smallVehicleLabel(n);
 return vehicle?{kind:'small_vehicle_candidate',vehicle,requiresReview:true}:null;
}
