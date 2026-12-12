/* SAMKRUSHI release m2 — admin web portal mockups, part 1 (helpers; flows A–D).
 * Loaded after ../admin-mockups/screens.js and reuses its helpers (shell, head, cr, btn, pill, sel, kpi,
 * tabs, pager, table, who, prod, th, input, sw, tstep, I, P, NAV, side, sb) so every component matches the
 * m1 admin designs. Part 2 (screens-2.js) adds flows E–H and renders the board.
 * Sample "today" is Mon 14 Dec 2026 (evening); picking, dispatch and riders show Tue 15 Dec morning.
 * Every name, number, amount, code and nutrient value is illustrative sample content. */
(() => {
  document.getElementById('board')?.remove();
  const DEEP = '#CF490C';
  const MUTED = 'rgba(0,0,0,.6)';
  const MILK = '../m2-app/img/raw/milk-bottle.jpg';

  /* ---------- icons added to the m1 set (Lucide, 24 px grid) ---------- */
  Object.assign(P, {
    milk: '<path d="M8 2h8"/><path d="M9 2v2.79a4 4 0 0 1-.67 2.22l-.66.98A4 4 0 0 0 7 10.21V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.79a4 4 0 0 0-.67-2.22l-.66-.98A4 4 0 0 1 15 4.79V2"/><path d="M7 15a6.47 6.47 0 0 1 5 0 6.47 6.47 0 0 0 5 0"/>',
    sparkles:
      '<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/>',
    banknote:
      '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    userx:
      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m17 8 5 5M22 8l-5 5"/>',
    activity:
      '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
    ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    printer:
      '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/>',
    tag: '<path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.41l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r="1"/>',
    database:
      '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5M3 12a9 3 0 0 0 18 0"/>',
    trash:
      '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    up: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
    down: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    /* Lucide chevrons-up / chevrons-down: the high and low arrows (decision 88) */
    dup: '<path d="m17 11-5-5-5 5"/><path d="m17 18-5-5-5 5"/>',
    ddown: '<path d="m7 6 5 5 5-5"/><path d="m7 13 5 5 5-5"/>',
  });

  /* ---------- m2 navigation: Milk and System health are new; other new pages are tabs ---------- */
  NAV.length = 0;
  NAV.push(
    [null, [['Overview', 'dash']]],
    [
      'CATALOG & SUPPLY',
      [
        ['Farmers', 'sprout'],
        ['Products & availability', 'leaf'],
      ],
    ],
    [
      'OPERATIONS',
      [
        ['Procurement', 'clipboard'],
        ['Receiving & quality', 'cliphk'],
        ['Inventory & batches', 'layers'],
        ['Exceptions', 'alert', '3'],
      ],
    ],
    [
      'ORDERS',
      [
        ['Orders', 'cart', '2'],
        ['Milk', 'milk'],
        ['Picking & packing', 'package'],
        ['Dispatch', 'truck'],
      ],
    ],
    [
      'CUSTOMERS',
      [
        ['Customers', 'user', '3'],
        ['Support', 'inbox', '5'],
      ],
    ],
    [
      'FINANCE',
      [
        ['Payments & refunds', 'wallet'],
        ['Reports', 'chart'],
      ],
    ],
    [
      'ADMIN',
      [
        ['Staff & roles', 'shield'],
        ['Audit history', 'history'],
        ['System health', 'activity', '1'],
        ['Settings', 'settings'],
      ],
    ],
  );

  /* ---------- helpers ---------- */
  const M1_DATE = 'Wed, 2 Dec 2026';
  const S = (on, body, opts = {}) =>
    shell(on, body, opts).replace(M1_DATE, opts.date || 'Mon, 14 Dec 2026');
  const H = (h, extra = {}) => ({ tall: true, h, ...extra });
  const m2nav = (html, on) =>
    html
      .replace(/<aside class="side">[\s\S]*?<\/aside>/, side(on))
      .replace(M1_DATE, 'Mon, 14 Dec 2026');
  const withOverlay = (html, ov) => html.replace(/<\/div>\s*$/, `${ov}</div>`);
  const pk = (t, n) =>
    `<span class="pchip">${I('package', 12, DEEP, 2.2)}${t}${n !== undefined ? ` · ${n}` : ''}</span>`;
  const mk = (t) => `<span class="pchip">${I('milk', 12, DEEP, 2.2)}${t}</span>`;
  /* high / low arrow: green double chevron up = high in, neutral grey double chevron down = low in
     (decisions 84, 88); cropped to the glyph, heavy stroke like the founder's sample */
  const arw = (d, s = 12) =>
    `<svg width="${s}" height="${s}" viewBox="4 4 16 16" fill="none" stroke="${d === 'up' ? '#15803D' : 'rgba(0,0,0,.62)'}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" style="flex:0 0 auto">${P[d === 'up' ? 'dup' : 'ddown']}</svg>`;
  const hl = (t, d = 'up') => `<span class="pchip" style="color:#000">${arw(d, 11)}${t}</span>`;
  const card = (title, sub, right, body, style = '') =>
    `<div class="card" style="overflow:hidden;${style}"><div class="card-h" style="padding-bottom:12px"><div><h3>${title}</h3>${sub ? `<div class="sub">${sub}</div>` : ''}</div>${right || ''}</div>${body}</div>`;
  const kv = (k, v) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`;
  const kvs = (rows) =>
    `<div style="padding:0 18px 14px">${rows.map(([k, v]) => kv(k, v)).join('')}</div>`;
  const note = (t, ic = 'info') => `<div class="note">${I(ic, 17, DEEP)}<span>${t}</span></div>`;
  const ibox = (ic, s = 40) =>
    `<div style="width:${s}px;height:${s}px;border-radius:12px;background:var(--tint);display:flex;align-items:center;justify-content:center;flex:0 0 auto">${I(ic, Math.round(s / 2), DEEP)}</div>`;
  const cb = (on) =>
    `<span class="cb ${on ? 'on' : ''}">${on ? I('check', 12, '#fff', 3.2) : ''}</span>`;
  const rd = (on) => `<span class="rd ${on ? 'on' : ''}"></span>`;
  const seg = (items, on) =>
    `<span class="seg">${items.map((t) => `<span class="${t === on ? 'on' : ''}">${t}</span>`).join('')}</span>`;
  const meter = (pct, label, warn) =>
    `<div style="display:flex;gap:10px;align-items:center;min-width:170px"><div class="bar" style="flex:1"><i style="width:${pct}%;${warn ? 'background:var(--deep)' : ''}"></i></div><span class="mono dim">${label}</span></div>`;
  const pen = () => I('pencil', 16, 'rgba(0,0,0,.45)');
  const setrow = (t, s, v, edit = true) =>
    `<div class="setrow"><div style="flex:1;min-width:0"><b>${t}</b><small>${s}</small></div><div class="setv">${v}</div>${edit ? pen() : '<span style="width:16px"></span>'}</div>`;
  const newTag =
    '<span class="pill ok" style="height:20px;font-size:10px;padding:0 7px;margin-left:6px">New</span>';
  const milkThumb = `<div class="thumb"><img class="photo" src="${MILK}" alt="" style="width:100%;height:100%;object-fit:cover;object-position:28% 50%"></div>`;
  const list = (rows) => rows.join('');

  window.M2H = {
    DEEP,
    MUTED,
    MILK,
    S,
    H,
    m2nav,
    withOverlay,
    pk,
    mk,
    hl,
    arw,
    card,
    kv,
    kvs,
    note,
    ibox,
    cb,
    rd,
    seg,
    meter,
    pen,
    setrow,
    newTag,
    milkThumb,
    list,
  };
  const FLOWS = (window.M2F = []);

  /* ================= M2-A · SEARCH, NOTIFICATIONS, CUSTOMERS ================= */
  const res = (left, t, s, right = '', on = false) =>
    `<div class="res ${on ? 'on' : ''}">${left}<div style="flex:1;min-width:0"><b>${t}</b><small>${s}</small></div>${right}</div>`;
  const avs = (ini, cls = 'lt') => `<div class="av sm ${cls}">${ini}</div>`;
  const icn = (ic) =>
    `<div style="width:30px;height:30px;border-radius:9px;background:var(--tint);display:flex;align-items:center;justify-content:center;flex:0 0 auto">${I(ic, 16, DEEP)}</div>`;
  const cmdk = `<div class="scrim"></div><div class="cmdk"><div class="cmdk-in">${I('search', 20)}<span style="flex:1;font-size:16px;font-weight:500">priya</span><kbd>Esc</kbd></div>
<div class="cmdk-tabs">${[
    ['All', 7],
    ['Customers', 2],
    ['Orders', 2],
    ['Milk', 1],
    ['Farmers', 1],
    ['Products', 0],
  ]
    .map(([t, c], i) => `<span class="${i === 0 ? 'on' : ''}">${t}<em>${c}</em></span>`)
    .join('')}</div>
<div class="cmdk-b">
<div class="cmdk-g">CUSTOMERS</div>
${res(avs('PR', 'dk'), 'Priya Reddy', '+91 98765 43210 · Madhapur · 15 orders · milk booked till 11 Jan', pill('Wallet ₹64', 'mute', false), true)}
${res(avs('PK'), 'Priya Kumari', '+91 90004 11187 · Kondapur · 2 orders')}
<div class="cmdk-g">ORDERS</div>
${res(icn('cart'), '#SK-104702 · Priya Reddy', 'Tue, 15 Dec · 8–10 AM · 3-day pack · ₹317', pill('Placed', 'out'))}
${res(icn('cart'), '#SK-104611 · Priya Reddy', 'Delivered Sat, 12 Dec · 2 packs · ₹304', pill('Delivered', 'mute'))}
<div class="cmdk-g">MILK</div>
${res(icn('milk'), '#MK-2041 · Priya Reddy', 'Fresh cow milk · 1 L · 12 Dec – 11 Jan · 29 deliveries', pill('Booked', 'ok'))}
<div class="cmdk-g">FARMERS</div>
${res(avs('PR'), 'Padma Rani', 'SAM-FRM-000143 · Shankarpally · registered Wed, 2 Dec')}
</div><div class="cmdk-f"><span>↑ ↓ to move · Enter to open · Tab to change the type</span><span>Viewers see masked phone numbers</span></div></div>`;
  const globalSearch = withOverlay(m2nav(overview, 'Overview'), cmdk);

  const ORD = [
    [
      '#SK-104702',
      'Priya Reddy',
      '8–10 AM',
      'Madhapur',
      pk('3-day', 7),
      7,
      '₹317',
      'Paid',
      pill('Placed', 'out'),
      'Today, 8:41 PM',
    ],
    [
      '#SK-104699',
      'Arun Mehta',
      '6–8 AM',
      'Madhapur',
      pk('1-week', 11),
      11,
      '₹486',
      'Paid',
      pill('Placed', 'out'),
      '8:35 PM',
    ],
    [
      '#SK-104695',
      'Divya Sharma',
      '8–10 AM',
      'Kondapur',
      pk('3-day', 5),
      5,
      '₹188',
      'Paid',
      pill('Placed', 'out'),
      '8:22 PM',
    ],
    [
      '#SK-104690',
      'Sowmya Kiran',
      '6–8 AM',
      'Gachibowli',
      pk('3-day', 4) + pk('1-week', 9),
      13,
      '₹602',
      'Paid',
      pill('Placed', 'out'),
      '8:04 PM',
    ],
    [
      '#SK-104688',
      'Naveen Rao',
      '6–8 AM',
      'Gachibowli',
      pk('5-day', 3),
      3,
      '₹96',
      'Pending',
      pill('Awaiting payment', 'warn'),
      'Hold till 9:52 PM',
    ],
    [
      '#SK-104681',
      'Ravi Shankar',
      '8–10 AM',
      'HITEC City',
      pk('5-day', 6),
      6,
      '₹264',
      'Exception',
      pill('Needs attention', 'warn'),
      '7:31 PM',
    ],
    [
      '#SK-104676',
      'Lakshmi Prasad',
      '8–10 AM',
      'Madhapur',
      pk('1-week', 10),
      10,
      '₹455',
      'Paid',
      pill('Placed', 'out'),
      '7:12 PM',
    ],
    [
      '#SK-104670',
      'Meena Iyer',
      '6–8 AM',
      'Kondapur',
      pk('3-day', 5),
      5,
      '₹172',
      'Refunded',
      pill('Cancelled', 'dk'),
      '6:55 PM',
    ],
  ];
  const PAY = {
    Paid: pill('Paid', 'ok', false),
    Pending: pill('Pending', 'warn', false),
    Exception: pill('Exception', 'dk', false),
    Refunded: pill('Refunded', 'mute', false),
  };
  const ORDER_TABS = [
    ['All', 248],
    ['Placed', 235],
    ['Awaiting payment', 4],
    ['Cancelled', 6],
    ['Needs attention', 3],
    ['Cancellation requests', 2],
  ];
  const ordersBody = (
    on = 'All',
  ) => `${head(cr('Orders', 'All orders'), 'Orders', 'Delivery date Tue, 15 Dec · 248 orders · 331 packs · ₹64,210 gross', `${sel('Tue, 15 Dec 2026', true, 'cal')}${btn('Export', 'sec', 'download')}`)}
<div class="card" style="overflow:hidden;flex:1;display:flex;flex-direction:column">
  ${tabs(ORDER_TABS, on)}
  <div class="tbar"><div class="field" style="width:280px">${I('search', 16)}Order ID, customer or phone</div>${sel('Pack: All')}${sel('Slot: All')}${sel('Area: All')}${sel('Payment: Any')}</div>
  ${table(
    [
      'Order',
      'Customer',
      'Slot',
      'Area',
      'Packs',
      '#Items',
      '#Amount',
      'Payment',
      'Status',
      'Placed',
    ],
    ORD.map((r) => [
      `<b>${r[0]}</b>`,
      r[1],
      r[2],
      `<span class="muted">${r[3]}</span>`,
      r[4],
      r[5],
      `<b class="mono">${r[6]}</b>`,
      PAY[r[7]],
      r[8],
      `<span class="dim">${r[9]}</span>`,
    ]),
  )}
  ${pager('Showing 1–8 of 248', ['1', '2', '3', '…', '31'])}
</div>`;
  const orders2 = S('Orders', ordersBody());

  const nrow = (ic, t, s, when, unread) =>
    `<div class="nrow2">${unread ? '<span class="udot"></span>' : '<span style="width:8px;flex:0 0 auto"></span>'}${icn(ic)}<div style="flex:1;min-width:0"><b>${t}</b><small>${s}</small></div><span class="dim" style="font-size:11.5px;white-space:nowrap">${when}</span></div>`;
  const notifPop = `<div class="pop"><div class="pop-h"><b style="font-size:15px">Notifications</b><span class="link2">Mark all as read</span></div>
<div style="padding:0 16px 10px">${seg(['Unread · 4', 'All'], 'Unread · 4')}</div>
${nrow('x', 'Cancellation request · #SK-104655', 'Picking had started. Approve or reject in Orders.', '4 min', true)}
${nrow('inbox', 'New support chat · Priya Reddy', '"Palak was wilted" · 1 photo · #SK-104611', '12 min', true)}
${nrow('alert', 'Payment exception · #SK-104681', 'Captured after the payment hold expired', '26 min', true)}
${nrow('activity', 'System health', '3 push notifications failed in the last hour', '41 min', true)}
${nrow('milk', 'Milk limit almost reached', 'Tue, 15 Dec · 1 L bottles at 94% of the daily limit', '1 h', false)}
<div class="pop-f">You only get notifications for pages your roles can open. Each one links to the place where you act.</div></div>`;
  const notifications = S('Orders', ordersBody(), { overlay: notifPop });

  const crow = (ini, name, since, phone, area, n, last, milk, wallet, st, cls = 'lt') => [
    who(ini, name, since, cls),
    `<span class="mono">${phone}</span>`,
    `<span class="muted">${area}</span>`,
    n,
    last,
    milk,
    `<span class="mono">${wallet}</span>`,
    st,
    more(),
  ];
  const CUST_TABS = [
    ['All customers', '1,284'],
    ['Milk bookings', 186],
    ['Wallet balance', 212],
    ['Account deletions', 3],
  ];
  const customers = S(
    'Customers',
    `${head(cr('Customers', 'All customers'), 'Customers', 'Customers sign in with their phone number. Family members are private to the customer and never shown here.', btn('Export', 'sec', 'download'))}
<div class="kpis">${kpi('Customers', 'user', '1,284', '', '<span class="up">+38</span> signed up this week')}${kpi('Ordered in the last 30 days', 'cart', '642', '', 'Half of all customers')}${kpi('Active milk bookings', 'milk', '186', '', 'Latest one ends Mon, 11 Jan')}${kpi('Wallet balances', 'wallet', '₹14,620', '', 'Held for 212 customers')}</div>
<div class="card" style="overflow:hidden;flex:1;display:flex;flex-direction:column">
  ${tabs(CUST_TABS, 'All customers')}
  <div class="tbar"><div class="field" style="width:300px">${I('search', 16)}Name or phone number</div>${sel('Area: All')}${sel('Last order: Any')}${sel('Sort: Last order')}</div>
  ${table(
    ['Customer', 'Phone', 'Area', '#Orders', 'Last order', 'Milk', '#Wallet', 'Status', ''],
    [
      crow(
        'PR',
        'Priya Reddy',
        'Since 18 Nov',
        '+91 98765 43210',
        'Madhapur',
        15,
        'Today · 3-day pack',
        pill('Till 11 Jan', 'go', false),
        '₹64',
        pill('Active', 'ok'),
        'dk',
      ),
      crow(
        'AM',
        'Arun Mehta',
        'Since 20 Nov',
        '+91 99887 21456',
        'Madhapur',
        6,
        'Today · 1-week pack',
        '—',
        '₹0',
        pill('Active', 'ok'),
      ),
      crow(
        'DS',
        'Divya Sharma',
        'Since 19 Nov',
        '+91 90304 55812',
        'Kondapur',
        11,
        'Today · 3-day pack',
        pill('Till 31 Dec', 'go', false),
        '₹128',
        pill('Active', 'ok'),
      ),
      crow(
        'SK',
        'Sowmya Kiran',
        'Since 24 Nov',
        '+91 98490 11873',
        'Gachibowli',
        8,
        'Today · 2 packs',
        pill('Till 20 Dec', 'go', false),
        '₹34',
        pill('Active', 'ok'),
      ),
      crow(
        'NR',
        'Naveen Rao',
        'Since 1 Dec',
        '+91 97011 66420',
        'Gachibowli',
        3,
        'Today · awaiting payment',
        '—',
        '₹0',
        pill('Active', 'ok'),
      ),
      crow(
        'KK',
        'Kiran Kumar',
        'Since 26 Nov',
        '+91 81210 77450',
        'Kondapur',
        2,
        'Mon, 7 Dec · 5-day pack',
        '—',
        '₹0',
        pill('Deletion requested', 'warn'),
      ),
      crow(
        'C#',
        'Customer #C-0391',
        'Anonymised',
        '—',
        '—',
        4,
        'Thu, 12 Nov',
        '—',
        '₹0',
        pill('Deleted', 'dk'),
      ),
    ],
  )}
  ${pager('Showing 1–7 of 1,284', ['1', '2', '3', '…', '184'])}
</div>`,
    H(1000),
  );

  const chat = (t, s, st) =>
    `<div class="pl">${icn('msg')}<div style="flex:1;min-width:0"><b style="font-size:13.5px;font-weight:600">${t}</b><div class="dim" style="font-size:12px">${s}</div></div>${st}</div>`;
  const addr = (t, l, d) =>
    `<div class="pl">${icn('pin')}<div style="flex:1;min-width:0"><b style="font-size:13.5px;font-weight:600">${t}${d ? ' <span class="pill ok" style="height:20px;font-size:10px;padding:0 7px">Default</span>' : ''}</b><div class="dim" style="font-size:12px">${l}</div></div></div>`;
  const ledgerRow = (when, t, amt, plus) =>
    `<div class="pl"><div style="flex:1;min-width:0"><b style="font-size:13px;font-weight:600">${t}</b><div class="dim" style="font-size:12px">${when}</div></div><b class="mono" style="color:${plus ? DEEP : '#000'}">${plus ? '+' : '−'}₹${amt}</b></div>`;
  const customerDetail = S(
    'Customers',
    `${head(cr('Customers', 'Priya Reddy'), 'Priya Reddy', '+91 98765 43210 · customer since Wed, 18 Nov 2026 · last order today, 8:41 PM', `${btn('Support chats · 2', 'sec', 'msg')}${btn('Adjust wallet', 'sec', 'wallet')}`)}
<div style="display:grid;grid-template-columns:1fr 380px;gap:16px;flex:1;min-height:0">
  <div style="display:flex;flex-direction:column;gap:16px;min-width:0">
    <div class="kpis">${kpi('Orders', 'cart', '15', '', '13 delivered · 1 cancelled')}${kpi('Spent', 'wallet', '₹4,249', '', 'Paid online')}${kpi('Milk', 'milk', '29', 'days', 'Booked till Mon, 11 Jan')}${kpi('Wallet', 'wallet', '₹64', '', 'From 1 cancelled milk day')}</div>
    ${card(
      'Orders',
      'Pack orders and milk bookings',
      '<span class="link2">All orders</span>',
      table(
        ['Order', 'Delivery', 'Packs', '#Amount', 'Status'],
        [
          [
            '<b>#SK-104702</b>',
            'Tue, 15 Dec · 8–10 AM',
            pk('3-day', 7),
            '<b class="mono">₹317</b>',
            pill('Placed', 'out'),
          ],
          [
            '<b>#MK-2041</b>',
            '12 Dec – 11 Jan · 6–8 AM',
            mk('1 L · 29 days'),
            '<b class="mono">₹1,984</b>',
            pill('Booked', 'ok'),
          ],
          [
            '<b>#SK-104611</b>',
            'Sat, 12 Dec · 6–8 AM',
            pk('3-day', 6) + pk('5-day', 2),
            '<b class="mono">₹304</b>',
            pill('Delivered', 'mute'),
          ],
          [
            '<b>#SK-104238</b>',
            'Tue, 8 Dec · 6–8 AM',
            pk('1-week', 9),
            '<b class="mono">₹212</b>',
            pill('Delivered', 'mute'),
          ],
          [
            '<b>#SK-103555</b>',
            'Tue, 24 Nov · 6–8 AM',
            pk('5-day', 4),
            '<b class="mono">₹96</b>',
            pill('Cancelled', 'dk'),
          ],
        ],
      ),
    )}
    ${card('Support chats', '2 chats', '', list([chat('Palak was wilted', '#SK-104611 · 1 photo · 12 min ago', pill('Open', 'go')), chat('Change my delivery address', 'Wed, 2 Dec · answered by Kavya S.', pill('Closed', 'mute'))]))}
  </div>
  <div style="display:flex;flex-direction:column;gap:16px">
    ${card(
      'Profile',
      '',
      '',
      kvs([
        ['Phone', '+91 98765 43210'],
        ['Signed up', 'Wed, 18 Nov 2026'],
        ['Last sign-in', 'Today, 8:02 PM'],
        ['Notifications', 'Allowed · Android'],
        ['Account', pill('Active', 'ok')],
      ]),
    )}
    ${card('Addresses', '3 saved', '', list([addr('Home', 'Flat 204, Green Residency, Madhapur', true), addr('Office', 'Plot 12, Cyber Towers, HITEC City'), addr('Parents', 'H.No 2-41, Whitefields, Kondapur')]))}
    ${card('Wallet', 'Balance ₹64', '<span class="link2">Full ledger</span>', list([ledgerRow('Today, 9:12 PM', 'Milk cancelled · Wed, 16 Dec', 64, true), ledgerRow('Fri, 11 Dec', 'Used for booking #MK-2041', 98, false), ledgerRow('Mon, 7 Dec', 'Milk cancelled · Tue, 8 Dec', 64, true)]))}
    ${note('Family details are visible only to the customer (decision 64), so they are not shown to staff.', 'lock')}
  </div>
</div>`,
    H(1080),
  );

  FLOWS.push([
    'M2-A · Search, notifications and customers',
    'Features from the m1 designs that M2-2 builds for real: global search (Ctrl K), staff notifications, and the Customers list and detail. The sidebar adds Milk and System health; the other new pages are tabs.',
    [
      ['Global search (Ctrl K)', globalSearch],
      ['Notifications', notifications],
      ['Customers', customers],
      ['Customer detail', customerDetail],
    ],
  ]);

  /* ================= M2-B · ORDERS WITH PACKS ================= */
  const pline = (k, name, size, qty, amt, right = '') =>
    `<div class="pl">${th(k)}<div style="flex:1;min-width:0"><b style="font-size:13.5px;font-weight:600">${name}</b><div class="dim" style="font-size:12px">${size}</div></div><span class="mono" style="width:56px;text-align:right">× ${qty}</span><span style="width:130px;text-align:right">${right}</span><b class="mono" style="width:64px;text-align:right">${amt}</b></div>`;
  const packHead = (t, meta, right = '') =>
    `<div class="packh">${I('package', 18, DEEP)}<b style="font-size:14px">${t}</b><span class="dim" style="font-size:12.5px">${meta}</span><span style="flex:1"></span>${right}</div>`;
  const picked = pill('Picked', 'ok', false);
  const orderDetail = S(
    'Orders',
    `${head(cr('Orders', '#SK-104611'), '#SK-104611', 'Priya Reddy · placed Fri, 11 Dec, 8:12 PM · delivered Sat, 12 Dec, 6:41 AM', `${btn('Support chat', 'sec', 'msg')}${btn('Refund', 'sec', 'refresh')}${btn('Pack labels', 'sec', 'printer')}`)}
<div style="display:grid;grid-template-columns:1fr 380px;gap:16px;flex:1;min-height:0">
  <div class="card" style="overflow:hidden;align-self:start"><div class="card-h" style="padding-bottom:12px"><div><h3>Packs</h3><div class="sub">Each pack is packed and labelled separately; all packs travel in one delivery</div></div>${pill('Delivered', 'mute')}</div>
    ${packHead('3-day pack', '6 items · ₹194', pill('Packed 5:14 AM', 'ok'))}
    ${pline('tomato', 'Tomato – Hybrid', '500 g', 2, '₹48', picked)}${pline('onion', 'Onion – Nashik', '1 kg', 1, '₹38', picked)}${pline('carrot', 'Carrot – Ooty', '500 g', 1, '₹30', picked)}${pline('coriander', 'Coriander Leaves', '1 bunch', 1, '₹12', picked)}${pline('banana', 'Banana – Robusta', '6 pcs', 1, '₹42', picked)}${pline('beans', 'French Beans', '250 g', 1, '₹24', picked)}
    ${packHead('5-day pack', '2 items · ₹60', pill('Packed 5:18 AM', 'ok'))}
    ${pline('potato', 'Potato', '1 kg', 1, '₹32', picked)}${pline('cabbage', 'Cabbage', '1 pc (approx. 700 g)', 1, '₹28', picked)}
  </div>
  <div style="display:flex;flex-direction:column;gap:16px">
    ${card(
      'Delivery',
      '',
      '',
      kvs([
        ['Slot', 'Sat, 12 Dec · 6–8 AM'],
        ['Address', 'Home · Green Residency, Madhapur'],
        ['Rider', 'Ravi Teja'],
        ['Delivery code', 'Verified at 6:41 AM'],
        ['Pack labels', '2 printed'],
      ]),
    )}
    ${card(
      'Payment',
      '',
      '',
      kvs([
        ['3-day pack', '₹194'],
        ['5-day pack', '₹60'],
        ['Delivery fee', '₹50'],
        ['Total', '₹304'],
        ['Paid online', 'Razorpay · captured 8:13 PM'],
      ]),
    )}
    ${card('Timeline', '', '', `<div style="padding:4px 18px 16px">${tstep('Placed and paid', 'Fri, 11 Dec, 8:12 PM', 'done')}${tstep('Packed (2 packs)', 'Sat, 12 Dec, 5:18 AM', 'done')}${tstep('Out for delivery', '6:04 AM · Ravi Teja', 'done')}${tstep('Delivered', '6:41 AM · code verified', 'done', true)}</div>`)}
  </div>
</div>`,
    H(1080),
  );

  const decisionDrawer = `<div class="scrim"></div><div class="drawer"><div class="dh"><div><div style="font-size:18px;font-weight:700">Cancellation request · #SK-104655</div><div class="muted" style="font-size:12.5px;margin-top:2px">Kiran Kumar asked at 6:02 AM, after picking started.</div></div><span class="iconbtn">${I('x', 18)}</span></div>
<div class="db">
  <div class="card" style="padding:4px 16px">${kv('Packs', '5-day pack · 7 items · ₹292')}${kv('Delivery fee', '₹50')}${kv('Paid online', '₹342')}${kv('Stage', 'Picking started 5:58 AM')}${kv('Picked so far', '3 of 7 items')}${kv('Reason', 'Ordered by mistake')}</div>
  ${note('Approving cancels the order, returns its items to stock and refunds ₹342 to the original payment method. Rejecting keeps the order and shows your note to the customer.')}
  ${input('Note to the customer', '', { ph: 'Shown in the app if you reject the request' })}
  ${input('Reason', '', { req: true, ph: 'Recorded in Audit history' })}
</div><div class="df">${btn('Reject request', 'sec')}${btn('Approve and refund', '', 'check')}</div></div>`;
  const cancellations = S(
    'Orders',
    `${head(cr('Orders', 'Cancellation requests'), 'Orders', 'Before picking starts customers cancel instantly; after that their request waits here (decision 42).', `${sel('Tue, 15 Dec 2026', true, 'cal')}${btn('Export', 'sec', 'download')}`)}
<div class="card" style="overflow:hidden;flex:1;display:flex;flex-direction:column">
  ${tabs(ORDER_TABS, 'Cancellation requests')}
  ${table(
    ['Order', 'Customer', 'Packs', '#Paid', 'Stage when asked', 'Reason', 'Asked', ''],
    [
      [
        '<b>#SK-104655</b>',
        'Kiran Kumar',
        pk('5-day', 7),
        '<b class="mono">₹342</b>',
        pill('Picking', 'go'),
        'Ordered by mistake',
        '6:02 AM',
        btn('Review', 'sec sm'),
      ],
      [
        '<b>#SK-104641</b>',
        'Anjali Rao',
        pk('3-day', 4),
        '<b class="mono">₹148</b>',
        pill('Packed', 'ok'),
        'Will be out of town',
        '5:48 AM',
        btn('Review', 'sec sm'),
      ],
      [
        '<b>#SK-104617</b>',
        'Farhan Ali',
        pk('1-week', 8),
        '<b class="mono">₹410</b>',
        pill('Picking', 'go'),
        'Slot does not suit me',
        'Mon, 6:10 AM',
        pill('Rejected', 'dk'),
      ],
      [
        '<b>#SK-104602</b>',
        'Swathi M.',
        pk('3-day', 5),
        '<b class="mono">₹176</b>',
        pill('Packed', 'ok'),
        'Ordered by mistake',
        'Mon, 5:52 AM',
        pill('Approved · refunded', 'mute'),
      ],
    ],
  )}
</div>`,
    { date: 'Tue, 15 Dec 2026', overlay: decisionDrawer },
  );

  const pickRow = (k, name, need, packs, batch, pct) => [
    prod(k, name, packs),
    `<b class="mono">${need}</b>`,
    `<span class="code">${batch}</span>`,
    meter(pct, `${pct}%`),
  ];
  const packLine = (k, name, size, qty, on, extra = '') =>
    `<div class="pl">${cb(on)}${th(k)}<div style="flex:1;min-width:0"><b style="font-size:13.5px;font-weight:600">${name}</b><div class="dim" style="font-size:12px">${size}${extra}</div></div><span class="mono">× ${qty}</span></div>`;
  const picking = S(
    'Picking & packing',
    `${head(cr('Orders', 'Picking & packing'), 'Picking &amp; packing', 'Tue, 15 Dec · pick by product, then pack each pack separately and stick its label.', `${seg(['6–8 AM · 183 orders', '8–10 AM · 52'], '6–8 AM · 183 orders')}${btn('Pick list', 'sec', 'printer')}${btn('Pack labels', 'dark', 'tag')}`)}
<div class="kpis">${kpi('Packs to pack', 'package', '246', '', '183 orders in this slot')}${kpi('Packed', 'check', '58', 'of 246', 'Started 5:02 AM')}${kpi('Short packs', 'alert', '2', '', 'Refunds raised automatically')}${kpi('Milk bottles', 'milk', '412', '', 'Go with the stop, not inside a pack')}</div>
<div style="display:grid;grid-template-columns:1fr 460px;gap:16px;flex:1;min-height:0">
  <div class="card" style="overflow:hidden"><div class="card-h" style="padding-bottom:12px"><div><h3>Pick list · 6–8 AM</h3><div class="sub">Totals across all packs in the slot</div></div>${sel('Sort: Shelf')}</div>
    ${table(
      ['Product', '#Needed', 'Batch', 'Picked'],
      [
        pickRow('tomato', 'Tomato – Hybrid', '214 kg', 'In 163 packs', 'SAM-B-000612', 62),
        pickRow('onion', 'Onion – Nashik', '196 kg', 'In 141 packs', 'SAM-B-000608', 48),
        pickRow('potato', 'Potato', '168 kg', 'In 118 packs', 'SAM-B-000604', 40),
        pickRow('spinach', 'Palak (Spinach)', '140 bunch', 'In 96 packs', 'SAM-B-000611', 31),
        pickRow('carrot', 'Carrot – Ooty', '92 kg', 'In 104 packs', 'SAM-B-000609', 25),
        pickRow('banana', 'Banana – Robusta', '108 × 6 pcs', 'In 108 packs', 'SAM-B-000606', 12),
      ],
    )}</div>
  <div class="card" style="overflow:hidden;display:flex;flex-direction:column"><div class="card-h" style="padding-bottom:12px"><div><h3>Packing · #SK-104690</h3><div class="sub">Sowmya Kiran · Gachibowli · 2 packs</div></div>${pill('Packing', 'go')}</div>
    ${packHead('3-day pack', '4 items · label 1 of 2', pill('Ready', 'ok'))}
    ${packLine('tomato', 'Tomato – Hybrid', '500 g', 2, true)}${packLine('onion', 'Onion – Nashik', '1 kg', 1, true)}${packLine('spinach', 'Palak (Spinach)', '1 bunch', 2, true, ' · <span style="color:var(--deep);font-weight:600">short 1 · ₹20 refund</span>')}${packLine('banana', 'Banana – Robusta', '6 pcs', 1, true)}
    ${packHead('1-week pack', '9 items · label 2 of 2', '<span class="dim" style="font-size:12px">3 of 9 packed</span>')}
    ${packLine('potato', 'Potato', '1 kg', 2, true)}${packLine('carrot', 'Carrot – Ooty', '500 g', 2, true)}${packLine('cauliflower', 'Cauliflower', '1 pc (400–600 g)', 1, true)}${packLine('apple', 'Apple – Shimla', '4 pcs', 1, false)}
    <div style="flex:1"></div><div class="df" style="padding:14px 18px;border-top:1px solid var(--line);display:flex;gap:10px;justify-content:flex-end">${btn('Mark short', 'sec')}${btn('1-week pack packed', '', 'check')}</div>
  </div>
</div>`,
    H(1000, { date: 'Tue, 15 Dec 2026' }),
  );

  const tk2 = (id, area, chips, amt, rider, extra = '') =>
    `<div class="tk"><div style="display:flex;justify-content:space-between;align-items:center"><b>${id}</b>${amt ? `<span class="dim" style="font-size:12px">${amt}</span>` : ''}</div><div class="muted" style="font-size:12px;display:flex;gap:6px;align-items:center">${I('pin', 13)}${area}</div><div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><div style="display:flex;flex-wrap:wrap;gap:4px 0">${chips}</div>${rider ? `<div class="av sm lt" style="width:26px;height:26px;font-size:10px">${rider}</div>` : '<span style="color:var(--deep);font-weight:600;font-size:12px">Assign</span>'}</div>${extra}</div>`;
  const same = (t) =>
    `<div style="font-size:11.5px;font-weight:600;color:var(--deep);display:flex;gap:5px;align-items:center">${I('route', 13, DEEP)}${t}</div>`;
  const dispatch2 = S(
    'Dispatch',
    `${head(cr('Orders', 'Dispatch'), 'Dispatch board', 'Tue, 15 Dec · pack orders and milk deliveries go out with the same riders. A customer’s pack and milk in one delivery share one 4-digit code.', `${seg(['6–8 AM · 371', '8–10 AM · 96'], '6–8 AM · 371')}${sel('Show: Packs and milk', true)}${sel('Zone: All')}${btn('Riders', 'sec', 'users')}`)}
<div class="kan">
  <div class="col"><div class="ch">Ready to assign <span class="pill out" style="height:22px">38</span></div>${tk2('#SK-104690', 'Gachibowli · Indira Nagar', pk('3-day', 4) + pk('1-week', 9), '₹602', '', same('Same customer as milk #MK-2055 · one code'))}${tk2('#MK-2055', 'Gachibowli · Indira Nagar', mk('1 × 1 L'), 'Paid', '', same('Same customer as #SK-104690 · one code'))}${tk2('#MK-2063', 'Kondapur · Whitefields', mk('2 × 500 ml'), 'Paid', '')}${tk2('#SK-104699', 'Madhapur · Road 36', pk('1-week', 11), '₹486', '')}</div>
  <div class="col"><div class="ch">Assigned <span class="pill out" style="height:22px">64</span></div>${tk2('#SK-104686', 'Gachibowli · Telecom Nagar', pk('3-day', 4), '₹164', 'SM')}${tk2('#MK-2071', 'Gachibowli · DLF Road', mk('1 × 2 L'), 'Paid', 'SM')}${tk2('#SK-104693', 'Kondapur · Kothaguda', pk('5-day', 6), '₹256', 'RT')}</div>
  <div class="col"><div class="ch">Out for delivery <span class="pill go" style="height:22px">212</span></div>${tk2('#MK-2041', 'Madhapur · Green Residency', mk('1 × 1 L'), 'Paid', 'RT')}${tk2('#SK-104679', 'Madhapur · Kavuri Hills', pk('3-day', 5), '₹198', 'RT')}${tk2('#MK-2049', 'Madhapur · Image Gardens', mk('1 × 500 ml'), 'Paid', 'RV')}</div>
  <div class="col"><div class="ch">Delivered <span class="pill ok" style="height:22px">57</span></div>${tk2('#MK-2033', 'Kondapur · Kothaguda', mk('1 × 1 L'), 'Code ✓', 'SM')}${tk2('#SK-104662', 'Kondapur · Whitefields', pk('1-week', 9), 'Code ✓', 'SM')}<div class="tk" style="border-color:rgba(207,73,12,.4)"><div style="display:flex;justify-content:space-between"><b>#MK-2017</b>${pill('Failed', 'dk', false)}</div><div class="dim" style="font-size:12px">Customer not reachable · 6:52 AM · 1 × 1 L · call the customer</div><div style="display:flex;gap:6px">${btn('Redeliver', 'sm')}${btn('Credit wallet ₹64', 'sec sm')}</div></div></div>
</div>`,
    { date: 'Tue, 15 Dec 2026' },
  );

  const stop2 = (n, name, area, chips, done, now, note) =>
    `<div class="card" style="padding:12px 14px;display:flex;gap:12px;align-items:center;${done ? 'opacity:.55;' : ''}${now ? 'border:2px solid var(--orange);' : ''}"><div style="width:32px;height:32px;border-radius:50%;${done ? 'background:var(--orange)' : 'background:var(--tint);color:var(--deep)'};display:flex;align-items:center;justify-content:center;font-weight:700;flex:0 0 auto">${done ? I('check', 16, '#fff', 3) : n}</div><div style="flex:1;min-width:0"><div style="font-weight:600">${name}</div><div class="dim" style="font-size:12px;white-space:nowrap;overflow:hidden">${area}</div><div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px 0">${chips}</div>${note ? `<div style="font-size:11px;font-weight:600;color:var(--deep);margin-top:4px;display:flex;gap:4px;align-items:center">${I('key', 12, DEEP)}${note}</div>` : ''}</div><div class="iconbtn" style="width:36px;height:36px;border-radius:50%;background:var(--tint);border:0">${I('phone', 16, DEEP)}</div></div>`;
  const riderStops = `<div class="screen phone"><div style="background:linear-gradient(160deg,#F98029,#CF490C);color:#fff;padding-bottom:18px">${sb(true)}<div style="padding:4px 18px 0"><div style="font-size:12px;opacity:.9">Rider · Ravi Teja</div><div style="font-size:21px;font-weight:700;margin-top:2px">Tue, 15 Dec · 6–8 AM</div><div style="display:flex;justify-content:space-between;font-size:12px;margin-top:12px"><span>2 of 11 stops</span><span>7 packs · 6 milk deliveries</span></div><div style="height:6px;border-radius:6px;background:rgba(255,255,255,.3);margin-top:6px"><i style="display:block;width:18%;height:100%;border-radius:6px;background:#fff"></i></div></div></div>
<div style="flex:1;background:var(--surface);padding:12px;display:flex;flex-direction:column;gap:10px">${stop2(1, 'Lakshmi P.', 'Kavuri Hills, Phase 2', pk('3-day', 5), true)}${stop2(2, 'Arun M.', 'Road 36, Madhapur', pk('1-week', 11), true)}${stop2(3, 'Priya R.', 'Green Residency, Madhapur', mk('Milk · 1 × 1 L'), false, true)}${stop2(4, 'Sowmya K.', 'Indira Nagar, Gachibowli', pk('3-day', 4) + pk('1-week', 9) + mk('Milk · 1 × 1 L'), false, false, 'One delivery code for both orders')}${stop2(5, 'Naveen R.', 'DLF Road, Gachibowli', mk('Milk · 2 × 1 L'))}</div></div>`;

  FLOWS.push([
    'M2-B · Orders with packs',
    'Orders show their packs; staff pack and label each pack separately and the customer gets one delivery. Dispatch and the rider route carry milk deliveries too. A customer’s pack order and milk delivery in the same delivery share one 4-digit code; different customers get their own (decision 79). A failed milk delivery is redelivered after a call, or credited to the wallet (decision 80).',
    [
      ['Orders', orders2],
      ['Order detail with packs', orderDetail],
      ['Cancellation requests (review)', cancellations],
      ['Picking & packing by pack', picking],
      ['Dispatch with milk', dispatch2],
      ['Rider · stops with milk', riderStops],
    ],
  ]);

  /* ================= M2-C · MILK ================= */
  const MILK_TABS = [
    ['Bookings by date'],
    ['Products &amp; limits', 3],
    ['Deliveries · 15 Dec', 186],
  ];
  const milkHead = head(
    cr('Orders', 'Milk'),
    'Milk',
    'Customers book days up to the same date next month and can change or cancel until 11:59 PM the night before. Cancelled days go to the wallet.',
    `${sel('Zone: All')}${btn('Export', 'sec', 'download')}`,
  );
  const DEMAND = [412, 398, 377, 405, 431, 444, 402, 396, 380, 352, 360, 371, 385, 349];
  const WD = ['T', 'W', 'T', 'F', 'S', 'S', 'M'];
  const demand = `<div class="demand">${DEMAND.map(
    (v, i) =>
      `<div><b>${v}</b><span class="col2"><i class="${i === 0 ? 'on' : ''}" style="height:${Math.round((v / 600) * 100)}%"></i></span>${15 + i} ${WD[i % 7]}</div>`,
  ).join('')}</div>`;
  const milkBookings = S(
    'Milk',
    `${milkHead}
<div class="kpis">${kpi('Bottles for Tue, 15 Dec', 'milk', '412', 'of 600', 'Booking closes at 11:59 PM tonight')}${kpi('Active bookings', 'cal', '186', '', '37 end this week')}${kpi('Cancelled for 15 Dec', 'x', '9', 'days', '₹612 credited to wallets')}${kpi('Wallet credits this week', 'wallet', '₹3,184', '', 'From 48 cancelled days')}</div>
<div class="card" style="overflow:hidden">${tabs(MILK_TABS, 'Bookings by date')}<div class="card-h" style="padding-bottom:4px"><div><h3>Bottles booked · next 14 days</h3><div class="sub">Daily limit 600 bottles (500 ml 150 · 1 L 300 · 2 L 150)</div></div>${seg(['14 days', '1 month'], '14 days')}</div>${demand}</div>
${card(
  'Tue, 15 Dec by bottle size and area',
  'Final at 11:59 PM tonight; the packing list is made from these numbers',
  btn('Packing list', 'sec sm', 'printer'),
  table(
    [
      'Bottle',
      '#Madhapur',
      '#Kondapur',
      '#Gachibowli',
      '#HITEC City',
      '#Total',
      '#Daily limit',
      'Used',
    ],
    [
      ['<b>500 ml</b>', 38, 22, 17, 9, '<b>86</b>', 150, meter(57, '57%')],
      [
        `<b>1 L</b> ${pill('Almost full', 'warn', false)}`,
        104,
        81,
        66,
        31,
        '<b>282</b>',
        300,
        meter(94, '94%', true),
      ],
      ['<b>2 L</b>', 18, 12, 10, 4, '<b>44</b>', 150, meter(29, '29%')],
      [
        '<b>All bottles</b>',
        '<b>160</b>',
        '<b>115</b>',
        '<b>93</b>',
        '<b>44</b>',
        '<b>412</b>',
        '<b>600</b>',
        meter(69, '69%'),
      ],
    ],
  ),
)}`,
    H(1000),
  );

  const milkProdCell = (size) =>
    `<div class="who">${milkThumb}<div><b>Fresh cow milk · ${size}</b><small>DEV product · whole milk</small></div></div>`;
  const milkDrawer = `<div class="scrim"></div><div class="drawer"><div class="dh"><div><div style="font-size:18px;font-weight:700">Edit · Fresh cow milk · 1 L</div><div class="muted" style="font-size:12.5px;margin-top:2px">Changes are audited and need a reason.</div></div><span class="iconbtn">${I('x', 18)}</span></div>
<div class="db">
  <div style="display:flex;gap:14px;align-items:center"><img src="${MILK}" alt="" style="width:76px;height:76px;border-radius:14px;object-fit:cover;object-position:28% 50%"><div style="flex:1"><b style="font-size:13.5px">Product photo</b><div class="dim" style="font-size:12px">Shown in the app · JPEG or PNG, up to 5 MB</div></div>${btn('Replace', 'sec sm', 'upload')}</div>
  <div class="fgrid">${input('Price per bottle', '₹64.00', { req: true })}${input('Bottle size', '1 L', { req: true })}</div>
  ${input('Daily limit (bottles)', '300', { req: true, cls: 'focus', help: 'Applies to dates still open for booking. Tue, 15 Dec already has 282 bottles booked.' })}
  <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-radius:12px;background:var(--surface)"><div><b style="font-size:13.5px">Listed in the app</b><div class="dim" style="font-size:12px">Hide to stop new bookings; booked days still go out</div></div>${sw(true)}</div>
  ${input('Reason', '', { req: true, ph: 'Why are you changing this?' })}
  ${note('Days that are already paid keep the price they were booked at.')}
</div><div class="df">${btn('Cancel', 'sec')}${btn('Save changes', '', 'check')}</div></div>`;
  const milkProducts = S(
    'Milk',
    `${milkHead}
<div class="card" style="overflow:hidden">${tabs(MILK_TABS, 'Products &amp; limits')}
  ${table(
    ['Product', '#Price', '#Daily limit', 'Booked for 15 Dec', 'Nutrition', 'Status', ''],
    [
      [
        milkProdCell('500 ml'),
        '<b class="mono">₹34</b>',
        150,
        meter(57, '86'),
        pill('IFCT · cow milk, whole', 'mute', false),
        pill('Listed', 'ok'),
        pen(),
      ],
      [
        milkProdCell('1 L'),
        '<b class="mono">₹64</b>',
        300,
        meter(94, '282', true),
        pill('IFCT · cow milk, whole', 'mute', false),
        pill('Listed', 'ok'),
        pen(),
      ],
      [
        milkProdCell('2 L'),
        '<b class="mono">₹124</b>',
        150,
        meter(29, '44'),
        pill('IFCT · cow milk, whole', 'mute', false),
        pill('Listed', 'ok'),
        pen(),
      ],
    ],
  )}
  <div style="padding:14px 16px">${btn('Add milk product', 'sec sm', 'plus')}</div></div>
${note('Milk types, bottle sizes, prices and the dairy supplier are open decisions; these values are DEV placeholders. Toned milk or curd would use the dairy’s label values, because IFCT 2017 only has whole cow and buffalo milk.')}`,
    { overlay: milkDrawer },
  );

  FLOWS.push([
    'M2-C · Milk',
    'Milk is managed like produce: products, bottle sizes, prices, photos and a daily limit per size. Bookings by date show the demand that becomes the packing list at midnight.',
    [
      ['Milk · bookings by date', milkBookings],
      ['Milk · products & limits (edit)', milkProducts],
    ],
  ]);

  /* ================= M2-D · NUTRIENT VALUES ================= */
  const nst = {
    ok: pill('Approved', 'ok'),
    draft: pill('Draft', 'warn'),
    weight: pill('Weight missing', 'warn'),
    none: pill('Not matched', 'dk'),
  };
  const nutRow = (k, name, cat, food, kcal, hls, w, st) => [
    k === 'milk'
      ? `<div class="who">${milkThumb}<div><b>${name}</b><small>${cat}</small></div></div>`
      : prod(k, name, cat),
    food,
    `<span class="mono">${kcal}</span>`,
    hls,
    `<span class="muted">${w}</span>`,
    nst[st],
    pen(),
  ];
  const nutritionBody = (hiSpinach) =>
    `${head(cr('Catalog & supply', 'Products & availability', 'Nutrition'), 'Products &amp; availability', 'Nutrient values per 100 g of the raw edible part, from IFCT 2017 (ICMR–NIN). Match each product to an IFCT food, check the values and approve them.', `${seg(['Availability', 'Nutrition'], 'Nutrition')}${btn('IFCT 2017 · loaded Fri, 11 Dec', 'sec', 'database')}`)}
<div class="kpis">${kpi('Approved', 'check', '41', 'of 61', 'Shown in the app')}${kpi('Drafts', 'pencil', '9', '', 'Waiting for review')}${kpi('Not matched', 'alert', '6', '', 'No IFCT food chosen yet')}${kpi('Weight missing', 'clock', '5', '', 'Piece or bunch sizes')}</div>
<div class="card" style="overflow:hidden;flex:1;display:flex;flex-direction:column">
  ${tabs(
    [
      ['All products', 61],
      ['Vegetables', 31],
      ['Leafy &amp; herbs', 12],
      ['Fruits', 15],
      ['Milk', 3],
    ],
    'All products',
  )}
  <div class="tbar"><div class="field" style="width:300px">${I('search', 16)}Search products or IFCT foods</div>${sel('Status: Any')}${sel('Highlights: Any')}</div>
  ${table(
    ['Product', 'IFCT food', '#kcal / 100 g', 'Highlights', 'Weight per size', 'Status', ''],
    [
      nutRow(
        'tomato',
        'Tomato – Hybrid',
        'Vegetables',
        'Tomato, ripe',
        20,
        hl('Vitamin C') + hl('Fat', 'down'),
        '500 g · 1 kg',
        'ok',
      ),
      nutRow(
        'carrot',
        'Carrot – Ooty',
        'Vegetables',
        'Carrot, orange',
        33,
        hl('Vitamin A') + hl('Fibre'),
        '500 g · 1 kg',
        'ok',
      ),
      nutRow(
        'spinach',
        'Palak (Spinach)',
        'Leafy &amp; herbs',
        'Spinach',
        24,
        hl('Iron') + hl('Folate'),
        '1 bunch ≈ 250 g',
        'draft',
      ),
      nutRow(
        'coriander',
        'Coriander Leaves',
        'Leafy &amp; herbs',
        'Coriander leaves',
        31,
        '—',
        '1 bunch · no weight yet',
        'weight',
      ),
      nutRow(
        'banana',
        'Banana – Robusta',
        'Fruits',
        'Banana, ripe, robusta',
        110,
        hl('Potassium'),
        '6 pcs ≈ 720 g',
        'ok',
      ),
      nutRow(
        'coconut',
        'Tender Coconut',
        'Fruits',
        '<span class="dim">—</span>',
        '—',
        '—',
        '1 pc',
        'none',
      ),
      nutRow(
        'milk',
        'Fresh cow milk · 1 L',
        'Milk',
        'Milk, whole, cow',
        72,
        hl('Calcium') + hl('Protein'),
        '1 L ≈ 1,030 g',
        'ok',
      ),
    ],
  )}
</div>
${note('Production stays blocked until NIN’s written permission is recorded (decision 69). Every value shown to customers carries the IFCT citation and a not-medical-advice note.', 'lock')}`.replace(
      hiSpinach
        ? '<tr><td class=""><div class="who"><div class="thumb"><img class="photo" src="../mockups/img/raw/spinach.jpg"'
        : '@@none@@',
      '<tr class="hl"><td class=""><div class="who"><div class="thumb"><img class="photo" src="../mockups/img/raw/spinach.jpg"',
    );
  const nutritionList = S('Products & availability', nutritionBody(false), H(1080));

  const ifctOpt = (on, t, s) =>
    `<div class="res ${on ? 'on' : ''}" style="padding:8px 10px">${rd(on)}<div style="flex:1;min-width:0"><b>${t}</b><small>${s}</small></div></div>`;
  const nv = (n, v, shown) => [n, `<span class="mono">${v}</span>`, `<b class="mono">${shown}</b>`];
  const nutritionDrawer = `<div class="scrim"></div><div class="drawer" style="width:520px"><div class="dh"><div><div style="font-size:18px;font-weight:700">Nutrition · Palak (Spinach)</div><div class="muted" style="font-size:12.5px;margin-top:2px">Draft · matched by Sravani R. today, 10:12 AM</div></div><span class="iconbtn">${I('x', 18)}</span></div>
<div class="db" style="gap:14px">
  <div><div class="flabel">IFCT food <b>*</b></div><div class="input focus">${I('search', 16, 'rgba(0,0,0,.5)')}<span style="flex:1">spinach</span></div>
    <div class="card" style="padding:4px;margin-top:6px">${ifctOpt(true, 'Spinach', 'Green leafy vegetables · Palak · పాలకూర')}${ifctOpt(false, 'Amaranth leaves, green', 'Green leafy vegetables · Thotakura · తోటకూర')}${ifctOpt(false, 'Fenugreek leaves', 'Green leafy vegetables · Methi · మెంతికూర')}</div></div>
  <div><div class="flabel">Values per 100 g (edible part) · shown to customers for the size they pick</div>
    <div class="card ctab" style="overflow:hidden">${table(
      ['Nutrient', '#IFCT 2017', '#In the app'],
      [
        nv('Energy', '100 kJ', '24 kcal'),
        nv('Protein', '2.1 g', '2.1 g'),
        nv('Total fat', '0.6 g', '0.6 g'),
        nv('Carbohydrate', '2.0 g', '2.0 g'),
        nv('Dietary fibre', '2.4 g', '2.4 g'),
        nv('Calcium', '74 mg', '74 mg'),
        nv('Iron', '2.9 mg', '2.9 mg'),
        nv('Vitamin C', '30 mg', '30 mg'),
      ],
    )}</div><div class="help">Energy is converted from kJ (kJ ÷ 4.184). 5 more values below: folate, β-carotene, magnesium, potassium, vitamin B12.</div></div>
  ${input('Weight of “1 bunch”', '250 g', { req: true, help: 'Used to scale values for sizes sold by piece or bunch. Weigh a few and enter the average.' })}
  <div><div class="flabel" style="display:flex;align-items:center;gap:4px">Highlights in the app (DEV rule until M2-4) · ${arw('up', 10)} high in, ${arw('down', 10)} low in</div><div>${hl('High in iron')}${hl('High in folate')}${hl('High in vitamin A')}${hl('Low in fat', 'down')}</div></div>
  ${input('Reason', '', { req: true, ph: 'For example: checked against the IFCT 2017 PDF' })}
</div><div class="df">${btn('Save draft', 'sec')}${btn('Approve values', '', 'check')}</div></div>`;
  const nutritionEdit = S(
    'Products & availability',
    nutritionBody(true),
    H(1080, { overlay: nutritionDrawer }),
  );

  FLOWS.push([
    'M2-D · Nutrient values',
    'Staff match each product to an IFCT 2017 food, enter the weight of piece and bunch sizes, and approve. The app scales the per-100 g values to the size the customer picks. Values and highlight rules here are samples.',
    [
      ['Products · nutrition', nutritionList],
      ['Edit nutrition (IFCT match)', nutritionEdit],
    ],
  ]);
})();
