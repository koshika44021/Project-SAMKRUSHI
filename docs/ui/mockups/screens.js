/* SAMKRUSHI Android customer app: high-fidelity mockups.
   Sample content for design only. Product names, prices, addresses and order numbers are illustrative. */

const P = {
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  chevR: '<path d="m9 18 6-6-6-6"/>',
  chevD: '<path d="m6 9 6 6 6-6"/>',
  chevL: '<path d="m15 18-6-6 6-6"/>',
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
  heart:
    '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  sliders:
    '<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
  share:
    '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98"/><path d="m15.41 6.51-6.82 3.98"/>',
  grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  receipt:
    '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  truck:
    '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkc: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  wallet:
    '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  card: '<rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/>',
  cash: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
  headphones:
    '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
  msg: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  shield:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  logout:
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  trash:
    '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  pencil:
    '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  phone:
    '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  key: '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
  package:
    '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  sprout:
    '<path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>',
  briefcase:
    '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  history:
    '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  trend: '<path d="M22 7 13.5 15.5 8.5 10.5 2 17"/><path d="M16 7h6v6"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  refresh:
    '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
};
const I = (n, s = 20, c = 'currentColor', w = 1.9) =>
  `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${P[n]}</svg>`;

const PHOTO = new Set(['spinach', 'coriander', 'beans', 'methi', 'papaya']);
const src = (k) => (PHOTO.has(k) || k.startsWith('hero') ? `img/raw/${k}.jpg` : `img/cut/${k}.png`);
const im = (k, cls = '') =>
  `<img class="${PHOTO.has(k) || k.startsWith('hero') ? 'photo ' : ''}${cls}" src="${src(k)}" alt="">`;
const LOGO_W = '../brand/samkrushi-logo-white.png';
const LOGO_C = '../brand/samkrushi-logo-color.png';

const PR = {
  tomato: ['Tomato – Hybrid', '500 g', 24],
  onion: ['Onion – Nashik', '1 kg', 38],
  potato: ['Potato', '1 kg', 32],
  carrot: ['Carrot – Ooty', '500 g', 30],
  cauliflower: ['Cauliflower', '1 pc (400–600 g)', 35],
  cabbage: ['Cabbage', '1 pc (approx. 700 g)', 28],
  capsicum: ['Capsicum – Green', '250 g', 22],
  okra: ['Ladies Finger (Bhindi)', '250 g', 18],
  cucumber: ['Cucumber – English', '500 g', 20],
  brinjal: ['Brinjal – Purple Long', '500 g', 26],
  garlic: ['Garlic', '100 g', 18],
  ginger: ['Ginger', '100 g', 14],
  chilli: ['Green Chilli', '100 g', 10],
  coriander: ['Coriander Leaves', '1 bunch', 12],
  spinach: ['Palak (Spinach)', '1 bunch', 20],
  methi: ['Methi Leaves', '1 bunch', 15],
  beans: ['French Beans', '250 g', 24],
  apple: ['Apple – Shimla', '4 pcs (approx. 600 g)', 120],
  banana: ['Banana – Robusta', '6 pcs', 42],
  mango: ['Mango – Banganapalli', '1 kg', 140],
  pomegranate: ['Pomegranate', '2 pcs', 110],
  grapes: ['Green Grapes – Seedless', '500 g', 70],
  orange: ['Orange – Nagpur', '1 kg', 90],
  watermelon: ['Watermelon – Kiran', '1 pc (2–2.5 kg)', 65],
  lemon: ['Lemon', '4 pcs', 16],
  coconut: ['Tender Coconut', '1 pc', 45],
  broccoli: ['Broccoli', '1 pc (approx. 250 g)', 60],
  beetroot: ['Beetroot', '500 g', 28],
  peas: ['Green Peas', '250 g', 30],
  papaya: ['Papaya', '1 pc (approx. 1 kg)', 48],
};

/* ---------- shared pieces ---------- */
const sys = (c) =>
  `<span class="sys"><svg width="16" height="12" viewBox="0 0 16 12"><path d="M1 11 L11 1 L11 11 Z" fill="${c}"/></svg><svg width="16" height="12" viewBox="0 0 16 12" fill="none" stroke="${c}" stroke-width="1.6" stroke-linecap="round"><path d="M2 4.5a9 9 0 0 1 12 0M4.5 7.5a5 5 0 0 1 7 0"/><circle cx="8" cy="10.3" r="1" fill="${c}"/></svg><svg width="22" height="12" viewBox="0 0 22 12"><rect x="1" y="1" width="18" height="10" rx="3" fill="none" stroke="${c}" stroke-width="1.3"/><rect x="3" y="3" width="11" height="6" rx="1.5" fill="${c}"/><rect x="20" y="4" width="1.5" height="4" rx=".7" fill="${c}"/></svg></span>`;
const sb = (light = false) =>
  `<div class="sb ${light ? 'light' : ''}"><span>9:41</span>${sys(light ? '#fff' : '#000')}</div>`;
const gesture = () => `<div class="gesture"><i></i></div>`;
const phone = (inner, cls = '', style = '') =>
  `<div class="phone ${cls}" style="${style}">${inner}</div>`;
const abar = (title, sub, right = '', line = false) =>
  `<div class="abar ${line ? 'line' : ''}"><div class="rbtn">${I('back', 20)}</div><div class="ttl"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${right}</div>`;
const rbtn = (n) => `<div class="rbtn">${I(n, 19)}</div>`;
const nav = (on) =>
  `<div class="nav">${[
    ['Home', 'home'],
    ['Categories', 'grid'],
    ['Orders', 'receipt'],
    ['Account', 'user'],
  ]
    .map(
      ([l, n]) =>
        `<div class="it ${l === on ? 'on' : ''}"><div class="bub">${I(n, 21, l === on ? '#CF490C' : '#000', l === on ? 2.1 : 1.7)}</div>${l}</div>`,
    )
    .join('')}</div>`;
const cartbar = (items, total, thumbs) =>
  `<div class="cartbar"><div class="thumbs">${thumbs
    .slice(0, 2)
    .map((t) => `<span><img src="${src(t)}" alt=""></span>`)
    .join(
      '',
    )}</div><div class="t"><b>${items} items · ₹${total}</b><small>Tomorrow, 6–8 AM</small></div><div class="go">View cart ${I('chevR', 16, '#fff', 2.4)}</div></div>`;
const rs = (n) => `₹${n}`;

const pc = (k, o = {}) => {
  const [name, pack, price] = PR[k];
  const ctrl = o.qty
    ? `<div class="step">${I('minus', 16, '#fff', 2.6)}<span>${o.qty}</span>${I('plus', 16, '#fff', 2.6)}</div>`
    : `<div class="add">ADD</div>`;
  const badge = o.badge ? `<div class="badge ${o.soft ? 'soft' : ''}">${o.badge}</div>` : '';
  return `<div class="pc"><div class="img">${badge}<div class="ph">${im(k)}</div>${ctrl}</div><div class="meta"><span class="pack">${pack}</span><div class="price"><b>${rs(price)}</b>${o.mrp ? `<s>${rs(o.mrp)}</s>` : ''}</div><div class="pname">${name}</div><div class="eta-s">${o.low ? `<span class="low">Only ${o.low} left</span>` : `${I('sun', 12, '#CF490C', 2.2)} Tomorrow, 6 AM`}</div></div></div>`;
};
const sech = (t, sub, right = `<div class="circle-btn">${I('chevR', 16, '#000', 2.2)}</div>`) =>
  `<div class="sec-h"><div><h3>${t}</h3>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${right}</div>`;

/* ================= 01 START ================= */
const splash =
  phone(`<div style="flex:1;background:linear-gradient(160deg,#F98029 0%,#E8651A 55%,#CF490C 100%);display:flex;flex-direction:column;color:#fff;position:relative;overflow:hidden">
  ${sb(true)}
  <div style="position:absolute;width:520px;height:520px;border-radius:50%;border:1.5px solid rgba(255,255,255,.14);left:-80px;top:120px"></div>
  <div style="position:absolute;width:380px;height:380px;border-radius:50%;border:1.5px solid rgba(255,255,255,.12);left:-10px;top:190px"></div>
  <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;position:relative">
    <img src="${LOGO_W}" style="width:250px">
    <div style="font-size:14px;font-weight:500;opacity:.92;letter-spacing:.3px">Farm fresh, every morning</div>
  </div>
  <div style="display:flex;justify-content:center;gap:6px;padding-bottom:40px;position:relative"><i style="width:22px;height:6px;border-radius:6px;background:#fff"></i><i style="width:6px;height:6px;border-radius:6px;background:rgba(255,255,255,.5)"></i><i style="width:6px;height:6px;border-radius:6px;background:rgba(255,255,255,.5)"></i></div>
</div>`);

