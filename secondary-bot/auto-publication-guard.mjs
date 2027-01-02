// Automatic freight ingestion must not advertise platform promotions or a protected contact.
const digits = value => String(value ?? '').replace(/[٠-٩۰-۹]/g, c => String((c.charCodeAt(0) >= 1776 ? c.charCodeAt(0)-1776 : c.charCodeAt(0)-1632))).replace(/\D/g,'').replace(/^00/,'');
function jidNumber(value) {
  const match = String(value ?? '').match(/^(\d{9,15})(?::\d+)?@s\.whatsapp\.net$/);
  return match ? match[1] : '';
}
export function protectedContact(value, {ownJid='', protectedNumbers=''}={}) {
  const n=digits(value);
  if (!n) return false;
  const blocked=[jidNumber(ownJid),...String(protectedNumbers).split(/[;,\n]+/).map(digits)].filter(Boolean);
  return blocked.some(p => n===p || (n.startsWith('0') && p.endsWith(n.slice(1)) && n.length>=9));
}
export function isPlatformPromotion(text) {
  const raw=String(text ?? '');
  const ownLink=/(?:\b(?:www\.)?easttrucks\.com(?:\b|\/)|play\.google\.com\/store\/apps\/details\?id=com\.trucklink\.mena\b)/i.test(raw);
  if (!ownLink) return false;
  const n=raw.replace(/[إأآ]/g,'ا').replace(/[ـ\u064B-\u065F]/g,'');
  const marketingSignals=[
    /(?:مجاني[ةه]|بلا\s+وسائط|بلا\s+وسطاء|بدون\s+عمول|بلا\s+عمول)/u,
    /(?:حمّل|حمل|تنزيل)\s+(?:التطبيق|تطبيق)|افتح\s+المنص[ةه]/u,
    /(?:كل\s+دقيق[ةه]|حمول[ةه]\s+يوميا|جميع\s+دول\s+الخليج)/u,
    /(?:تحدد\s+مكان\s+التحميل|احجز\s+حمولتك|خلي\s+الحمول[ةه]\s+تجيك)/u
  ];
  return marketingSignals.filter(r=>r.test(n)).length>=2;
}
export function autoPublicationBlocked({text,parsed,ownJid,protectedNumbers,fromMe=false}={}) {
  if(isPlatformPromotion(text)) return 'platform_promotion';
  if(fromMe) return 'manual_owner_message';
  if([parsed?.load?.contact_phone,parsed?.load?.contact_whatsapp].some(value=>protectedContact(value,{ownJid,protectedNumbers}))) return 'protected_contact';
  return null;
}
