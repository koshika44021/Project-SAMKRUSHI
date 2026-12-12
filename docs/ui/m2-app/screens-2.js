/* SAMKRUSHI release m2 — Android app mockups, part 2 (flows C–E) and the board. Rev 3: review 2 applied.
 * Uses the m1 helpers and the m2 helpers from part 1 (window.M2A). Sample content only. */
(() => {
  const {
    J,
    DEEP,
    MILK,
    chev,
    N,
    nv,
    arw,
    navEnd,
    shead,
    ckb,
    milkTile,
    stepper,
    toggle,
    row,
    gradCard,
    label,
    dash,
    meterS,
  } = window.M2A;
  const { homeHeaderSeg, pcN } = window.M2A;
  const FLOWS = window.M2AF;
  const REV = 'rev 3';

  /* ================= M2-C · NUTRIENT VALUES (product detail) ================= */
  const v5 = nv('carrot', 500);
  const ntag = (b, u) => `<span class="ntag"><b>${b}</b>${u}</span>`;
  const hlrow = (k, extra = '') =>
    `<div class="hlrow">${N[k][4].map(([d, , l]) => `<span>${arw(d, 12)}${d === 'up' ? 'High' : 'Low'} in ${l}</span>`).join('')}${extra}</div>`;
  const SIZES = [
    ['250 g', 16, 250],
    ['500 g', 30, 500],
    ['1 kg', 58, 1000],
    ['2 kg', 112, 2000],
    ['3 kg', 165, 3000],
    ['5 kg', 270, 5000],
  ];
  const ddm = `<div class="ddm">${SIZES.map(
    ([s, p, g]) =>
      `<div class="ddo ${s === '500 g' ? 'on' : ''}"><span style="width:46px">${s}</span><b style="flex:1">₹${p}</b><small>${nv('carrot', g).kcal} kcal</small>${s === '500 g' ? I('check', 15, DEEP, 2.6) : '<span style="width:15px"></span>'}</div>`,
  ).join('')}<div class="ddf">Sizes go up to 5 kg</div></div>`;
  const sizeRow = (open) =>
    `<div class="szrow"><span class="muted" style="font-size:12px">Size</span><span class="szdd">500 g · ₹30 ${J(open ? 'chevU' : 'chevD', 15, '#000', 2.2)}</span><span style="flex:1"></span><span class="muted" style="font-size:11.5px">₹60 per kg</span>${open ? ddm : ''}</div>`;
  const NC = [
    ['Energy', '165 kcal'],
    ['Protein', '4.8 g'],
    ['Fat', '0.8 g', 'down'],
    ['Carbs', '27.5 g'],
    ['Fibre', '22 g', 'up'],
    ['Calcium', '150 mg'],
    ['Iron', '1.5 mg'],
    ['Magnesium', '60 mg'],
    ['Potassium', '1,180 mg'],
    ['Vitamin C', '30 mg'],
    ['Folate', '95 µg'],
    ['β-carotene (vit A)', '27,000 µg', 'up'],
    ['Vitamin B12', '0 µg'],
  ];
  const allHead = (open) =>
    `<div class="ah"><span style="flex:1">All nutrients · 500 g</span><span class="muted" style="font-size:11.5px;font-weight:500">13 values</span>${J(open ? 'chevU' : 'chevD', 16, '#000', 2)}</div>`;
  const allNut = (open) =>
    `<div class="allnut">${allHead(open)}${
      open
        ? `<div class="ngrid">${NC.map(([l, v, d]) => `<div class="nc"><small>${d ? arw(d, 9) : ''}${l}</small><b>${v}</b></div>`).join('')}<div class="nc" style="grid-column:span 2;border-right:0"><small>Per 100 g × 5</small><b style="font-weight:500;font-size:10.5px;color:var(--ink-2)">IFCT 2017 · raw edible part</b></div></div>`
        : ''
    }</div>`;
  const pdpImg = `<div style="background:var(--tint);position:relative;flex:0 0 auto">${sb()}<div style="position:absolute;top:32px;left:12px;right:12px;display:flex;justify-content:space-between;z-index:2"><div class="rbtn" style="background:#fff">${I('back', 18)}</div><div style="display:flex;gap:8px"><div class="rbtn" style="background:#fff">${I('search', 17)}</div><div class="rbtn" style="background:#fff">${I('share', 16)}</div></div></div><div style="height:186px;display:flex;align-items:center;justify-content:center"><img src="${src('carrot')}" style="width:170px;height:170px;object-fit:contain"></div><div class="dots" style="padding-bottom:8px;margin:0"><i class="on"></i><i></i><i></i></div></div>`;
  const pdpInfo = (open) => `<div style="padding:10px 14px 0">
<div style="display:flex;gap:6px;align-items:center"><span class="tagk or">${I('sun', 11, DEEP, 2.4)}&nbsp;Tomorrow, 6–8 AM</span><span class="tagk ok">Fresh vegetables</span></div>
<div style="display:flex;align-items:baseline;gap:8px;margin-top:6px"><span style="font-size:19px;font-weight:700;letter-spacing:-.3px">Carrot – Ooty</span><span class="muted" style="font-size:12px">Gajar</span></div>
<div class="ntags">${ntag(v5.kcal, 'kcal')}${ntag(`${v5.p} g`, 'protein')}${ntag(`${v5.c} g`, 'carbs')}${ntag(`${v5.f} g`, 'fibre')}</div>
${hlrow('carrot')}
${sizeRow(open === 'size')}
${allNut(open === 'all')}
<div class="src" style="margin-top:8px">${I('info', 13, 'rgba(0,0,0,.5)')}<span>IFCT 2017 (ICMR–NIN), per 100 g of the raw edible part, shown for 500 g. A guide only, not medical advice. <b style="color:${DEEP}">About these values</b></span></div>
</div>`;
  const pdpAbout = `<div style="padding:12px 14px 0"><div style="font-size:14px;font-weight:700">About this product</div><div class="muted" style="font-size:12px;line-height:18px;margin-top:2px">Crunchy orange carrots for salads, sabzi and halwa. Store in the fridge.</div></div>`;
  const pdpBar = `<div style="position:absolute;left:0;right:0;bottom:0;background:#fff;border-top:1px solid var(--line);z-index:12"><div style="display:flex;align-items:center;gap:12px;padding:8px 14px"><div style="flex:0 0 auto"><div style="font-size:11px" class="muted">500 g</div><div style="font-size:18px;font-weight:700">₹30</div></div><div class="btn" style="flex:1">${I('package', 18, '#fff', 2.2)} Add to 3-day pack</div></div>${gesture()}</div>`;

  const pdp = phone(
    `${pdpImg}${pdpInfo('')}${pdpAbout}<div class="sec">${sech('You may also like', '')}<div class="hlist">${pcN('beetroot')}${pcN('beans')}${pcN('capsicum')}</div></div><div style="height:96px"></div>${pdpBar}`,
    'tall',
    'height:930px',
  );
  const pdpAll = phone(
    `${pdpImg}${pdpInfo('all')}${pdpAbout}<div style="height:96px"></div>${pdpBar}`,
    'tall',
    'height:960px',
  );
  const pdpSize = phone(`${pdpImg}${pdpInfo('size')}${pdpAbout}${pdpBar}`);
  const aboutRow = (icon, t, s) =>
    `<div style="display:flex;gap:10px"><div class="ibox">${icon}</div><div style="flex:1"><div style="font-size:13px;font-weight:600">${t}</div><div class="muted" style="font-size:12px;line-height:17px">${s}</div></div></div>`;
  const nutriAbout = phone(
    `${pdpImg}${pdpInfo('')}${dim(`<div style="padding:8px 14px 0">${shead('About these values', '')}
<div style="display:flex;flex-direction:column;gap:10px;margin:12px 0 4px">${aboutRow(I('file', 16, DEEP), 'Where they come from', 'Indian Food Composition Tables 2017 (IFCT), ICMR–National Institute of Nutrition, Hyderabad.')}${aboutRow(I('package', 16, DEEP), 'How we show them', 'IFCT gives values for 100 g of the raw, edible part. We scale them to the size you pick: 500 g shows five times the 100 g values.')}${aboutRow(`<span style="display:flex;gap:1px">${arw('up', 12)}${arw('down', 12)}</span>`, 'The arrows', 'A green arrow pointing up marks a nutrient the food is high in. A grey arrow pointing down marks one it is low in.')}${aboutRow(I('sprout', 16, DEEP), 'Natural variation', 'Fresh produce varies with season, region and variety, so treat the numbers as a guide.')}${aboutRow(I('shield', 16, DEEP), 'Not medical advice', 'For a diet plan or a health condition, ask a doctor or a dietitian.')}</div>
<div class="btn" style="margin:12px 0 10px">Got it</div></div>`)}`,
  );

  FLOWS.push([
    'M2-C · Nutrient values',
    'The key values sit right under the product name as small tags for the selected size. Highlights carry a green double arrow up (high in) or a grey double arrow down (low in). A small size dropdown replaces the size boxes and goes up to 5 kg; "All nutrients" opens a compact grid (decisions 84, 85 and 88). Numbers are samples; the highlight rule is chosen in phase M2-4.',
    [
      ['Product detail (full scroll)', pdp],
      ['Product detail — all nutrients open', pdpAll],
      ['Product detail — size dropdown open', pdpSize],
      ['About these values', nutriAbout],
    ],
  ]);

  /* ================= M2-D · MILK AND WALLET ================= */
  const milkSizes = (on) =>
    `<div style="display:flex;gap:6px">${[
      ['500 ml', 34],
      ['1 L', 64],
      ['2 L', 124],
    ]
      .map(
        ([s, p]) =>
          `<div class="msz ${s === on ? 'on' : ''}"><b>${s}</b><small>₹${p}</small></div>`,
      )
      .join('')}</div>`;
  const milkNut = `<div class="ntags">${ntag('742', 'kcal')}${ntag('33 g', 'protein')}${ntag('42 g', 'fat')}${ntag('1,236 mg', 'calcium')}</div><div class="hlrow"><span>${arw('up', 12)}High in calcium</span><span>${arw('up', 12)}High in protein</span><span class="muted" style="font-weight:500">per 1 L</span></div>`;
  const nextMilk = `<div class="card" style="padding:10px 14px;display:flex;gap:10px;align-items:center">${milkTile(48)}<div style="flex:1;min-width:0"><div class="muted" style="font-size:11px">Next delivery · Tue, 15 Dec</div><div style="font-size:14px;font-weight:700">1 × 1 L · 6–8 AM</div><div style="font-size:11px;color:var(--deep);font-weight:600;display:flex;align-items:center;gap:4px">${J('moon', 11, DEEP, 2.2)} Change or cancel until 11:59 PM tonight</div></div>${chev}</div>`;
  const milkProduct = `<div class="card" style="padding:10px 14px;margin-top:8px"><div style="display:flex;gap:10px;align-items:center">${milkTile(52)}<div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:700">Fresh cow milk</div><div class="muted" style="font-size:11.5px">Bottles from 500 ml to 2 L</div></div></div>${milkNut}
<div style="margin-top:8px">${milkSizes('1 L')}</div>
<div class="btn" style="margin-top:10px">${J('calendar', 18, '#fff', 2.2)} Book on the calendar</div></div>`;
  const milkLinks = `<div class="card" style="overflow:hidden;margin-top:8px">${row('calendar', 'My milk', `<small>Booked till 11 Jan</small>&nbsp;${chev}`)}${row('wallet', 'SAMKRUSHI wallet', `<small>₹64</small>&nbsp;${chev}`)}</div>`;
  const milkRules = `<div class="src" style="margin:10px 6px">${I('info', 13, 'rgba(0,0,0,.5)')}<span>Book any days up to the same date next month. Pay upfront; if you cancel a day before its cutoff, the amount goes to your wallet.</span></div>`;

  /* milk suggestion (decision 89): NIN milk per member per day; sample family 2 adults × 300 ml + teen and child × 500 ml */
  const milkFam = `<div class="famstrip" style="margin:8px 0 0"><div class="fs-t"><span style="display:flex;align-items:center;gap:5px;min-width:0">${J('users', 13, DEEP, 2.2)}<span>Suggested for your family of 4: <b>1.6 L a day</b></span></span><span class="link" style="font-size:11.5px">Family</span></div><div class="fs-m" style="grid-template-columns:1fr">${meterS('Booked for tomorrow', '1 L', '1.6 L', 63)}</div></div>`;
  const homeMilk = phone(
    `${homeHeaderSeg('Milk')}<div class="sheet page" style="flex:1;padding:10px 10px 0">${nextMilk}${milkFam}${milkProduct}${milkLinks}${milkRules}</div>${navEnd('Home')}`,
  );

  const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const month = (title, lead, days, state) =>
    `<div class="cal-m">${title}</div><div class="cal-w">${WD.map((w) => `<span>${w}</span>`).join('')}</div><div class="cal-g" style="margin-top:4px">${'<div class="d e"></div>'.repeat(lead)}${Array.from(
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
    `<div style="display:flex;gap:6px;flex-wrap:wrap">${items.map(([t, on]) => `<span class="chip ${on ? 'on' : ''}" style="height:28px;font-size:12px;padding:0 11px">${t}</span>`).join('')}</div>`;
  const milkSuggest = `<div class="card" style="padding:10px 14px;margin-bottom:8px;background:var(--tint);border-color:rgba(249,128,41,.3)"><div style="display:flex;gap:10px;align-items:center"><div class="ibox" style="background:#fff">${J('users', 16, DEEP)}</div><div style="flex:1;min-width:0"><div style="font-size:13.5px;font-weight:600">Suggested for your family: 1.6 L a day</div><div class="muted" style="font-size:11px;line-height:14px">2 adults × 300 ml · teen and child × 500 ml</div></div></div>
    <div class="fs-m" style="grid-template-columns:1fr;margin-top:8px">${meterS('Your booking a day', '1 L', '1.6 L', 63)}</div>
    <div style="display:flex;align-items:center;gap:6px;margin-top:8px"><span class="muted" style="font-size:11px;flex:0 0 auto">Closest:</span>${chipRow(
      [
        ['3 × 500 ml · 1.5 L', false],
        ['1 × 2 L · 2 L', false],
      ],
    )}</div>
    <div class="muted" style="font-size:10.5px;line-height:14px;margin-top:6px">NIN reference amounts for each family member. A guide, not diet advice.</div></div>`;
  const milkCal = phone(
    `${sb()}${abar('Book milk', 'Fresh cow milk · up to Mon, 11 Jan', rbtn('info'), true)}
<div class="scroll page" style="padding:10px 10px 0">
  ${milkSuggest}
  <div class="card" style="padding:10px 14px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><div style="font-size:13.5px;font-weight:600">Bottle size</div><span class="nmini">1 L: <b>742</b> kcal · <b>33 g</b> protein · ${arw('up', 9)} Calcium</span></div>${milkSizes('1 L')}
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px"><div><div style="font-size:13.5px;font-weight:600">Bottles per day</div><div class="muted" style="font-size:11px">Change single days on the calendar</div></div>${stepper(1)}</div></div>
  <div class="card" style="padding:10px 14px;margin-top:8px"><div style="font-size:13.5px;font-weight:600;margin-bottom:8px">Quick fill</div>${chipRow(
    [
      ['Every day', true],
      ['Alternate days', false],
      ['Weekdays', false],
      ['Clear', false],
    ],
  )}
    ${month('December 2026', 1, 31, decState)}${month('January 2027', 4, 31, janState)}
    <div class="legend" style="margin-top:10px"><span><i style="background:var(--orange)"></i>Booked</span><span><i style="border:1.5px dashed rgba(0,0,0,.3)"></i>Skipped</span><span><i style="background:var(--ink)"></i>Extra bottles</span></div></div>
  <div class="src" style="margin:10px 6px 14px">${J('moon', 13, 'rgba(0,0,0,.5)', 2)}<span>Tap a day to change its bottles or skip it. You can change or cancel any day until 11:59 PM the night before.</span></div>
</div>
<div class="foot"><div style="display:flex;align-items:center;gap:12px"><div style="flex:0 0 auto"><div class="muted" style="font-size:11px">29 deliveries · 31 bottles</div><div style="font-size:18px;font-weight:700">₹1,984</div></div><div class="btn" style="flex:1">Continue ${I('chevR', 17, '#fff', 2.4)}</div></div></div>${gesture()}`,
    'tall',
    'height:1150px',
  );

  const milkDay = phone(
    `${sb()}${abar('Book milk', 'Fresh cow milk · up to Mon, 11 Jan', '', true)}<div class="page" style="flex:1"></div>${dim(`<div style="padding:8px 14px 0">${shead('Sat, 19 Dec', 'You can change or cancel this day until 11:59 PM on Fri, 18 Dec.')}
<div style="font-size:13.5px;font-weight:600;margin:12px 0 8px">Bottle size</div>${milkSizes('1 L')}
<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px"><div style="font-size:13.5px;font-weight:600">Bottles</div>${stepper(2)}</div>
<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;padding:10px 12px;border-radius:12px;background:var(--surface)"><div><div style="font-size:13.5px;font-weight:600">Skip this day</div><div class="muted" style="font-size:11.5px">No milk on Sat, 19 Dec</div></div>${toggle(false)}</div>
<div class="btn" style="margin:12px 0 10px">Save · 2 × 1 L · ₹128</div></div>`)}`,
  );

  const milkPay = phone(
    `${sb()}${abar('Payment', 'Milk · 12 Dec – 11 Jan', `<div style="text-align:right"><div class="muted" style="font-size:10.5px">To pay</div><b style="font-size:15px">₹1,886</b></div>`, true)}
<div class="scroll page" style="padding:10px 10px 0">
  <div class="card" style="padding:10px 14px;display:flex;gap:10px;align-items:center">${milkTile(48)}<div style="flex:1;min-width:0"><div style="font-size:13.5px;font-weight:600">Fresh cow milk · 1 L</div><div class="muted" style="font-size:11.5px">29 deliveries · 31 bottles · 6–8 AM</div></div><b>₹1,984</b></div>
  <div class="card" style="padding:10px 14px;margin-top:8px;display:flex;gap:10px;align-items:center">${ckb(true)}<div style="flex:1"><div style="font-size:13.5px;font-weight:600">Use wallet balance</div><div class="muted" style="font-size:11.5px">₹98 available · pays for packs and milk</div></div><b style="color:${DEEP}">−₹98</b></div>
  <div class="card" style="padding:10px 14px;margin-top:8px">${billRow('Milk · 31 bottles', '₹1,984')}${billRow('Wallet', '−₹98')}${dash}${billRow('<b style="font-size:14px">To pay now</b>', '<b style="font-size:14px">₹1,886</b>')}</div>
  <div class="card" style="padding:10px 12px;margin-top:8px;display:flex;gap:10px;background:var(--tint);border-color:rgba(249,128,41,.3)">${I('refresh', 17, DEEP)}<div class="muted" style="font-size:11.5px;line-height:16px">You pay for all the days now. Cancel a day before 11:59 PM the night before and its amount goes to your SAMKRUSHI wallet.</div></div>
  ${label('PAY WITH')}
  <div class="card" style="overflow:hidden;border:2px solid var(--orange)">${payOpt(I('wallet', 19, DEEP), 'Pay online', 'UPI, cards, net banking', true, false)}</div>
</div><div class="foot"><div class="btn">Pay ₹1,886 securely ${I('lock', 16, '#fff', 2.2)}</div></div>${gesture()}`,
  );

  const srow = (dw, dd, t, s, right, grey) =>
    `<div class="srow"><div class="dbox ${grey ? 'grey' : ''}"><small>${dw}</small><b>${dd}</b></div><div style="flex:1"><div style="font-size:13.5px;font-weight:600">${t}</div><div class="muted" style="font-size:11.5px">${s}</div></div>${right}</div>`;
  const cancelLink = '<span class="link">Cancel</span>';
  const milkSchedule = phone(
    `${sb()}${abar('My milk', 'Booking #MK-2041 · 12 Dec – 11 Jan', rbtn('help'), true)}
<div class="strip">${J('moon', 15, DEEP, 2.2)} Tomorrow's milk: change or cancel until 11:59 PM tonight</div>
<div class="scroll page" style="padding:10px 10px 0">
  <div class="card" style="padding:10px 14px"><div style="display:flex;gap:10px;align-items:center">${milkTile(46)}<div style="flex:1"><div class="muted" style="font-size:11px">Tomorrow · Tue, 15 Dec</div><div style="font-size:14px;font-weight:700">1 × 1 L · 6–8 AM</div></div></div><div style="display:flex;gap:8px;margin-top:10px"><div class="btn outline" style="flex:1;height:38px;font-size:13.5px">Change</div><div class="btn dark" style="flex:1;height:38px;font-size:13.5px">Cancel day</div></div></div>
  ${label('UPCOMING', '12px 4px 6px')}
  <div class="card" style="overflow:hidden">${srow('WED', '16', 'Cancelled', '₹64 added to your wallet', '<span class="tagk dk">Refunded</span>', true)}${srow('THU', '17', 'Skipped', 'Not booked', '', true)}${srow('FRI', '18', '1 × 1 L', '₹64', cancelLink)}${srow('SAT', '19', '2 × 1 L', '₹128', cancelLink)}${srow('SUN', '20', '1 × 1 L', '₹64', cancelLink)}<div style="padding:9px 14px;font-size:12.5px;font-weight:600;color:var(--deep)">Show 22 more days</div></div>
  ${label('EARLIER', '12px 4px 6px')}
  <div class="card" style="overflow:hidden">${srow('MON', '14', 'Delivered', '6:38 AM · 1 × 1 L', '<span class="tagk ok">Delivered</span>', true)}${srow('SUN', '13', 'Delivered', '6:51 AM · 1 × 1 L', '<span class="tagk ok">Delivered</span>', true)}</div>
  <div class="btn outline" style="margin:10px 0 16px;font-size:14px">${J('calendar', 17)} Book more days</div>
</div>${gesture()}`,
    'tall',
    'height:960px',
  );

  const milkCancel = phone(
    `${sb()}${abar('My milk', 'Booking #MK-2041 · 12 Dec – 11 Jan', '', true)}<div class="page" style="flex:1"></div>${dim(`<div style="padding:8px 14px 0">${shead('Cancel milk for Wed, 16 Dec?', '1 × 1 L · ₹64')}
<div style="display:flex;flex-direction:column;gap:10px;margin:12px 0 4px">${aboutRow(I('wallet', 16, DEEP), '₹64 goes to your wallet', 'It reaches your SAMKRUSHI wallet right away and pays for packs or milk later.')}${aboutRow(I('clock', 16, DEEP), 'Other days stay booked', 'Only Wed, 16 Dec is cancelled.')}</div>
<div style="display:flex;gap:8px;margin:14px 0 10px"><div class="btn outline" style="flex:1;font-size:13.5px">Keep it</div><div class="btn dark" style="flex:1;font-size:13.5px">Cancel day</div></div></div>`)}`,
  );

  const tx = (plus, amt, t, s) =>
    `<div class="srow"><div class="ibox">${plus ? I('refresh', 16, DEEP) : J('milk', 16, DEEP)}</div><div style="flex:1"><div style="font-size:13.5px;font-weight:600">${t}</div><div class="muted" style="font-size:11.5px">${s}</div></div><b style="font-size:13.5px;color:${plus ? DEEP : '#000'}">${plus ? '+' : '−'}₹${amt}</b></div>`;
  const wr = (icon, t) =>
    `<div style="display:flex;gap:8px;align-items:center;font-size:12px">${icon}<span>${t}</span></div>`;
  const wallet = phone(
    `${sb()}${abar('SAMKRUSHI wallet', '', rbtn('help'), true)}
<div class="scroll page" style="padding:10px 10px 0">
  ${gradCard('Balance', '₹64', 'Pays for packs and milk')}
  <div class="card" style="padding:10px 14px;margin-top:8px"><div style="font-size:13.5px;font-weight:600;margin-bottom:6px">How the wallet works</div><div style="display:flex;flex-direction:column;gap:6px">${wr(I('refresh', 15, DEEP), 'Cancelled milk days and credits from SAMKRUSHI land here.')}${wr(I('package', 15, DEEP), 'Used on your next pack order or milk booking.')}${wr(I('clock', 15, DEEP), 'Never expires.')}${wr(I('lock', 15, DEEP), "Can't be withdrawn to a bank account.")}</div></div>
  ${label('ACTIVITY', '12px 4px 6px')}
  <div class="card" style="overflow:hidden">${tx(true, 64, 'Milk cancelled · Wed, 16 Dec', 'Today, 9:12 PM')}${tx(false, 98, 'Used for booking #MK-2041', 'Fri, 11 Dec')}${tx(true, 64, 'Milk cancelled · Tue, 8 Dec', 'Mon, 7 Dec, 10:05 PM')}${tx(true, 34, 'Milk cancelled · Sun, 6 Dec', 'Sat, 5 Dec, 8:40 PM')}</div>
</div>${gesture()}`,
  );

  const milkTrack = phone(
    `${sb()}${abar('Milk · Tue, 15 Dec', 'Booking #MK-2041', rbtn('help'), true)}
<div class="scroll page" style="padding:10px 10px 0">
  ${gradCard('Out for delivery', 'Arriving by 8:00 AM', 'Ravi is on the way with your milk', `<div style="background:#fff;color:#000;border-radius:12px;padding:8px 12px;margin-top:10px;display:flex;align-items:center;gap:10px"><div style="flex:1"><div class="muted" style="font-size:11px">Share this code with the rider</div><div style="font-size:24px;font-weight:700;letter-spacing:8px">7316</div><div class="muted" style="font-size:10.5px">Same code for a pack delivered with this milk</div></div><div class="rbtn" style="background:var(--tint)">${I('phone', 17, DEEP)}</div></div>`)}
  <div class="card" style="padding:10px 14px;margin-top:8px;display:flex;gap:10px;align-items:center">${milkTile(46)}<div style="flex:1;min-width:0"><div style="font-size:13.5px;font-weight:600">Fresh cow milk · 1 L</div><div class="nmini"><b>742</b> kcal · <b>33 g</b> protein · ${arw('up', 9)} Calcium</div></div><b>₹64</b></div>
  <div class="card" style="padding:12px 14px;margin-top:8px">${tstep('Booked', '11 Dec, 8:20 PM', 'done')}${tstep('Packed', '15 Dec, 5:20 AM', 'done')}${tstep('Out for delivery', '15 Dec, 6:05 AM', 'now')}${tstep('Delivered', '', 'up', true)}</div>
</div>${gesture()}`,
  );

  FLOWS.push([
    'M2-D · Milk and wallet',
    'Milk lives behind the Packs | Milk switch on Home (decision 77). Customers book days up to the same date next month, change or cancel any day until midnight before it, and pay upfront; cancelled days go to the wallet. The wallet pays for packs and milk, never expires and can’t be withdrawn (decision 81). A pack and milk in the same delivery share one code (decision 79). Home · Milk and Book milk suggest a daily amount from the NIN milk amounts for each family member (decision 89). Prices are samples.',
    [
      ['Home · Milk', homeMilk],
      ['Book milk (full scroll)', milkCal],
      ['Change one day', milkDay],
      ['Milk payment', milkPay],
      ['My milk (full scroll)', milkSchedule],
      ['Cancel a day', milkCancel],
      ['Wallet', wallet],
      ['Milk delivery with code', milkTrack],
    ],
  ]);

  /* ================= M2-E · ACCOUNT ================= */
  const account2 = phone(
    `<div style="background:linear-gradient(180deg,#FFE3CF 0%,#FFF4EC 55%,#F7F5F3 100%);flex:0 0 auto">${sb()}<div style="display:flex;align-items:center;gap:12px;padding:6px 16px 14px"><div style="width:58px;height:58px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;font-size:21px;font-weight:700;color:var(--deep);box-shadow:0 4px 14px rgba(207,73,12,.15)">PR</div><div><div style="font-size:18px;font-weight:700">Priya Reddy</div><div class="muted" style="font-size:12px">+91 98765 43210 · <span style="color:var(--deep);font-weight:600">Edit</span></div></div></div></div>
<div class="scroll page" style="padding:0 10px">
  <div style="display:flex;gap:8px">${quick('receipt', 'Your orders')}${quick('wallet', 'Wallet · ₹64')}${quick('headphones', 'Need help?')}</div>
  <div class="card" style="margin-top:8px;overflow:hidden"><div style="font-size:14px;font-weight:700;padding:10px 14px 2px">Your information</div>${row('milk', 'My milk', `<small>Booked till 11 Jan</small>&nbsp;${chev}`)}${row('wallet', 'SAMKRUSHI wallet', `<small>₹64</small>&nbsp;${chev}`)}${row('users', 'Family', `<small>4 members</small>&nbsp;${chev}`)}${row('pin', 'Address book', `<small>3 saved</small>&nbsp;${chev}`)}${row('bell', 'Notifications')}</div>
  <div class="card" style="margin-top:8px;overflow:hidden"><div style="font-size:14px;font-weight:700;padding:10px 14px 2px">Other information</div>${row('headphones', 'Help &amp; support')}${row('msg', 'Support chats')}${row('shield', 'Privacy policy')}${row('file', 'Terms of service')}${row('trash', 'Delete account')}${row('logout', 'Log out', '')}</div>
  <div style="height:96px"></div>
</div><div style="position:absolute;left:0;right:0;bottom:0;z-index:12">${navEnd('Account')}</div>`,
    'tall',
    'height:930px',
  );

  const blk = (icon, t, s) =>
    `<div class="list-row" style="align-items:flex-start">${icon}<div class="grow"><div style="font-size:13.5px;font-weight:600">${t}</div><small style="display:block;line-height:16px">${s}</small></div></div>`;
  const deleteBlocked = phone(
    `${sb()}${abar('Delete account', '', '', true)}
<div class="scroll page" style="padding:10px 10px 0">
  <div class="card" style="padding:12px 14px;border:1.5px solid rgba(207,73,12,.45);background:var(--tint)"><div style="display:flex;gap:10px;align-items:flex-start"><div class="ibox" style="background:#fff">${I('wallet', 16, DEEP)}</div><div style="flex:1"><div style="font-size:14.5px;font-weight:700">You have ₹64 in your wallet</div><div class="muted" style="font-size:12px;line-height:17px;margin-top:2px">We can't delete your account while your wallet has money in it. Contact us and we'll pay the balance to you. Once your wallet is ₹0, you can delete your account.</div></div></div><div class="btn" style="margin-top:10px;font-size:14px">${I('headphones', 17, '#fff')} Contact support</div></div>
  ${label('ALSO BEFORE YOU DELETE', '12px 4px 6px')}
  <div class="card" style="overflow:hidden">${blk(J('calendar', 18, DEEP), 'Milk booked till Mon, 11 Jan', 'Cancel the remaining days first. Their amount goes to your wallet, and we pay it to you.')}</div>
  ${label('WHAT DELETING DOES', '12px 4px 6px')}
  <div class="card" style="padding:10px 14px"><div class="muted" style="font-size:12px;line-height:17px">Removes your profile, addresses, family members, support photos and sign-in. Order records stay, without your name.</div></div>
  <div class="btn dis" style="margin:14px 0 6px">Delete account</div><div class="muted" style="font-size:11px;text-align:center">Available when your wallet is ₹0 and nothing is booked</div>
</div>${gesture()}`,
  );

  FLOWS.push([
    'M2-E · Account',
    'Account gains My milk, the wallet and a Family shortcut. Deleting the account waits until the wallet is ₹0: the app explains the pending balance and SAMKRUSHI pays it to the customer (decision 82).',
    [
      ['Account (full scroll)', account2],
      ['Delete account — wallet balance', deleteBlocked],
    ],
  ]);

  /* ---------- Board ---------- */
  const only = new URLSearchParams(location.search).get('flow');
  if (only && FLOWS[Number(only) - 1]) document.title = `${FLOWS[Number(only) - 1][0]} · ${REV}`;
  document.getElementById('m2board').innerHTML = FLOWS.filter(
    (_, i) => !only || String(i + 1) === only,
  )
    .map(
      ([t, d, items]) =>
        `<section class="flow"><h2>${t} <span style="font-weight:500;color:rgba(0,0,0,.45)">· ${REV}</span></h2><p>${d}</p><div class="row">${items.map(([l, h]) => shot(l, h)).join('')}</div></section>`,
    )
    .join('');
})();