const heroTop = (k, h = 300) =>
  `<div style="height:${h}px;position:relative;flex:0 0 auto"><img src="${src(k)}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"><div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.25) 0%,rgba(0,0,0,0) 35%,rgba(253,253,253,0) 60%,#FDFDFD 100%)"></div><div style="position:absolute;top:0;left:0;right:0">${sb(true)}</div></div>`;

const pinCheck = phone(`${heroTop('hero-market', 290)}
<div style="flex:1;padding:0 20px;margin-top:-30px;position:relative;display:flex;flex-direction:column">
  <img src="${LOGO_C}" style="width:150px;margin-bottom:14px">
  <div style="font-size:24px;font-weight:700;line-height:31px;letter-spacing:-.4px">Fresh from farms<br>to your doorstep</div>
  <div class="muted" style="font-size:14px;margin:8px 0 20px">Enter your area PIN code to see what we can deliver tomorrow morning.</div>
  <div class="flabel">PIN code</div>
  <div class="field focus">${I('pin', 20, '#CF490C')}<span class="v" style="letter-spacing:2px">500 081</span><span class="link">Check</span></div>
  <div style="display:flex;align-items:center;gap:10px;margin:20px 0 12px"><div style="flex:1;height:1px;background:var(--line)"></div><span class="muted" style="font-size:12px">or pick a saved address</span><div style="flex:1;height:1px;background:var(--line)"></div></div>
  <div class="card" style="display:flex;gap:12px;align-items:center;padding:12px 14px"><div class="ibox">${I('home', 18, '#CF490C')}</div><div style="flex:1"><div style="font-size:14px;font-weight:600">Home</div><div class="muted" style="font-size:12px">Flat 204, Green Residency · 500081</div></div>${I('chevR', 18)}</div>
</div>
<div class="foot" style="border:0"><div class="btn">Continue</div></div>${gesture()}`);

const deliverOk = phone(`${heroTop('hero-veg-basket', 330)}
<div style="flex:1;padding:0 20px;margin-top:-20px;position:relative;display:flex;flex-direction:column;align-items:center;text-align:center">
  <div style="width:64px;height:64px;border-radius:50%;background:var(--orange);display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 8px rgba(249,128,41,.18)">${I('check', 32, '#fff', 3)}</div>
  <div style="font-size:23px;font-weight:700;margin-top:18px;letter-spacing:-.3px">Great news! We deliver here</div>
  <div class="muted" style="font-size:14px;margin-top:6px">Madhapur, Hyderabad · 500081</div>
  <div class="card" style="width:100%;margin-top:22px;padding:14px;display:flex;align-items:center;gap:12px;text-align:left"><div class="ibox" style="width:44px;height:44px">${I('sun', 22, '#CF490C')}</div><div style="flex:1"><div style="font-size:12px" class="muted">Next delivery</div><div style="font-size:15px;font-weight:700">Tomorrow, 6:00 – 8:00 AM</div></div></div>
</div>
<div class="foot" style="border:0"><div class="btn">Start shopping ${I('chevR', 18, '#fff', 2.4)}</div></div>${gesture()}`);

const noService = phone(`${heroTop('hero-farmer', 330)}
<div style="flex:1;padding:0 24px;margin-top:-10px;position:relative;display:flex;flex-direction:column;align-items:center;text-align:center">
  <div style="font-size:23px;font-weight:700;letter-spacing:-.3px">We're not in your area yet</div>
  <div class="muted" style="font-size:14px;margin-top:8px;line-height:21px">We don't deliver to <b style="color:#000">500032</b> right now. We're adding new areas soon, so check back.</div>
  <div class="chip or" style="margin-top:18px">${I('bell', 15, '#CF490C', 2.2)} Notify me when we arrive</div>
</div>
<div class="foot" style="border:0"><div class="btn outline">Try another PIN code</div></div>${gesture()}`);

const login = phone(`${sb()}<div style="padding:4px 12px">${I('back', 24)}</div>
<div style="flex:1;padding:24px 20px 0;display:flex;flex-direction:column;align-items:center;text-align:center">
  <img src="${LOGO_C}" style="width:190px">
  <div style="font-size:24px;font-weight:700;margin-top:34px;letter-spacing:-.4px">Welcome to SAMKRUSHI</div>
  <div style="font-size:17px;margin-top:2px">Log in or sign up</div>
  <div class="muted" style="font-size:14px;margin:18px 0 14px">Enter your mobile number to continue</div>
  <div class="field focus" style="width:100%"><span style="font-weight:600">+91</span><span style="width:1.5px;height:22px;background:rgba(0,0,0,.15)"></span><span class="v" style="text-align:left;letter-spacing:.5px">98765 43210</span>${I('x', 18, 'rgba(0,0,0,.45)')}</div>
  <div style="display:flex;gap:10px;align-items:flex-start;text-align:left;margin-top:18px;width:100%"><div class="chk">${I('check', 14, '#fff', 3)}</div><div style="font-size:13px;line-height:20px">I accept the <span style="color:var(--deep);text-decoration:underline">Terms &amp; Conditions</span> and <span style="color:var(--deep);text-decoration:underline">Privacy Policy</span></div></div>
  <div style="font-size:13px;margin-top:26px">Having trouble logging in? <span style="color:var(--deep);font-weight:600;text-decoration:underline">Get help</span></div>
</div>
<div class="foot" style="border:0"><div class="btn">Get OTP</div></div>${gesture()}`);

const otpBox = (d, on) =>
  `<div style="width:46px;height:56px;border-radius:12px;border:${on ? '2px solid #F98029' : '1.5px solid rgba(0,0,0,.16)'};${on ? 'box-shadow:0 0 0 4px rgba(249,128,41,.14);' : ''}display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:600">${d || (on ? '<i style="width:2px;height:22px;background:#000"></i>' : '')}</div>`;
const otp = phone(`${sb()}<div style="padding:4px 12px">${I('back', 24)}</div>
<div style="flex:1;padding:20px 20px 0">
  <div style="font-size:24px;font-weight:700;letter-spacing:-.4px">Verify your number</div>
  <div class="muted" style="font-size:14px;margin-top:6px">Enter the 6-digit code sent to <b style="color:#000">+91 98765 43210</b> <span style="color:var(--deep);font-weight:600">Edit</span></div>
  <div style="display:flex;gap:9px;margin-top:28px">${['4', '8', '2', '9', '', ''].map((d, i) => otpBox(d, i === 4)).join('')}</div>
  <div style="display:flex;align-items:center;gap:8px;margin-top:18px;font-size:13px">${I('clock', 15, 'rgba(0,0,0,.55)')}<span class="muted">Resend code in <b style="color:#000">00:24</b></span></div>
  <div class="card" style="margin-top:28px;padding:12px 14px;display:flex;gap:10px;align-items:center;background:var(--tint);border-color:transparent">${I('msg', 18, '#CF490C')}<span style="font-size:12.5px">We'll read the code automatically when the SMS arrives.</span></div>
</div>
<div class="foot" style="border:0"><div class="btn dis">Verify &amp; continue</div></div>${gesture()}`);

/* ================= 02 SHOP ================= */
const homeHeader = () =>
  `<div class="hhead">${sb(true)}<div class="top"><div><div class="eta-k">${I('sun', 14, '#fff', 2.2)} Delivery</div><div class="eta">Tomorrow, 6–8 AM</div><div class="addr"><b>HOME</b> – Flat 204, Green Residency, Madhapur ${I('chevD', 16, '#fff', 2.4)}</div></div><div class="avatar">${I('user', 20, '#000')}</div></div></div>`;
const searchRow = (q = 'Search "tomato"') =>
  `<div class="searchrow"><div class="search">${I('search', 20, '#000')}<span class="q">${q}</span><span class="sep"></span>${I('mic', 19, '#000')}</div></div>`;
const tabs = (on = 'All') =>
  `<div class="tabs">${[
    ['All', 'hero-basket'],
    ['Vegetables', 'carrot'],
    ['Fruits', 'apple'],
    ['Leafy', 'spinach'],
    ['Exotic', 'broccoli'],
    ['Seasonal', 'mango'],
  ]
    .map(
      ([l, k]) =>
        `<div class="tab ${l === on ? 'on' : ''}"><img src="${src(k)}" style="${PHOTO.has(k) || k.startsWith('hero') ? 'border-radius:50%;object-fit:cover' : ''}">${l}</div>`,
    )
    .join('')}</div>`;
const cat = (label, k) =>
  `<div class="cat"><div class="tile">${im(k)}</div><span>${label}</span></div>`;

