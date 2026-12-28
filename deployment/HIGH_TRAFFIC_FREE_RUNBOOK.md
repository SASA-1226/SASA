# خطة تحمل الضغط العالي (مجانية/أقل تكلفة)

هذا التطبيق يحتوي الآن على حماية داخل الكود (Gemini gate + queue limits + retries + caching + high-traffic mode). للوصول لتحمل زيارات كبيرة جداً (حملات/ترند) بدون ميزانية، نفّذ التالي بالترتيب:

## 1) Cloudflare (مجاني) — الأهم
1. أنشئ حساب Cloudflare مجاني وضع الدومين خلف Cloudflare Proxy (السحابة البرتقالية).
2. SSL/TLS: Full.
3. فعّل:
   - Bot Fight Mode
   - Browser Integrity Check
   - Caching Level: Standard
4. Cache Rules (مجانية):
   - إذا URL ينتهي بـ `.js .css .png .jpg .jpeg .webp .svg .ico .woff .woff2` => Cache Everything + Edge TTL طويل.
   - لا تعمل Cache لـ `/api/*`.
5. Rate Limiting (الخطة المجانية محدودة): إن غير متاح، اعتمد على rate-limit داخل التطبيق + Bot Fight Mode.
6. Under Attack Mode: فعّله فقط أثناء الهجوم/الذروة الحادة.

## 2) وضع الطوارئ داخل التطبيق (مجاني)
عند الذروة فعّل متغيرات البيئة ثم أعد النشر:
- `SASA_HIGH_TRAFFIC_MODE=1`  (يعطّل الميزات الثقيلة مؤقتاً ويُبقي الشات الأساسي)
- `SASA_MAX_CONCURRENCY=80`
- `SASA_MAX_QUEUE=300`
- `SASA_GEMINI_MAX_CONCURRENCY=12`

للعودة للوضع الطبيعي: احذف `SASA_HIGH_TRAFFIC_MODE` أو اجعله `0`.

## 3) حدود Gemini (العنق الحقيقي)
الخطة المجانية لـ Gemini API لها quota محدودة. بدون رفع quota قد تظهر 429 وقت الذروة.
- راقب الأخطاء 429.
- قلل `SASA_GEMINI_MAX_CONCURRENCY` وقت الذروة.
- إن أمكن لاحقاً: مشروع/مفتاح إضافي fallback (يتطلب إعداد حساب/فوتره حسب سياسة Google).

## 4) النشر المجاني/المنخفض التكلفة
- Cloud Run: اضبط min instances = 1 (أو 2 وقت الحملة) و max instances أعلى.
- اجعل health check على `/api/health`.
- استخدم CDN أمام الخدمة.

## 5) ما الذي يحميه الكود الآن
- منع تضاعف طلبات Gemini (global concurrency gate)
- تقليل الانهيار المتسلسل (queue limits + backpressure)
- إعادة محاولة تلقائية في الواجهة للشات
- Cache/Coalescing للطلبات المتكررة
- health endpoint خفيف مع cache
- static caching headers

## 6) ملاحظة واقعية
"2 مليون" تحتاج Edge/CDN + autoscaling + quota كافية للـ AI. الكود وحده لا يصنع quota من العدم، لكنه يمنع الانهيار ويستوعب أكبر قدر ممكن ضمن الحدود المجانية.
