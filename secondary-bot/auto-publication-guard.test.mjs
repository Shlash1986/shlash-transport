import test from 'node:test';
import assert from 'node:assert/strict';
import { isPlatformPromotion, protectedContact, autoPublicationBlocked } from './auto-publication-guard.mjs';

const promotion = `🚛 لسا عم تدوّر على حمل بين عشرات القروبات؟
مع منصة شاحنات الشرق القصة مختلفة تماماً:
✅ مجانية 100% — بلا وسطاء وبلا عمولات
✅ أكثر من 1000 حمولة يومياً — بمعدل حمولة جديدة كل دقيقة
✅ بتحدد مكان التحميل وبتطلع لك الحمولات فوراً
✅ جميع دول الخليج والشرق الأوسط: السعودية، الإمارات، قطر، الكويت، عُمان، الأردن، العراق، سوريا وغيرها
افتح المنصة واحجز حمولتك
https://easttrucks.com
https://play.google.com/store/apps/details?id=com.trucklink.mena`;
test('platform promotion containing countries is not a freight request',()=>assert.equal(autoPublicationBlocked({text:promotion}),'platform_promotion'));
test('real freight with site link is not rejected',()=>assert.equal(isPlatformPromotion('السلام عليكم سيارتين من باب الهوى إلى لبنان الحمولة بسكويت https://easttrucks.com/?open=loads&id=x'),false));
test('own-account message never enters automatic publishing',()=>assert.equal(autoPublicationBlocked({text:'مطلوب سيارة من دمشق إلى بغداد',fromMe:true}),'manual_owner_message'));
test('own WhatsApp JID cannot be used for automatic contact',()=>assert.equal(autoPublicationBlocked({parsed:{load:{contact_phone:'+43123456789'}},ownJid:'43123456789:12@s.whatsapp.net'}),'protected_contact'));
test('separately configured owner number blocks both phone fields',()=>{
  const config={protectedNumbers:'+43 123456789; +43 123456780'};
  for(const field of ['contact_phone','contact_whatsapp']) assert.equal(autoPublicationBlocked({...config,parsed:{load:{[field]:'0043123456789'}}}),'protected_contact');
  assert.equal(protectedContact('0123456789',config),true);
  assert.equal(protectedContact('+٤٣١٢٣٤٥٦٧٨٩',config),true);
});
test('unrelated sender contact remains eligible',()=>assert.equal(autoPublicationBlocked({parsed:{load:{contact_phone:'+963123456789'}},protectedNumbers:'+43123456789'}),null));