const home = phone(
  `${homeHeader()}<div class="sheet">${searchRow()}${tabs()}
<div class="banner">
  <div class="bn"><img src="${src('hero-veg-basket')}"><div class="shade"></div><div class="txt"><div class="over">FARM TO HOME</div><h4>Picked at dawn, at your door by 8 AM</h4><span class="pill-btn white">Shop now ${I('chevR', 14, '#000', 2.4)}</span></div></div>
  <div class="bn"><img src="${src('hero-fruits')}"><div class="shade"></div></div>
</div><div class="dots"><i class="on"></i><i></i><i></i><i></i></div>
<div class="sec">${sech('Shop by category', '', `<span class="link">See all</span>`)}<div class="cats">
  ${cat('Fresh vegetables', 'tomato')}${cat('Fresh fruits', 'pomegranate')}${cat('Leafy &amp; herbs', 'coriander')}${cat('Exotic veggies', 'broccoli')}
  ${cat('Onion &amp; potato', 'onion')}${cat('Roots &amp; tubers', 'beetroot')}${cat('Seasonal fruits', 'mango')}${cat('Cut &amp; ready', 'methi')}
</div></div>
<div class="sec" style="padding-top:26px">${sech('Daily essentials', 'Most ordered in your area')}<div class="hlist">${pc('tomato', { qty: 2 })}${pc('onion')}${pc('potato')}${pc('coriander', { low: 3 })}</div></div>
<div class="sec" style="padding-top:28px"><div style="border-radius:18px;overflow:hidden;position:relative;height:150px"><img src="${src('hero-farmer')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"><div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.78) 0%,rgba(0,0,0,.35) 60%,rgba(0,0,0,0) 100%)"></div><div style="position:absolute;left:16px;top:18px;color:#fff;width:200px"><div style="font-size:10px;letter-spacing:1.2px;font-weight:600;color:#FFB27A">MEET OUR FARMERS</div><div style="font-size:17px;font-weight:700;line-height:22px;margin:4px 0 10px">Grown by local farmers, not warehouses</div><span class="pill-btn" style="background:var(--orange)">Know more</span></div></div></div>
<div class="sec" style="padding-top:26px;padding-bottom:110px">${sech('Fruits in season', 'Sweet, juicy and handpicked')}<div class="hlist">${pc('mango', { badge: 'SEASON SPECIAL' })}${pc('banana')}${pc('grapes', { low: 4 })}${pc('watermelon')}</div></div>
</div>
${cartbar(3, 140, ['tomato', 'onion', 'banana'])}
<div style="position:absolute;left:0;right:0;bottom:0">${nav('Home')}${gesture()}</div>`,
  'tall',
  'height:1800px',
);

const catGroup = (title, items) =>
  `<div class="sec">${sech(title, '', '')}<div class="cats">${items.map(([l, k]) => cat(l, k)).join('')}</div></div>`;
const categories =
  phone(`${sb()}<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 16px 0"><div style="font-size:22px;font-weight:700;letter-spacing:-.3px">Categories</div>${rbtn('search')}</div>
<div class="scroll">
${catGroup('Vegetables', [
  ['Fresh vegetables', 'tomato'],
  ['Onion, potato &amp; garlic', 'onion'],
  ['Gourds &amp; beans', 'okra'],
  ['Roots &amp; tubers', 'carrot'],
  ['Leafy greens', 'spinach'],
  ['Herbs &amp; seasoning', 'coriander'],
  ['Exotic veggies', 'broccoli'],
  ['Chilli, ginger &amp; lemon', 'chilli'],
])}
${catGroup('Fruits', [
  ['Seasonal fruits', 'mango'],
  ['Apples &amp; pears', 'apple'],
  ['Bananas', 'banana'],
  ['Citrus', 'orange'],
  ['Grapes &amp; berries', 'grapes'],
  ['Melons', 'watermelon'],
  ['Pomegranate', 'pomegranate'],
  ['Coconut', 'coconut'],
])}
</div>${nav('Categories')}${gesture()}`);

const side = (l, k, on) =>
  `<div style="display:flex;flex-direction:column;align-items:center;gap:5px;padding:12px 4px;position:relative;${on ? 'background:#fff;' : ''}">${on ? '<i style="position:absolute;right:0;top:10px;bottom:10px;width:3px;border-radius:3px 0 0 3px;background:#F98029"></i>' : ''}<div style="width:52px;height:52px;border-radius:50%;background:${on ? 'var(--tint-2)' : 'var(--tint)'};display:flex;align-items:center;justify-content:center;overflow:hidden">${PHOTO.has(k) ? `<img src="${src(k)}" style="width:100%;height:100%;object-fit:cover">` : `<img src="${src(k)}" style="width:40px;height:40px;object-fit:contain">`}</div><span style="font-size:11px;text-align:center;line-height:14px;font-weight:${on ? 600 : 500};color:${on ? '#000' : 'rgba(0,0,0,.62)'}">${l}</span></div>`;
const listing = phone(`${sb()}${abar('Fresh vegetables', '24 items', rbtn('search'))}
<div style="flex:1;display:flex;overflow:hidden;border-top:1px solid var(--line)">
  <div style="width:84px;flex:0 0 84px;background:var(--surface);overflow:hidden">${side('All', 'tomato', true)}${side('Onion &amp; potato', 'onion')}${side('Gourds &amp; beans', 'okra')}${side('Roots', 'carrot')}${side('Leafy greens', 'spinach')}${side('Herbs', 'coriander')}${side('Exotic', 'broccoli')}</div>
  <div style="flex:1;padding:12px 12px 0;overflow:hidden">
    <div style="display:flex;gap:8px;margin-bottom:14px"><span class="chip">${I('sliders', 15)} Filter</span><span class="chip">Sort ${I('chevD', 15)}</span><span class="chip or">Under ₹30</span></div>
    <div class="grid2">${pc('carrot')}${pc('capsicum', { qty: 1 })}${pc('cauliflower', { low: 5 })}${pc('cucumber')}${pc('brinjal')}${pc('beans')}</div>
  </div>
</div>${cartbar(4, 162, ['tomato', 'capsicum', 'onion'])}${gesture()}`);

const search =
  phone(`${sb()}<div style="display:flex;align-items:center;gap:8px;padding:6px 12px 10px">${I('back', 22)}<div class="search" style="flex:1;border:2px solid var(--orange);box-shadow:0 0 0 4px rgba(249,128,41,.12)">${I('search', 19, '#000')}<span class="q" style="color:#000;font-weight:500">tom</span>${I('x', 18, 'rgba(0,0,0,.5)')}</div></div>
<div class="scroll" style="padding:0 16px">
  <div style="display:flex;flex-direction:column">${[
    ['tomato', 'Tomato – Hybrid', 'in Fresh vegetables'],
    ['tomato', 'Tomato – Country', 'in Fresh vegetables'],
    ['tomato', 'Cherry tomato', 'in Exotic veggies'],
  ]
    .map(
      ([k, a, b]) =>
        `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--line)"><div style="width:44px;height:44px;border-radius:12px;background:var(--tint);display:flex;align-items:center;justify-content:center"><img src="${src(k)}" style="width:34px;height:34px;object-fit:contain"></div><div style="flex:1"><div style="font-size:14px;font-weight:500">${a.replace(/tom/i, (m) => `<b>${m}</b>`)}</div><div class="muted" style="font-size:12px">${b}</div></div>${I('chevR', 16, 'rgba(0,0,0,.4)')}</div>`,
    )
    .join('')}</div>
  <div style="font-size:15px;font-weight:700;margin:22px 0 10px">Recent searches</div>
  <div style="display:flex;gap:8px;flex-wrap:wrap">${['onion', 'coriander', 'banana', 'methi'].map((t) => `<span class="chip">${I('history', 15, 'rgba(0,0,0,.55)')} ${t}</span>`).join('')}</div>
  <div style="font-size:15px;font-weight:700;margin:22px 0 12px">Trending near you</div>
  <div class="hlist">${pc('mango')}${pc('pomegranate')}${pc('ginger')}</div>
