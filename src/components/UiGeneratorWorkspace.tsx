import React, { useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Gamepad2,
  ImagePlus,
  LayoutGrid,
  Loader2,
  Monitor,
  RefreshCw,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tablet,
  Terminal,
  Wand2,
  X,
  BarChart3,
  Rocket,
  Zap,
} from 'lucide-react';
import { MediaAttachment, SavedCreation } from '../types/sasa';
import { fileToAttachment } from '../lib/storage';
import { apiFetch } from '../lib/firebase';

interface UiGeneratorWorkspaceProps {
  onSaveCreation: (creation: SavedCreation) => Promise<void>;
  onOpenInSandbox: (project: {
    language: 'html' | 'javascript' | 'python';
    code: string;
    title?: string;
  }) => void;
}

type TemplateCategory = 'all' | 'games' | 'stores' | 'landing' | 'dashboard';

interface OneClickTemplate {
  id: string;
  category: Exclude<TemplateCategory, 'all'>;
  title: string;
  description: string;
  badge: string;
  html: string;
}

const ONE_CLICK_TEMPLATES: OneClickTemplate[] = [
  {
    id: 'tpl-space-game',
    category: 'games',
    title: 'لعبة مدافع الفضاء التفاعلية',
    description: 'لعبة أركيد جاهزة بالصواريخ والأعداء والنجوم والنتيجة المباشرة عبر لوحة المفاتيح أو اللمس.',
    badge: 'لعبة أركيد',
    html: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>مدافع الفضاء - صاصا</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>body{font-family:'Cairo',sans-serif;touch-action:manipulation;}</style>
</head>
<body class="bg-slate-950 text-white min-h-screen flex flex-col items-center justify-center p-4">
  <div class="w-full max-w-xl rounded-3xl border border-slate-800 bg-slate-900 p-4 space-y-3 shadow-2xl">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-lg font-extrabold text-blue-400">مدافع الفضاء</h1>
        <p class="text-xs text-slate-400">حرّك المركبة بالأسهم أو الأزرار وأطلق الليزر بمسافة (Space)</p>
      </div>
      <div class="text-left">
        <div class="text-xs text-slate-400">النقاط</div>
        <div id="score" class="text-2xl font-extrabold text-emerald-400 font-mono">0</div>
      </div>
    </div>
    <canvas id="game" width="520" height="380" class="w-full rounded-2xl bg-[#050814] border border-slate-800"></canvas>
    <div class="flex items-center justify-between gap-2">
      <div class="flex gap-2">
        <button id="btnRight" class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-bold">يمين →</button>
        <button id="btnLeft" class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-bold">← يسار</button>
        <button id="btnFire" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-bold">إطلاق 🔥</button>
      </div>
      <button id="btnRestart" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold">بدء جديد</button>
    </div>
  </div>
  <script>
    const canvas = document.getElementById('game');
    const ctx = canvas.getContext('2d');
    const scoreEl = document.getElementById('score');
    let ship, bullets, enemies, stars, score, over, keys = {};

    function init() {
      ship = { x: 240, y: 335, w: 38, h: 24 };
      bullets = []; enemies = []; score = 0; over = false;
      stars = Array.from({length: 55}, () => ({ x: Math.random()*520, y: Math.random()*380, r: Math.random()*1.8+0.5, s: Math.random()*1.4+0.5 }));
      scoreEl.textContent = '0';
    }
    function fire() {
      if (over) return;
      bullets.push({ x: ship.x + ship.w/2 - 2, y: ship.y - 8, w: 4, h: 12 });
    }
    document.addEventListener('keydown', e => {
      keys[e.code] = true;
      if (e.code === 'Space') { e.preventDefault(); fire(); }
    });
    document.addEventListener('keyup', e => { keys[e.code] = false; });
    document.getElementById('btnLeft').onclick = () => { ship.x = Math.max(8, ship.x - 28); };
    document.getElementById('btnRight').onclick = () => { ship.x = Math.min(520 - ship.w - 8, ship.x + 28); };
    document.getElementById('btnFire').onclick = fire;
    document.getElementById('btnRestart').onclick = init;

    let frame = 0;
    function loop() {
      frame++;
      ctx.fillStyle = '#050814';
      ctx.fillRect(0, 0, 520, 380);
      stars.forEach(s => {
        s.y += s.s; if (s.y > 380) { s.y = 0; s.x = Math.random()*520; }
        ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(s.x, s.y, s.r, s.r);
      });
      if (!over) {
        if (keys['ArrowLeft']) ship.x = Math.max(8, ship.x - 5);
        if (keys['ArrowRight']) ship.x = Math.min(520 - ship.w - 8, ship.x + 5);
        if (frame % 42 === 0) enemies.push({ x: Math.random()*470+10, y: -24, w: 28, h: 24, v: 1.6 + Math.min(3, score/80) });
        bullets.forEach(b => b.y -= 8);
        bullets = bullets.filter(b => b.y > -20);
        enemies.forEach(en => {
          en.y += en.v;
          if (en.y + en.h >= ship.y && en.x < ship.x + ship.w && en.x + en.w > ship.x) over = true;
          if (en.y > 380) en.dead = true;
        });
        bullets.forEach(b => enemies.forEach(en => {
          if (!en.dead && b.x < en.x+en.w && b.x+b.w > en.x && b.y < en.y+en.h && b.y+b.h > en.y) {
            en.dead = true; b.y = -100; score += 10; scoreEl.textContent = String(score);
          }
        }));
        enemies = enemies.filter(e => !e.dead);
      }
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(ship.x + ship.w/2, ship.y);
      ctx.lineTo(ship.x + ship.w, ship.y + ship.h);
      ctx.lineTo(ship.x, ship.y + ship.h);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fbbf24';
      bullets.forEach(b => ctx.fillRect(b.x, b.y, b.w, b.h));
      ctx.fillStyle = '#f43f5e';
      enemies.forEach(en => { ctx.fillRect(en.x, en.y, en.w, en.h); });
      if (over) {
        ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(0, 0, 520, 380);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 26px Cairo'; ctx.textAlign = 'center';
        ctx.fillText('انتهت الجولة! نقاطك: ' + score, 260, 185);
      }
      requestAnimationFrame(loop);
    }
    init(); loop();
  </script>
</body>
</html>`,
  },
  {
    id: 'tpl-memory-game',
    category: 'games',
    title: 'لعبة تحدي الذاكرة السريعة',
    description: 'لعبة بطاقات تفاعلية ممتعة مع حساب عدد المحاولات والوقت وتهنئة الفوز.',
    badge: 'لعبة ألغاز',
    html: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>تحدي الذاكرة</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>body{font-family:'Cairo',sans-serif;}</style>
</head>
<body class="bg-slate-950 text-white min-h-screen flex items-center justify-center p-4">
  <div class="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-6 space-y-5 shadow-2xl">
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-xl font-extrabold text-emerald-400">تحدي الذاكرة</h1>
        <p class="text-xs text-slate-400">طابق كل بطاقتين متشابهتين بأقل عدد محاولات</p>
      </div>
      <button onclick="resetGame()" class="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold">إعادة</button>
    </div>
    <div class="grid grid-cols-2 gap-3 text-center">
      <div class="rounded-2xl bg-slate-800/80 p-3"><div class="text-xs text-slate-400">المحاولات</div><div id="moves" class="text-xl font-extrabold font-mono">0</div></div>
      <div class="rounded-2xl bg-slate-800/80 p-3"><div class="text-xs text-slate-400">الأزواج</div><div id="pairs" class="text-xl font-extrabold text-emerald-400 font-mono">0 / 6</div></div>
    </div>
    <div id="board" class="grid grid-cols-4 gap-2.5"></div>
    <div id="winBanner" class="hidden rounded-2xl bg-emerald-500/15 border border-emerald-500/30 p-3 text-center text-sm font-bold text-emerald-300"></div>
  </div>
  <script>
    const icons = ['🚀','⚡','💎','🎯','🔥','🌟'];
    let cards = [], flipped = [], matched = 0, moves = 0, lock = false;
    function resetGame() {
      cards = [...icons, ...icons].sort(() => Math.random() - 0.5).map((icon, idx) => ({ id: idx, icon, open: false, done: false }));
      flipped = []; matched = 0; moves = 0; lock = false;
      document.getElementById('moves').textContent = '0';
      document.getElementById('pairs').textContent = '0 / 6';
      document.getElementById('winBanner').classList.add('hidden');
      render();
    }
    function flip(idx) {
      if (lock || cards[idx].open || cards[idx].done) return;
      cards[idx].open = true; flipped.push(idx); render();
      if (flipped.length === 2) {
        moves++; document.getElementById('moves').textContent = String(moves);
        const [a, b] = flipped;
        if (cards[a].icon === cards[b].icon) {
          cards[a].done = cards[b].done = true; matched++; flipped = [];
          document.getElementById('pairs').textContent = matched + ' / 6';
          if (matched === 6) {
            const w = document.getElementById('winBanner');
            w.textContent = 'أحسنت! أنهيت اللعبة خلال ' + moves + ' محاولة!';
            w.classList.remove('hidden');
          }
          render();
        } else {
          lock = true;
          setTimeout(() => { cards[a].open = cards[b].open = false; flipped = []; lock = false; render(); }, 650);
        }
      }
    }
    function render() {
      const board = document.getElementById('board');
      board.innerHTML = cards.map((c, i) => \`
        <button onclick="flip(\${i})" class="aspect-square rounded-2xl text-2xl font-bold flex items-center justify-center transition-all \${c.done ? 'bg-emerald-500/20 border-2 border-emerald-500' : c.open ? 'bg-blue-600' : 'bg-slate-800 hover:bg-slate-700'}">
          \${c.open || c.done ? c.icon : '؟'}
        </button>
      \`).join('');
    }
    resetGame();
  </script>
</body>
</html>`,
  },
  {
    id: 'tpl-store',
    category: 'stores',
    title: 'متجر إلكتروني ذكي وسلة مشتريات',
    description: 'متجر كامل بتصنيفات المنتجات، شريط بحث، وسلة تسوق تفاعلية تحسب الإجمالي فوراً.',
    badge: 'متجر إلكتروني',
    html: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>متجر النخبة التقني</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@500;700;800&display=swap" rel="stylesheet" />
  <style>body{font-family:'Cairo',sans-serif;}</style>
</head>
<body class="bg-slate-50 text-slate-900 min-h-screen">
  <header class="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
    <div class="flex items-center gap-2">
      <span class="w-9 h-9 rounded-xl bg-blue-600 text-white font-extrabold flex items-center justify-center">ن</span>
      <span class="text-lg font-extrabold">متجر النخبة</span>
    </div>
    <div class="flex items-center gap-3">
      <input id="search" oninput="render()" placeholder="ابحث عن منتج..." class="px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:border-blue-500" />
      <button onclick="toggleCart()" class="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold">السلة (<span id="cartCount">0</span>)</button>
    </div>
  </header>

  <main class="max-w-6xl mx-auto p-6 space-y-6">
    <div class="rounded-3xl bg-gradient-to-l from-blue-600 to-indigo-700 text-white p-8 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 class="text-2xl md:text-3xl font-extrabold">أحدث الأجهزة والإكسسوارات الذكية</h1>
        <p class="mt-1 text-sm text-blue-100">شحن سريع وضمان سنتين على جميع المنتجات المختارة</p>
      </div>
      <div class="flex gap-2">
        <button onclick="setCat('الكل')" class="px-4 py-2 rounded-xl bg-white text-blue-700 text-xs font-bold">الكل</button>
        <button onclick="setCat('سماعات')" class="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold">سماعات</button>
        <button onclick="setCat('ساعات')" class="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold">ساعات</button>
      </div>
    </div>

    <div id="grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"></div>
  </main>

  <aside id="cartDrawer" class="hidden fixed inset-y-0 left-0 z-30 w-80 max-w-full bg-white shadow-2xl border-r border-slate-200 p-5 flex flex-col justify-between">
    <div class="space-y-4 overflow-y-auto">
      <div class="flex items-center justify-between border-b pb-3">
        <h2 class="font-extrabold text-base">سلة المشتريات</h2>
        <button onclick="toggleCart()" class="text-sm text-slate-500">إغلاق</button>
      </div>
      <div id="cartItems" class="space-y-3"></div>
    </div>
    <div class="border-t pt-4 space-y-3">
      <div class="flex justify-between font-extrabold text-base"><span>الإجمالي</span><span id="cartTotal">0 ر.س</span></div>
      <button onclick="alert('تم استلام طلبك بنجاح!')" class="w-full py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm">إتمام الطلب</button>
    </div>
  </aside>

  <script>
    const products = [
      { id: 1, name: 'سماعة برو اللاسلكية', cat: 'سماعات', price: 499, tag: 'الأكثر مبيعاً', emoji: '🎧' },
      { id: 2, name: 'ساعة الترا الرياضية', cat: 'ساعات', price: 780, tag: 'جديد', emoji: '⌚' },
      { id: 3, name: 'لوحة مفاتيح ميكانيكية', cat: 'ملحقات', price: 320, tag: 'خصم 20%', emoji: '⌨️' },
      { id: 4, name: 'سماعة ستوديو نقية', cat: 'سماعات', price: 620, tag: 'احترافي', emoji: '🎙️' },
      { id: 5, name: 'ساعة كلاسيك ذكية', cat: 'ساعات', price: 540, tag: 'أنيق', emoji: '🕰️' },
      { id: 6, name: 'شاحن لاسلكي سريع', cat: 'ملحقات', price: 145, tag: 'عملي', emoji: '⚡' },
    ];
    let currentCat = 'الكل', cart = [];
    function setCat(c) { currentCat = c; render(); }
    function addToCart(id) {
      const p = products.find(x => x.id === id);
      const ex = cart.find(x => x.id === id);
      if (ex) ex.qty++; else cart.push({ ...p, qty: 1 });
      renderCart();
    }
    function toggleCart() { document.getElementById('cartDrawer').classList.toggle('hidden'); }
    function renderCart() {
      document.getElementById('cartCount').textContent = String(cart.reduce((s,i)=>s+i.qty,0));
      document.getElementById('cartTotal').textContent = cart.reduce((s,i)=>s+i.price*i.qty,0) + ' ر.س';
      document.getElementById('cartItems').innerHTML = cart.length === 0 ? '<p class="text-xs text-slate-400">السلة فارغة</p>' : cart.map(i => \`
        <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50 border">
          <div><div class="text-xs font-bold">\${i.name}</div><div class="text-[11px] text-slate-500">\${i.qty} × \${i.price} ر.س</div></div>
          <button onclick="cart=cart.filter(x=>x.id!==\${i.id});renderCart()" class="text-xs text-red-500 font-bold">حذف</button>
        </div>
      \`).join('');
    }
    function render() {
      const q = document.getElementById('search').value.trim().toLowerCase();
      const list = products.filter(p => (currentCat==='الكل'||p.cat===currentCat) && (!q || p.name.toLowerCase().includes(q)));
      document.getElementById('grid').innerHTML = list.map(p => \`
        <div class="rounded-2xl bg-white border border-slate-200 p-5 flex flex-col justify-between space-y-4 shadow-sm">
          <div>
            <div class="h-36 rounded-2xl bg-slate-100 flex items-center justify-center text-5xl mb-3">\${p.emoji}</div>
            <span class="inline-block px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-600 text-[11px] font-bold">\${p.tag}</span>
            <h3 class="mt-2 font-extrabold text-base">\${p.name}</h3>
            <p class="text-xs text-slate-500">\${p.cat}</p>
          </div>
          <div class="flex items-center justify-between pt-2 border-t">
            <span class="font-extrabold text-blue-600">\${p.price} ر.س</span>
            <button onclick="addToCart(\${p.id})" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-blue-600 text-white text-xs font-bold transition-colors">أضف للسلة</button>
          </div>
        </div>
      \`).join('');
    }
    render(); renderCart();
  </script>
</body>
</html>`,
  },
  {
    id: 'tpl-saas-landing',
    category: 'landing',
    title: 'صفحة هبوط SaaS احترافية',
    description: 'صفحة تسويقية متكاملة لقسم البطل، المميزات، تبديل الأسعار الشهري/السنوي، والأسئلة الشائعة.',
    badge: 'صفحة هبوط',
    html: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>منصة نبض السحابية</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@500;700;800&display=swap" rel="stylesheet" />
  <style>body{font-family:'Cairo',sans-serif;}</style>
</head>
<body class="bg-[#0B0E14] text-white min-h-screen">
  <nav class="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
    <span class="text-xl font-extrabold text-blue-400">نبض كلاود</span>
    <div class="flex items-center gap-6 text-sm text-slate-300">
      <a href="#features" class="hover:text-white">المميزات</a>
      <a href="#pricing" class="hover:text-white">الباقات</a>
      <a href="#cta" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold">ابدأ مجاناً</a>
    </div>
  </nav>

  <section class="max-w-4xl mx-auto px-6 py-16 text-center space-y-6">
    <span class="inline-block px-4 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-300 text-xs font-bold">الجيل الجديد لأتمتة الأعمال</span>
    <h1 class="text-4xl md:text-5xl font-extrabold leading-tight">أطلق مشاريعك التقنية بسرعة مضاعفة مع تحليلات فورية</h1>
    <p class="text-slate-400 text-base max-w-2xl mx-auto">منصة موحدة لإدارة الفريق، متابعة المبيعات، وتوليد التقارير الذكية في مكان واحد بدون تعقيد.</p>
    <div class="flex flex-wrap justify-center gap-3 pt-2">
      <a href="#pricing" class="px-6 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 font-bold text-sm">استعرض الباقات</a>
      <a href="#features" class="px-6 py-3 rounded-2xl border border-slate-700 hover:bg-slate-800 font-bold text-sm">كيف تعمل المنصة؟</a>
    </div>
  </section>

  <section id="features" class="max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-3 gap-5">
    <div class="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 space-y-2"><div class="text-2xl">⚡</div><h3 class="font-bold text-lg">أداء فوري فائق</h3><p class="text-xs text-slate-400 leading-relaxed">بنية سحابية موزعة تضمن استجابة خلال أجزاء من الثانية.</p></div>
    <div class="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 space-y-2"><div class="text-2xl">🔒</div><h3 class="font-bold text-lg">أمان وتشفير متكامل</h3><p class="text-xs text-slate-400 leading-relaxed">حماية متقدمة للبيانات وصلاحيات دقيقة لكل عضو في الفريق.</p></div>
    <div class="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 space-y-2"><div class="text-2xl">📊</div><h3 class="font-bold text-lg">تقارير وتنبيهات ذكية</h3><p class="text-xs text-slate-400 leading-relaxed">لوحات مؤشرات لحظية تساعدك على اتخاذ قرارات أدق.</p></div>
  </section>

  <section id="pricing" class="max-w-5xl mx-auto px-6 py-14 space-y-8 text-center">
    <div class="space-y-3">
      <h2 class="text-3xl font-extrabold">خطط مرنة تناسب حجم عملك</h2>
      <div class="inline-flex items-center gap-2 p-1 rounded-xl bg-slate-900 border border-slate-800">
        <button id="mBtn" onclick="setYearly(false)" class="px-4 py-1.5 rounded-lg bg-blue-600 text-xs font-bold">شهري</button>
        <button id="yBtn" onclick="setYearly(true)" class="px-4 py-1.5 rounded-lg text-slate-400 text-xs font-bold">سنوي (وفر 20%)</button>
      </div>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-6 text-right">
      <div class="rounded-3xl border border-slate-800 bg-slate-900 p-7 space-y-4">
        <h3 class="font-bold text-lg">الباقة الأساسية</h3>
        <div class="text-3xl font-extrabold"><span id="p1">19</span>$ <span class="text-xs text-slate-400 font-normal">/ شهرياً</span></div>
        <ul class="space-y-2 text-xs text-slate-300"><li>✓ حتى 5 مشاريع نشطة</li><li>✓ تقارير أسبوعية تلقائية</li><li>✓ دعم فني عبر البريد</li></ul>
        <button onclick="alert('تم اختيار الباقة الأساسية')" class="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 font-bold text-sm">ابدأ الآن</button>
      </div>
      <div class="rounded-3xl border-2 border-blue-500 bg-slate-900 p-7 space-y-4">
        <h3 class="font-bold text-lg text-blue-400">باقة الأعمال الاحترافية</h3>
        <div class="text-3xl font-extrabold"><span id="p2">49</span>$ <span class="text-xs text-slate-400 font-normal">/ شهرياً</span></div>
        <ul class="space-y-2 text-xs text-slate-300"><li>✓ مشاريع وأعضاء غير محدودين</li><li>✓ تكامل API مباشر وأتمتة</li><li>✓ دعم فوري على مدار الساعة</li></ul>
        <button onclick="alert('تم اختيار باقة الأعمال الاحترافية')" class="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 font-bold text-sm">اشترك الآن</button>
      </div>
    </div>
  </section>

  <script>
    function setYearly(y) {
      document.getElementById('p1').textContent = y ? '15' : '19';
      document.getElementById('p2').textContent = y ? '39' : '49';
      document.getElementById('mBtn').className = y ? 'px-4 py-1.5 rounded-lg text-slate-400 text-xs font-bold' : 'px-4 py-1.5 rounded-lg bg-blue-600 text-xs font-bold';
      document.getElementById('yBtn').className = y ? 'px-4 py-1.5 rounded-lg bg-blue-600 text-xs font-bold' : 'px-4 py-1.5 rounded-lg text-slate-400 text-xs font-bold';
    }
  </script>
</body>
</html>`,
  },
  {
    id: 'tpl-restaurant-landing',
    category: 'landing',
    title: 'صفحة مطعم فاخر وحجز طاولات',
    description: 'قائمة طعام تفاعلية مصنفة مع نموذج حجز طاولة فوري وتأكيد مباشر.',
    badge: 'صفحة هبوط',
    html: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>مطعم ليالي الشرق</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@500;700;800&display=swap" rel="stylesheet" />
  <style>body{font-family:'Cairo',sans-serif;}</style>
</head>
<body class="bg-stone-950 text-stone-100 min-h-screen">
  <div class="max-w-5xl mx-auto p-6 space-y-10">
    <header class="flex items-center justify-between border-b border-stone-800 pb-4">
      <h1 class="text-2xl font-extrabold text-amber-400">ليالي الشرق</h1>
      <a href="#book" class="px-4 py-2 rounded-xl bg-amber-500 text-stone-950 text-xs font-extrabold">احجز طاولتك</a>
    </header>
    <section class="rounded-3xl bg-gradient-to-l from-amber-500/20 to-stone-900 border border-amber-500/30 p-8 space-y-3">
      <h2 class="text-3xl font-extrabold">مذاق أصيل بتقديم عصري فاخر</h2>
      <p class="text-sm text-stone-300 max-w-xl">أطباق مشوية على الفحم ومقبلات طازجة يومياً بإشراف أمهر الطهاة.</p>
    </section>
    <section class="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div class="rounded-2xl bg-stone-900 border border-stone-800 p-5"><div class="text-amber-400 font-bold">مشاوي مشكلة ملكية</div><p class="text-xs text-stone-400 mt-1">تشكيلة لحوم طازجة مع أرز بالزعفران</p><div class="mt-3 font-extrabold">115 ر.س</div></div>
      <div class="rounded-2xl bg-stone-900 border border-stone-800 p-5"><div class="text-amber-400 font-bold">تبولة رمان وجوز</div><p class="text-xs text-stone-400 mt-1">بقدونس طازج ودبس رمان طبيعي</p><div class="mt-3 font-extrabold">38 ر.س</div></div>
      <div class="rounded-2xl bg-stone-900 border border-stone-800 p-5"><div class="text-amber-400 font-bold">كنافة نابلسية ساخنة</div><p class="text-xs text-stone-400 mt-1">محشوة بالجبنة العكاوية والفستق</p><div class="mt-3 font-extrabold">44 ر.س</div></div>
    </section>
    <form id="book" onsubmit="event.preventDefault();document.getElementById('msg').classList.remove('hidden');" class="rounded-3xl bg-stone-900 border border-stone-800 p-6 space-y-4">
      <h3 class="text-lg font-extrabold text-amber-400">حجز طاولة فوري</h3>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input required placeholder="الاسم" class="px-3 py-2.5 rounded-xl bg-stone-950 border border-stone-700 text-xs" />
        <input required type="number" min="1" max="12" placeholder="عدد الأشخاص" class="px-3 py-2.5 rounded-xl bg-stone-950 border border-stone-700 text-xs" />
        <input required type="time" class="px-3 py-2.5 rounded-xl bg-stone-950 border border-stone-700 text-xs" />
      </div>
      <button class="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold">تأكيد الحجز</button>
      <div id="msg" class="hidden text-xs text-emerald-400 font-bold">تم تأكيد حجز طاولتك بنجاح! بانتظاركم بكل سرور.</div>
    </form>
  </div>
</body>
</html>`,
  },
  {
    id: 'tpl-kanban-dashboard',
    category: 'dashboard',
    title: 'لوحة إدارة مهام ومؤشرات أداء',
    description: 'لوحة تحكم كاملة لإضافة المهام ونقلها بين الحالات مع عداد إنجاز فوري.',
    badge: 'لوحة تحكم',
    html: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>لوحة مهام الفريق</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@500;700;800&display=swap" rel="stylesheet" />
  <style>body{font-family:'Cairo',sans-serif;}</style>
</head>
<body class="bg-slate-950 text-slate-100 min-h-screen p-6">
  <div class="max-w-5xl mx-auto space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <h1 class="text-2xl font-extrabold text-blue-400">لوحة إدارة المهام الذكية</h1>
      <form onsubmit="addTask(event)" class="flex gap-2">
        <input id="taskIn" placeholder="أضف مهمة جديدة..." class="px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs focus:outline-none focus:border-blue-500" />
        <button class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold">إضافة</button>
      </form>
    </div>
    <div class="grid grid-cols-3 gap-4">
      <div class="rounded-2xl bg-slate-900 border border-slate-800 p-4"><div class="text-xs text-slate-400">قيد الانتظار</div><div id="cTodo" class="text-2xl font-extrabold mt-1">0</div></div>
      <div class="rounded-2xl bg-slate-900 border border-slate-800 p-4"><div class="text-xs text-slate-400">قيد التنفيذ</div><div id="cDoing" class="text-2xl font-extrabold text-amber-400 mt-1">0</div></div>
      <div class="rounded-2xl bg-slate-900 border border-slate-800 p-4"><div class="text-xs text-slate-400">مكتملة</div><div id="cDone" class="text-2xl font-extrabold text-emerald-400 mt-1">0</div></div>
    </div>
    <div id="cols" class="grid grid-cols-1 md:grid-cols-3 gap-4"></div>
  </div>
  <script>
    let tasks = [
      { id: 1, text: 'تصميم صفحة الهبوط الجديدة', status: 'todo' },
      { id: 2, text: 'ربط قاعدة البيانات السحابية', status: 'doing' },
      { id: 3, text: 'اختبار سرعة الاستجابة', status: 'done' },
    ];
    function addTask(e) {
      e.preventDefault();
      const v = document.getElementById('taskIn').value.trim();
      if (!v) return;
      tasks.unshift({ id: Date.now(), text: v, status: 'todo' });
      document.getElementById('taskIn').value = '';
      render();
    }
    function nextStatus(id) {
      const order = ['todo', 'doing', 'done'];
      const t = tasks.find(x => x.id === id);
      if (t) t.status = order[(order.indexOf(t.status) + 1) % 3];
      render();
    }
    function render() {
      const meta = [
        { id: 'todo', title: 'قيد الانتظار', color: 'text-slate-300' },
        { id: 'doing', title: 'قيد التنفيذ', color: 'text-amber-400' },
        { id: 'done', title: 'مكتملة ✓', color: 'text-emerald-400' },
      ];
      document.getElementById('cTodo').textContent = String(tasks.filter(t=>t.status==='todo').length);
      document.getElementById('cDoing').textContent = String(tasks.filter(t=>t.status==='doing').length);
      document.getElementById('cDone').textContent = String(tasks.filter(t=>t.status==='done').length);
      document.getElementById('cols').innerHTML = meta.map(col => \`
        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
          <h2 class="text-sm font-bold \${col.color}">\${col.title}</h2>
          <div class="space-y-2">
            \${tasks.filter(t=>t.status===col.id).map(t => \`
              <div class="p-3 rounded-xl bg-slate-800/80 border border-slate-700/70 space-y-2">
                <div class="text-xs font-medium">\${t.text}</div>
                <div class="flex justify-between text-[11px]">
                  <button onclick="nextStatus(\${t.id})" class="text-blue-400 hover:underline">نقل للحالة التالية</button>
                  <button onclick="tasks=tasks.filter(x=>x.id!==\${t.id});render()" class="text-red-400">حذف</button>
                </div>
              </div>
            \`).join('')}
          </div>
        </div>
      \`).join('');
    }
    render();
  </script>
</body>
</html>`,
  },
];

const UI_STYLES = [
  { id: 'modern-dark', label: 'عصري داكن' },
  { id: 'clean-light', label: 'فاتح نظيف' },
  { id: 'saas-glass', label: 'تطبيق SaaS' },
  { id: 'luxury-commerce', label: 'متجر فاخر' },
];

const TEXT_TO_UI_EXAMPLES = [
  'اعملي زرار أحمر يفتح نافذة ترحيب',
  'بطاقة تسعير لباقتين مع زر تبديل شهري وسنوي',
  'نموذج تسجيل دخول مع إظهار وإخفاء كلمة المرور',
  'قائمة مهام تفاعلية مع إضافة وحذف فوري',
];

export const UiGeneratorWorkspace: React.FC<UiGeneratorWorkspaceProps> = ({
  onSaveCreation,
  onOpenInSandbox,
}) => {
  const [subTab, setSubTab] = useState<'text_to_ui' | 'generator' | 'templates'>('text_to_ui');
  const [templateCat, setTemplateCat] = useState<TemplateCategory>('all');

  const [quickSentence, setQuickSentence] = useState('اعملي زرار أحمر يفتح نافذة ترحيب');
  const [quickTheme, setQuickTheme] = useState<'dark' | 'light'>('dark');
  const [quickReactCode, setQuickReactCode] = useState('');
  const [quickHtmlSnippet, setQuickHtmlSnippet] = useState('');

  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('modern-dark');
  const [attachments, setAttachments] = useState<MediaAttachment[]>([]);

  const [generatedTitle, setGeneratedTitle] = useState('واجهة جاهزة للمعاينة');
  const [generatedSummary, setGeneratedSummary] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [currentHtml, setCurrentHtml] = useState<string>(ONE_CLICK_TEMPLATES[2].html);

  const [viewMode, setViewMode] = useState<'preview' | 'code' | 'react'>('preview');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewKey, setPreviewKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedOk, setCopiedOk] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const runTextToUi = async (customSentence?: string) => {
    const sentence = (customSentence ?? quickSentence).trim();
    if (!sentence) return;
    setBusy(true);
    setErrorMsg(null);

    try {
      const res = await apiFetch('/api/text-to-ui', {
        method: 'POST',
        body: JSON.stringify({ sentence, theme: quickTheme }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحويل الجملة إلى واجهة.');

      setGeneratedTitle(data.title || sentence.slice(0, 40));
      setGeneratedSummary(data.summary || null);
      setCurrentHtml(data.previewHtml);
      setQuickHtmlSnippet(data.htmlSnippet || data.previewHtml);
      setQuickReactCode(data.reactCode || '');
      setSuggestions(Array.isArray(data.nextTweaks) ? data.nextTweaks : []);
      setViewMode('preview');
      setPreviewKey((k) => k + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحويل الجملة إلى واجهة.');
    } finally {
      setBusy(false);
    }
  };

  const runUiGeneration = async (customPrompt?: string, refineCurrent = false) => {
    const finalPrompt = (customPrompt ?? prompt).trim();
    if (!finalPrompt && attachments.length === 0) return;
    setBusy(true);
    setErrorMsg(null);

    try {
      const res = await apiFetch('/api/ui/generate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: finalPrompt,
          style,
          currentHtml: refineCurrent ? currentHtml : '',
          attachments: attachments
            .filter((a) => Boolean(a.data && a.mimeType))
            .map((a) => ({ mimeType: a.mimeType, data: a.data })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد الواجهة.');

      setGeneratedTitle(data.title || finalPrompt.slice(0, 40) || 'واجهة ذكية');
      setGeneratedSummary(data.summary || null);
      setCurrentHtml(data.html);
      setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
      setViewMode('preview');
      setPreviewKey((k) => k + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر توليد الواجهة.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenTemplate = (tpl: OneClickTemplate) => {
    setGeneratedTitle(tpl.title);
    setGeneratedSummary(`تم فتح قالب "${tpl.title}" — يمكنك تعديله بالذكاء الاصطناعي أو فتحه في Sandbox IDE.`);
    setCurrentHtml(tpl.html);
    setSuggestions([
      'غيّر لوحة الألوان إلى تدرج أرجواني وذهبي',
      'أضف قسم تقييمات العملاء وتواصل معنا',
      'أضف زر تبديل الوضع الليلي والنهاري',
    ]);
    setSubTab('generator');
    setViewMode('preview');
    setPreviewKey((k) => k + 1);
  };

  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    try {
      const converted = await Promise.all(files.slice(0, 2).map(fileToAttachment));
      setAttachments(converted);
    } catch {
      setErrorMsg('تعذر قراءة الملف المرفق.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = async () => {
    await onSaveCreation({
      id: crypto.randomUUID(),
      type: 'app',
      title: generatedTitle,
      prompt: prompt.trim() || generatedTitle,
      code: currentHtml,
      language: 'html',
      createdAt: Date.now(),
    });
    setSavedOk(true);
    setTimeout(() => setSavedOk(false), 2000);
  };

  const filteredTemplates = ONE_CLICK_TEMPLATES.filter((t) =>
    templateCat === 'all' ? true : t.category === templateCat
  );

  return (
    <div className="h-full flex flex-col overflow-hidden bg-white dark:bg-[#0E1117]">
      {/* Header Switch */}
      <div className="shrink-0 px-4 md:px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#121721]">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('text_to_ui')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'text_to_ui'
                ? 'sasa-accent-bg text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>تحويل الفكرة لواجهة (Text-to-UI)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('generator')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'generator'
                ? 'sasa-accent-bg text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>مصمم الصفحات الكاملة</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('templates')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'templates'
                ? 'sasa-accent-bg text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>القوالب الجاهزة ({ONE_CLICK_TEMPLATES.length})</span>
          </button>
        </div>

        {subTab !== 'templates' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              {savedOk ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <BookmarkPlus className="w-3.5 h-3.5 sasa-accent-text" />
              )}
              <span>{savedOk ? 'تم الحفظ' : 'حفظ'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenInSandbox({
                  language: 'html',
                  code: currentHtml,
                  title: generatedTitle,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>فتح في Sandbox IDE</span>
            </button>
          </div>
        )}
      </div>

      {subTab === 'templates' ? (
        /* One-Click Templates Dashboard */
        <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
          <div className="max-w-6xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  مكتبة القوالب الجاهزة بضغطة زر
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  اختر أي قالب جاهز (ألعاب، متاجر إلكترونية، صفحات هبوط، لوحات تحكم) ليُفتح مباشرة للتشغيل والتعديل الفوري.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#121721] border border-slate-200 dark:border-slate-800">
                {(
                  [
                    { id: 'all', label: 'الكل', icon: LayoutGrid },
                    { id: 'games', label: 'ألعاب', icon: Gamepad2 },
                    { id: 'stores', label: 'متاجر', icon: ShoppingBag },
                    { id: 'landing', label: 'صفحات هبوط', icon: Rocket },
                    { id: 'dashboard', label: 'لوحات تحكم', icon: BarChart3 },
                  ] as const
                ).map((cat) => {
                  const Icon = cat.icon;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setTemplateCat(cat.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                        templateCat === cat.id
                          ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 flex flex-col justify-between gap-4 hover:border-blue-500/40 transition-colors"
                >
                  <div className="space-y-2.5">
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px] font-semibold">
                      {tpl.badge}
                    </span>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {tpl.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {tpl.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleOpenTemplate(tpl)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>فتح وتعديل فوراً</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenInSandbox({
                          language: 'html',
                          code: tpl.html,
                          title: tpl.title,
                        })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      title="تعديل الكود في Sandbox"
                    >
                      <Code2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : subTab === 'text_to_ui' ? (
        /* Rapid Text-to-UI Builder */
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          <div className="w-full lg:w-[370px] shrink-0 border-b lg:border-b-0 lg:border-l border-slate-200 dark:border-slate-800 p-4 md:p-5 overflow-y-auto space-y-4 bg-slate-50/40 dark:bg-[#10151E]">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Zap className="w-4 h-4 sasa-accent-text" />
                <span>اكتب فكرتك بجملة واحدة</span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                حول أي جملة بسيطة مباشرة إلى عنصر وتفاعل حقيقي وكود HTML و React بدون تعقيد.
              </p>
            </div>

            <textarea
              rows={3}
              value={quickSentence}
              onChange={(e) => setQuickSentence(e.target.value)}
              placeholder='مثال: اعملي زرار أحمر يفتح نافذة ترحيب...'
              className="w-full p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 leading-relaxed"
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                خلفية المعاينة
              </span>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setQuickTheme('dark')}
                  className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    quickTheme === 'dark'
                      ? 'sasa-accent-bg text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  داكن
                </button>
                <button
                  type="button"
                  onClick={() => setQuickTheme('light')}
                  className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    quickTheme === 'light'
                      ? 'sasa-accent-bg text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  فاتح
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              disabled={busy || !quickSentence.trim()}
              onClick={() => runTextToUi()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl sasa-accent-bg text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              <span>تحويل وبناء التفاعل فوراً</span>
            </button>

            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                أمثلة سريعة للتجربة:
              </span>
              <div className="flex flex-col gap-1.5">
                {TEXT_TO_UI_EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setQuickSentence(ex);
                      runTextToUi(ex);
                    }}
                    className="text-right px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C28] hover:border-blue-500/50 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>

            {generatedSummary && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                {generatedSummary}
              </div>
            )}
          </div>

          {/* Live Preview & Multi-Code Tabs */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-100 dark:bg-[#0B0E14]">
            <div className="shrink-0 px-4 py-2.5 bg-white dark:bg-[#121721] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {generatedTitle}
                </span>
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setViewMode('preview')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      viewMode === 'preview'
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    المعاينة الحية
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('code')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      viewMode === 'code'
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    HTML / CSS
                  </button>
                  {quickReactCode && (
                    <button
                      type="button"
                      onClick={() => setViewMode('react')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                        viewMode === 'react'
                          ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500'
                      }`}
                    >
                      React JSX
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  const target =
                    viewMode === 'react' && quickReactCode
                      ? quickReactCode
                      : quickHtmlSnippet || currentHtml;
                  await navigator.clipboard.writeText(target);
                  setCopiedOk(true);
                  setTimeout(() => setCopiedOk(false), 1600);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                {copiedOk ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copiedOk ? 'تم النسخ' : viewMode === 'react' ? 'نسخ React' : 'نسخ HTML'}</span>
              </button>
            </div>

            {viewMode === 'preview' ? (
              <div className="flex-1 flex justify-center overflow-auto p-3 md:p-4">
                <iframe
                  key={previewKey}
                  title="معاينة Text-to-UI"
                  srcDoc={currentHtml}
                  sandbox="allow-scripts allow-forms allow-modals"
                  className="w-full h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
                />
              </div>
            ) : (
              <pre
                dir="ltr"
                className="flex-1 overflow-auto p-4 bg-slate-950 text-slate-100 font-mono text-xs leading-6 m-0"
              >
                <code>
                  {viewMode === 'react' && quickReactCode
                    ? quickReactCode
                    : quickHtmlSnippet || currentHtml}
                </code>
              </pre>
            )}
          </div>
        </div>
      ) : (
        /* AI UI Generator Workspace */
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Prompt & Controls Side */}
          <div className="w-full lg:w-[370px] shrink-0 border-b lg:border-b-0 lg:border-l border-slate-200 dark:border-slate-800 p-4 md:p-5 overflow-y-auto space-y-4 bg-slate-50/40 dark:bg-[#10151E]">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-500" />
                <span>صف الواجهة أو ارفع تصميماً</span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                اكتب وصف الموقع أو التطبيق (أو أرفق لقطة تصميم) ليُبنى الكود والتصميم فوراً.
              </p>
            </div>

            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="مثال: صمم واجهة تطبيق حجز مواعيد عيادة طبية بتقويم تفاعلي وقائمة أطباء وتقييمات..."
              className="w-full p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 leading-relaxed"
            />

            {/* Design Screenshot Attachment */}
            <div className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf,.html,.css,.txt"
                onChange={handleFileAttach}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-500 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <span>إرفاق صورة تصميم / كود لتحويله تلقائياً</span>
              </button>

              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="relative rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-[11px] flex items-center gap-2"
                    >
                      <span className="max-w-[160px] truncate">{att.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((a) => a.id !== att.id))
                        }
                        className="text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Visual Style */}
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                الطابع البصري
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {UI_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStyle(st.id)}
                    className={`px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                      style === st.id
                        ? 'border-blue-600 bg-blue-600/10 text-blue-600 dark:text-blue-400 font-semibold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={busy || (!prompt.trim() && attachments.length === 0)}
                onClick={() => runUiGeneration(undefined, false)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                <span>توليد واجهة جديدة فوراً</span>
              </button>

              <button
                type="button"
                disabled={busy || !prompt.trim()}
                onClick={() => runUiGeneration(undefined, true)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                <span>تطبيق التعديل على التصميم الحالي</span>
              </button>
            </div>

            {generatedSummary && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                {generatedSummary}
              </div>
            )}

            {suggestions.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  تعديلات سريعة بضغطة زر:
                </span>
                <div className="flex flex-col gap-1.5">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setPrompt(s);
                        runUiGeneration(s, true);
                      }}
                      className="text-right px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C28] hover:border-blue-500/50 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Live Preview & Code Side */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-100 dark:bg-[#0B0E14]">
            <div className="shrink-0 px-4 py-2.5 bg-white dark:bg-[#121721] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {generatedTitle}
                </span>
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setViewMode('preview')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                      viewMode === 'preview'
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    المعاينة
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('code')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                      viewMode === 'code'
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    الكود
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {viewMode === 'preview' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setViewport('desktop')}
                      className={`p-1.5 rounded-lg cursor-pointer hidden sm:inline-flex ${
                        viewport === 'desktop'
                          ? 'bg-slate-200 dark:bg-slate-800 text-blue-500'
                          : 'text-slate-500'
                      }`}
                      title="سطح المكتب"
                    >
                      <Monitor className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewport('tablet')}
                      className={`p-1.5 rounded-lg cursor-pointer hidden sm:inline-flex ${
                        viewport === 'tablet'
                          ? 'bg-slate-200 dark:bg-slate-800 text-blue-500'
                          : 'text-slate-500'
                      }`}
                      title="تابلت"
                    >
                      <Tablet className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewport('mobile')}
                      className={`p-1.5 rounded-lg cursor-pointer hidden sm:inline-flex ${
                        viewport === 'mobile'
                          ? 'bg-slate-200 dark:bg-slate-800 text-blue-500'
                          : 'text-slate-500'
                      }`}
                      title="جوال"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewKey((k) => k + 1)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      title="تحديث المعاينة"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(currentHtml);
                    setCopiedOk(true);
                    setTimeout(() => setCopiedOk(false), 1600);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {copiedOk ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedOk ? 'تم النسخ' : 'نسخ HTML'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([currentHtml], { type: 'text/html;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${generatedTitle.replace(/\s+/g, '-').slice(0, 28) || 'sasa-ui'}.html`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>تنزيل</span>
                </button>
              </div>
            </div>

            {viewMode === 'preview' ? (
              <div className="flex-1 flex justify-center overflow-auto p-2 md:p-4">
                <iframe
                  key={previewKey}
                  title="معاينة الواجهة المولدة"
                  srcDoc={currentHtml}
                  sandbox="allow-scripts allow-forms allow-modals"
                  className={`h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white transition-all duration-200 ${
                    viewport === 'mobile'
                      ? 'w-[390px] max-w-full shadow-xl'
                      : viewport === 'tablet'
                        ? 'w-[768px] max-w-full shadow-xl'
                        : 'w-full'
                  }`}
                />
              </div>
            ) : (
              <pre
                dir="ltr"
                className="flex-1 overflow-auto p-4 bg-slate-950 text-slate-100 font-mono text-xs leading-6 m-0"
              >
                <code>{currentHtml}</code>
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
