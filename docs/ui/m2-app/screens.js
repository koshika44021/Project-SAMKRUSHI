/* SAMKRUSHI release m2 — Android app mockups, part 1 (helpers; flows A–B). Rev 3: review 2 applied.
 * Loaded after ../mockups/screens.js and reuses its helpers (I, im, src, PR, PHOTO, phone, sb, abar, rbtn,
 * cat, catGroup, tabs, searchRow, billRow, dim, payOpt, upi, tstep, quick, gesture …) so every component
 * matches the m1 designs. Part 2 (screens-2.js) adds flows C–E and renders the board.
 * Rev 2 (2026-12-12): compact density everywhere (m2.css), nutrient values on every product card and row,
 * high/low arrows, Packs | Milk switch on Home, wallet usable for packs.
 * Rev 3 (2026-12-12): double-chevron arrows (green = high in, neutral grey = low in), one daily amount for
 * every child, milk suggestions from the NIN milk amounts (Family, Home · Milk, Book milk).
 * Rev 4 (2026-12-12): age groups start at 1 year (Child 1–12).
 * Every name, price, nutrient value, date and code is sample content. "Today" is Fri 11 Dec 2026
 * (My milk, the wallet and the milk delivery: Mon 14 Dec). */
(() => {
  document.getElementById('board')?.remove();

  /* ---------- extra icons (Lucide, 24 px grid) ---------- */
  const X = {
    users:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    userPlus:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    milk: '<path d="M8 2h8"/><path d="M9 2v2.79a4 4 0 0 1-.67 2.22l-.66.98A4 4 0 0 0 7 10.21V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.79a4 4 0 0 0-.67-2.22l-.66-.98A4 4 0 0 1 15 4.79V2"/><path d="M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0"/>',
    sparkles:
      '<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/>',
    baby: '<path d="M9 12h.01M15 12h.01"/><path d="M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5"/><path d="M19 6.3a9 9 0 0 1 1.8 3.9 2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1"/>',
    smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    up: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
    down: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    chevU: '<path d="m18 15-6-6-6 6"/>',
    /* Lucide chevrons-up / chevrons-down: the high and low arrows (decision 88) */
    dup: '<path d="m17 11-5-5-5 5"/><path d="m17 18-5-5-5 5"/>',
    ddown: '<path d="m7 6 5 5 5-5"/><path d="m7 13 5 5 5-5"/>',
  };
  const J = (n, s = 20, c = 'currentColor', w = 1.9) =>
    X[n]
      ? `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${X[n]}</svg>`
      : I(n, s, c, w);
  const DEEP = '#CF490C';
  const UP = '#15803D';
  const DOWN = 'rgba(0,0,0,.62)'; /* neutral grey, the m1 --ink-2 (decision 88) */
  const MILK = '../m2-app/img/raw/milk-bottle.jpg';
  const chev = I('chevR', 15, 'rgba(0,0,0,.45)');

  /* ---------- nutrient sample data: per 100 g of the raw edible part (illustrative, not IFCT) ----------
   * [kcal, protein g, carbs g, fibre g, highlights [direction, short label, long label]] */
  const N = {
    tomato: [
      20,
      0.9,
      3.0,
      1.7,
      [
        ['up', 'Vit C', 'vitamin C'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    onion: [
      47,
      1.5,
      8.0,
      2.5,
      [
        ['up', 'Fibre', 'fibre'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    potato: [
      62,
      1.5,
      13.0,
      1.7,
      [
        ['up', 'Potassium', 'potassium'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    carrot: [
      33,
      0.95,
      5.5,
      4.4,
      [
        ['up', 'Vit A', 'vitamin A'],
        ['up', 'Fibre', 'fibre'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    cauliflower: [
      27,
      2.0,
      3.0,
      3.0,
      [
        ['up', 'Vit C', 'vitamin C'],
        ['up', 'Fibre', 'fibre'],
      ],
    ],
    cabbage: [
      25,
      1.3,
      3.5,
      2.5,
      [
        ['up', 'Vit C', 'vitamin C'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    capsicum: [
      25,
      1.2,
      3.5,
      2.1,
      [
        ['up', 'Vit C', 'vitamin C'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    okra: [
      34,
      2.0,
      4.0,
      4.0,
      [
        ['up', 'Fibre', 'fibre'],
        ['up', 'Folate', 'folate'],
      ],
    ],
    brinjal: [
      24,
      1.3,
      3.0,
      3.0,
      [
        ['up', 'Fibre', 'fibre'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    chilli: [
      40,
      2.0,
      4.5,
      4.5,
      [
        ['up', 'Vit C', 'vitamin C'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    coriander: [
      31,
      3.5,
      1.9,
      4.5,
      [
        ['up', 'Vit A', 'vitamin A'],
        ['up', 'Iron', 'iron'],
      ],
    ],
    spinach: [
      24,
      2.1,
      2.0,
      2.4,
      [
        ['up', 'Iron', 'iron'],
        ['up', 'Folate', 'folate'],
      ],
    ],
    beans: [
      31,
      1.8,
      4.3,
      4.0,
      [
        ['up', 'Fibre', 'fibre'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    apple: [
      56,
      0.3,
      12.0,
      2.4,
      [
        ['up', 'Fibre', 'fibre'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    banana: [
      110,
      1.2,
      25.0,
      1.9,
      [
        ['up', 'Potassium', 'potassium'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    mango: [
      74,
      0.6,
      16.0,
      1.6,
      [
        ['up', 'Vit A', 'vitamin A'],
        ['up', 'Vit C', 'vitamin C'],
      ],
    ],
    pomegranate: [
      72,
      1.3,
      14.5,
      4.0,
      [
        ['up', 'Fibre', 'fibre'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    grapes: [
      70,
      0.7,
      16.0,
      1.0,
      [
        ['up', 'Potassium', 'potassium'],
        ['down', 'Fat', 'fat'],
      ],
    ],
    beetroot: [
      43,
      1.6,
      6.8,
      2.8,
      [
        ['up', 'Folate', 'folate'],
        ['up', 'Fibre', 'fibre'],
      ],
    ],
    peas: [
      81,
      5.4,
      11.0,
      5.5,
      [
        ['up', 'Protein', 'protein'],
        ['up', 'Fibre', 'fibre'],
      ],
    ],
    papaya: [
      39,
      0.6,
      8.0,
      2.6,
      [
        ['up', 'Vit A', 'vitamin A'],
        ['up', 'Vit C', 'vitamin C'],
      ],
    ],
  };
  /* net grams of the default size (pieces and bunches use a staff-entered weight) */
  const GR = {
    tomato: 500,
    onion: 1000,
    potato: 1000,
    carrot: 500,
    cauliflower: 500,
    cabbage: 700,
    capsicum: 250,
    okra: 250,
    brinjal: 500,
    chilli: 100,
    coriander: 100,
    spinach: 250,
    beans: 250,
    apple: 600,
    banana: 720,
    mango: 1000,
    pomegranate: 500,
    grapes: 500,
    beetroot: 500,
    peas: 250,
    papaya: 1000,
  };
  const r1 = (v) =>
    v >= 100 ? Math.round(v).toLocaleString('en-IN') : String(Math.round(v * 10) / 10);
  const nv = (k, g = GR[k]) => {
    const [kc, p, c, f] = N[k];
    const m = g / 100;
    return {
      kcal: Math.round(kc * m).toLocaleString('en-IN'),
      p: r1(p * m),
      c: r1(c * m),
      f: r1(f * m),
    };
  };
  /* double chevron, cropped to the glyph so it fills its box; heavy stroke like the founder's sample */
  const arw = (d, s = 10) =>
    `<svg class="ico" width="${s}" height="${s}" viewBox="4 4 16 16" fill="none" stroke="${d === 'up' ? UP : DOWN}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${X[d === 'up' ? 'dup' : 'ddown']}</svg>`;
  const hls = (k, max = 3) =>
    N[k][4]
      .slice(0, max)
      .map(([d, t]) => `<span>${arw(d)}${t}</span>`)
      .join('');
  /* two lines of key values + arrows: every product card */
  const nutCard = (k, g) => {
    const v = nv(k, g);
    return `<div class="nut"><b>${v.kcal}</b> kcal · <b>${v.p} g</b> protein<br><b>${v.c} g</b> carbs · <b>${v.f} g</b> fibre</div><div class="nhl">${hls(k)}</div>`;
  };
  /* one line: every product row (packs, orders, suggestions) */
  const nutLine = (k, g) => {
    const v = nv(k, g);
    const [d, t] = N[k][4][0];
    return `<div class="nmini"><b>${v.kcal}</b> kcal · <b>${v.p} g</b> protein · ${arw(d, 9)} ${t}</div>`;
  };
  const sz = (k) => PR[k][1].split(' (')[0];

  /* ---------- shared pieces ---------- */
  const nav5 = (on) =>
    `<div class="nav">${[
      ['Home', 'home'],
      ['Categories', 'grid'],
      ['Orders', 'receipt'],
      ['Family', 'users'],
      ['Account', 'user'],
    ]
      .map(
        ([l, n]) =>
          `<div class="it ${l === on ? 'on' : ''}"><div class="bub">${J(n, 20, l === on ? DEEP : '#000', l === on ? 2.1 : 1.7)}</div>${l}</div>`,
      )
      .join('')}</div>`;
  const navEnd = (on) => nav5(on) + gesture();
  const dock = (on) =>
    `<div style="position:absolute;left:0;right:0;bottom:0;z-index:12">${navEnd(on)}</div>`;
  const PACKS = {
    '3 days': '6 items · ₹194',
    '5 days': '2 items · ₹60',
    '1 week': '1 item · ₹120',
  };
  const packsel = (on = '3 days') =>
    `<div class="packsel">${Object.keys(PACKS)
      .map(
        (p) =>
          `<div class="po ${p === on ? 'on' : ''}"><b>${p}</b><small>${PACKS[p]}</small></div>`,
      )
      .join('')}</div>`;
  const packbar = (label, items, total, thumbs, bottom = 86) =>
    `<div class="cartbar" style="bottom:${bottom}px"><div class="thumbs">${thumbs
      .map((t) => `<span><img src="${src(t)}" alt=""></span>`)
      .join(
        '',
      )}</div><div class="t"><b>${label} · ₹${total}</b><small>${items} items · 3 packs</small></div><div class="go">View packs ${I('chevR', 15, '#fff', 2.4)}</div></div>`;
  const meterS = (l, have, want, pct) =>
    `<div><div class="mt-h"><span>${l}</span><span><b>${have}</b> / ${want}</span></div><div class="bar"><i style="width:${pct}%"></i></div></div>`;
  const grab =
    '<div style="width:36px;height:4px;border-radius:4px;background:rgba(0,0,0,.18);margin:0 auto 10px"></div>';
  const shead = (t, s) =>
    `${grab}<div style="display:flex;justify-content:space-between;align-items:center"><div style="font-size:17px;font-weight:700">${t}</div>${I('x', 20)}</div>${s ? `<div class="muted" style="font-size:12px;margin-top:1px">${s}</div>` : ''}`;
  const ckb = (on) =>
    on ? `<div class="ckb on">${I('check', 13, '#fff', 3.2)}</div>` : '<div class="ckb"></div>';
  const tile = (k, s = 46) =>
    `<div style="width:${s}px;height:${s}px;border-radius:11px;background:var(--tint);display:flex;align-items:center;justify-content:center;overflow:hidden;flex:0 0 auto">${
      PHOTO.has(k)
        ? `<img src="${src(k)}" style="width:100%;height:100%;object-fit:cover">`
        : `<img src="${src(k)}" style="width:${Math.round(s * 0.78)}px;height:${Math.round(s * 0.78)}px;object-fit:contain">`
    }</div>`;
  const milkTile = (s = 56) =>
    `<div style="width:${s}px;height:${s}px;border-radius:12px;overflow:hidden;flex:0 0 auto;background:var(--tint)"><img src="${MILK}" style="width:100%;height:100%;object-fit:cover;object-position:28% 45%"></div>`;
  const stepper = (q) =>
    `<div style="height:32px;width:96px;border-radius:9px;background:var(--orange);color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 9px;font-weight:700;font-size:14px">${I('minus', 15, '#fff', 2.6)}${q}${I('plus', 15, '#fff', 2.6)}</div>`;
  const toggle = (on) =>
    `<div style="width:42px;height:24px;border-radius:12px;background:${on ? 'var(--orange)' : 'rgba(0,0,0,.18)'};position:relative;flex:0 0 auto"><i style="position:absolute;top:3px;${on ? 'right:3px' : 'left:3px'};width:18px;height:18px;border-radius:50%;background:#fff"></i></div>`;
  const row = (icon, l, right = chev) =>
    `<div class="list-row">${J(icon, 19, '#000', 1.7)}<span class="grow">${l}</span>${right}</div>`;
  const gradCard = (k, title, sub, inset) =>
    `<div style="border-radius:16px;background:linear-gradient(135deg,#F98029,#CF490C);color:#fff;padding:12px 14px;position:relative;overflow:hidden"><div style="position:absolute;right:-30px;top:-30px;width:120px;height:120px;border-radius:50%;background:rgba(255,255,255,.1)"></div><div style="font-size:11.5px;opacity:.9">${k}</div><div style="font-size:19px;font-weight:700;margin-top:1px">${title}</div>${sub ? `<div style="font-size:12px;opacity:.92;margin-top:1px">${sub}</div>` : ''}${inset || ''}</div>`;
  const label = (t, m = '14px 4px 8px') =>
    `<div style="font-size:11.5px;font-weight:600;letter-spacing:.6px;margin:${m}" class="muted">${t}</div>`;
  const dash = '<div style="border-top:1px dashed rgba(0,0,0,.2);margin:6px 0 2px"></div>';
  const homeHeaderSeg = (on) =>
    `<div class="hhead">${sb(true)}<div class="top"><div style="flex:1;min-width:0"><div class="eta-k">${I('sun', 13, '#fff', 2.2)} Delivery</div><div class="eta">Tomorrow, 6–8 AM</div><div class="addr"><b>HOME</b> – Flat 204, Green Residency, Madhapur ${I('chevD', 15, '#fff', 2.4)}</div></div><div class="avatar">${I('user', 18, '#000')}</div></div><div class="seg"><span class="${on === 'Packs' ? 'on' : ''}">${I('package', 15, on === 'Packs' ? DEEP : '#fff', 2.2)} Packs</span><span class="${on === 'Milk' ? 'on' : ''}">${J('milk', 15, on === 'Milk' ? DEEP : '#fff', 2.2)} Milk</span></div></div>`;

  /* ---------- product card and rows with nutrients ---------- */
  const pcN = (k, o = {}) => {
    const [name, , price] = PR[k];
    const ctrl = o.qty
      ? `<div class="step">${I('minus', 14, '#fff', 2.6)}<span>${o.qty}</span>${I('plus', 14, '#fff', 2.6)}</div>`
      : '<div class="add">ADD</div>';
    const badge = o.badge ? `<div class="badge">${o.badge}</div>` : '';
    return `<div class="pcn"><div class="img">${badge}<div class="ph">${im(k)}</div>${ctrl}</div><div class="meta"><div class="row1"><span class="szp">${sz(k)}${I('chevD', 11, 'rgba(0,0,0,.55)', 2.4)}</span><b class="pr">₹${price}</b></div><div class="nm">${name}</div>${nutCard(k)}</div></div>`;
  };
  const clineN = (k, qty) => {
    const [n, p, pr] = PR[k];
    return `<div class="cl">${tile(k, 46)}<div style="flex:1;min-width:0"><div class="cl-n">${n}</div><div class="cl-s">${p}</div>${nutLine(k, GR[k] * qty)}</div><div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px"><div class="stp">${I('minus', 14, '#fff', 2.6)}${qty}${I('plus', 14, '#fff', 2.6)}</div><b style="font-size:13px">₹${pr * qty}</b></div></div>`;
  };
  const qlineN = (k, qty) => {
    const [n, p, pr] = PR[k];
    return `<div class="cl">${tile(k, 40)}<div style="flex:1;min-width:0"><div class="cl-n">${n}</div><div class="cl-s">${p} × ${qty}</div>${nutLine(k, GR[k] * qty)}</div><b style="font-size:13px">₹${pr * qty}</b></div>`;
  };

  window.M2A = {
    J,
    DEEP,
    UP,
    DOWN,
    MILK,
    chev,
    N,
    GR,
    nv,
    arw,
    hls,
    nutCard,
    nutLine,
    sz,
    nav5,
    navEnd,
    dock,
    packsel,
    packbar,
    meterS,
    grab,
    shead,
    ckb,
    tile,
    milkTile,
    stepper,
    toggle,
    row,
    gradCard,
    label,
    dash,
    homeHeaderSeg,
    pcN,
    clineN,
    qlineN,
  };
  const FLOWS = (window.M2AF = []);

  /* ================= M2-A · FAMILY ================= */
  const AGES = [
    ['baby', 'Child', '1–12 years'],
    ['smile', 'Teen', '13–18 years'],
    ['user', 'Adult', 'Above 18 years'],
  ];
  const ageBtn = ([icon, t, s], on) =>
    `<div class="agebtn ${on ? 'on' : ''}"><div class="ibox">${J(icon, 18, DEEP)}</div><div><div style="font-size:13.5px;font-weight:600">${t}</div><div class="muted" style="font-size:11.5px">${s}</div></div><span class="rd"></span></div>`;
  const famHead = (sub) =>
    `${sb()}<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 14px 2px"><div style="font-size:20px;font-weight:700;letter-spacing:-.3px">Family</div>${rbtn('help')}</div><div class="muted" style="font-size:12px;line-height:17px;padding:0 14px 8px">${sub}</div>`;
  const mem = (av, name, you, age, dk) =>
    `<div class="mem"><div class="mav ${dk ? 'dk' : ''}">${av}</div><div style="flex:1"><div style="font-size:14px;font-weight:600">${name}${you ? ' <span class="tagk or" style="margin-left:4px">You</span>' : ''}</div><div class="muted" style="font-size:11.5px">${age}</div></div>${I('pencil', 16, 'rgba(0,0,0,.55)')}</div>`;
  const privacy = `<div class="card" style="padding:10px 14px;margin-top:8px;display:flex;gap:10px"><div class="ibox">${I('lock', 16, DEEP)}</div><div style="flex:1;font-size:12px;line-height:17px"><b style="font-size:13px">Only you can see this</b><div class="muted">We keep just a name (optional) and an age group for each member. Up to 10 members.</div></div></div>`;

  const famFirst = phone(
    `${famHead('Tell us who you shop for. We use age groups to suggest how much to add to each pack and how much milk to book.')}
<div class="scroll page" style="padding:10px 10px 0">
  <div class="card" style="overflow:hidden">${mem('M1', 'Member 1', true, 'Age group not chosen yet', true)}
    <div style="padding:0 14px 12px"><div style="font-size:12.5px;font-weight:600;margin-bottom:6px">Which age group are you in?</div><div style="display:flex;flex-direction:column;gap:6px">${AGES.map((a) => ageBtn(a, false)).join('')}</div></div></div>
  <div class="btn outline" style="margin-top:8px;font-size:14px">${J('userPlus', 18)} Add a family member</div>
  ${privacy}
</div>${navEnd('Family')}`,
  );

  const famList = phone(
    `${famHead('Used to suggest how much to add to your packs and how much milk to book.')}
<div class="scroll page" style="padding:10px 10px 0">
  ${gradCard(
    'Your family',
    '4 members',
    '',
    `<div style="display:flex;gap:6px;margin-top:8px">${['2 adults', '1 teen', '1 child']
      .map(
        (t) =>
          `<span style="height:24px;padding:0 10px;border-radius:999px;background:rgba(255,255,255,.18);font-size:11.5px;font-weight:600;display:inline-flex;align-items:center">${t}</span>`,
      )
      .join(
        '',
      )}</div><div style="background:#fff;color:#000;border-radius:12px;padding:8px 12px;margin-top:10px"><div class="muted" style="font-size:11px">Suggested for your family</div><div style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px;margin-top:2px"><span>3-day pack</span><b>4.4 kg vegetables · 1.2 kg fruit</b></div><div style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px;margin-top:2px"><span style="display:flex;align-items:center;gap:4px">${J('milk', 13, DEEP, 2.2)}Milk</span><b>1.6 L a day</b></div></div>`,
  )}
  <div class="card" style="overflow:hidden;margin-top:8px">${mem('PR', 'Priya', true, 'Adult · above 18 years', true)}${mem('RR', 'Ravi', false, 'Adult · above 18 years')}${mem('M3', 'Member 3', false, 'Teen · 13–18 years')}${mem('M4', 'Member 4', false, 'Child · 1–12 years')}</div>
  <div class="btn outline" style="margin-top:8px;font-size:14px">${J('userPlus', 18)} Add a family member <span class="muted" style="font-size:11.5px;font-weight:500">4 of 10</span></div>
  <div class="src" style="margin:10px 6px">${I('info', 13, 'rgba(0,0,0,.5)')}<span>Suggestions use NIN reference amounts for each age group. They're a guide, not diet advice.</span></div>
</div>${navEnd('Family')}`,
  );

  const famAdd = phone(
    `${famHead('Used to suggest how much to add to your packs and how much milk to book.')}<div class="page" style="flex:1"></div>${dim(`<div style="padding:8px 14px 0">${shead('Add a family member', 'Pick an age group. The name is optional.')}
<div style="margin-top:12px"><div class="flabel">Name (optional)</div><div class="field focus"><span class="ph">Member 5</span></div><div class="muted" style="font-size:11px;margin-top:4px">Leave it empty and we'll call them Member 5.</div></div>
<div style="font-size:12.5px;font-weight:600;margin:12px 0 6px">Age group *</div><div style="display:flex;flex-direction:column;gap:6px">${AGES.map((a, i) => ageBtn(a, i === 0)).join('')}</div>
<div class="btn" style="margin:12px 0 10px">Save member</div></div>`)}`,
  );

  const famOut = phone(
    `${famHead('Shop for the whole household.')}<div class="scroll page" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 28px;text-align:center"><div style="width:104px;height:104px;border-radius:50%;background:var(--tint-2);display:flex;align-items:center;justify-content:center">${J('users', 48, DEEP, 1.6)}</div><div style="font-size:18px;font-weight:700;margin-top:14px">Add your family</div><div class="muted" style="font-size:12.5px;line-height:18px;margin-top:4px">Sign in to save your family's age groups. We'll suggest how much to add to each pack and how much milk to book.</div><div class="btn" style="margin-top:16px">Sign in with phone</div></div>${navEnd('Family')}`,
  );

  FLOWS.push([
    'M2-A · Family',
    'Fifth tab. Each member has an optional name (default "Member N") and an age group: Child 1–12, Teen 13–18, Adult above 18 (decisions 83, 92). Every child counts the same daily amount (decisions 87, 91), and suggestions cover milk too (decision 89). The account holder is Member 1. Only the customer sees this data.',
    [
      ['Family — first visit', famFirst],
      ['Family — members', famList],
      ['Add a family member', famAdd],
      ['Family — signed out', famOut],
    ],
  ]);

  /* ================= M2-B · SHOP AND PACKS ================= */
  const famStrip = `<div class="famstrip"><div class="fs-t"><span style="display:flex;align-items:center;gap:5px;min-width:0">${I('package', 13, DEEP, 2.2)}<span>Adding to your <b>3-day pack</b> · family of 4</span></span><span class="fillbtn sm">${J('sparkles', 12, DEEP, 2.2)} Fill my pack</span></div><div class="fs-m">${meterS('Vegetables', '2.9', '4.4 kg', 66)}${meterS('Fruit', '0.7', '1.2 kg', 58)}</div></div>`;

  const home2 = phone(
    `${homeHeaderSeg('Packs')}<div class="sheet">${searchRow()}${packsel()}${famStrip}${tabs()}
<div class="banner"><div class="bn"><img src="${src('hero-veg-basket')}"><div class="shade"></div><div class="txt"><div class="over">3 · 5 · 7 DAY PACKS</div><h4>One delivery for the days you choose</h4><span class="pill-btn white">Build a pack ${I('chevR', 13, '#000', 2.4)}</span></div></div><div class="bn"><img src="${src('hero-fruits')}"><div class="shade"></div></div></div><div class="dots"><i class="on"></i><i></i><i></i></div>
<div class="sec">${sech('Shop by category', '', '<span class="link">See all</span>')}<div class="cats">${cat('Fresh vegetables', 'tomato')}${cat('Fresh fruits', 'pomegranate')}${cat('Leafy &amp; herbs', 'coriander')}${cat('Exotic veggies', 'broccoli')}</div></div>
<div class="sec">${sech('Daily essentials', '')}<div class="hlist">${pcN('tomato', { qty: 2 })}${pcN('onion', { qty: 1 })}${pcN('potato')}${pcN('coriander', { qty: 1 })}</div></div>
<div class="sec" style="padding-bottom:150px">${sech('Fruits in season', '')}<div class="hlist">${pcN('banana', { qty: 1 })}${pcN('mango')}${pcN('grapes')}${pcN('papaya')}</div></div>
</div>${packbar('3-day pack', 6, 194, ['tomato', 'onion'])}${dock('Home')}`,
    'tall',
    'height:1420px',
  );

  const categories2 = phone(
    `${sb()}<div style="display:flex;justify-content:space-between;align-items:center;padding:2px 14px 0"><div style="font-size:20px;font-weight:700;letter-spacing:-.3px">Categories</div>${rbtn('search')}</div>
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
</div>${navEnd('Categories')}`,
  );

  const search2 = phone(
    `${sb()}<div style="display:flex;align-items:center;gap:8px;padding:4px 12px 8px">${I('back', 21)}<div class="search" style="flex:1;border:2px solid var(--orange);box-shadow:0 0 0 3px rgba(249,128,41,.12)">${I('search', 17, '#000')}<span class="q" style="color:#000;font-weight:500">green</span>${I('x', 16, 'rgba(0,0,0,.5)')}</div></div>
<div style="padding:0 12px 6px;display:flex;justify-content:space-between;align-items:center"><span class="muted" style="font-size:12px">4 results for “green”</span><span class="chip" style="height:26px;font-size:11.5px;padding:0 10px">Sort ${I('chevD', 13)}</span></div>
<div class="scroll" style="padding:4px 12px 0"><div class="grid2">${pcN('capsicum')}${pcN('peas')}${pcN('chilli')}${pcN('grapes')}</div></div>
${packbar('3-day pack', 6, 194, ['tomato', 'onion'], 30)}${gesture()}`,
  );

  const listing2 = phone(
    `${sb()}${abar('Fresh vegetables', '24 items', rbtn('search'))}
<div class="strip" style="justify-content:flex-start;padding:0 14px">${I('package', 15, DEEP, 2.2)}<span style="flex:1">Adding to your 3-day pack · 6 items</span><span style="display:flex;align-items:center;gap:2px">Change ${I('chevD', 13, DEEP, 2.4)}</span></div>
<div class="scroll" style="padding:10px 12px 0"><div class="grid2">${pcN('carrot', { qty: 1 })}${pcN('tomato', { qty: 2 })}${pcN('beans', { qty: 1 })}${pcN('capsicum')}${pcN('brinjal')}${pcN('okra')}</div></div>
${packbar('3-day pack', 6, 194, ['carrot', 'tomato'], 30)}${gesture()}`,
  );

  const packHead = (on, title, meta, total) =>
    `<div style="display:flex;align-items:center;gap:10px;padding:10px 14px">${ckb(on)}<div style="flex:1"><div style="font-size:14px;font-weight:700">${title}</div><div class="muted" style="font-size:11.5px">${meta}</div></div><b style="font-size:14px">₹${total}</b></div>`;
  const pkRow = (l, v) => billRow(`${I('package', 14, 'rgba(0,0,0,.6)')}&nbsp; ${l}`, v);
  const myPacks = phone(
    `${sb()}${abar('My packs', `${I('pin', 12, 'rgba(0,0,0,.6)')} Home – Flat 204, Green Residency ${I('chevD', 12)}`, rbtn('share'))}
<div class="strip">${I('check', 15, DEEP, 2.4)} Tick the packs you want to order now</div>
<div class="scroll page" style="padding:10px 10px 0">
  <div class="card" style="overflow:hidden;border:2px solid var(--orange)">${packHead(true, '3-day pack', '6 items · for 4 members', 194)}
    <div style="margin:0 14px;padding:8px 10px;border-radius:12px;background:var(--tint)"><div class="fs-m">${meterS('Vegetables', '2.9', '4.4 kg', 66)}${meterS('Fruit', '0.7', '1.2 kg', 58)}</div><div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:8px"><span class="muted" style="font-size:10.5px">Suggested for your family for 3 days</span><span class="fillbtn sm">${J('sparkles', 12, DEEP, 2.2)} Fill my pack</span></div></div>
    <div style="padding:2px 14px 4px">${clineN('tomato', 2)}${clineN('onion', 1)}${clineN('carrot', 1)}${clineN('coriander', 1)}${clineN('banana', 1)}${clineN('beans', 1)}</div></div>
  <div class="card" style="overflow:hidden;margin-top:8px;border:2px solid var(--orange)">${packHead(true, '5-day pack', '2 items', 60)}<div style="padding:0 14px 4px">${clineN('potato', 1)}${clineN('cabbage', 1)}</div></div>
  <div class="card" style="overflow:hidden;margin-top:8px">${packHead(false, '1-week pack', '1 item · stays in your cart', 120)}<div style="padding:0 14px 4px;opacity:.55">${qlineN('apple', 1)}</div></div>
  <div class="card" style="padding:10px 14px;display:flex;gap:10px;align-items:center;margin-top:8px"><div class="ibox">${I('clock', 17, DEEP)}</div><div style="flex:1"><div class="muted" style="font-size:11px">One delivery for the ticked packs</div><div style="font-size:14px;font-weight:700">Tomorrow, 6–8 AM</div></div><span class="link">Change</span></div>
  <div class="card" style="padding:10px 14px;margin-top:8px"><div style="font-size:14px;font-weight:700;margin-bottom:2px">Bill details</div>${pkRow('3-day pack · 6 items', '₹194')}${pkRow('5-day pack · 2 items', '₹60')}${billRow(`${I('truck', 14, 'rgba(0,0,0,.6)')}&nbsp; Delivery fee`, '₹50')}${dash}${billRow('<b style="font-size:14px">To pay</b>', '<b style="font-size:14px">₹304</b>')}</div>
  <div class="card" style="padding:10px 14px;margin:8px 0 14px;display:flex;align-items:center;gap:10px"><div style="flex:1"><div style="font-size:13px;font-weight:600">Cancellation policy</div><div class="muted" style="font-size:11px">Published policy · version shown here</div></div>${chev}</div>
</div>
<div style="background:#fff;border-top:1px solid var(--line)"><div style="display:flex;align-items:center;gap:10px;padding:8px 14px 0">${I('home', 17, DEEP)}<div style="flex:1;font-size:11.5px;min-width:0"><b>Delivering to Home</b><div class="muted" style="white-space:nowrap;overflow:hidden">Flat 204, Green Residency, Madhapur</div></div><span class="link">Change</span></div><div style="padding:8px 14px"><div class="btn" style="justify-content:space-between;padding:0 14px"><span style="text-align:left;line-height:15px"><b style="font-size:15px">₹304</b><br><small style="font-size:10.5px;font-weight:500;opacity:.9">2 PACKS</small></span><span style="display:flex;align-items:center;gap:4px">Proceed to pay ${I('chevR', 17, '#fff', 2.4)}</span></div></div>${gesture()}</div>`,
    'tall',
    'height:1460px',
  );

  const sugN = (k, qtyText, grams, price, on) =>
    `<div class="cl">${ckb(on)}${tile(k, 40)}<div style="flex:1;min-width:0"><div class="cl-n">${PR[k][0]}</div><div class="cl-s">${qtyText}</div>${nutLine(k, grams)}</div><b style="font-size:13px">₹${price}</b></div>`;
  const gapTile = (l, v, s) =>
    `<div class="ntile" style="flex:1;text-align:left;padding:8px 10px"><small>${l}</small><b>${v}</b><small>${s}</small></div>`;
  const fillSheet = phone(
    `${sb()}${abar('My packs', 'Home – Flat 204, Green Residency')}<div class="page" style="flex:1"></div>${dim(`<div style="padding:8px 14px 0">${shead('Fill your 3-day pack', 'For 4 members: 2 adults, 1 teen, 1 child')}
<div style="display:flex;gap:8px;margin-top:10px">${gapTile('Vegetables', '+1.5 kg', 'to reach 4.4 kg')}${gapTile('Fruit', '+0.5 kg', 'to reach 1.2 kg')}</div>
<div style="font-size:12.5px;font-weight:600;margin-top:10px">We'll add</div>
${sugN('spinach', '2 bunches', 500, 40, true)}${sugN('cauliflower', '1 pc (400–600 g)', 500, 35, true)}${sugN('okra', '500 g · 2 × 250 g', 500, 36, true)}${sugN('pomegranate', '2 pcs', 500, 110, true)}${sugN('papaya', '1 pc (approx. 1 kg)', 1000, 48, false)}
<div class="src" style="margin-top:6px">${I('info', 13, 'rgba(0,0,0,.5)')}<span>NIN reference amounts per person per day × 3 days. Untick anything you don't want; you can change quantities after adding.</span></div>
<div class="btn" style="margin:10px 0 10px">Add 4 items · ₹221</div></div>`)}`,
  );

  const payPacks = phone(
    `${sb()}${abar('Payment', '2 packs · Tomorrow, 6–8 AM', `<div style="text-align:right"><div class="muted" style="font-size:10.5px">To pay</div><b style="font-size:15px">₹304</b></div>`, true)}
<div class="scroll page" style="padding:10px 10px 0">
  <div class="card" style="padding:2px 14px">${[
    ['3-day pack', '6 items', 194],
    ['5-day pack', '2 items', 60],
  ]
    .map(
      ([t, m, p]) =>
        `<div style="display:flex;align-items:center;gap:10px;padding:9px 0"><div class="ibox">${I('package', 16, DEEP)}</div><div style="flex:1"><div style="font-size:13.5px;font-weight:600">${t}</div><div class="muted" style="font-size:11.5px">${m} · one delivery</div></div><b>₹${p}</b></div>`,
    )
    .join('<div style="border-top:1px solid var(--line)"></div>')}</div>
  <div class="card" style="padding:10px 14px;margin-top:8px;display:flex;gap:10px;align-items:center">${ckb(false)}<div style="flex:1"><div style="font-size:13.5px;font-weight:600">Use wallet balance</div><div class="muted" style="font-size:11.5px">₹98 available · pays for packs and milk</div></div></div>
  ${label('PAY WITH')}
  <div class="card" style="overflow:hidden;border:2px solid var(--orange)">${payOpt(I('wallet', 19, DEEP), 'Pay online', 'UPI, cards, net banking', true, false)}<div style="padding:0 16px 12px 68px;display:flex;gap:6px">${upi('UPI')}${upi('CARDS')}${upi('NET BANKING')}</div></div>
  <div class="card" style="overflow:hidden;margin-top:8px">${payOpt(I('cash', 19, DEEP), 'Cash on delivery', 'Not available for this order', false, true)}</div>
  <div style="display:flex;gap:10px;align-items:center;margin:14px 6px">${I('shield', 17, DEEP, 2)}<span class="muted" style="font-size:11.5px;line-height:16px">You'll pay on a secure Razorpay page and come straight back to SAMKRUSHI.</span></div>
</div><div class="foot"><div class="btn">Pay ₹304 securely ${I('lock', 16, '#fff', 2.2)}</div></div>${gesture()}`,
  );

  const packSection = (title, meta, lines) =>
    `<div class="card" style="padding:2px 14px;margin-top:8px"><div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px"><b style="font-size:14px;display:flex;align-items:center;gap:6px">${I('package', 15, DEEP, 2.2)} ${title}</b><span class="muted" style="font-size:11.5px">${meta}</span></div>${lines}</div>`;
  const orderPacks = phone(
    `${sb()}${abar('Order #SK-104611', 'Placed on 11 Dec, 8:12 PM', rbtn('help'), true)}
<div class="scroll page" style="padding:10px 10px 0">
  ${gradCard('Confirmed', 'Arriving tomorrow, 6–8 AM', '2 packs in one delivery', `<div style="background:#fff;color:#000;border-radius:12px;padding:8px 12px;margin-top:10px;display:flex;align-items:center;gap:10px"><div class="ibox">${I('key', 16, DEEP)}</div><div style="flex:1;font-size:11.5px;line-height:16px"><b>Delivery code</b><div class="muted">Shows here when the rider is on the way. Milk delivered with this order uses the same code.</div></div></div>`)}
  ${packSection('3-day pack', '6 items · ₹194', `${qlineN('tomato', 2)}${qlineN('onion', 1)}${qlineN('carrot', 1)}${qlineN('coriander', 1)}${qlineN('banana', 1)}${qlineN('beans', 1)}`)}
  ${packSection('5-day pack', '2 items · ₹60', `${qlineN('potato', 1)}${qlineN('cabbage', 1)}`)}
  <div class="card" style="padding:10px 14px;margin-top:8px">${billRow('3-day pack', '₹194')}${billRow('5-day pack', '₹60')}${billRow('Delivery fee', '₹50')}${dash}${billRow('<b>Paid online</b>', '<b>₹304</b>')}</div>
  <div style="display:flex;gap:8px;margin:10px 0 16px"><div class="btn outline" style="flex:1;font-size:13.5px">${I('headphones', 17)} Get help</div><div class="btn outline" style="flex:1;font-size:13.5px">${I('x', 17)} Cancel order</div></div>
</div>${gesture()}`,
    'tall',
    'height:1110px',
  );

  const ocardP = (id, status, tagc, when, total, chips, foot) =>
    `<div class="card" style="padding:10px 14px;margin-bottom:8px"><div style="display:flex;justify-content:space-between;align-items:center"><div><b style="font-size:13.5px">${id}</b><div class="muted" style="font-size:11.5px">${when}</div></div><span class="tagk ${tagc}">${status}</span></div><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0">${chips
      .map(
        ([icon, t]) =>
          `<span class="chip or" style="height:26px;font-size:11.5px;padding:0 9px">${J(icon, 13, DEEP, 2.2)} ${t}</span>`,
      )
      .join(
        '',
      )}<span style="flex:1"></span><b style="font-size:13.5px">${total}</b>${I('chevR', 15)}</div>${foot ? `<div style="border-top:1px solid var(--line);padding-top:8px;display:flex;gap:16px;font-size:12.5px;font-weight:600;color:var(--deep)">${foot}</div>` : ''}</div>`;
  const orders2 = phone(
    `${sb()}<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 14px 2px"><div style="font-size:20px;font-weight:700;letter-spacing:-.3px">My orders</div>${rbtn('help')}</div>
<div style="display:flex;gap:6px;padding:6px 14px 10px"><span class="chip on">All</span><span class="chip">Packs</span><span class="chip">Milk</span><span class="chip">Cancelled</span></div>
<div class="scroll page" style="padding:10px 10px 0">
${ocardP(
  '#SK-104611',
  'Confirmed',
  'or',
  'Arriving tomorrow, 6–8 AM',
  '₹304',
  [
    ['package', '3-day pack · 6'],
    ['package', '5-day pack · 2'],
  ],
  `<span>${I('key', 13, DEEP, 2.2)} Delivery code</span><span>Track order</span>`,
)}
${ocardP('#MK-2041', 'Booked', 'or', 'Milk · 12 Dec – 11 Jan · 29 deliveries', '₹1,984', [['milk', 'Fresh cow milk · 1 L']], '<span>My milk</span><span>Get help</span>')}
${ocardP('#SK-104238', 'Delivered', 'ok', 'Delivered on 8 Dec, 7:12 AM', '₹262', [['package', '1-week pack · 9']], '<span>Get help</span>')}
${ocardP('#SK-103555', 'Cancelled', 'dk', 'Cancelled on 24 Nov · refund completed', '₹146', [['package', '5-day pack · 4']], '')}
</div>${navEnd('Orders')}`,
  );

  const notifShot = phone(
    `<div class="shade-bg" style="flex:1;display:flex;flex-direction:column">${sb(true)}<div style="text-align:center;margin-top:64px"><div style="font-size:64px;font-weight:300;letter-spacing:-2px;line-height:70px">8:30</div><div style="font-size:14px;opacity:.8">Monday, 14 December</div></div>
<div style="margin-top:44px"><div class="notif"><div style="display:flex;align-items:center;gap:8px;font-size:11.5px" class="muted"><div style="width:22px;height:22px;border-radius:7px;background:var(--orange);display:flex;align-items:center;justify-content:center">${I('sprout', 14, '#fff', 2.2)}</div>SAMKRUSHI · now</div><div style="font-size:14.5px;font-weight:700;margin-top:8px">Your 3-day pack ends today</div><div style="font-size:13px;line-height:18px;margin-top:2px" class="muted">Running low on fresh produce? Order your next pack for tomorrow morning.</div><div style="margin-top:12px;font-size:13px;font-weight:700;color:var(--deep)">Order a pack</div></div></div>
<div style="flex:1"></div><div style="display:flex;justify-content:space-between;padding:0 40px 30px">${I('phone', 26, '#fff')}${I('lock', 26, '#fff')}</div></div><div class="gesture" style="background:#1a120d"><i style="background:#fff"></i></div>`,
  );

  FLOWS.push([
    'M2-B · Shop and packs',
    'Every product card and row shows its key nutrient values (energy, protein, carbs, fibre) for its size, with a green double arrow for high and a grey one for low (decisions 84, 88). Home has the Packs | Milk switch (decision 77). Ticked packs share one order, payment, slot and delivery fee (decision 78), and the wallet can pay for packs (decision 81). Spacing is compact on every screen (decision 86).',
    [
      ['Home · Packs (full scroll)', home2],
      ['Categories', categories2],
      ['Search', search2],
      ['Category listing in a pack', listing2],
      ['My packs (full scroll)', myPacks],
      ['Fill my pack', fillSheet],
      ['Payment for packs', payPacks],
      ['Order with two packs (full scroll)', orderPacks],
      ['My orders', orders2],
      ['Pack reminder notification (8:30 AM, last day)', notifShot],
    ],
  ]);
})();