</div>${gesture()}`);

const thumb = (k, on) =>
  `<div style="width:60px;height:60px;border-radius:12px;border:${on ? '2px solid #F98029' : '1px solid var(--line)'};background:var(--tint);display:flex;align-items:center;justify-content:center"><img src="${src(k)}" style="width:46px;height:46px;object-fit:contain"></div>`;
const packOpt = (p, price, on, extra = '') =>
  `<div style="flex:1;border-radius:14px;border:${on ? '2px solid #F98029' : '1.5px solid var(--line)'};background:${on ? 'var(--tint)' : '#fff'};padding:10px 12px;position:relative">${extra}<div style="font-size:13px;font-weight:600">${p}</div><div style="font-size:14px;font-weight:700;margin-top:2px">₹${price}</div></div>`;
const pdp = phone(
  `<div style="background:var(--tint);position:relative;flex:0 0 auto">${sb()}<div style="display:flex;justify-content:space-between;padding:4px 12px"><div class="rbtn" style="background:#fff">${I('back', 20)}</div><div style="display:flex;gap:8px"><div class="rbtn" style="background:#fff">${I('search', 19)}</div><div class="rbtn" style="background:#fff">${I('share', 18)}</div></div></div>
  <div style="height:270px;display:flex;align-items:center;justify-content:center"><img src="${src('tomato')}" style="width:250px;height:250px;object-fit:contain"></div>
  <div class="dots" style="padding-bottom:14px;margin:0"><i class="on"></i><i></i><i></i></div></div>
<div style="padding:14px 16px 0;display:flex;gap:8px">${thumb('tomato', true)}${thumb('tomato')}${thumb('tomato')}</div>
<div style="padding:16px 16px 0">
  <div style="display:flex;gap:6px;align-items:center"><span class="tagk or">${I('sun', 12, '#CF490C', 2.4)}&nbsp;Tomorrow, 6–8 AM</span><span class="tagk ok">Fresh vegetables</span></div>
  <div style="font-size:21px;font-weight:700;margin-top:10px;letter-spacing:-.3px">Tomato – Hybrid</div>
  <div class="muted" style="font-size:13px;margin-top:2px">Tamatar · Sourced from farms near Chevella</div>
  <div style="font-size:14px;font-weight:600;margin:18px 0 10px">Select pack size</div>
  <div style="display:flex;gap:10px">${packOpt('500 g', 24, true)}${packOpt('1 kg', 46, false)}${packOpt('2 kg', 88, false, '<span class="tagk dk" style="position:absolute;top:-11px;right:8px;height:20px;font-size:10px">Only 3 left</span>')}</div>
</div>
<div style="padding:22px 16px 0"><div class="card" style="overflow:hidden">
  <div class="list-row"><div class="ibox">${I('truck', 18, '#CF490C')}</div><div class="grow">Delivered tomorrow by 8 AM<br><small>Order before 11 PM tonight</small></div></div>
  <div class="list-row"><div class="ibox">${I('sprout', 18, '#CF490C')}</div><div class="grow">Harvested the day before delivery<br><small>Straight from our partner farmers</small></div></div>
  <div class="list-row"><div class="ibox">${I('refresh', 18, '#CF490C')}</div><div class="grow">Not happy? Report it at delivery<br><small>See our quality policy</small></div>${I('chevR', 16)}</div>
</div></div>
<div style="padding:22px 16px 0"><div style="font-size:16px;font-weight:700">About this product</div><div class="muted" style="font-size:13px;line-height:20px;margin-top:6px">Firm, deep-red hybrid tomatoes with a balanced tang. Ideal for curries, chutneys and salads. Store at room temperature and use within 4–5 days.</div></div>
<div class="sec" style="padding-bottom:110px">${sech('You may also like', '')}<div class="hlist">${pc('onion')}${pc('chilli')}${pc('coriander')}</div></div>
<div style="position:absolute;left:0;right:0;bottom:0;background:#fff;border-top:1px solid var(--line)"><div style="display:flex;align-items:center;gap:14px;padding:12px 16px"><div style="flex:0 0 auto"><div style="font-size:12px" class="muted">500 g</div><div style="font-size:20px;font-weight:700">₹24</div></div><div class="btn" style="flex:1">${I('bag', 19, '#fff', 2.2)} Add to cart</div></div>${gesture()}</div>`,
  'tall',
  'height:1500px',
);

/* ================= 03 CART & CHECKOUT ================= */
const cline = (k, qty) => {
  const [n, p, pr] = PR[k];
  return `<div style="display:flex;gap:12px;align-items:center;padding:12px 0"><div style="width:62px;height:62px;border-radius:14px;background:var(--tint);display:flex;align-items:center;justify-content:center;overflow:hidden;flex:0 0 auto">${PHOTO.has(k) ? `<img src="${src(k)}" style="width:100%;height:100%;object-fit:cover">` : `<img src="${src(k)}" style="width:48px;height:48px;object-fit:contain">`}</div><div style="flex:1;min-width:0"><div style="font-size:14px;font-weight:500;line-height:19px">${n}</div><div class="muted" style="font-size:12px;margin-top:1px">${p}</div></div><div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px"><div style="height:32px;width:88px;border-radius:9px;background:var(--orange);color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 8px;font-weight:700;font-size:14px">${I('minus', 15, '#fff', 2.6)}${qty}${I('plus', 15, '#fff', 2.6)}</div><b style="font-size:14px">₹${pr * qty}</b></div></div>`;
};
const billRow = (a, b, opts = '') =>
  `<div style="display:flex;justify-content:space-between;align-items:center;font-size:13.5px;padding:5px 0;${opts}"><span>${a}</span><span>${b}</span></div>`;
const cart = phone(
  `${sb()}${abar('My cart', `${I('pin', 13, 'rgba(0,0,0,.6)')} Home – Flat 204, Green Residency ${I('chevD', 13)}`, rbtn('share'))}
<div class="strip">${I('sun', 16, '#CF490C', 2.2)} Fresh harvest arrives tomorrow morning</div>
<div class="scroll page" style="padding:12px 12px 0">
  <div class="card" style="padding:14px 16px;display:flex;gap:12px;align-items:center"><div class="ibox" style="width:44px;height:44px">${I('clock', 21, '#CF490C')}</div><div style="flex:1"><div class="muted" style="font-size:12px">Delivery slot</div><div style="font-size:15px;font-weight:700">Tomorrow, 6–8 AM</div></div><span class="link">Change</span></div>
  <div class="card" style="padding:4px 16px;margin-top:10px"><div style="display:flex;justify-content:space-between;align-items:center;padding-top:12px"><b style="font-size:15px">4 items</b><span class="muted" style="font-size:12px">Prices confirmed at checkout</span></div>${cline('tomato', 2)}${cline('onion', 1)}${cline('coriander', 1)}${cline('banana', 1)}</div>
  <div style="font-size:16px;font-weight:700;margin:20px 4px 12px">Don't forget</div>
  <div class="hlist" style="margin-right:-12px">${pc('chilli')}${pc('lemon')}${pc('ginger')}</div>
  <div class="card" style="padding:14px 16px;margin-top:20px"><div style="font-size:16px;font-weight:700;margin-bottom:6px">Bill details</div>
    ${billRow(`${I('file', 15, 'rgba(0,0,0,.6)')}&nbsp; Items total`, '₹140')}${billRow(`${I('truck', 15, 'rgba(0,0,0,.6)')}&nbsp; Delivery fee`, '₹20')}
    <div style="border-top:1px dashed rgba(0,0,0,.2);margin:8px 0 4px"></div>${billRow('<b style="font-size:15px">To pay</b>', '<b style="font-size:15px">₹160</b>')}
  </div>
  <div class="card" style="padding:14px 16px;margin:10px 0 20px"><div style="font-size:14px;font-weight:600">Cancellation policy</div><div class="muted" style="font-size:12px;line-height:18px;margin-top:4px">You can cancel until 11 PM the night before delivery. Fresh produce can't be returned after delivery.</div></div>
</div>
<div style="background:#fff;border-top:1px solid var(--line)"><div style="display:flex;align-items:center;gap:10px;padding:10px 16px 0">${I('home', 18, '#CF490C')}<div style="flex:1;font-size:12px"><b>Delivering to Home</b><div class="muted" style="white-space:nowrap;overflow:hidden">Flat 204, Green Residency, Madhapur</div></div><span class="link">Change</span></div><div style="padding:10px 16px"><div class="btn" style="justify-content:space-between;padding:0 16px"><span style="text-align:left;line-height:16px"><b style="font-size:16px">₹160</b><br><small style="font-size:11px;font-weight:500;opacity:.9">TOTAL</small></span><span style="display:flex;align-items:center;gap:4px">Proceed to pay ${I('chevR', 18, '#fff', 2.4)}</span></div></div>${gesture()}</div>`,
  'tall',
  'height:1420px',
);

const dim = (inner) =>
  `<div style="position:absolute;inset:0;background:rgba(0,0,0,.45);z-index:20"></div><div style="position:absolute;left:0;right:0;bottom:0;background:#fff;border-radius:24px 24px 0 0;z-index:21">${inner}${gesture()}</div>`;
