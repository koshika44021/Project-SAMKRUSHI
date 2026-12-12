/* SAMKRUSHI release m2 — Android app mockups (family, packs, nutrient values, milk and wallet).
 * Loaded after ../mockups/screens.js and reuses its helpers (I, im, src, PR, phone, sb, abar, pc, cline, …)
 * so every component matches the m1 designs. Names, prices, nutrient numbers, dates and codes are samples.
 * "Today" in these screens is Fri 11 Dec 2026 (My milk, wallet and the milk delivery: Mon 14 Dec). */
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
  };
  const J = (n, s = 20, c = 'currentColor', w = 1.9) =>
    X[n]
      ? `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${X[n]}</svg>`
      : I(n, s, c, w);
  const DEEP = '#CF490C';
  const MILK = '../m2-app/img/raw/milk-bottle.jpg';
  const chev = I('chevR', 16, 'rgba(0,0,0,.45)');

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
          `<div class="it ${l === on ? 'on' : ''}"><div class="bub">${J(n, 21, l === on ? DEEP : '#000', l === on ? 2.1 : 1.7)}</div>${l}</div>`,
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
  const packbar = (label, items, total, thumbs, bottom = 96) =>
    `<div class="cartbar" style="bottom:${bottom}px"><div class="thumbs">${thumbs
      .map((t) => `<span><img src="${src(t)}" alt=""></span>`)
      .join(
        '',
      )}</div><div class="t"><b>${label} · ₹${total}</b><small>${items} items · 3 packs in your cart</small></div><div class="go">View packs ${I('chevR', 16, '#fff', 2.4)}</div></div>`;
  const meter = (label, have, want, pct) =>
    `<div class="mt"><div class="mt-h"><span>${label}</span><span><b>${have}</b> of ${want} suggested</span></div><div class="bar"><i style="width:${pct}%"></i></div></div>`;
  const grab =
    '<div style="width:40px;height:4px;border-radius:4px;background:rgba(0,0,0,.18);margin:0 auto 14px"></div>';
  const shead = (t, s) =>
    `${grab}<div style="display:flex;justify-content:space-between;align-items:center"><div style="font-size:19px;font-weight:700">${t}</div>${I('x', 22)}</div>${s ? `<div class="muted" style="font-size:13px;margin-top:2px">${s}</div>` : ''}`;
  const ckb = (on) =>
    on ? `<div class="ckb on">${I('check', 14, '#fff', 3.2)}</div>` : '<div class="ckb"></div>';
  const tile = (k, s = 52) =>
    `<div style="width:${s}px;height:${s}px;border-radius:12px;background:var(--tint);display:flex;align-items:center;justify-content:center;overflow:hidden;flex:0 0 auto">${
      PHOTO.has(k)
        ? `<img src="${src(k)}" style="width:100%;height:100%;object-fit:cover">`
        : `<img src="${src(k)}" style="width:${Math.round(s * 0.78)}px;height:${Math.round(s * 0.78)}px;object-fit:contain">`
    }</div>`;
  const qline = (k, qty) => {
    const [n, p, pr] = PR[k];
    return `<div style="display:flex;gap:12px;align-items:center;padding:10px 0">${tile(k)}<div style="flex:1;min-width:0"><div style="font-size:13.5px;font-weight:500;line-height:18px">${n}</div><div class="muted" style="font-size:12px">${p} × ${qty}</div></div><b style="font-size:14px">₹${pr * qty}</b></div>`;
  };
  const milkTile = (s = 64) =>
    `<div style="width:${s}px;height:${s}px;border-radius:14px;overflow:hidden;flex:0 0 auto;background:var(--tint)"><img src="${MILK}" style="width:100%;height:100%;object-fit:cover;object-position:28% 45%"></div>`;
  const stepper = (q) =>
    `<div style="height:36px;width:104px;border-radius:10px;background:var(--orange);color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 10px;font-weight:700;font-size:15px">${I('minus', 16, '#fff', 2.6)}${q}${I('plus', 16, '#fff', 2.6)}</div>`;
  const toggle = (on) =>
    `<div style="width:44px;height:26px;border-radius:13px;background:${on ? 'var(--orange)' : 'rgba(0,0,0,.18)'};position:relative;flex:0 0 auto"><i style="position:absolute;top:3px;${on ? 'right:3px' : 'left:3px'};width:20px;height:20px;border-radius:50%;background:#fff"></i></div>`;
  const row = (icon, l, right = chev) =>
    `<div class="list-row">${J(icon, 20, '#000', 1.7)}<span class="grow">${l}</span>${right}</div>`;
  const gradCard = (k, title, sub, inset) =>
    `<div style="border-radius:18px;background:linear-gradient(135deg,#F98029,#CF490C);color:#fff;padding:16px;position:relative;overflow:hidden"><div style="position:absolute;right:-30px;top:-30px;width:140px;height:140px;border-radius:50%;background:rgba(255,255,255,.1)"></div><div style="font-size:12px;opacity:.9">${k}</div><div style="font-size:22px;font-weight:700;margin-top:2px">${title}</div>${sub ? `<div style="font-size:12.5px;opacity:.92;margin-top:2px">${sub}</div>` : ''}${inset || ''}</div>`;
  const label = (t, m = '20px 4px 10px') =>
    `<div style="font-size:12px;font-weight:600;letter-spacing:.6px;margin:${m}" class="muted">${t}</div>`;

  /* ================= M2-A · FAMILY ================= */
  const AGES = [
    ['baby', 'Child', '0–12 years'],
    ['smile', 'Teen', '13–18 years'],
    ['user', 'Adult', 'Above 18 years'],
  ];
  const ageBtn = ([icon, t, s], on) =>
    `<div class="agebtn ${on ? 'on' : ''}"><div class="ibox" style="width:40px;height:40px">${J(icon, 20, DEEP)}</div><div><div style="font-size:14px;font-weight:600">${t}</div><div class="muted" style="font-size:12px">${s}</div></div><span class="rd"></span></div>`;
  const famHead = (sub) =>
    `${sb()}<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 16px 4px"><div style="font-size:22px;font-weight:700;letter-spacing:-.3px">Family</div>${rbtn('help')}</div><div class="muted" style="font-size:13px;line-height:19px;padding:0 16px 12px">${sub}</div>`;
  const mem = (av, name, you, age, dk) =>
    `<div class="mem"><div class="mav ${dk ? 'dk' : ''}">${av}</div><div style="flex:1"><div style="font-size:15px;font-weight:600">${name}${you ? ' <span class="tagk or" style="margin-left:4px">You</span>' : ''}</div><div class="muted" style="font-size:12px">${age}</div></div>${I('pencil', 18, 'rgba(0,0,0,.55)')}</div>`;
  const privacy = `<div class="card" style="padding:14px 16px;margin-top:12px;display:flex;gap:12px"><div class="ibox">${I('lock', 18, DEEP)}</div><div style="flex:1;font-size:12.5px;line-height:18px"><b style="font-size:13.5px">Only you can see this</b><div class="muted">We keep just a name (optional) and an age group for each member. Up to 10 members.</div></div></div>`;

  const famFirst = phone(
    `${famHead('Tell us who you shop for. We use age groups to suggest how much to add to each pack.')}
<div class="scroll page" style="padding:12px 12px 0">
  <div class="card" style="overflow:hidden">${mem('M1', 'Member 1', true, 'Age group not chosen yet', true)}
    <div style="padding:0 16px 16px"><div style="font-size:13px;font-weight:600;margin-bottom:8px">Which age group are you in?</div><div style="display:flex;flex-direction:column;gap:8px">${AGES.map((a) => ageBtn(a, false)).join('')}</div></div></div>
  <div class="btn outline" style="margin-top:12px;font-size:15px">${J('userPlus', 19)} Add a family member</div>
  ${privacy}
</div>${navEnd('Family')}`,
  );

  const famList = phone(
    `${famHead('Used to suggest how much to add to your packs.')}
<div class="scroll page" style="padding:12px 12px 0">
  ${gradCard(
    'Your family',
    '4 members',
    '',
    `<div style="display:flex;gap:6px;margin-top:10px">${['2 adults', '1 teen', '1 child']
      .map(
        (t) =>
          `<span style="height:26px;padding:0 10px;border-radius:999px;background:rgba(255,255,255,.18);font-size:12px;font-weight:600;display:inline-flex;align-items:center">${t}</span>`,
      )
      .join(
        '',
      )}</div><div style="background:#fff;color:#000;border-radius:14px;padding:12px 14px;margin-top:14px"><div class="muted" style="font-size:11.5px">Suggested for a 3-day pack</div><div style="font-size:15px;font-weight:700;margin-top:2px">About 4.8 kg vegetables · 1.2 kg fruit</div></div>`,
  )}
  <div class="card" style="overflow:hidden;margin-top:10px">${mem('PR', 'Priya', true, 'Adult · above 18 years', true)}${mem('RR', 'Ravi', false, 'Adult · above 18 years')}${mem('M3', 'Member 3', false, 'Teen · 13–18 years')}${mem('M4', 'Member 4', false, 'Child · 0–12 years')}</div>
  <div class="btn outline" style="margin-top:12px;font-size:15px">${J('userPlus', 19)} Add a family member <span class="muted" style="font-size:12px;font-weight:500">4 of 10</span></div>
  <div class="src" style="margin:14px 6px">${I('info', 14, 'rgba(0,0,0,.5)')}<span>Suggestions use NIN reference amounts for each age group. They're a guide, not diet advice.</span></div>
</div>${navEnd('Family')}`,
  );

  const famAdd = phone(
    `${famHead('Used to suggest how much to add to your packs.')}<div class="page" style="flex:1"></div>${dim(`<div style="padding:10px 16px 0">${shead('Add a family member', 'Pick an age group. The name is optional.')}
<div style="margin-top:16px"><div class="flabel">Name (optional)</div><div class="field focus"><span class="ph">Member 5</span></div><div class="muted" style="font-size:11.5px;margin-top:6px">Leave it empty and we'll call them Member 5.</div></div>
<div style="font-size:13px;font-weight:600;margin:16px 0 8px">Age group *</div><div style="display:flex;flex-direction:column;gap:8px">${AGES.map((a, i) => ageBtn(a, i === 0)).join('')}</div>
<div class="btn" style="margin:16px 0 12px">Save member</div></div>`)}`,
  );

  const famOut = phone(
    `${famHead('Shop for the whole household.')}<div class="scroll page" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 28px;text-align:center"><div style="width:120px;height:120px;border-radius:50%;background:var(--tint-2);display:flex;align-items:center;justify-content:center">${J('users', 56, DEEP, 1.6)}</div><div style="font-size:19px;font-weight:700;margin-top:18px">Add your family</div><div class="muted" style="font-size:13px;line-height:19px;margin-top:6px">Sign in to save your family's age groups. We'll suggest how much to add to each pack.</div><div class="btn" style="margin-top:20px">Sign in with phone</div></div>${navEnd('Family')}`,
  );

  /* ================= M2-B · PACKS ================= */
  const packNote = `<div class="packnote">${I('package', 14, DEEP, 2)} Items you add go into your&nbsp;<b style="color:#000">3-day pack</b></div>`;
  const packCard = `<div class="packcard"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><div style="font-size:13px;font-weight:700">Family of 4 · 3 days</div><span class="fillbtn" style="height:30px;font-size:12px">${J('sparkles', 14, DEEP, 2)} Fill my pack</span></div>${meter('Vegetables', '2.9 kg', '4.8 kg', 60)}${meter('Fruit', '0.7 kg', '1.2 kg', 58)}</div>`;

  const home2 = phone(
    `${homeHeader()}<div class="sheet">${searchRow()}${packsel()}${packNote}${packCard}${tabs()}
<div class="banner"><div class="bn"><img src="${src('hero-veg-basket')}"><div class="shade"></div><div class="txt"><div class="over">3 · 5 · 7 DAY PACKS</div><h4>One delivery for the days you choose</h4><span class="pill-btn white">Build a pack ${I('chevR', 14, '#000', 2.4)}</span></div></div><div class="bn"><img src="${src('hero-fruits')}"><div class="shade"></div></div></div><div class="dots"><i class="on"></i><i></i><i></i></div>
<div class="sec">${sech('Shop by category', '', '<span class="link">See all</span>')}<div class="cats">${cat('Fresh vegetables', 'tomato')}${cat('Fresh fruits', 'pomegranate')}${cat('Leafy &amp; herbs', 'coriander')}${cat('Exotic veggies', 'broccoli')}${cat('Onion &amp; potato', 'onion')}${cat('Roots &amp; tubers', 'beetroot')}${cat('Seasonal fruits', 'mango')}${cat('Cut &amp; ready', 'methi')}</div></div>
<div class="sec" style="padding-top:26px">${sech('Daily essentials', '')}<div class="hlist">${pc('tomato', { qty: 2 })}${pc('onion', { qty: 1 })}${pc('potato')}${pc('coriander', { qty: 1 })}</div></div>
<div class="sec" style="padding-top:26px;padding-bottom:170px">${sech('Fruits in season', '')}<div class="hlist">${pc('banana', { qty: 1 })}${pc('mango')}${pc('grapes')}${pc('papaya')}</div></div>
</div>${packbar('3-day pack', 6, 194, ['tomato', 'onion'])}${dock('Home')}`,
    'tall',
    'height:2010px',
  );

  const pcH = (k, hl, o = {}) =>
    pc(k, o).replace(
      /<div class="eta-s">.*?<\/div>/,
      `<div class="eta-s" style="color:${DEEP};font-weight:600">${J('sparkles', 12, DEEP, 2.2)} ${hl}</div>`,
    );
  const listing2 = phone(
    `${sb()}${abar('Fresh vegetables', '24 items', rbtn('search'))}
<div class="strip" style="justify-content:flex-start;padding:0 16px">${I('package', 16, DEEP, 2.2)}<span style="flex:1">Adding to your 3-day pack · 6 items</span><span style="display:flex;align-items:center;gap:2px">Change ${I('chevD', 14, DEEP, 2.4)}</span></div>
<div class="scroll" style="padding:14px 16px 0"><div class="grid2">${pcH('carrot', 'High in vitamin A', { qty: 1 })}${pcH('tomato', 'Source of vitamin C', { qty: 2 })}${pcH('beans', 'Source of fibre', { qty: 1 })}${pcH('capsicum', 'High in vitamin C')}${pcH('brinjal', 'Source of fibre')}${pcH('okra', 'Source of fibre')}</div></div>
${packbar('3-day pack', 6, 194, ['carrot', 'tomato'], 34)}${gesture()}`,
  );

  const ntile = (v, u, l) =>
    `<div class="ntile"><b>${v}<span style="font-size:11px;font-weight:600"> ${u}</span></b><small>${l}</small></div>`;
  const keyTiles = `${ntile('165', 'kcal', 'Energy')}${ntile('4.8', 'g', 'Protein')}${ntile('27.5', 'g', 'Carbs')}${ntile('22', 'g', 'Fibre')}`;
  const pdp2 = phone(
    `<div style="background:var(--tint);position:relative;flex:0 0 auto">${sb()}<div style="display:flex;justify-content:space-between;padding:4px 12px"><div class="rbtn" style="background:#fff">${I('back', 20)}</div><div style="display:flex;gap:8px"><div class="rbtn" style="background:#fff">${I('search', 19)}</div><div class="rbtn" style="background:#fff">${I('share', 18)}</div></div></div>
  <div style="height:250px;display:flex;align-items:center;justify-content:center"><img src="${src('carrot')}" style="width:230px;height:230px;object-fit:contain"></div><div class="dots" style="padding-bottom:14px;margin:0"><i class="on"></i><i></i><i></i></div></div>
<div style="padding:16px 16px 0">
  <div style="display:flex;gap:6px;align-items:center"><span class="tagk or">${I('sun', 12, DEEP, 2.4)}&nbsp;Tomorrow, 6–8 AM</span><span class="tagk ok">Fresh vegetables</span></div>
  <div style="font-size:21px;font-weight:700;margin-top:10px;letter-spacing:-.3px">Carrot – Ooty</div>
  <div class="muted" style="font-size:13px;margin-top:2px">Gajar</div>
  <div style="font-size:14px;font-weight:600;margin:18px 0 10px">Select size</div>
  <div style="display:flex;gap:10px">${packOpt('500 g', 30, true)}${packOpt('1 kg', 58, false)}</div>
</div>
<div style="padding:18px 16px 0"><div class="nbanner"><div class="nb-k">${J('sparkles', 14, DEEP, 2.2)} NUTRITION HIGHLIGHTS</div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px"><span class="hi">${J('sparkles', 13, DEEP, 2.2)} High in vitamin A</span><span class="hi">Source of fibre</span><span class="hi">Low in fat</span></div></div></div>
<div style="padding:18px 16px 0"><div style="display:flex;justify-content:space-between;align-items:baseline"><div style="font-size:16px;font-weight:700">Nutrition for 500 g</div><span class="muted" style="font-size:11.5px">Changes with the size</span></div>
  <div class="ntiles" style="margin-top:10px">${keyTiles}</div>
  <div class="card" style="margin-top:10px;padding:0 16px"><div class="list-row" style="padding:14px 0"><span class="grow">All nutrients</span><span class="muted" style="font-size:12px">13 values</span>${I('chevD', 18)}</div></div>
  <div class="src" style="margin-top:10px">${I('info', 14, 'rgba(0,0,0,.5)')}<span>From IFCT 2017 (ICMR–NIN), per 100 g of the raw edible part, shown for 500 g. A guide only, not medical advice. <b style="color:${DEEP}">About these values</b></span></div></div>
<div style="padding:22px 16px 0"><div style="font-size:16px;font-weight:700">About this product</div><div class="muted" style="font-size:13px;line-height:20px;margin-top:6px">Crunchy orange carrots for salads, sabzi and halwa. Store in the fridge.</div></div>
<div style="height:110px"></div>
<div style="position:absolute;left:0;right:0;bottom:0;background:#fff;border-top:1px solid var(--line)"><div style="display:flex;align-items:center;gap:14px;padding:12px 16px"><div style="flex:0 0 auto"><div style="font-size:12px" class="muted">500 g</div><div style="font-size:20px;font-weight:700">₹30</div></div><div class="btn" style="flex:1">${I('package', 19, '#fff', 2.2)} Add to 3-day pack</div></div>${gesture()}</div>`,
    'tall',
    'height:1150px',
  );

  const packHead = (on, title, meta, total) =>
    `<div style="display:flex;align-items:center;gap:12px;padding:14px 16px">${ckb(on)}<div style="flex:1"><div style="font-size:15px;font-weight:700">${title}</div><div class="muted" style="font-size:12px">${meta}</div></div><b style="font-size:15px">₹${total}</b></div>`;
  const myPacks = phone(
    `${sb()}${abar('My packs', `${I('pin', 13, 'rgba(0,0,0,.6)')} Home – Flat 204, Green Residency ${I('chevD', 13)}`, rbtn('share'))}
<div class="strip">${I('check', 16, DEEP, 2.4)} Tick the packs you want to order now</div>
<div class="scroll page" style="padding:12px 12px 0">
  <div class="card" style="overflow:hidden;border:2px solid var(--orange)">${packHead(true, '3-day pack', '6 items · for 4 members', 194)}
    <div style="margin:0 16px;padding:12px 14px;border-radius:14px;background:var(--tint)">${meter('Vegetables', '2.9 kg', '4.8 kg', 60)}${meter('Fruit', '0.7 kg', '1.2 kg', 58)}<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;gap:8px"><span class="muted" style="font-size:11.5px">Suggested for your family for 3 days</span><span class="fillbtn">${J('sparkles', 15, DEEP, 2.2)} Fill my pack</span></div></div>
    <div style="padding:4px 16px">${cline('tomato', 2)}${cline('onion', 1)}${cline('carrot', 1)}${cline('coriander', 1)}${cline('banana', 1)}${cline('beans', 1)}</div></div>
  <div class="card" style="overflow:hidden;margin-top:10px;border:2px solid var(--orange)">${packHead(true, '5-day pack', '2 items', 60)}<div style="padding:0 16px 4px">${cline('potato', 1)}${cline('cabbage', 1)}</div></div>
  <div class="card" style="overflow:hidden;margin-top:10px">${packHead(false, '1-week pack', '1 item · stays in your cart', 120)}<div style="padding:0 16px 6px;opacity:.55">${qline('apple', 1)}</div></div>
  <div class="card" style="padding:14px 16px;display:flex;gap:12px;align-items:center;margin-top:10px"><div class="ibox" style="width:44px;height:44px">${I('clock', 21, DEEP)}</div><div style="flex:1"><div class="muted" style="font-size:12px">One delivery for the ticked packs</div><div style="font-size:15px;font-weight:700">Tomorrow, 6–8 AM</div></div><span class="link">Change</span></div>
  <div class="card" style="padding:14px 16px;margin-top:10px"><div style="font-size:16px;font-weight:700;margin-bottom:6px">Bill details</div>${billRow(`${I('package', 15, 'rgba(0,0,0,.6)')}&nbsp; 3-day pack · 6 items`, '₹194')}${billRow(`${I('package', 15, 'rgba(0,0,0,.6)')}&nbsp; 5-day pack · 2 items`, '₹60')}${billRow(`${I('truck', 15, 'rgba(0,0,0,.6)')}&nbsp; Delivery fee`, '₹50')}<div style="border-top:1px dashed rgba(0,0,0,.2);margin:8px 0 4px"></div>${billRow('<b style="font-size:15px">To pay</b>', '<b style="font-size:15px">₹304</b>')}</div>
  <div class="card" style="padding:14px 16px;margin:10px 0 20px;display:flex;align-items:center;gap:12px"><div style="flex:1"><div style="font-size:14px;font-weight:600">Cancellation policy</div><div class="muted" style="font-size:12px;line-height:18px;margin-top:2px">Published policy · version shown here</div></div>${chev}</div>
</div>
<div style="background:#fff;border-top:1px solid var(--line)"><div style="display:flex;align-items:center;gap:10px;padding:10px 16px 0">${I('home', 18, DEEP)}<div style="flex:1;font-size:12px"><b>Delivering to Home</b><div class="muted" style="white-space:nowrap;overflow:hidden">Flat 204, Green Residency, Madhapur</div></div><span class="link">Change</span></div><div style="padding:10px 16px"><div class="btn" style="justify-content:space-between;padding:0 16px"><span style="text-align:left;line-height:16px"><b style="font-size:16px">₹304</b><br><small style="font-size:11px;font-weight:500;opacity:.9">2 PACKS</small></span><span style="display:flex;align-items:center;gap:4px">Proceed to pay ${I('chevR', 18, '#fff', 2.4)}</span></div></div>${gesture()}</div>`,
    'tall',
    'height:1890px',
  );

  const sug = (k, qtyText, price, on) =>
    `<div style="display:flex;gap:12px;align-items:center;padding:9px 0">${ckb(on)}${tile(k, 46)}<div style="flex:1;min-width:0"><div style="font-size:13.5px;font-weight:500">${PR[k][0]}</div><div class="muted" style="font-size:12px">${qtyText}</div></div><b style="font-size:14px">₹${price}</b></div>`;
  const gapTile = (l, v, s) =>
    `<div class="ntile" style="flex:1;text-align:left;padding:10px 12px"><small>${l}</small><b>${v}</b><small>${s}</small></div>`;
  const fillSheet = phone(
    `${sb()}${abar('My packs', 'Home – Flat 204, Green Residency')}<div class="page" style="flex:1"></div>${dim(`<div style="padding:10px 16px 0">${shead('Fill your 3-day pack', 'For 4 members: 2 adults, 1 teen, 1 child')}
<div style="display:flex;gap:8px;margin-top:14px">${gapTile('Vegetables', '+1.9 kg', 'to reach 4.8 kg')}${gapTile('Fruit', '+0.5 kg', 'to reach 1.2 kg')}</div>
<div style="font-size:13px;font-weight:600;margin:14px 0 2px">We'll add</div>
${sug('spinach', '2 bunches', 40, true)}${sug('cauliflower', '1 pc (400–600 g)', 35, true)}${sug('okra', '500 g · 2 × 250 g', 36, true)}${sug('beetroot', '500 g', 28, true)}${sug('papaya', '1 pc (approx. 1 kg)', 48, false)}
<div class="src" style="margin-top:6px">${I('info', 13, 'rgba(0,0,0,.5)')}<span>NIN reference amounts per person per day × 3 days. Untick anything you don't want; you can change quantities after adding.</span></div>
<div class="btn" style="margin:14px 0 12px">Add 4 items · ₹139</div></div>`)}`,
  );

  const payPacks = phone(
    `${sb()}${abar('Payment', '2 packs · Tomorrow, 6–8 AM', `<div style="text-align:right"><div class="muted" style="font-size:11px">To pay</div><b style="font-size:16px">₹304</b></div>`, true)}
<div class="scroll page" style="padding:12px 12px 0">
  <div class="card" style="padding:4px 16px">${[
    ['3-day pack', '6 items', 194],
    ['5-day pack', '2 items', 60],
  ]
    .map(
      ([t, m, p]) =>
        `<div style="display:flex;align-items:center;gap:12px;padding:12px 0"><div class="ibox">${I('package', 18, DEEP)}</div><div style="flex:1"><div style="font-size:14px;font-weight:600">${t}</div><div class="muted" style="font-size:12px">${m} · one delivery</div></div><b>₹${p}</b></div>`,
    )
    .join('<div style="border-top:1px solid var(--line)"></div>')}</div>
  ${label('PAY WITH')}
  <div class="card" style="overflow:hidden;border:2px solid var(--orange)">${payOpt(I('wallet', 20, DEEP), 'Pay online', 'UPI, cards, net banking', true, false)}<div style="padding:0 16px 14px 68px;display:flex;gap:6px">${upi('UPI')}${upi('CARDS')}${upi('NET BANKING')}</div></div>
  <div class="card" style="overflow:hidden;margin-top:10px">${payOpt(I('cash', 20, DEEP), 'Cash on delivery', 'Not available for this order', false, true)}</div>
  <div style="display:flex;gap:10px;align-items:center;margin:18px 6px">${I('shield', 18, DEEP, 2)}<span class="muted" style="font-size:12px;line-height:17px">You'll pay on a secure Razorpay page and come straight back to SAMKRUSHI.</span></div>
</div><div class="foot"><div class="btn">Pay ₹304 securely ${I('lock', 17, '#fff', 2.2)}</div></div>${gesture()}`,
  );

  const packSection = (title, meta, lines) =>
    `<div class="card" style="padding:4px 16px;margin-top:10px"><div style="display:flex;justify-content:space-between;align-items:center;padding-top:12px"><b style="font-size:15px;display:flex;align-items:center;gap:6px">${I('package', 16, DEEP, 2.2)} ${title}</b><span class="muted" style="font-size:12px">${meta}</span></div>${lines}</div>`;
  const orderPacks = phone(
    `${sb()}${abar('Order #SK-104611', 'Placed on 11 Dec, 8:12 PM', rbtn('help'), true)}
<div class="scroll page" style="padding:12px 12px 0">
  ${gradCard('Confirmed', 'Arriving tomorrow, 6–8 AM', '2 packs in one delivery', `<div style="background:#fff;color:#000;border-radius:14px;padding:12px 14px;margin-top:14px;display:flex;align-items:center;gap:12px"><div class="ibox">${I('key', 18, DEEP)}</div><div style="flex:1;font-size:12.5px"><b>Delivery code</b><div class="muted">Appears here when the rider is on the way</div></div></div>`)}
  ${packSection('3-day pack', '6 items · ₹194', `${qline('tomato', 2)}${qline('onion', 1)}${qline('carrot', 1)}${qline('coriander', 1)}${qline('banana', 1)}${qline('beans', 1)}`)}
  ${packSection('5-day pack', '2 items · ₹60', `${qline('potato', 1)}${qline('cabbage', 1)}`)}
  <div class="card" style="padding:14px 16px;margin-top:10px">${billRow('3-day pack', '₹194')}${billRow('5-day pack', '₹60')}${billRow('Delivery fee', '₹50')}<div style="border-top:1px dashed rgba(0,0,0,.2);margin:8px 0 4px"></div>${billRow('<b>Paid online</b>', '<b>₹304</b>')}</div>
  <div style="display:flex;gap:10px;margin:12px 0 20px"><div class="btn outline" style="flex:1;font-size:14px">${I('headphones', 18)} Get help</div><div class="btn outline" style="flex:1;font-size:14px">${I('x', 18)} Cancel order</div></div>
</div>${gesture()}`,
    'tall',
    'height:1290px',
  );

  const ocardP = (id, status, tagc, when, total, chips, foot) =>
    `<div class="card" style="padding:14px 16px;margin-bottom:10px"><div style="display:flex;justify-content:space-between;align-items:center"><div><b style="font-size:14px">${id}</b><div class="muted" style="font-size:12px">${when}</div></div><span class="tagk ${tagc}">${status}</span></div><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:12px 0">${chips
      .map(
        ([icon, t]) =>
          `<span class="chip or" style="height:28px;font-size:12px;padding:0 10px">${J(icon, 13, DEEP, 2.2)} ${t}</span>`,
      )
      .join(
        '',
      )}<span style="flex:1"></span><b style="font-size:14px">${total}</b>${I('chevR', 16)}</div>${foot ? `<div style="border-top:1px solid var(--line);padding-top:10px;display:flex;gap:16px;font-size:13px;font-weight:600;color:var(--deep)">${foot}</div>` : ''}</div>`;
  const orders2 = phone(
    `${sb()}<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 16px 4px"><div style="font-size:22px;font-weight:700;letter-spacing:-.3px">My orders</div>${rbtn('help')}</div>
<div style="display:flex;gap:8px;padding:10px 16px 12px"><span class="chip on">All</span><span class="chip">Packs</span><span class="chip">Milk</span><span class="chip">Cancelled</span></div>
<div class="scroll page" style="padding:12px 12px 0">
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
  `<span>${I('key', 14, DEEP, 2.2)} Delivery code</span><span>Track order</span>`,
)}
${ocardP('#MK-2041', 'Booked', 'or', 'Milk · 12 Dec – 11 Jan · 29 deliveries', '₹1,984', [['milk', 'Fresh cow milk · 1 L']], '<span>My milk</span><span>Get help</span>')}
${ocardP('#SK-104238', 'Delivered', 'ok', 'Delivered on 8 Dec, 7:12 AM', '₹212', [['package', '1-week pack · 9']], '<span>Get help</span>')}
</div>${navEnd('Orders')}`,
  );

  const notifShot = phone(
    `<div class="shade-bg" style="flex:1;display:flex;flex-direction:column">${sb(true)}<div style="text-align:center;margin-top:64px"><div style="font-size:64px;font-weight:300;letter-spacing:-2px;line-height:70px">8:30</div><div style="font-size:14px;opacity:.8">Monday, 14 December</div></div>
<div style="margin-top:44px"><div class="notif"><div style="display:flex;align-items:center;gap:8px;font-size:11.5px" class="muted"><div style="width:22px;height:22px;border-radius:7px;background:var(--orange);display:flex;align-items:center;justify-content:center">${I('sprout', 14, '#fff', 2.2)}</div>SAMKRUSHI · now</div><div style="font-size:14.5px;font-weight:700;margin-top:8px">Your 3-day pack ends today</div><div style="font-size:13px;line-height:18px;margin-top:2px" class="muted">Running low on fresh produce? Order your next pack for tomorrow morning.</div><div style="margin-top:12px;font-size:13px;font-weight:700;color:var(--deep)">Order a pack</div></div></div>
<div style="flex:1"></div><div style="display:flex;justify-content:space-between;padding:0 40px 30px">${I('phone', 26, '#fff')}${I('lock', 26, '#fff')}</div></div><div class="gesture" style="background:#1a120d"><i style="background:#fff"></i></div>`,
  );

  /* ================= M2-C · NUTRIENT VALUES ================= */
  const nrow = (l, v, hi) =>
    `<div class="nrow"><span class="${hi ? 'nhi' : ''}" style="display:flex;align-items:center;gap:6px">${hi ? J('sparkles', 12, DEEP, 2.2) : ''}${l}</span><span class="${hi ? 'nhi' : ''}">${v}</span></div>`;
  const nutriAll = phone(
    `${sb()}${abar('Carrot – Ooty', 'Nutrient values', rbtn('share'), true)}
<div class="scroll page" style="padding:12px 12px 0">
  <div class="card" style="padding:14px 16px"><div style="display:flex;justify-content:space-between;align-items:center"><div style="font-size:15px;font-weight:700">Show values for</div><div style="display:flex;gap:6px"><span class="chip on">500 g</span><span class="chip">1 kg</span></div></div><div class="ntiles" style="margin-top:12px">${keyTiles}</div></div>
  <div class="card" style="padding:2px 16px 6px;margin-top:10px"><div class="list-row" style="padding:12px 0;border-bottom:1px solid var(--line)"><span class="grow" style="font-weight:700">All nutrients · 500 g</span>${I('chevD', 18)}</div>
    ${nrow('Energy', '165 kcal')}${nrow('Protein', '4.8 g')}${nrow('Fat', '0.8 g')}${nrow('Carbohydrate', '27.5 g')}${nrow('Dietary fibre', '22.0 g', true)}${nrow('Calcium', '150 mg')}${nrow('Iron', '1.5 mg')}${nrow('Magnesium', '60 mg')}${nrow('Potassium', '1,180 mg')}${nrow('Vitamin C', '30 mg')}${nrow('Folate', '95 µg')}${nrow('Vitamin A (β-carotene)', '27,000 µg', true)}${nrow('Vitamin B12', 'Not present')}</div>
  <div class="src" style="margin:12px 6px 16px">${I('info', 14, 'rgba(0,0,0,.5)')}<span>IFCT 2017, ICMR–NIN. Values per 100 g of the raw edible part × 5 for 500 g.</span></div>
</div>${gesture()}`,
    'tall',
    'height:1010px',
  );

  const aboutRow = (i, t, s) =>
    `<div style="display:flex;gap:12px"><div class="ibox">${I(i, 18, DEEP)}</div><div style="flex:1"><div style="font-size:14px;font-weight:600">${t}</div><div class="muted" style="font-size:12.5px;line-height:18px">${s}</div></div></div>`;
  const nutriAbout = phone(
    `${sb()}${abar('Carrot – Ooty', 'Nutrient values', '', true)}<div class="page" style="flex:1"></div>${dim(`<div style="padding:10px 16px 0">${shead('About these values', '')}
<div style="display:flex;flex-direction:column;gap:14px;margin:16px 0 4px">${aboutRow('file', 'Where they come from', 'Indian Food Composition Tables 2017 (IFCT), ICMR–National Institute of Nutrition, Hyderabad.')}${aboutRow('package', 'How we show them', 'IFCT gives values for 100 g of the raw, edible part. We scale them to the size you pick: 500 g shows five times the 100 g values.')}${aboutRow('sprout', 'Natural variation', 'Fresh produce varies with season, region and variety, so treat the numbers as a guide.')}${aboutRow('shield', 'Not medical advice', 'For a diet plan or a health condition, ask a doctor or a dietitian.')}</div>
<div class="btn" style="margin:18px 0 12px">Got it</div></div>`)}`,
  );

  /* ================= M2-D · MILK AND WALLET ================= */
  const nextMilk = `<div class="card" style="padding:14px 16px;display:flex;gap:12px;align-items:center">${milkTile(56)}<div style="flex:1"><div class="muted" style="font-size:12px">Next delivery · Tue, 15 Dec</div><div style="font-size:15px;font-weight:700">1 × 1 L · 6–8 AM</div><div style="font-size:11.5px;color:var(--deep);font-weight:600;display:flex;align-items:center;gap:4px">${J('moon', 12, DEEP, 2.2)} Change or cancel until 11:59 PM tonight</div></div>${chev}</div>`;
  const milkProduct = `<div class="card" style="padding:14px 16px;margin-top:10px"><div style="display:flex;gap:12px;align-items:center">${milkTile(72)}<div style="flex:1"><div style="font-size:16px;font-weight:700">Fresh cow milk</div><div class="muted" style="font-size:12px">Bottles from 500 ml to 2 L</div></div></div>
   <div style="display:flex;gap:8px;margin-top:12px">${packOpt('500 ml', 34, false)}${packOpt('1 L', 64, true)}${packOpt('2 L', 124, false)}</div>
   <div class="btn" style="margin-top:12px">${J('calendar', 19, '#fff', 2.2)} Book on the calendar</div></div>`;
  const milkLinks = `<div class="card" style="overflow:hidden;margin-top:10px">${row('calendar', 'My milk', `<small>Booked till 11 Jan</small>&nbsp;${chev}`)}${row('wallet', 'SAMKRUSHI wallet', `<small>₹64</small>&nbsp;${chev}`)}</div>`;
  const milkRules = `<div class="src" style="margin:12px 6px">${I('info', 14, 'rgba(0,0,0,.5)')}<span>Book any days up to the same date next month. Pay upfront; if you cancel a day before its cutoff, the amount goes to your wallet.</span></div>`;

  const homeMilkCard = phone(
    `${homeHeader()}<div class="sheet">${searchRow()}${packsel()}${packNote}
<div class="sec" style="padding-top:14px"><div class="card" style="overflow:hidden;display:flex;align-items:stretch;border:1.5px solid rgba(249,128,41,.35)"><div style="flex:1;padding:14px 16px"><div style="font-size:10.5px;font-weight:600;letter-spacing:1px;color:var(--deep);display:flex;align-items:center;gap:5px">${J('milk', 13, DEEP, 2.2)} DAILY MILK</div><div style="font-size:17px;font-weight:700;line-height:22px;margin-top:4px">Fresh milk on the days you choose</div><div class="muted" style="font-size:12px;margin-top:4px">Book up to a month ahead</div><span class="pill-btn" style="margin-top:10px;background:var(--orange)">Book milk ${I('chevR', 14, '#fff', 2.4)}</span></div><div style="width:120px;flex:0 0 120px;position:relative"><img src="${MILK}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:28% 50%"></div></div></div>
${tabs()}
<div class="sec">${sech('Shop by category', '', '<span class="link">See all</span>')}<div class="cats">${cat('Fresh vegetables', 'tomato')}${cat('Fresh fruits', 'pomegranate')}${cat('Leafy &amp; herbs', 'coriander')}${cat('Exotic veggies', 'broccoli')}</div></div>
<div style="height:200px"></div></div>${packbar('3-day pack', 6, 194, ['tomato', 'onion'])}${dock('Home')}`,
    'tall',
    'height:1130px',
  );

  const homeHeaderSeg = (on) =>
    `<div class="hhead">${sb(true)}<div class="top"><div style="flex:1"><div class="eta-k">${I('sun', 14, '#fff', 2.2)} Delivery</div><div class="eta">Tomorrow, 6–8 AM</div><div class="addr"><b>HOME</b> – Flat 204, Green Residency, Madhapur ${I('chevD', 16, '#fff', 2.4)}</div></div><div class="avatar">${I('user', 20, '#000')}</div></div><div class="seg"><span class="${on === 'Packs' ? 'on' : ''}">${I('package', 16, on === 'Packs' ? DEEP : '#fff', 2.2)} Packs</span><span class="${on === 'Milk' ? 'on' : ''}">${J('milk', 16, on === 'Milk' ? DEEP : '#fff', 2.2)} Milk</span></div></div>`;
  const homeMilkSeg = phone(
    `${homeHeaderSeg('Milk')}<div class="sheet page" style="flex:1;padding:16px 12px 0">${nextMilk}${milkProduct}${milkLinks}${milkRules}</div>${navEnd('Home')}`,
  );

  const milkHome = phone(
    `${sb()}${abar('Milk', 'Delivered in your slot · 6–8 AM', rbtn('help'), true)}<div class="scroll page" style="padding:12px 12px 0">${nextMilk}${milkProduct}${milkLinks}${milkRules}</div>${gesture()}`,
  );

  const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const month = (title, lead, days, state) =>
    `<div class="cal-m">${title}</div><div class="cal-w">${WD.map((w) => `<span>${w}</span>`).join('')}</div><div class="cal-g" style="margin-top:6px">${'<div class="d e"></div>'.repeat(lead)}${Array.from(
      { length: days },
      (_, i) => {
        const s = state(i + 1);
        return `<div class="d ${s.c}">${i + 1}${s.q ? `<i>×${s.q}</i>` : ''}</div>`;
      },
    ).join('')}</div>`;
  const decState = (d) =>
    d < 11
      ? { c: 'off' }
      : d === 11
        ? { c: 'off today' }
        : d === 17 || d === 25
          ? { c: 'skip' }
          : { c: 'on', q: d === 19 || d === 26 ? 2 : 0 };
  const janState = (d) => (d <= 11 ? { c: 'on' } : { c: 'off' });
  const chipRow = (items) =>
    `<div style="display:flex;gap:8px;flex-wrap:wrap">${items.map(([t, on]) => `<span class="chip ${on ? 'on' : ''}">${t}</span>`).join('')}</div>`;
  const milkCal = phone(
    `${sb()}${abar('Book milk', 'Fresh cow milk · up to Mon, 11 Jan', rbtn('info'), true)}
<div class="scroll page" style="padding:12px 12px 0">
  <div class="card" style="padding:14px 16px"><div style="font-size:14px;font-weight:600;margin-bottom:10px">Bottle size</div><div style="display:flex;gap:8px">${packOpt('500 ml', 34, false)}${packOpt('1 L', 64, true)}${packOpt('2 L', 124, false)}</div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px"><div><div style="font-size:14px;font-weight:600">Bottles per day</div><div class="muted" style="font-size:12px">Change single days on the calendar</div></div>${stepper(1)}</div></div>
  <div class="card" style="padding:14px 16px;margin-top:10px"><div style="font-size:14px;font-weight:600;margin-bottom:10px">Quick fill</div>${chipRow(
    [
      ['Every day', true],
      ['Alternate days', false],
      ['Weekdays', false],
      ['Clear', false],
    ],
  )}
    ${month('December 2026', 1, 31, decState)}${month('January 2027', 4, 31, janState)}
    <div class="legend" style="margin-top:14px"><span><i style="background:var(--orange)"></i>Booked</span><span><i style="border:1.5px dashed rgba(0,0,0,.3)"></i>Skipped</span><span><i style="background:var(--ink)"></i>Extra bottles</span></div></div>
  <div class="src" style="margin:12px 6px 18px">${J('moon', 14, 'rgba(0,0,0,.5)', 2)}<span>Tap a day to change its bottles or skip it. You can change or cancel any day until 11:59 PM the night before.</span></div>
</div>
<div class="foot"><div style="display:flex;align-items:center;gap:14px"><div style="flex:0 0 auto"><div class="muted" style="font-size:12px">29 deliveries · 31 bottles</div><div style="font-size:20px;font-weight:700">₹1,984</div></div><div class="btn" style="flex:1">Continue ${I('chevR', 18, '#fff', 2.4)}</div></div></div>${gesture()}`,
    'tall',
    'height:1250px',
  );

  const milkDay = phone(
    `${sb()}${abar('Book milk', 'Fresh cow milk · up to Mon, 11 Jan', '', true)}<div class="page" style="flex:1"></div>${dim(`<div style="padding:10px 16px 0">${shead('Sat, 19 Dec', 'You can change or cancel this day until 11:59 PM on Fri, 18 Dec.')}
<div style="font-size:14px;font-weight:600;margin:16px 0 10px">Bottle size</div><div style="display:flex;gap:8px">${packOpt('500 ml', 34, false)}${packOpt('1 L', 64, true)}${packOpt('2 L', 124, false)}</div>
<div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px"><div style="font-size:14px;font-weight:600">Bottles</div>${stepper(2)}</div>
<div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;padding:12px 14px;border-radius:14px;background:var(--surface)"><div><div style="font-size:14px;font-weight:600">Skip this day</div><div class="muted" style="font-size:12px">No milk on Sat, 19 Dec</div></div>${toggle(false)}</div>
<div class="btn" style="margin:16px 0 12px">Save · 2 × 1 L · ₹128</div></div>`)}`,
  );

  const milkPay = phone(
    `${sb()}${abar('Payment', 'Milk · 12 Dec – 11 Jan', `<div style="text-align:right"><div class="muted" style="font-size:11px">To pay</div><b style="font-size:16px">₹1,886</b></div>`, true)}
<div class="scroll page" style="padding:12px 12px 0">
  <div class="card" style="padding:14px 16px;display:flex;gap:12px;align-items:center">${milkTile(56)}<div style="flex:1"><div style="font-size:14px;font-weight:600">Fresh cow milk · 1 L</div><div class="muted" style="font-size:12px">29 deliveries · 31 bottles · 6–8 AM</div></div><b>₹1,984</b></div>
  <div class="card" style="padding:14px 16px;margin-top:10px;display:flex;gap:12px;align-items:center">${ckb(true)}<div style="flex:1"><div style="font-size:14px;font-weight:600">Use wallet balance</div><div class="muted" style="font-size:12px">₹98 available</div></div><b style="color:${DEEP}">−₹98</b></div>
  <div class="card" style="padding:14px 16px;margin-top:10px">${billRow('Milk · 31 bottles', '₹1,984')}${billRow('Wallet', '−₹98')}<div style="border-top:1px dashed rgba(0,0,0,.2);margin:8px 0 4px"></div>${billRow('<b style="font-size:15px">To pay now</b>', '<b style="font-size:15px">₹1,886</b>')}</div>
  <div class="card" style="padding:12px 14px;margin-top:10px;display:flex;gap:10px;background:var(--tint);border-color:rgba(249,128,41,.3)">${I('refresh', 18, DEEP)}<div class="muted" style="font-size:12px;line-height:17px">You pay for all the days now. Cancel a day before 11:59 PM the night before and its amount goes to your SAMKRUSHI wallet.</div></div>
  ${label('PAY WITH')}
  <div class="card" style="overflow:hidden;border:2px solid var(--orange)">${payOpt(I('wallet', 20, DEEP), 'Pay online', 'UPI, cards, net banking', true, false)}</div>
</div><div class="foot"><div class="btn">Pay ₹1,886 securely ${I('lock', 17, '#fff', 2.2)}</div></div>${gesture()}`,
  );

  const srow = (dw, dd, t, s, right, grey) =>
    `<div class="srow"><div class="dbox ${grey ? 'grey' : ''}"><small>${dw}</small><b>${dd}</b></div><div style="flex:1"><div style="font-size:14px;font-weight:600">${t}</div><div class="muted" style="font-size:12px">${s}</div></div>${right}</div>`;
  const cancelLink = '<span class="link">Cancel</span>';
  const milkSchedule = phone(
    `${sb()}${abar('My milk', 'Booking #MK-2041 · 12 Dec – 11 Jan', rbtn('help'), true)}
<div class="strip">${J('moon', 16, DEEP, 2.2)} Tomorrow's milk: change or cancel until 11:59 PM tonight</div>
<div class="scroll page" style="padding:12px 12px 0">
  <div class="card" style="padding:14px 16px"><div style="display:flex;gap:12px;align-items:center">${milkTile(52)}<div style="flex:1"><div class="muted" style="font-size:12px">Tomorrow · Tue, 15 Dec</div><div style="font-size:15px;font-weight:700">1 × 1 L · 6–8 AM</div></div></div><div style="display:flex;gap:10px;margin-top:12px"><div class="btn outline" style="flex:1;height:42px;font-size:14px">Change</div><div class="btn dark" style="flex:1;height:42px;font-size:14px">Cancel day</div></div></div>
  ${label('UPCOMING', '18px 4px 8px')}
  <div class="card" style="overflow:hidden">${srow('WED', '16', 'Cancelled', '₹64 added to your wallet', `<span class="tagk dk">Refunded</span>`, true)}${srow('THU', '17', 'Skipped', 'Not booked', '', true)}${srow('FRI', '18', '1 × 1 L', '₹64', cancelLink)}${srow('SAT', '19', '2 × 1 L', '₹128', cancelLink)}${srow('SUN', '20', '1 × 1 L', '₹64', cancelLink)}<div style="padding:12px 16px;font-size:13px;font-weight:600;color:var(--deep)">Show 22 more days</div></div>
  ${label('EARLIER', '18px 4px 8px')}
  <div class="card" style="overflow:hidden">${srow('MON', '14', 'Delivered', '6:38 AM · 1 × 1 L', `<span class="tagk ok">Delivered</span>`, true)}${srow('SUN', '13', 'Delivered', '6:51 AM · 1 × 1 L', `<span class="tagk ok">Delivered</span>`, true)}</div>
  <div class="btn outline" style="margin:12px 0 20px;font-size:15px">${J('calendar', 18)} Book more days</div>
</div>${gesture()}`,
    'tall',
    'height:1160px',
  );

  const milkCancel = phone(
    `${sb()}${abar('My milk', 'Booking #MK-2041 · 12 Dec – 11 Jan', '', true)}<div class="page" style="flex:1"></div>${dim(`<div style="padding:10px 16px 0">${shead('Cancel milk for Wed, 16 Dec?', '1 × 1 L · ₹64')}
<div style="display:flex;flex-direction:column;gap:12px;margin:16px 0 4px">${aboutRow('wallet', '₹64 goes to your wallet', 'It reaches your SAMKRUSHI wallet right away.')}${aboutRow('clock', 'Other days stay booked', 'Only Wed, 16 Dec is cancelled.')}</div>
<div style="display:flex;gap:10px;margin:18px 0 12px"><div class="btn outline" style="flex:1;font-size:14px">Keep it</div><div class="btn dark" style="flex:1;font-size:14px">Cancel day</div></div></div>`)}`,
  );

  const tx = (plus, amt, t, s) =>
    `<div class="srow"><div class="ibox" style="width:40px;height:40px">${plus ? I('refresh', 18, DEEP) : J('milk', 18, DEEP)}</div><div style="flex:1"><div style="font-size:14px;font-weight:600">${t}</div><div class="muted" style="font-size:12px">${s}</div></div><b style="font-size:14px;color:${plus ? DEEP : '#000'}">${plus ? '+' : '−'}₹${amt}</b></div>`;
  const wallet = phone(
    `${sb()}${abar('SAMKRUSHI wallet', '', rbtn('help'), true)}
<div class="scroll page" style="padding:12px 12px 0">
  ${gradCard('Balance', '₹64', 'Refunds for cancelled milk days')}
  ${label('ACTIVITY', '18px 4px 8px')}
  <div class="card" style="overflow:hidden">${tx(true, 64, 'Milk cancelled · Wed, 16 Dec', 'Today, 9:12 PM')}${tx(false, 98, 'Used for booking #MK-2041', 'Fri, 11 Dec')}${tx(true, 64, 'Milk cancelled · Tue, 8 Dec', 'Mon, 7 Dec, 10:05 PM')}${tx(true, 34, 'Milk cancelled · Sun, 6 Dec', 'Sat, 5 Dec, 8:40 PM')}</div>
  <div class="card" style="padding:14px 16px;margin-top:10px"><div style="font-size:14px;font-weight:600;margin-bottom:6px">How the wallet works</div><div class="muted" style="font-size:12.5px;line-height:19px">Money from cancelled milk days lands here and is used first on your next milk booking.</div><div style="margin-top:8px"><span class="tagk or">DEV · use for packs, withdrawal and expiry not decided</span></div></div>
</div>${gesture()}`,
  );

  const milkTrack = phone(
    `${sb()}${abar('Milk · Tue, 15 Dec', 'Booking #MK-2041', rbtn('help'), true)}
<div class="scroll page" style="padding:12px 12px 0">
  ${gradCard('Out for delivery', 'Arriving by 8:00 AM', 'Ravi is on the way with your milk', `<div style="background:#fff;color:#000;border-radius:14px;padding:12px 14px;margin-top:14px;display:flex;align-items:center;gap:12px"><div style="flex:1"><div class="muted" style="font-size:11.5px">Share this code with the rider</div><div style="font-size:26px;font-weight:700;letter-spacing:8px">7316</div></div><div class="rbtn" style="background:var(--tint)">${I('phone', 18, DEEP)}</div></div>`)}
  <div class="card" style="padding:14px 16px;margin-top:10px;display:flex;gap:12px;align-items:center">${milkTile(56)}<div style="flex:1"><div style="font-size:14px;font-weight:600">Fresh cow milk · 1 L</div><div class="muted" style="font-size:12px">1 bottle · paid upfront</div></div><b>₹64</b></div>
  <div class="card" style="padding:16px;margin-top:10px">${tstep('Booked', '11 Dec, 8:20 PM', 'done')}${tstep('Packed', '15 Dec, 5:20 AM', 'done')}${tstep('Out for delivery', '15 Dec, 6:05 AM', 'now')}${tstep('Delivered', '', 'up', true)}</div>
</div>${gesture()}`,
  );

  /* ================= M2-E · ACCOUNT ================= */
  const account2 = phone(
    `<div style="background:linear-gradient(180deg,#FFE3CF 0%,#FFF4EC 55%,#F7F5F3 100%);flex:0 0 auto">${sb()}<div style="display:flex;flex-direction:column;align-items:center;padding:14px 0 18px"><div style="width:84px;height:84px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:700;color:var(--deep);box-shadow:0 4px 14px rgba(207,73,12,.15)">PR</div><div style="font-size:21px;font-weight:700;margin-top:10px">Priya Reddy</div><div class="muted" style="font-size:13px">+91 98765 43210 · <span style="color:var(--deep);font-weight:600">Edit</span></div></div></div>
<div class="scroll page" style="padding:0 12px">
  <div style="display:flex;gap:10px">${quick('receipt', 'Your orders')}${quick('wallet', 'Wallet · ₹64')}${quick('headphones', 'Need help?')}</div>
  <div class="card" style="margin-top:10px;overflow:hidden"><div style="font-size:15px;font-weight:700;padding:14px 16px 4px">Your information</div>${row('milk', 'My milk', `<small>Booked till 11 Jan</small>&nbsp;${chev}`)}${row('wallet', 'SAMKRUSHI wallet', `<small>₹64</small>&nbsp;${chev}`)}${row('users', 'Family', `<small>4 members</small>&nbsp;${chev}`)}${row('pin', 'Address book', `<small>3 saved</small>&nbsp;${chev}`)}${row('bell', 'Notifications')}</div>
  <div class="card" style="margin-top:10px;overflow:hidden"><div style="font-size:15px;font-weight:700;padding:14px 16px 4px">Other information</div>${row('headphones', 'Help &amp; support')}${row('msg', 'Support chats')}${row('shield', 'Privacy policy')}${row('file', 'Terms of service')}${row('trash', 'Delete account')}${row('logout', 'Log out', '')}</div>
  <div style="height:110px"></div>
</div>${dock('Account')}`,
    'tall',
    'height:1200px',
  );

  /* ---------- Board ---------- */
  const FLOWS = [
    [
      'M2-A · Family',
      'New fifth tab. Each member has an optional name (default "Member N") and an age group; the account holder is Member 1 and picks their own group. Only the customer sees this data.',
      [
        ['Family — first visit', famFirst],
        ['Family — members', famList],
        ['Add a family member', famAdd],
        ['Family — signed out', famOut],
      ],
    ],
    [
      'M2-B · Packs',
      'Produce is sold in 3-day, 5-day and 1-week packs. Each pack keeps its own items; at checkout the customer ticks the packs to order now, and they arrive in one delivery. Suggestions combine the family with NIN reference amounts (numbers here are samples).',
      [
        ['Home with pack selector (full scroll)', home2],
        ['Category listing in a pack', listing2],
        ['Product detail with nutrient values (full scroll)', pdp2],
        ['My packs (full scroll)', myPacks],
        ['Fill my pack', fillSheet],
        ['Payment for packs', payPacks],
        ['Order with two packs (full scroll)', orderPacks],
        ['My orders', orders2],
        ['Pack reminder notification', notifShot],
      ],
    ],
    [
      'M2-C · Nutrient values',
      'Values from IFCT 2017 are stored per 100 g of the raw edible part and shown for the selected size. The numbers here are samples, and the highlight wording will follow the rule chosen in phase M2-4.',
      [
        ['All nutrients (full scroll)', nutriAll],
        ['About these values', nutriAbout],
      ],
    ],
    [
      'M2-D · Milk and wallet',
      'Two options for where milk lives on Home: pick one. Customers book days on a calendar up to the same date next month, can change or cancel any day until midnight before it, and pay upfront; cancelled days go to the wallet. Prices are samples.',
      [
        ['Option 1 — Milk card on Home (full scroll)', homeMilkCard],
        ['Option 2 — Packs | Milk switch', homeMilkSeg],
        ['Milk (from option 1)', milkHome],
        ['Book milk (full scroll)', milkCal],
        ['Change one day', milkDay],
        ['Milk payment', milkPay],
        ['My milk (full scroll)', milkSchedule],
        ['Cancel a day', milkCancel],
        ['Wallet', wallet],
        ['Milk delivery with code', milkTrack],
      ],
    ],
    [
      'M2-E · Account',
      'Account gains My milk, the wallet and a Family shortcut. The bottom bar has five tabs.',
      [['Account (full scroll)', account2]],
    ],
  ];
  const only = new URLSearchParams(location.search).get('flow');
  if (only && FLOWS[Number(only) - 1]) document.title = FLOWS[Number(only) - 1][0];
  document.getElementById('m2board').innerHTML = FLOWS.filter(
    (_, i) => !only || String(i + 1) === only,
  )
    .map(
      ([t, d, items]) =>
        `<section class="flow"><h2>${t}</h2><p>${d}</p><div class="row">${items.map(([l, h]) => shot(l, h)).join('')}</div></section>`,
    )
    .join('');
})();