const dateChip = (d, dd, on, sub) =>
  `<div style="flex:1;border-radius:14px;border:${on ? '2px solid #F98029' : '1.5px solid var(--line)'};background:${on ? 'var(--tint)' : '#fff'};padding:10px 6px;text-align:center"><div style="font-size:11px;font-weight:600;color:${on ? '#CF490C' : 'rgba(0,0,0,.55)'}">${d}</div><div style="font-size:16px;font-weight:700">${dd}</div><div style="font-size:10.5px" class="muted">${sub}</div></div>`;
const slotRow = (t, s, on, full) =>
  `<div style="display:flex;align-items:center;gap:12px;padding:14px;border-radius:14px;border:${on ? '2px solid #F98029' : '1.5px solid var(--line)'};background:${on ? 'var(--tint)' : '#fff'};${full ? 'opacity:.45' : ''}">${I(full ? 'lock' : 'sun', 20, on ? '#CF490C' : '#000')}<div style="flex:1"><div style="font-size:14px;font-weight:600">${t}</div><div class="muted" style="font-size:12px">${s}</div></div><div style="width:22px;height:22px;border-radius:50%;border:${on ? '7px solid #F98029' : '2px solid rgba(0,0,0,.25)'}"></div></div>`;
const slotSheet = phone(
  `${sb()}${abar('My cart', 'Home – Flat 204, Green Residency')}<div class="page" style="flex:1"></div>${dim(`<div style="padding:10px 16px 0"><div style="width:40px;height:4px;border-radius:4px;background:rgba(0,0,0,.18);margin:0 auto 14px"></div><div style="display:flex;justify-content:space-between;align-items:center"><div style="font-size:19px;font-weight:700">Choose delivery slot</div>${I('x', 22)}</div><div class="muted" style="font-size:13px;margin-top:2px">Order by 11 PM for next-morning delivery</div>
<div style="display:flex;gap:8px;margin-top:16px">${dateChip('TOMORROW', '02 Dec', true, 'Wed')}${dateChip('THU', '03 Dec', false, '2 slots')}${dateChip('FRI', '04 Dec', false, '2 slots')}${dateChip('SAT', '05 Dec', false, '1 slot')}</div>
<div style="display:flex;flex-direction:column;gap:10px;margin:16px 0">${slotRow('6:00 AM – 8:00 AM', 'Early morning · Most popular', true)}${slotRow('8:00 AM – 10:00 AM', 'Morning', false)}${slotRow('10:00 AM – 12:00 PM', 'Fully booked', false, true)}</div>
<div class="btn" style="margin-bottom:12px">Confirm slot</div></div>`)}`,
);

const addrPick = (icon, t, l, on, warn) =>
  `<div style="display:flex;gap:12px;padding:14px;border-radius:14px;border:${on ? '2px solid #F98029' : '1.5px solid var(--line)'};background:${on ? 'var(--tint)' : '#fff'}"><div class="ibox" style="background:#fff;border:1px solid var(--line)">${I(icon, 18, '#CF490C')}</div><div style="flex:1"><div style="font-size:14px;font-weight:600">${t}</div><div class="muted" style="font-size:12px;line-height:17px;margin-top:2px">${l}</div>${warn ? `<div style="font-size:11.5px;color:var(--deep);font-weight:600;margin-top:5px;display:flex;gap:4px;align-items:center">${I('alert', 13, '#CF490C', 2.2)} Not deliverable to this PIN yet</div>` : ''}</div>${I('pencil', 16, 'rgba(0,0,0,.45)')}</div>`;
const addrSheet = phone(
  `${sb()}${abar('My cart', 'Home – Flat 204, Green Residency')}<div class="page" style="flex:1"></div>${dim(`<div style="padding:10px 16px 0"><div style="width:40px;height:4px;border-radius:4px;background:rgba(0,0,0,.18);margin:0 auto 14px"></div><div style="display:flex;justify-content:space-between;align-items:center"><div style="font-size:19px;font-weight:700">Select delivery address</div>${I('x', 22)}</div>
<div style="display:flex;align-items:center;gap:10px;margin-top:16px;padding:14px;border-radius:14px;border:1.5px dashed rgba(249,128,41,.7);color:var(--deep);font-weight:600;font-size:14px">${I('plus', 20, '#CF490C', 2.4)} Add a new address</div>
<div style="font-size:12px;font-weight:600;letter-spacing:.6px;margin:18px 0 10px" class="muted">SAVED ADDRESSES</div>
<div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px">${addrPick('home', 'Home', 'Flat 204, Green Residency, Road No. 36, Madhapur, Hyderabad 500081', true)}${addrPick('briefcase', 'Work', '5th floor, Skyview Towers, HITEC City, Hyderabad 500081', false)}${addrPick('pin', 'Parents', '12-3-45, Kukatpally, Hyderabad 500072', false, true)}</div></div>`)}`,
);

const payOpt = (icon, t, s, on, dis, right = '') =>
  `<div style="display:flex;align-items:center;gap:12px;padding:14px 16px;${dis ? 'opacity:.45' : ''}"><div class="ibox" style="width:40px;height:40px">${icon}</div><div style="flex:1"><div style="font-size:14px;font-weight:600">${t}</div><div class="muted" style="font-size:12px">${s}</div></div>${right}<div style="width:22px;height:22px;border-radius:50%;border:${on ? '7px solid #F98029' : '2px solid rgba(0,0,0,.25)'}"></div></div>`;
const upi = (l) =>
  `<span style="height:26px;padding:0 9px;border-radius:7px;border:1px solid var(--line);font-size:10.5px;font-weight:700;display:inline-flex;align-items:center">${l}</span>`;
const payment =
  phone(`${sb()}${abar('Payment', '4 items · Tomorrow, 6–8 AM', `<div style="text-align:right"><div class="muted" style="font-size:11px">To pay</div><b style="font-size:16px">₹160</b></div>`, true)}
<div class="scroll page" style="padding:12px 12px 0">
  <div style="font-size:12px;font-weight:600;letter-spacing:.6px;margin:6px 4px 10px" class="muted">RECOMMENDED</div>
  <div class="card" style="overflow:hidden;border:2px solid var(--orange)">${payOpt(I('wallet', 20, '#CF490C'), 'Pay online', 'UPI, cards, net banking', true, false)}<div style="padding:0 16px 14px 68px;display:flex;gap:6px">${upi('UPI')}${upi('VISA')}${upi('RuPay')}${upi('NET BANKING')}</div></div>
  <div style="font-size:12px;font-weight:600;letter-spacing:.6px;margin:20px 4px 10px" class="muted">OTHER OPTIONS</div>
  <div class="card" style="overflow:hidden">${payOpt(I('cash', 20, '#CF490C'), 'Cash on delivery', 'Not available for this order', false, true)}</div>
  <div style="display:flex;gap:10px;align-items:center;margin:18px 6px">${I('shield', 18, '#CF490C', 2)}<span class="muted" style="font-size:12px;line-height:17px">You'll pay on a secure Razorpay page and come straight back to SAMKRUSHI.</span></div>
</div><div class="foot"><div class="btn">Pay ₹160 securely ${I('lock', 17, '#fff', 2.2)}</div></div>${gesture()}`);

const success =
  phone(`<div style="background:linear-gradient(180deg,#F98029 0%,#E8651A 100%);color:#fff;padding-bottom:30px;position:relative;overflow:hidden">${sb(true)}
<div style="position:absolute;width:300px;height:300px;border-radius:50%;border:1.5px solid rgba(255,255,255,.15);right:-120px;top:-60px"></div>
<div style="display:flex;flex-direction:column;align-items:center;text-align:center;padding-top:34px;position:relative"><div style="width:84px;height:84px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 10px rgba(255,255,255,.2)">${I('check', 42, '#CF490C', 3)}</div><div style="font-size:24px;font-weight:700;margin-top:22px">Order placed!</div><div style="font-size:14px;opacity:.92;margin-top:4px">Your harvest is booked for tomorrow</div></div></div>
<div class="page" style="flex:1;padding:0 12px;display:flex;flex-direction:column">
  <div class="card" style="padding:16px;margin-top:-18px;position:relative"><div style="display:flex;justify-content:space-between"><div><div class="muted" style="font-size:12px">Order ID</div><b style="font-size:15px">#SK-104238</b></div><span class="tagk or" style="align-self:flex-start">Paid · ₹160</span></div>
  <div style="border-top:1px solid var(--line);margin:14px 0"></div>
  <div style="display:flex;gap:12px;align-items:center"><div class="ibox">${I('sun', 18, '#CF490C')}</div><div><div class="muted" style="font-size:12px">Arriving</div><b style="font-size:14px">Tomorrow, 6:00 – 8:00 AM</b></div></div>
  <div style="display:flex;gap:12px;align-items:center;margin-top:12px"><div class="ibox">${I('home', 18, '#CF490C')}</div><div><div class="muted" style="font-size:12px">Delivering to</div><b style="font-size:14px">Home · Flat 204, Green Residency</b></div></div></div>
  <div class="card" style="padding:14px 16px;margin-top:10px;display:flex;gap:10px;align-items:center">${['tomato', 'onion', 'coriander', 'banana'].map((k) => `<div style="width:48px;height:48px;border-radius:12px;background:var(--tint);display:flex;align-items:center;justify-content:center;overflow:hidden">${PHOTO.has(k) ? `<img src="${src(k)}" style="width:100%;height:100%;object-fit:cover">` : `<img src="${src(k)}" style="width:38px;height:38px;object-fit:contain">`}</div>`).join('')}<span class="muted" style="font-size:13px;margin-left:4px">4 items</span></div>
  <div style="flex:1"></div>
  <div style="display:flex;gap:10px;padding:12px 4px"><div class="btn outline" style="flex:1;font-size:14px">Keep shopping</div><div class="btn" style="flex:1;font-size:14px">Track order</div></div>
</div>${gesture()}`);

/* ================= 04 ORDERS ================= */
const ostrip = (keys) =>
  keys
    .map(
      (k) =>
        `<div style="width:40px;height:40px;border-radius:10px;background:var(--tint);display:flex;align-items:center;justify-content:center;overflow:hidden;margin-right:6px">${PHOTO.has(k) ? `<img src="${src(k)}" style="width:100%;height:100%;object-fit:cover">` : `<img src="${src(k)}" style="width:32px;height:32px;object-fit:contain">`}</div>`,
    )
    .join('');
const ocard = (id, status, tagc, when, total, keys, foot) =>
  `<div class="card" style="padding:14px 16px;margin-bottom:10px"><div style="display:flex;justify-content:space-between;align-items:center"><div><b style="font-size:14px">${id}</b><div class="muted" style="font-size:12px">${when}</div></div><span class="tagk ${tagc}">${status}</span></div><div style="display:flex;align-items:center;margin:12px 0">${ostrip(keys)}<span class="muted" style="font-size:12px;margin-left:4px">${keys.length} items</span><span style="flex:1"></span><b style="font-size:14px">${total}</b>${I('chevR', 16)}</div>${foot ? `<div style="border-top:1px solid var(--line);padding-top:10px;display:flex;gap:16px;font-size:13px;font-weight:600;color:var(--deep)">${foot}</div>` : ''}</div>`;
const orders =
  phone(`${sb()}<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 16px 4px"><div style="font-size:22px;font-weight:700;letter-spacing:-.3px">My orders</div>${rbtn('help')}</div>
<div style="display:flex;gap:8px;padding:10px 16px 12px"><span class="chip on">All</span><span class="chip">Active</span><span class="chip">Delivered</span><span class="chip">Cancelled</span></div>
<div class="scroll page" style="padding:12px 12px 0">
${ocard('#SK-104238', 'Out for delivery', 'or', 'Arriving today, 6–8 AM', '₹160', ['tomato', 'onion', 'coriander', 'banana'], `<span>${I('key', 14, '#CF490C', 2.2)} Delivery code</span><span>Track order</span>`)}
${ocard('#SK-103912', 'Delivered', 'ok', 'Delivered on 28 Nov, 7:12 AM', '₹212', ['mango', 'potato', 'carrot'], '<span>Reorder</span><span>Get help</span>')}
${ocard('#SK-103555', 'Cancelled', 'dk', 'Cancelled on 24 Nov · Refund completed', '₹96', ['apple', 'grapes'], '')}
</div>${nav('Orders')}${gesture()}`);

const tstep = (t, s, st, last) =>
  `<div style="display:flex;gap:12px"><div style="display:flex;flex-direction:column;align-items:center"><div style="width:22px;height:22px;border-radius:50%;${st === 'done' ? 'background:#F98029' : st === 'now' ? 'background:#fff;border:2px solid #F98029;box-shadow:0 0 0 5px rgba(249,128,41,.18)' : 'background:#fff;border:2px solid rgba(0,0,0,.18)'};display:flex;align-items:center;justify-content:center">${st === 'done' ? I('check', 13, '#fff', 3.2) : st === 'now' ? '<i style="width:8px;height:8px;border-radius:50%;background:#F98029"></i>' : ''}</div>${last ? '' : `<div style="width:2px;flex:1;min-height:26px;background:${st === 'done' ? '#F98029' : 'rgba(0,0,0,.12)'}"></div>`}</div><div style="padding-bottom:${last ? 0 : 16}px"><div style="font-size:14px;font-weight:${st === 'now' ? 700 : 500};${st === 'up' ? 'color:rgba(0,0,0,.42)' : ''}">${t}</div>${s ? `<div class="muted" style="font-size:12px">${s}</div>` : ''}</div></div>`;
const track = phone(
  `${sb()}${abar('Order #SK-104238', 'Placed on 1 Dec, 7:42 PM', rbtn('help'), true)}
<div class="scroll page" style="padding:12px 12px 0">
  <div style="border-radius:18px;background:linear-gradient(135deg,#F98029,#CF490C);color:#fff;padding:16px;position:relative;overflow:hidden"><div style="position:absolute;right:-30px;top:-30px;width:140px;height:140px;border-radius:50%;background:rgba(255,255,255,.1)"></div><div style="font-size:12px;opacity:.9">Out for delivery</div><div style="font-size:22px;font-weight:700;margin-top:2px">Arriving by 8:00 AM</div><div style="font-size:12.5px;opacity:.92;margin-top:2px">Ravi is on the way with your order</div>
    <div style="background:#fff;color:#000;border-radius:14px;padding:12px 14px;margin-top:14px;display:flex;align-items:center;gap:12px"><div style="flex:1"><div class="muted" style="font-size:11.5px">Share this code with the rider</div><div style="font-size:26px;font-weight:700;letter-spacing:8px">4829</div></div><div class="rbtn" style="background:var(--tint)">${I('phone', 18, '#CF490C')}</div></div></div>
  <div class="card" style="padding:16px;margin-top:10px">${tstep('Order placed', '1 Dec, 7:42 PM', 'done')}${tstep('Payment confirmed', '1 Dec, 7:43 PM', 'done')}${tstep('Harvested &amp; packed', '2 Dec, 5:10 AM', 'done')}${tstep('Out for delivery', '2 Dec, 6:05 AM', 'now')}${tstep('Delivered', '', 'up', true)}</div>
  <div class="card" style="padding:4px 16px;margin-top:10px">${cline('tomato', 2).replace(/<div style="height:32px[\s\S]*?<\/div>/, '<span class="muted" style="font-size:12px">Qty 2</span>')}${cline('onion', 1).replace(/<div style="height:32px[\s\S]*?<\/div>/, '<span class="muted" style="font-size:12px">Qty 1</span>')}${cline('coriander', 1).replace(/<div style="height:32px[\s\S]*?<\/div>/, '<span class="muted" style="font-size:12px">Qty 1</span>')}${cline('banana', 1).replace(/<div style="height:32px[\s\S]*?<\/div>/, '<span class="muted" style="font-size:12px">Qty 1</span>')}</div>
  <div class="card" style="padding:14px 16px;margin-top:10px">${billRow('Items total', '₹140')}${billRow('Delivery fee', '₹20')}<div style="border-top:1px dashed rgba(0,0,0,.2);margin:8px 0 4px"></div>${billRow('<b>Paid online</b>', '<b>₹160</b>')}</div>
  <div style="display:flex;gap:10px;margin:12px 0 20px"><div class="btn outline" style="flex:1;font-size:14px">${I('headphones', 18)} Get help</div><div class="btn outline" style="flex:1;font-size:14px">${I('file', 18)} Invoice</div></div>
</div>${gesture()}`,
  'tall',
  'height:1150px',
);

/* ================= 05 ACCOUNT ================= */
const quick = (icon, l) =>
  `<div class="card" style="flex:1;padding:14px 8px;display:flex;flex-direction:column;align-items:center;gap:8px;font-size:12.5px;font-weight:600;text-align:center">${I(icon, 24, '#CF490C', 1.9)}${l}</div>`;
const lrow = (icon, l, right = I('chevR', 16, 'rgba(0,0,0,.45)')) =>
  `<div class="list-row">${I(icon, 20, '#000', 1.7)}<span class="grow">${l}</span>${right}</div>`;
const account = phone(
  `<div style="background:linear-gradient(180deg,#FFE3CF 0%,#FFF4EC 55%,#F7F5F3 100%);flex:0 0 auto">${sb()}<div style="padding:4px 12px"><div class="rbtn" style="background:#fff">${I('back', 20)}</div></div>
<div style="display:flex;flex-direction:column;align-items:center;padding:4px 0 18px"><div style="width:84px;height:84px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:700;color:var(--deep);box-shadow:0 4px 14px rgba(207,73,12,.15)">PR</div><div style="font-size:21px;font-weight:700;margin-top:10px">Priya Reddy</div><div class="muted" style="font-size:13px">+91 98765 43210 · <span style="color:var(--deep);font-weight:600">Edit</span></div></div></div>
<div class="scroll page" style="padding:0 12px">
  <div style="display:flex;gap:10px">${quick('receipt', 'Your orders')}${quick('pin', 'Addresses')}${quick('headphones', 'Need help?')}</div>
  <div class="card" style="margin-top:10px;padding:14px 16px;display:flex;align-items:center;gap:12px;background:var(--ink);color:#fff;border:0"><div style="width:40px;height:40px;border-radius:12px;background:rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center">${I('sprout', 20, '#F98029')}</div><div style="flex:1"><div style="font-size:14px;font-weight:600">Meet the farmers behind your food</div><div style="font-size:12px;opacity:.75">Stories from our partner farms</div></div>${I('chevR', 18, '#fff')}</div>
  <div class="card" style="margin-top:10px;overflow:hidden"><div style="font-size:15px;font-weight:700;padding:14px 16px 4px">Your information</div>${lrow('pin', 'Address book', '<small>3 saved</small>&nbsp;' + I('chevR', 16, 'rgba(0,0,0,.45)'))}${lrow('receipt', 'Order history')}${lrow('bell', 'Notifications')}</div>
  <div class="card" style="margin-top:10px;overflow:hidden"><div style="font-size:15px;font-weight:700;padding:14px 16px 4px">Other information</div>${lrow('headphones', 'Help &amp; support')}${lrow('shield', 'Privacy policy')}${lrow('file', 'Terms of service')}${lrow('trash', 'Delete account')}${lrow('logout', 'Log out', '')}</div>
  <div class="muted" style="text-align:center;font-size:11px;padding:16px 0 20px">SAMKRUSHI v1.0.0</div>
</div>${gesture()}`,
  'tall',
  'height:1180px',
);

const addrCard = (icon, t, l, def, warn) =>
  `<div class="card" style="padding:14px 16px;margin-bottom:10px"><div style="display:flex;gap:12px"><div class="ibox">${I(icon, 18, '#CF490C')}</div><div style="flex:1"><div style="display:flex;align-items:center;gap:8px"><b style="font-size:15px">${t}</b>${def ? '<span class="tagk or" style="height:20px;font-size:10px">DEFAULT</span>' : ''}</div><div class="muted" style="font-size:12.5px;line-height:18px;margin-top:3px">${l}</div><div style="font-size:12.5px;margin-top:4px">Priya Reddy · +91 98765 43210</div>${warn ? `<div style="font-size:12px;color:var(--deep);font-weight:600;margin-top:6px;display:flex;gap:5px;align-items:center">${I('alert', 14, '#CF490C', 2.2)} We don't deliver here yet</div>` : ''}</div></div><div style="display:flex;gap:18px;margin:12px 0 0 48px;font-size:13px;font-weight:600"><span style="color:var(--deep)">Edit</span>${def ? '' : '<span>Set as default</span>'}<span class="muted">Delete</span></div></div>`;
const addresses = phone(`${sb()}${abar('Address book', '3 saved addresses', '', true)}
<div class="scroll page" style="padding:12px">
  <div class="card" style="display:flex;align-items:center;gap:10px;padding:14px 16px;margin-bottom:14px;color:var(--deep);font-weight:600;font-size:14px">${I('plus', 20, '#CF490C', 2.4)} Add new address<span style="flex:1"></span>${I('chevR', 16, '#CF490C')}</div>
  ${addrCard('home', 'Home', 'Flat 204, Green Residency, Road No. 36, Madhapur, Hyderabad 500081', true)}${addrCard('briefcase', 'Work', '5th floor, Skyview Towers, HITEC City, Hyderabad 500081', false)}${addrCard('pin', 'Parents', '12-3-45, Kukatpally, Hyderabad 500072', false, true)}
</div>${gesture()}`);

const inp = (l, v, ph, focus, err) =>
  `<div style="margin-bottom:14px"><div class="flabel">${l}</div><div class="field ${focus ? 'focus' : ''}" style="${err ? 'border:1.5px solid #CF490C' : ''}">${v ? `<span class="v">${v}</span>` : `<span class="ph">${ph}</span>`}</div>${err ? `<div style="font-size:12px;color:var(--deep);margin-top:5px">${err}</div>` : ''}</div>`;
const addAddr = phone(
  `${sb()}${abar('Add address', '', '', true)}
<div class="scroll" style="padding:16px">
  <div class="flabel">Save address as</div><div style="display:flex;gap:8px;margin-bottom:18px"><span class="chip or">${I('home', 15, '#CF490C')} Home</span><span class="chip">${I('briefcase', 15)} Work</span><span class="chip">${I('pin', 15)} Other</span></div>
  ${inp('Flat / house no. &amp; building', 'Flat 204, Green Residency', '', true)}${inp('Street &amp; area', 'Road No. 36, Madhapur', '')}${inp('Landmark (optional)', '', 'e.g. Near Metro pillar 1720')}
  <div style="display:flex;gap:10px"><div style="flex:1">${inp('City', 'Hyderabad', '')}</div><div style="flex:1">${inp('PIN code', '5000', '', false, 'Enter a 6-digit PIN')}</div></div>
  ${inp('Receiver name', 'Priya Reddy', '')}${inp('Receiver phone', '+91 98765 43210', '')}
  <div style="display:flex;align-items:center;justify-content:space-between;padding:4px 0"><span style="font-size:14px;font-weight:500">Make this my default address</span><span style="width:46px;height:28px;border-radius:14px;background:var(--orange);display:flex;align-items:center;justify-content:flex-end;padding:3px"><i style="width:22px;height:22px;border-radius:50%;background:#fff"></i></span></div>
</div><div class="foot"><div class="btn">Save address</div></div>${gesture()}`,
  'tall',
  'height:1000px',
);

const support = phone(`${sb()}${abar('Help &amp; support', '', '', true)}
<div class="scroll page" style="padding:12px">
  <div style="border-radius:18px;background:var(--ink);color:#fff;padding:16px"><div style="font-size:12px;opacity:.7">Recent order</div><div style="display:flex;align-items:center;gap:12px;margin-top:8px"><div style="display:flex">${ostrip(['tomato', 'onion'])}</div><div style="flex:1"><b style="font-size:14px">#SK-104238</b><div style="font-size:12px;opacity:.75">Out for delivery · ₹160</div></div></div><div style="display:flex;gap:8px;margin-top:14px"><span class="pill-btn" style="background:var(--orange)">Report an issue</span><span class="pill-btn white">Track</span></div></div>
  <div class="card" style="margin-top:10px;overflow:hidden"><div style="font-size:15px;font-weight:700;padding:14px 16px 4px">Help topics</div>${lrow('truck', 'Delivery &amp; slots')}${lrow('package', 'Missing or damaged items')}${lrow('wallet', 'Payments &amp; refunds')}${lrow('user', 'Account &amp; addresses')}</div>
  <div style="display:flex;gap:10px;margin-top:10px">${quick('msg', 'Chat with us')}${quick('phone', 'Call us')}</div>
  <div class="muted" style="text-align:center;font-size:12px;margin-top:14px">Support hours: 6 AM – 10 PM, every day</div>
</div>${gesture()}`);

const emptyCart = phone(`${sb()}${abar('My cart', '')}
<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 32px">
  <div style="width:180px;height:180px;border-radius:50%;background:var(--tint);display:flex;align-items:center;justify-content:center;position:relative"><img src="${src('hero-basket')}" style="width:140px;height:140px;border-radius:50%;object-fit:cover"></div>
  <div style="font-size:21px;font-weight:700;margin-top:24px">Your cart is empty</div>
  <div class="muted" style="font-size:14px;margin-top:6px;line-height:21px">Fresh vegetables and fruits, harvested for you every morning.</div>
  <div class="btn" style="width:200px;margin-top:24px">Start shopping</div>
</div>${gesture()}`);

/* ================= 06 STATES ================= */
const centerState = (visual, title, body, actions) =>
  `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 32px">${visual}<div style="font-size:21px;font-weight:700;margin-top:24px;letter-spacing:-.3px">${title}</div><div class="muted" style="font-size:14px;margin-top:8px;line-height:21px">${body}</div>${actions}</div>`;
const ring = (icon, filled) =>
  `<div style="width:120px;height:120px;border-radius:50%;background:var(--tint);display:flex;align-items:center;justify-content:center"><div style="width:76px;height:76px;border-radius:50%;background:${filled ? 'var(--orange)' : '#fff'};display:flex;align-items:center;justify-content:center;box-shadow:0 6px 18px rgba(207,73,12,.18)">${icon}</div></div>`;
const offline = phone(
  `${sb()}${centerState(ring(`<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#CF490C" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/></svg>`), 'No internet connection', 'Check your Wi-Fi or mobile data and try again. Your cart is saved.', '<div class="btn" style="width:180px;margin-top:24px">Try again</div>')}${gesture()}`,
);

const oos =
  phone(`<div style="background:var(--surface);position:relative;flex:0 0 auto">${sb()}<div style="display:flex;justify-content:space-between;padding:4px 12px"><div class="rbtn" style="background:#fff">${I('back', 20)}</div><div class="rbtn" style="background:#fff">${I('share', 18)}</div></div>
  <div style="height:250px;display:flex;align-items:center;justify-content:center;position:relative"><img src="${src('mango')}" style="width:220px;height:220px;object-fit:contain;opacity:.55"><span class="tagk dk" style="position:absolute;bottom:18px;height:28px;font-size:12px;padding:0 12px">Out of stock for tomorrow</span></div></div>
<div style="padding:16px">
  <div style="font-size:21px;font-weight:700;letter-spacing:-.3px">Mango – Banganapalli</div><div class="muted" style="font-size:13px;margin-top:2px">1 kg · Seasonal fruits</div>
  <div class="card" style="margin-top:16px;padding:14px;display:flex;gap:12px;align-items:center;background:var(--tint);border-color:transparent">${I('info', 20, '#CF490C')}<div style="font-size:13px;line-height:19px">Our farmers have run out for 2 Dec. It may be back for another date.</div></div>
  <div style="font-size:14px;font-weight:600;margin:18px 0 10px">Available on</div>
  <div style="display:flex;gap:8px">${dateChip('THU', '03 Dec', true, 'In stock')}${dateChip('FRI', '04 Dec', false, 'In stock')}${dateChip('SAT', '05 Dec', false, 'Limited')}</div>
</div><div style="flex:1"></div>
<div class="foot" style="display:flex;gap:10px"><div class="btn outline" style="flex:1;font-size:14px">${I('bell', 17)} Notify me</div><div class="btn" style="flex:1;font-size:14px">Shop for 3 Dec</div></div>${gesture()}`);

const issueLine = (k, qty, note) =>
  `${cline(k, qty)}<div style="display:flex;gap:8px;align-items:center;background:var(--tint);border-radius:10px;padding:8px 10px;margin:-2px 0 10px;font-size:12px;color:var(--deep);font-weight:600">${I('alert', 15, '#CF490C', 2.2)}<span style="flex:1">${note}</span></div>`;
const cartIssues = phone(`${sb()}${abar('My cart', 'Home – Flat 204, Green Residency')}
<div style="background:var(--ink);color:#fff;display:flex;gap:10px;align-items:center;padding:12px 16px;font-size:13px">${I('refresh', 18, '#F98029', 2.2)}<span style="flex:1">3 items changed since you added them. Review to continue.</span></div>
<div class="scroll page" style="padding:12px 12px 0"><div class="card" style="padding:4px 16px">
  ${issueLine('tomato', 2, 'Price changed from ₹22 to ₹24')}${issueLine('grapes', 3, 'Only 2 left for tomorrow. Reduce quantity.')}${issueLine('mango', 1, 'Out of stock for tomorrow. Remove to continue.')}${cline('onion', 1)}
</div></div>
<div class="foot"><div class="btn dis">Review items to continue</div></div>${gesture()}`);

const spinner = `<svg width="120" height="120" viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="none" stroke="#FFE9D9" stroke-width="10"/><path d="M60 10 A50 50 0 0 1 110 60" fill="none" stroke="#F98029" stroke-width="10" stroke-linecap="round"/></svg>`;
const payPending = phone(
  `${sb()}${centerState(`<div style="position:relative;width:120px;height:120px">${spinner}<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">${I('wallet', 34, '#CF490C', 2)}</div></div>`, 'Confirming your payment', "This usually takes a few seconds. Please don't press back or pay again.", `<div class="card" style="margin-top:24px;padding:12px 16px;width:100%;display:flex;justify-content:space-between;font-size:13px"><span class="muted">Amount</span><b>₹160</b></div>`)}${gesture()}`,
);
const payFailed = phone(
  `${sb()}${centerState(ring(I('x', 36, '#fff', 3), true), "Payment didn't go through", 'Your order is held until 8:05 PM. Try again, or use another payment method.', '<div style="width:100%;margin-top:24px;display:flex;flex-direction:column;gap:10px"><div class="btn">Retry payment</div><div class="btn ghost">Back to cart</div></div>')}${gesture()}`,
);

const reason = (t, on) =>
  `<div style="display:flex;align-items:center;gap:12px;padding:13px 0;border-bottom:1px solid var(--line)"><div style="width:22px;height:22px;border-radius:50%;border:${on ? '7px solid #F98029' : '2px solid rgba(0,0,0,.25)'}"></div><span style="font-size:14px;font-weight:${on ? 600 : 500}">${t}</span></div>`;
const cancelSheet = phone(
  `${sb()}${abar('Order #SK-104238', 'Arriving tomorrow, 6–8 AM')}<div class="page" style="flex:1"></div>${dim(`<div style="padding:10px 16px 0"><div style="width:40px;height:4px;border-radius:4px;background:rgba(0,0,0,.18);margin:0 auto 14px"></div><div style="display:flex;justify-content:space-between;align-items:center"><div style="font-size:19px;font-weight:700">Cancel this order?</div>${I('x', 22)}</div><div class="muted" style="font-size:13px;margin-top:2px">Tell us why. Refund status will show on your order.</div>
<div style="margin-top:8px">${reason('Ordered by mistake', true)}${reason("Delivery slot doesn't work for me")}${reason('Want to change items')}${reason('Other reason')}</div>
<div style="display:flex;gap:10px;margin:16px 0 12px"><div class="btn outline" style="flex:1;font-size:14px">Keep order</div><div class="btn dark" style="flex:1;font-size:14px">Cancel order</div></div></div>`)}`,
);

/* ---------- Board ---------- */
const shot = (label, html) =>
  `<div class="shot" data-label="${label}"><div class="label">${label}</div>${html}</div>`;
const flows = [
  [
    '01 · Welcome & location',
    'Splash, PIN check, and sign-in with phone OTP. Guests can browse; sign-in is asked at checkout.',
    [
      ['Splash', splash],
      ['PIN check', pinCheck],
      ['We deliver here', deliverOk],
      ['Not serviceable', noService],
      ['Login', login],
      ['OTP', otp],
    ],
  ],
  [
    '02 · Shop',
    'Home, categories, category listing, search and product detail. Real product photography on soft orange tiles.',
    [
      ['Home (full scroll)', home],
      ['Categories', categories],
      ['Category listing', listing],
      ['Search', search],
      ['Product detail (full scroll)', pdp],
    ],
  ],
  [
    '03 · Cart & checkout',
    'Cart with slot, bill and address; slot and address sheets; payment through Razorpay; order confirmation.',
    [
      ['Cart (full scroll)', cart],
      ['Choose slot', slotSheet],
      ['Choose address', addrSheet],
      ['Payment', payment],
      ['Order placed', success],
      ['Empty cart', emptyCart],
    ],
  ],
  [
    '04 · Orders',
    'Order list and live order tracking with the delivery code for the rider.',
    [
      ['My orders', orders],
      ['Order tracking (full scroll)', track],
    ],
  ],
  [
    '05 · Account',
    'Profile, address book, add address and help.',
    [
      ['Account (full scroll)', account],
      ['Address book', addresses],
      ['Add address', addAddr],
      ['Help & support', support],
    ],
  ],
  [
    '06 · States',
    'Offline, out of stock, cart changes after sign-in, payment pending and failed, cancel order.',
    [
      ['No internet', offline],
      ['Out of stock', oos],
      ['Cart changed', cartIssues],
      ['Payment pending', payPending],
      ['Payment failed', payFailed],
      ['Cancel order', cancelSheet],
    ],
  ],
];
const only = new URLSearchParams(location.search).get('flow');
if (only && flows[Number(only) - 1]) document.title = flows[Number(only) - 1][0];
document.getElementById('board').innerHTML = flows
  .filter((_, i) => !only || String(i + 1) === only)
  .map(
    ([t, d, items]) =>
      `<section class="flow"><h2>${t}</h2><p>${d}</p><div class="row">${items.map(([l, h]) => shot(l, h)).join('')}</div></section>`,
  )
  .join('');
