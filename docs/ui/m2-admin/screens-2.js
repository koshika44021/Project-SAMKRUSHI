/* SAMKRUSHI release m2 — admin web portal mockups, part 2 (flows E–H) and the board.
 * Uses the m1 admin helpers and the m2 helpers from part 1 (window.M2H). Sample content only. */
(() => {
  const {
    DEEP,
    MUTED,
    S,
    H,
    pk,
    mk,
    hl,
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
    list,
  } = window.M2H;
  const FLOWS = window.M2F;

  /* ================= M2-E · PROCUREMENT & INVENTORY ================= */
  const grnRow = (id, po, ini, sup, place, lines, rec, acc, rej, st, at) => [
    `<b>${id}</b>`,
    `<span class="code">${po}</span>`,
    who(ini, sup, place),
    lines,
    `<span class="mono">${rec}</span>`,
    `<b class="mono">${acc}</b>`,
    rej,
    st,
    `<span class="dim">${at}</span>`,
    more(),
  ];
  const lost = (t) => `<span style="color:var(--deep);font-weight:600">${t}</span>`;
  const receiving = S(
    'Receiving & quality',
    `${head(cr('Operations', 'Receiving & quality'), 'Receiving &amp; quality', 'Receipts against purchase orders. Only the accepted quantity becomes sellable; accepted + rejected + damaged must equal received.', `${sel('Mon, 14 Dec 2026', true, 'cal')}${btn('New receipt', '', 'plus')}`)}
<div class="kpis">${kpi('Receipts today', 'cliphk', '14', '', '3 still in draft')}${kpi('Accepted', 'check', '1,146', 'kg', 'Plus 212 bunches')}${kpi('Rejected or damaged', 'alert', '38', 'kg', '3.2% of what was received')}${kpi('POs awaiting receipt', 'clipboard', '2', '', 'Expected by 7:00 AM')}</div>
<div class="card" style="overflow:hidden;flex:1;display:flex;flex-direction:column">
  ${tabs(
    [
      ['All', 14],
      ['Draft', 3],
      ['Posted', 10],
      ['Cancelled', 1],
    ],
    'All',
  )}
  <div class="tbar"><div class="field" style="width:300px">${I('search', 16)}Receipt, purchase order or supplier</div>${sel('Supplier: Any')}${sel('Has rejects: Any')}</div>
  ${table(
    [
      'Receipt',
      'Purchase order',
      'Supplier',
      '#Lines',
      '#Received',
      '#Accepted',
      '#Rejected + damaged',
      'Status',
      'Received',
      '',
    ],
    [
      grnRow(
        'GRN-000216',
        'PO-000251',
        'VR',
        'Venkat Reddy',
        'Shabad',
        1,
        '60 kg',
        '—',
        '—',
        pill('Draft', 'warn'),
        '6:10 AM',
      ),
      grnRow(
        'GRN-000215',
        'PO-000250',
        'LN',
        'Laxmi Narayana',
        'Moinabad',
        2,
        '96 kg',
        '—',
        '—',
        pill('Draft', 'warn'),
        '6:02 AM',
      ),
      grnRow(
        'GRN-000214',
        'PO-000248',
        'RG',
        'Ramesh Goud',
        'Chevella',
        3,
        '186 kg',
        '178 kg',
        lost('8 kg'),
        pill('Posted', 'ok'),
        '5:42 AM',
      ),
      grnRow(
        'GRN-000213',
        'PO-000247',
        'PR',
        'Padma Rani',
        'Shankarpally',
        2,
        '140 bunch',
        '132 bunch',
        lost('8 bunch'),
        pill('Posted', 'ok'),
        '5:31 AM',
      ),
      grnRow(
        'GRN-000212',
        'PO-000246',
        'SK',
        'Suresh K.',
        'Vikarabad',
        4,
        '312 kg',
        '312 kg',
        '0',
        pill('Posted', 'ok'),
        '5:18 AM',
      ),
      grnRow(
        'GRN-000211',
        'PO-000245',
        'MR',
        'Mallesh R.',
        'Chevella',
        2,
        '148 kg',
        '140 kg',
        lost('8 kg'),
        pill('Posted', 'ok'),
        '5:06 AM',
      ),
      grnRow(
        'GRN-000209',
        'PO-000243',
        'RG',
        'Ramesh Goud',
        'Chevella',
        1,
        '40 kg',
        '—',
        '—',
        pill('Cancelled', 'dk'),
        'Sun, 5:40 AM',
      ),
    ],
  )}
  ${pager('Showing 1–7 of 14', ['1', '2'])}
</div>`,
    H(1000),
  );

  const boxIn = (v) =>
    `<div class="input" style="height:36px;width:110px;justify-content:flex-end;font-weight:600">${v}</div>`;
  const newPO = S(
    'Procurement',
    `${head(cr('Operations', 'Procurement', 'New purchase order'), 'New purchase order', 'A purchase order records what you asked a supplier for. It doesn’t change stock; receiving does.', `${btn('Cancel', 'sec')}${btn('Save draft', 'sec')}${btn('Create and send', '', 'check')}`)}
<div style="display:grid;grid-template-columns:1fr 360px;gap:16px;flex:1;min-height:0;align-items:start">
  <div style="display:flex;flex-direction:column;gap:16px;min-width:0">
    <div class="card fsec"><h4>Supplier and date</h4><div class="fgrid" style="margin-top:12px">${input('Supplier', '<b style="font-weight:600">Ramesh Goud</b> <span class="dim">· SAM-FRM-000123 · Chevella</span>', { req: true, right: I('chevD', 16) })}${input('Expected delivery', 'Tue, 15 Dec 2026 · by 5:00 AM', { req: true, ic: 'cal' })}</div></div>
    ${card(
      'From confirmed supply',
      'Supply records for Tue, 15 Dec that are not on a purchase order yet',
      '',
      table(
        ['', 'Product', '#Already on a PO', '#Add to this PO'],
        [
          [
            cb(true),
            prod('tomato', 'Tomato – Hybrid', 'Confirmed 140 kg · phone call'),
            '0 kg',
            '<b class="mono">140 kg</b>',
          ],
          [
            cb(true),
            prod('carrot', 'Carrot – Ooty', 'Confirmed 50 kg · in person'),
            '0 kg',
            '<b class="mono">50 kg</b>',
          ],
          [cb(false), prod('beans', 'French Beans', 'Confirmed 30 kg · message'), '0 kg', '—'],
        ],
      ),
    )}
    ${card(
      'Lines',
      '2 lines',
      '<span class="link2">+ Add a line</span>',
      table(
        ['Product', 'Quantity', 'Unit', 'Unit cost', '#Line total', ''],
        [
          [
            prod('tomato', 'Tomato – Hybrid', 'From confirmed supply'),
            boxIn('140'),
            'kg',
            boxIn('₹18.00'),
            '<b class="mono">₹2,520</b>',
            I('x', 16, 'rgba(0,0,0,.45)'),
          ],
          [
            prod('carrot', 'Carrot – Ooty', 'From confirmed supply'),
            boxIn('50'),
            'kg',
            boxIn('₹22.00'),
            '<b class="mono">₹1,100</b>',
            I('x', 16, 'rgba(0,0,0,.45)'),
          ],
        ],
      ),
    )}
  </div>
  <div style="display:flex;flex-direction:column;gap:16px">
    ${card(
      'Summary',
      '',
      '',
      kvs([
        ['Lines', '2'],
        ['Quantity', '190 kg'],
        ['Value', '₹3,620'],
        ['Status after saving', 'Draft'],
      ]),
    )}
    ${note('Unit costs are entered by staff and feed product cost in Reports. The costs here are DEV samples.')}
  </div>
</div>`,
    H(1000),
  );

  const poLine = (k, name, ord, rec, acc, rej, cost, val, st) => [
    prod(k, name, ''),
    `<span class="mono">${ord}</span>`,
    `<span class="mono">${rec}</span>`,
    `<b class="mono">${acc}</b>`,
    `<span class="mono">${rej}</span>`,
    `<span class="mono">${cost}</span>`,
    `<span class="mono">${val}</span>`,
    st,
  ];
  const poDetail = S(
    'Procurement',
    `${head(cr('Operations', 'Procurement', 'PO-000248'), 'PO-000248', 'Ramesh Goud · expected Mon, 14 Dec by 5:00 AM · sent Sun, 13 Dec, 6:40 PM', `${btn('Cancel PO', 'sec', 'x')}${btn('Close PO', 'sec', 'check')}${btn('Receive goods', '', 'download')}`)}
<div style="display:grid;grid-template-columns:1fr 360px;gap:16px;flex:1;min-height:0;align-items:start">
  <div style="display:flex;flex-direction:column;gap:16px;min-width:0">
    ${card(
      'Lines',
      '3 lines · ordered value ₹4,480',
      pill('Partly received', 'warn'),
      table(
        [
          'Product',
          '#Ordered',
          '#Received',
          '#Accepted',
          '#Rejected + damaged',
          '#Unit cost',
          '#Value',
          'Status',
        ],
        [
          poLine(
            'tomato',
            'Tomato – Hybrid',
            '120 kg',
            '118 kg',
            '112 kg',
            '6 kg',
            '₹18.00',
            '₹2,160',
            pill('Received', 'ok'),
          ),
          poLine(
            'carrot',
            'Carrot – Ooty',
            '60 kg',
            '60 kg',
            '58 kg',
            '2 kg',
            '₹22.00',
            '₹1,320',
            pill('Received', 'ok'),
          ),
          poLine(
            'beans',
            'French Beans',
            '25 kg',
            '8 kg',
            '8 kg',
            '0 kg',
            '₹40.00',
            '₹1,000',
            pill('Short 17 kg', 'warn'),
          ),
        ],
      ),
    )}
    ${card('Receipts', '', '', table(['Receipt', 'Received', '#Received', '#Accepted', 'By', 'Status'], [['<b>GRN-000214</b>', 'Mon, 14 Dec, 5:42 AM', '186 kg', '<b>178 kg</b>', who('SR', 'Sravani R.', 'Operations'), pill('Posted', 'ok')]]))}
    ${note('French Beans arrived 17 kg short. An operations exception was raised for the 6 packs that need beans.', 'alert')}
  </div>
  <div style="display:flex;flex-direction:column;gap:16px">
    ${card('Supplier', '', '', `<div style="padding:0 18px 16px">${who('RG', 'Ramesh Goud', 'SAM-FRM-000123 · Chevella')}<div style="margin-top:8px">${kv('Phone', '+91 98480 31212')}${kv('Supplier type', 'Farmer')}</div></div>`)}
    ${card('History', '', '', `<div style="padding:4px 18px 16px">${tstep('Created from supply records', 'Sun, 13 Dec, 6:10 PM · Anil Kumar', 'done')}${tstep('Sent to the supplier', '6:40 PM', 'done')}${tstep('Goods received', 'Mon, 14 Dec, 5:42 AM · GRN-000214', 'done')}${tstep('Shortfall exception raised', '5:44 AM', 'now')}${tstep('Closed', '', 'up', true)}</div>`)}
  </div>
</div>`,
    H(1000),
  );

  const mv = (t, what, qty, ref, by, out) => [
    `<span class="dim">${t}</span>`,
    what,
    `<b class="mono" style="color:${out ? '#000' : DEEP}">${qty}</b>`,
    `<span class="code">${ref}</span>`,
    by,
  ];
  const mp = () => who('MP', 'Mounika P.', 'Packing');
  const batch = S(
    'Inventory & batches',
    `${head(cr('Operations', 'Inventory & batches', 'SAM-B-000612'), 'SAM-B-000612', 'Tomato – Hybrid · from GRN-000214 (Ramesh Goud) · received Mon, 14 Dec, 5:42 AM', `${btn('Adjust stock', 'sec', 'pencil')}${btn('Hold batch', 'sec', 'pause')}${btn('Recall', 'danger', 'alert')}`)}
<div class="kpis">${kpi('Accepted', 'check', '112', 'kg', '6 kg rejected at receiving')}${kpi('Packed', 'package', '44', 'kg', 'Into 37 packs')}${kpi('On hand', 'layers', '66', 'kg', '38 kg reserved for packs')}${kpi('Written off', 'alert', '2', 'kg', 'Damage')}</div>
<div style="display:grid;grid-template-columns:1fr 380px;gap:16px;flex:1;min-height:0;align-items:start">
  ${card(
    'Stock movements',
    'Append-only; every change has a reason',
    sel('Type: All'),
    table(
      ['Time', 'Movement', '#Quantity', 'Reference', 'By'],
      [
        mv(
          '5:42 AM',
          'Receipt accepted',
          '+112 kg',
          'GRN-000214',
          who('SR', 'Sravani R.', 'Operations'),
        ),
        mv('5:58 AM', 'Packed into packs', '−30 kg', '25 packs', mp(), true),
        mv('6:12 AM', 'Packed into packs', '−14 kg', '12 packs', mp(), true),
        mv('6:20 AM', 'Damage write-off · crushed in a crate', '−2 kg', 'ADJ-000093', mp(), true),
      ],
    ),
  )}
  ${card(
    'Batch',
    '',
    pill('Active', 'ok'),
    kvs([
      ['Product', 'Tomato – Hybrid'],
      ['Supplier', 'Ramesh Goud'],
      ['Receipt', 'GRN-000214'],
      ['Quality', 'Accepted 112 kg · rejected 6 kg'],
      ['Sell-by', 'Not tracked (no sell-by policy)'],
      ['Reserved', '38 kg · 31 packs for Tue, 15 Dec'],
    ]),
  )}
</div>`,
    H(1000),
  );

  const exRow = (t, s, type, affects, when, owner, st, act) => [
    `<b>${t}</b><div class="dim" style="font-size:12px">${s}</div>`,
    type,
    affects,
    `<span class="dim">${when}</span>`,
    owner,
    st,
    act,
  ];
  const opts = (on) => seg(['Short-pack and refund', 'Use other stock'], on);
  const exceptions = S(
    'Exceptions',
    `${head(cr('Operations', 'Exceptions'), 'Exceptions', 'Problems that need a person: supply shortfalls, rejects that affect orders, short packs and recalls. Nothing changes an order silently.', btn('Export', 'sec', 'download'))}
<div class="card" style="overflow:hidden">
  ${tabs(
    [
      ['Open', 3],
      ['Resolved today', 5],
      ['All', 128],
    ],
    'Open',
  )}
  ${table(
    ['Exception', 'Type', 'Affects', 'Raised', 'Owner', 'Status', ''],
    [
      exRow(
        'French Beans short by 17 kg',
        'PO-000248 · Ramesh Goud',
        pill('Supply shortfall', 'warn', false),
        '6 orders · 6 packs',
        '5:44 AM',
        who('SR', 'Sravani R.', 'Operations'),
        pill('Open', 'go'),
        btn('Resolve', 'sec sm'),
      ),
      exRow(
        'Palak damaged on receipt',
        'GRN-000213 · 8 bunch',
        pill('Damaged', 'warn', false),
        '2 orders · 2 packs',
        '5:33 AM',
        mp(),
        pill('Open', 'go'),
        btn('Resolve', 'sec sm'),
      ),
      exRow(
        'Short pack · #SK-104631',
        '5-day pack · Coriander 0 of 1',
        pill('Short pack', 'out', false),
        'Refund ₹12 raised',
        '5:21 AM',
        mp(),
        pill('Waiting for refund', 'warn'),
        btn('Open', 'sec sm'),
      ),
    ],
  )}
</div>
${card(
  'French Beans short by 17 kg',
  'Choose how to handle each affected pack. The customer sees the outcome on their order.',
  btn('Apply to all', 'sec sm'),
  table(
    ['Order', 'Pack', '#Beans in the pack', 'How to handle it', ''],
    [
      [
        '<b>#SK-104622</b>',
        pk('3-day', 5),
        '250 g',
        opts('Short-pack and refund'),
        btn('Apply', 'sm'),
      ],
      ['<b>#SK-104627</b>', pk('1-week', 9), '500 g', opts('Use other stock'), btn('Apply', 'sm')],
      [
        '<b>#SK-104633</b>',
        pk('5-day', 6),
        '250 g',
        opts('Short-pack and refund'),
        btn('Apply', 'sm'),
      ],
    ],
  ),
)}`,
    H(1000),
  );

  FLOWS.push([
    'M2-E · Procurement & inventory',
    'Pages that had no m1 mockup, built with the same components: receiving list, new purchase order, purchase order detail, batch detail and exceptions.',
    [
      ['Receiving & quality', receiving],
      ['New purchase order', newPO],
      ['Purchase order detail', poDetail],
      ['Batch detail', batch],
      ['Exceptions', exceptions],
    ],
  ]);

  /* ================= M2-F · CUSTOMERS & FINANCE ================= */
  const CUST_TABS = [
    ['All customers', '1,284'],
    ['Milk bookings', 186],
    ['Wallet balance', 212],
    ['Account deletions', 3],
  ];
  const stp = (n, label, fail) =>
    `<div style="display:flex;flex-direction:column;gap:5px"><span class="steps">${[0, 1, 2, 3, 4]
      .map((i) => `<i class="${i < n ? 'd' : i === n && fail ? 'f' : ''}"></i>`)
      .join('')}</span><span class="dim" style="font-size:11.5px">${label}</span></div>`;
  const otp = pill('Phone code', 'ok', false);
  const deletions = S(
    'Customers',
    `${head(cr('Customers', 'Account deletions'), 'Customers', 'Deletion requests from the app and from the public delete-account page. Anonymised data can’t be restored, so every step is audited.', btn('Export', 'sec', 'download'))}
<div class="card" style="overflow:hidden">
  ${tabs(CUST_TABS, 'Account deletions')}
  ${table(
    ['Customer', 'Requested', 'Verified', 'Blockers', 'Progress', 'Status', ''],
    [
      [
        who('KK', 'Kiran Kumar', '+91 81210 77450'),
        'Today, 7:40 PM · app',
        otp,
        '<span class="dim">None</span>',
        stp(0, 'Waiting for approval'),
        pill('Needs approval', 'warn'),
        btn('Approve', 'sm'),
      ],
      [
        who('AN', 'Anitha N.', '+91 99123 40871'),
        'Sun, 13 Dec · web page',
        otp,
        `${pill('Wallet ₹96', 'warn', false)}<div class="dim" style="font-size:11.5px;margin-top:4px">Milk booked till 20 Dec</div>`,
        stp(0, 'Can’t start yet'),
        pill('Blocked', 'dk'),
        btn('Contact', 'sec sm'),
      ],
      [
        who('RM', 'Ravi M.', '+91 90000 22451'),
        'Fri, 11 Dec · app',
        otp,
        '<span class="dim">None</span>',
        stp(3, 'Sign-in removal failed', true),
        pill('Retry needed', 'warn'),
        btn('Finish', 'sm'),
      ],
      [
        who('C#', 'Customer #C-0391', 'Anonymised'),
        'Thu, 10 Dec · app',
        otp,
        '<span class="dim">None</span>',
        stp(5, 'Completed'),
        pill('Completed', 'mute'),
        '',
      ],
    ],
  )}
  <div style="padding:12px 18px;border-top:1px solid var(--line);font-size:12px" class="dim">Steps: approve · anonymise profile, addresses and family · remove support photos · remove sign-in · complete</div>
</div>
${note('Deletion waits while an order or a milk booking is active, a refund is pending (decision 46) or the wallet holds money (decision 82). Staff pay the balance to the customer outside the app and record the payout in Payments & refunds › Wallets; the ledger stays visible after deletion.')}`,
  );

  const PAY_TABS = [
    ['Payments'],
    ['Refunds', 4],
    ['Payment exceptions', 2],
    ['COD cash'],
    ['Wallets', 212],
  ];
  const payHead = (crumb, acts) =>
    head(
      cr('Finance', 'Payments & refunds', crumb),
      'Payments &amp; refunds',
      'Online payments through Razorpay, refunds, cash on delivery and customer wallets.',
      acts,
    );
  const tabCard = (on) => `<div class="card" style="overflow:hidden">${tabs(PAY_TABS, on)}</div>`;
  const codRow = (ini, name, n, exp, dep, diff, st, act) => [
    who(ini, name, 'Rider'),
    n,
    `<b class="mono">${exp}</b>`,
    `<span class="mono">${dep}</span>`,
    diff,
    st,
    act,
  ];
  const cod = S(
    'Payments & refunds',
    `${payHead('COD cash', sel('Mon, 14 Dec 2026', true, 'cal'))}
${tabCard('COD cash')}
${note('Cash on delivery is off (decision 32), so customers can’t choose it. This page records cash for COD orders placed while it is switched on; the numbers here are DEV samples.')}
<div class="kpis">${kpi('Cash expected', 'banknote', '₹2,148', '', '9 COD orders delivered')}${kpi('Deposited', 'check', '₹1,890', '', '2 of 3 riders')}${kpi('Not deposited yet', 'alert', '₹258', '', 'Suresh B.')}${kpi('Day status', 'cal', 'Open', '', 'Close it once every rider has deposited')}</div>
${card(
  'Rider deposits · Mon, 14 Dec',
  '',
  btn('Close day', 'dark', 'lock'),
  table(
    ['Rider', '#COD orders', '#Expected', '#Deposited', '#Difference', 'Status', ''],
    [
      codRow(
        'RT',
        'Ravi Teja',
        4,
        '₹968',
        '₹968',
        '<span class="mono">₹0</span>',
        pill('Deposited', 'ok'),
        '',
      ),
      codRow(
        'SM',
        'Mahesh S.',
        3,
        '₹922',
        '₹922',
        '<span class="mono">₹0</span>',
        pill('Deposited', 'ok'),
        '',
      ),
      codRow(
        'SB',
        'Suresh B.',
        2,
        '₹258',
        '—',
        '<b class="mono" style="color:var(--deep)">₹258</b>',
        pill('Not deposited', 'warn'),
        btn('Record deposit', 'sm'),
      ),
    ],
  ),
)}`,
  );

  const wRow = (ini, name, bal, cred, used, last, on) => [
    who(ini, name, last, on ? 'dk' : 'lt'),
    `<b class="mono">${bal}</b>`,
    `<span class="mono">${cred}</span>`,
    `<span class="mono">${used}</span>`,
    more(),
  ];
  const led = (when, t, ref, amt, plus, after) => [
    `<span class="dim">${when}</span>`,
    `<b style="font-weight:600">${t}</b><div class="dim" style="font-size:12px">${ref}</div>`,
    `<b class="mono" style="color:${plus ? DEEP : '#000'}">${plus ? '+' : '−'}₹${amt}</b>`,
    `<span class="mono">₹${after}</span>`,
  ];
  const walletsBody = `${payHead('Wallets', btn('Export', 'sec', 'download'))}
${tabCard('Wallets')}
<div class="kpis">${kpi('Total balance', 'wallet', '₹14,620', '', '212 customers')}${kpi('Credited this week', 'refresh', '₹3,184', '', '48 cancelled milk days')}${kpi('Used this week', 'milk', '₹1,962', '', 'On 31 milk bookings')}${kpi('Staff adjustments', 'pencil', '2', '', 'This month, each with a reason')}</div>
<div style="display:grid;grid-template-columns:1fr 540px;gap:16px;flex:1;min-height:0;align-items:start">
  ${card(
    'Customer wallets',
    '',
    sel('Sort: Balance'),
    table(
      ['Customer', '#Balance', '#Credited (30 days)', '#Used (30 days)', ''],
      [
        wRow('PR', 'Priya Reddy', '₹64', '₹162', '₹98', 'Today, 9:12 PM', true),
        wRow('DS', 'Divya Sharma', '₹128', '₹128', '₹0', 'Sun, 13 Dec'),
        wRow('AN', 'Anitha N.', '₹96', '₹96', '₹0', 'Sun, 13 Dec'),
        wRow('SK', 'Sowmya Kiran', '₹34', '₹68', '₹34', 'Sat, 12 Dec'),
        wRow('LP', 'Lakshmi Prasad', '₹0', '₹64', '₹64', 'Fri, 11 Dec'),
      ],
    ),
  )}
  ${card(
    'Priya Reddy · ₹64',
    'Ledger, newest first',
    btn('Adjust balance', 'sec sm', 'pencil'),
    table(
      ['When', 'Entry', '#Amount', '#Balance'],
      [
        led('Today, 9:12 PM', 'Milk cancelled · Wed, 16 Dec', '#MK-2041 · 1 × 1 L', 64, true, 64),
        led('Fri, 11 Dec', 'Used for a booking', '#MK-2041', 98, false, 0),
        led('Mon, 7 Dec', 'Milk cancelled · Tue, 8 Dec', '#MK-1988 · 1 × 1 L', 64, true, 98),
        led('Sat, 5 Dec', 'Milk cancelled · Sun, 6 Dec', '#MK-1988 · 1 × 500 ml', 34, true, 34),
      ],
    ) +
      `<div style="padding:12px 18px">${note('The balance is the sum of the ledger and entries are never edited. Adjustments need the finance or super admin role and a reason.')}</div>`,
  )}
</div>
${note('Wallet rules (decisions 81–82): the balance pays for packs and milk, never expires and customers can’t withdraw it. When a balance has to be paid out, SAMKRUSHI pays the customer outside the app and staff record it as a payout. A customer can’t delete their account until the wallet is ₹0.')}`;
  const wallets = S('Payments & refunds', walletsBody, H(1000));
  const walletDrawer = `<div class="scrim"></div><div class="drawer"><div class="dh"><div><div style="font-size:18px;font-weight:700">Adjust wallet · Priya Reddy</div><div class="muted" style="font-size:12.5px;margin-top:2px">Balance ₹64 · every change needs a reason and is audited</div></div><span class="iconbtn">${I('x', 18)}</span></div>
<div class="db">
  <div><div class="flabel">Type <b>*</b></div><span class="seg" style="width:100%;display:flex">${['Add credit', 'Record payout'].map((t, i) => `<span class="${i === 0 ? 'on' : ''}" style="flex:1;text-align:center">${t}</span>`).join('')}</span></div>
  ${input('Amount', '₹64.00', { req: true, cls: 'focus' })}
  ${input('For', '#MK-2041 · Tue, 15 Dec · 1 × 1 L · delivery failed', { ic: 'milk', right: I('chevD', 16) })}
  ${input('Reason', 'Customer wasn’t reachable at 6:52 AM and asked for the amount in the wallet', { req: true })}
  <div class="card" style="padding:4px 16px">${kv('Balance now', '₹64')}${kv('Balance after', '₹128')}</div>
  ${note('Credits pay for packs and milk, never expire and can’t be withdrawn. Use Record payout when SAMKRUSHI pays a balance to the customer outside the app, for example before an account deletion.')}
</div><div class="df">${btn('Cancel', 'sec')}${btn('Add ₹64 credit', '', 'check')}</div></div>`;
  const walletAdjust = S('Payments & refunds', walletsBody, H(1000, { overlay: walletDrawer }));

  const REPORTS = [
    ['Daily sales', 'chart'],
    ['Product sales', 'leaf'],
    ['Packs', 'package', true],
    ['Milk and wallet', 'milk', true],
    ['Refunds &amp; cancellations', 'refresh'],
    ['Payments', 'wallet'],
    ['Wastage &amp; damage', 'alert'],
    ['Supplier purchases', 'clipboard'],
    ['Repeat customers', 'users'],
    ['Expenses', 'banknote'],
  ];
  const repNav = (on) =>
    `<div class="card" style="padding:10px;align-self:start">${REPORTS.map(
      ([t, ic, nw]) =>
        `<div class="side" style="width:auto;border:0;background:none"><div class="it ${t === on ? 'on' : ''}" style="height:40px">${I(ic, 17, t === on ? DEEP : MUTED)}${t}${nw ? newTag : ''}</div></div>`,
    ).join('')}</div>`;
  const ds = (d, o, p, b, net, cost, exp, con) => [
    `<b>${d}</b>`,
    o,
    p,
    b,
    `<span class="mono">${net}</span>`,
    `<span class="mono">${cost}</span>`,
    `<span class="mono">${exp}</span>`,
    `<b class="mono">${con}</b>`,
  ];
  const reports = S(
    'Reports',
    `${head(cr('Finance', 'Reports', 'Daily sales'), 'Reports', 'Figures are estimates until the definitions are confirmed with the accountant (decision 53). Every report exports to CSV.', `${sel('8 – 14 Dec 2026', true, 'cal')}${btn('Export CSV', 'sec', 'download')}`)}
<div style="display:grid;grid-template-columns:250px 1fr;gap:16px;flex:1;min-height:0;align-items:start">${repNav('Daily sales')}
<div style="display:flex;flex-direction:column;gap:16px;min-width:0">
  <div class="kpis">${kpi('Net sales', 'wallet', '₹3,95,280', '', '8 – 14 Dec')}${kpi('Delivered orders', 'cart', '1,612', '', '7 days')}${kpi('Packs', 'package', '2,167', '', '1.3 per order')}${kpi('Milk bottles', 'milk', '2,711', '', '7 days')}</div>
  ${card(
    'Daily sales · by delivery date',
    'Estimated contribution = net sales − product cost − expenses',
    '',
    table(
      [
        'Delivery date',
        '#Orders',
        '#Packs',
        '#Milk bottles',
        '#Net sales',
        '#Product cost',
        '#Expenses',
        '#Est. contribution',
      ],
      [
        ds('Tue, 8 Dec', 221, 296, 380, '₹54,320', '₹31,480', '₹6,200', '₹16,640'),
        ds('Wed, 9 Dec', 214, 287, 372, '₹52,940', '₹30,710', '₹6,050', '₹16,180'),
        ds('Thu, 10 Dec', 230, 309, 391, '₹56,110', '₹32,540', '₹6,300', '₹17,270'),
        ds('Fri, 11 Dec', 236, 318, 398, '₹57,860', '₹33,600', '₹6,420', '₹17,840'),
        ds('Sat, 12 Dec', 252, 342, 405, '₹61,840', '₹35,870', '₹6,900', '₹19,070'),
        ds('Sun, 13 Dec', 239, 321, 377, '₹58,230', '₹33,780', '₹6,610', '₹17,840'),
        ds('Mon, 14 Dec', 220, 294, 388, '₹53,980', '₹31,300', '₹6,180', '₹16,500'),
        [
          '<b>Total</b>',
          '<b>1,612</b>',
          '<b>2,167</b>',
          '<b>2,711</b>',
          '<b class="mono">₹3,95,280</b>',
          '<b class="mono">₹2,29,280</b>',
          '<b class="mono">₹44,660</b>',
          '<b class="mono">₹1,21,340</b>',
        ],
      ],
    ),
  )}
  ${note('Packs and Milk and wallet are proposed new reports for m2; their columns come with the M2-5 and M2-6 designs.')}
</div></div>`,
    H(1090),
  );

  const xr = (cat, d, amt, paid, by) => [
    pill(cat, 'mute', false),
    d,
    `<b class="mono">${amt}</b>`,
    paid,
    by,
    pen(),
  ];
  const expenses = S(
    'Reports',
    `${head(cr('Finance', 'Reports', 'Expenses'), 'Reports', 'Daily operating costs. They feed estimated contribution in Daily sales; the categories are DEV until the accountant confirms them.', `${sel('Mon, 14 Dec 2026', true, 'cal')}${btn('Add expense', '', 'plus')}`)}
<div style="display:grid;grid-template-columns:250px 1fr;gap:16px;flex:1;min-height:0;align-items:start">${repNav('Expenses')}
<div style="display:flex;flex-direction:column;gap:16px;min-width:0">
  <div class="kpis">${kpi('Today', 'banknote', '₹6,180', '', '5 entries')}${kpi('This week', 'cal', '₹44,660', '', '8 – 14 Dec')}${kpi('This month', 'chart', '₹88,240', '', '1 – 14 Dec')}${kpi('Per delivered order', 'cart', '₹28', '', 'This week')}</div>
  ${card(
    'Mon, 14 Dec',
    '5 entries',
    '',
    table(
      ['Category', 'Description', '#Amount', 'Paid by', 'Added by', ''],
      [
        xr('Rider wages', 'Daily wages · 4 riders', '₹2,800', 'Cash', 'Anil Kumar'),
        xr('Fuel', 'Fuel · 3 bikes', '₹1,450', 'Cash', 'Anil Kumar'),
        xr('Packing material', 'Pack labels and carry bags', '₹980', 'UPI', 'Sravani R.'),
        xr('Transport', 'Tempo hire · Shabad pickup', '₹600', 'UPI', 'Sravani R.'),
        xr('Ice and cold storage', 'Ice for the milk crates', '₹350', 'Cash', 'Mounika P.'),
      ],
    ),
  )}
</div></div>`,
    H(1090),
  );

  FLOWS.push([
    'M2-F · Customers & finance',
    'Account deletions sit under Customers. COD cash and the new Wallets tab sit under Payments & refunds; Expenses sits under Reports.',
    [
      ['Account deletions', deletions],
      ['COD cash', cod],
      ['Wallets', wallets],
      ['Wallets · adjust balance (drawer)', walletAdjust],
      ['Reports · daily sales', reports],
      ['Reports · expenses', expenses],
    ],
  ]);

  /* ================= M2-G · ADMIN ================= */
  const job = (name, what, sched, last, result, next, nw) => [
    `<b>${name}</b>${nw ? newTag : ''}<div class="dim" style="font-size:12px">${what}</div>`,
    sched,
    `<span class="dim">${last}</span>`,
    result,
    `<span class="dim">${next}</span>`,
  ];
  const prob = (ic, t, s, right) =>
    `<div class="pl">${ibox(ic, 34)}<div style="flex:1;min-width:0"><b style="font-size:13.5px;font-weight:600">${t}</b><div class="dim" style="font-size:12px">${s}</div></div>${right}</div>`;
  const health = S(
    'System health',
    `${head(cr('Admin', 'System health'), 'System health', 'Checks run every 5 minutes. A failing check also shows on Overview and in staff notifications.', btn('Run checks now', 'sec', 'refresh'))}
<div class="kpis">${kpi('Scheduled jobs', 'clock', '7', 'of 7', 'Ran on time in the last hour')}${kpi('Failed notifications', 'bell', '3', '', 'Last hour · push')}${kpi('Stuck payments', 'wallet', '0', '', 'Waiting more than 15 min')}${kpi('Support backlog', 'inbox', '5', '', 'Chats waiting more than 2 h')}</div>
${card(
  'Scheduled jobs',
  'pg_cron jobs on the database; each run is recorded in the job log',
  '',
  table(
    ['Job', 'Schedule', 'Last run', 'Result', 'Next run'],
    [
      job(
        'expire-reservations',
        'Releases stock held for unpaid orders',
        'Every minute',
        '9:29 PM',
        pill('OK', 'ok'),
        '9:30 PM',
      ),
      job(
        'reconcile-payments',
        'Checks Razorpay for missed payment events',
        'Every 5 minutes',
        '9:25 PM',
        pill('OK', 'ok'),
        '9:30 PM',
      ),
      job(
        'dispatch-outbox',
        'Sends push and SMS notifications',
        'Every minute',
        '9:29 PM',
        pill('3 failed', 'warn'),
        '9:30 PM',
      ),
      job(
        'sweep-orphan-objects',
        'Finds uploads nothing points to',
        'Daily, 3:00 AM',
        '3:00 AM',
        pill('OK', 'ok'),
        'Tue, 3:00 AM',
      ),
      job(
        'close-milk-bookings',
        'Freezes the next day’s milk list at midnight',
        'Daily, 12:00 AM',
        '12:00 AM · 388 bottles',
        pill('OK', 'ok'),
        'Tue, 12:00 AM',
        true,
      ),
      job(
        'pack-reminders',
        'Sends the “your pack ends today” push',
        'Daily, 8:30 AM',
        '8:30 AM · 41 sent',
        pill('OK', 'ok'),
        'Tue, 8:30 AM',
        true,
      ),
      job(
        'wallet-check',
        'Compares wallet balances with the ledger',
        'Hourly',
        '9:00 PM',
        pill('OK', 'ok'),
        '10:00 PM',
        true,
      ),
    ],
  ),
)}
${card('Problems', '2 open', '', list([prob('bell', '3 push notifications failed', 'Expo reported the devices as no longer registered, so the 3 tokens were revoked. No action needed unless it keeps happening.', pill('Warning', 'warn')), prob('inbox', '5 support chats waiting more than 2 hours', 'The oldest has waited 3 h 10 min.', btn('Open support', 'sec sm'))]))}`,
    H(1090),
  );

  const SETTINGS = [
    ['Store &amp; contacts', 'inbox'],
    ['Service zones &amp; PINs', 'pin'],
    ['Delivery slots', 'clock'],
    ['Fees &amp; limits', 'wallet'],
    ['Packs', 'package', true],
    ['Nutrition targets', 'sparkles', true],
    ['Policies', 'file'],
    ['Pause deliveries', 'pause'],
  ];
  const setNav = (on) =>
    `<div class="card" style="padding:10px;align-self:start">${SETTINGS.map(
      ([t, ic, nw]) =>
        `<div class="side" style="width:auto;border:0;background:none"><div class="it ${t === on ? 'on' : ''}" style="height:40px">${I(ic, 17, t === on ? DEEP : MUTED)}${t}${nw ? newTag : ''}</div></div>`,
    ).join('')}</div>`;
  /* settings pages grow with their content (no fixed frame height) */
  const settingsPage = (on, crumb, right) =>
    S(
      'Settings',
      `${head(cr('Admin', 'Settings', crumb), 'Settings', 'Changes apply immediately and are audited. Production values need founder approval.', '')}<div style="display:grid;grid-template-columns:240px 1fr;gap:16px;flex:1;min-height:0;align-items:start">${setNav(on)}<div style="display:flex;flex-direction:column;gap:16px;min-width:0">${right}</div></div>`,
      { tall: true },
    );

  const feesSettings = settingsPage(
    'Fees &amp; limits',
    'Fees & limits',
    list([
      card(
        'Checkout',
        'The server uses these for every quote; customers see the result at checkout.',
        btn('History', 'sec sm', 'history'),
        list([
          setrow('Delivery fee', 'Flat, per order (decision 31)', '₹50 · prototype'),
          setrow(
            'Minimum order',
            'Orders below this can’t be placed (decision 30)',
            '₹0 · prototype',
          ),
          setrow(
            'Payment hold',
            'Stock and slot are held while the customer pays (decision 33)',
            '15 minutes',
          ),
          setrow(
            'Prices and tax',
            'Tax-inclusive; GST isn’t configured until the CA confirms it',
            'Prices include taxes',
          ),
          setrow('Cash on delivery', 'Off for every zone (decision 32)', sw(false), false),
        ]),
      ),
      card(
        `Packs at checkout ${newTag}`,
        '',
        '',
        list([
          setrow(
            'Several packs in one order',
            'Ticked packs share one payment, one slot and one delivery fee (decision 78)',
            'One order',
            false,
          ),
          setrow('Pack price', 'Sum of the items in the pack (decision 67)', 'Sum of items', false),
        ]),
      ),
      card(
        `Milk ${newTag}`,
        '',
        '',
        list([
          setrow(
            'Booking window',
            'From tomorrow up to the same date next month (decision 73)',
            '1 month',
          ),
          setrow(
            'Cutoff',
            'Book, change or cancel a day until midnight before it (decision 74)',
            '11:59 PM',
          ),
          setrow(
            'Cancelled days',
            'Credited to the customer’s SAMKRUSHI wallet (decision 75)',
            'Wallet',
            false,
          ),
          setrow(
            'Failed delivery',
            'Staff call the customer and redeliver, or credit the day to the wallet (decision 80)',
            'Redeliver',
            false,
          ),
        ]),
      ),
      card(
        `Wallet and delivery code ${newTag}`,
        '',
        '',
        list([
          setrow('Wallet pays for', 'Packs and milk (decision 81)', 'Packs and milk', false),
          setrow('Expiry', 'Wallet balances never expire', 'None', false),
          setrow(
            'Withdrawal',
            'Customers can’t withdraw; SAMKRUSHI pays a balance out itself and staff record the payout',
            'Not offered',
            false,
          ),
          setrow(
            'Account deletion',
            'Blocked until the wallet is ₹0; the app tells the customer why (decision 82)',
            'Wallet must be ₹0',
            false,
          ),
          setrow(
            'Delivery code',
            'One 4-digit code per customer per delivery; a pack and milk together share it (decision 79)',
            '4 digits',
            false,
          ),
        ]),
      ),
      note('Each change asks for a reason and appears in Audit history.'),
    ]),
  );

  const packSettings = settingsPage(
    'Packs',
    'Packs',
    list([
      card(
        'Pack types',
        'Customers choose one of these on Home. Each pack is one delivery.',
        btn('Add pack type', 'sec sm', 'plus'),
        table(
          ['Pack', '#Days', 'Default', 'Shown in the app', 'Price', 'Suggestions', ''],
          [
            ['<b>3-day pack</b>', 3, rd(true), sw(true), 'Sum of items', pill('On', 'ok'), pen()],
            ['<b>5-day pack</b>', 5, rd(false), sw(true), 'Sum of items', pill('On', 'ok'), pen()],
            ['<b>1-week pack</b>', 7, rd(false), sw(true), 'Sum of items', pill('On', 'ok'), pen()],
          ],
        ),
      ),
      card(
        'Pack reminder',
        'One push notification when a pack’s days are over (decision 68)',
        '',
        list([
          setrow('Send on', 'The morning of the pack’s last day', '8:30 AM'),
          setrow('Message', '“Your 3-day pack ends today”', 'Edit text'),
          setrow('Sent to', 'Customers who allowed notifications', 'Push only', false),
        ]),
      ),
      card(
        '“Fill my pack” suggestions',
        'Nutrition targets × family members × pack days',
        '',
        list([
          setrow(
            'Coverage meter',
            'Vegetables and fruit in grams, on Home and in My packs',
            sw(true),
            false,
          ),
          setrow(
            '“Fill my pack”',
            'Adds suggested items; the customer can untick any of them',
            sw(true),
            false,
          ),
          setrow(
            'Items it may suggest',
            'In stock for the delivery date',
            'Vegetables, leafy greens, fruit',
          ),
        ]),
      ),
      note(
        'Pack pricing rules (fixed price, discounts, minimum or maximum) are open decisions. For now a pack costs the sum of its items.',
      ),
    ]),
  );

  const nutritionSettings = settingsPage(
    'Nutrition targets',
    'Nutrition targets',
    list([
      card(
        'Daily amounts by age group',
        'Grams per person per day for pack suggestions, from the ICMR–NIN summary you shared (Dietary Guidelines for Indians 2024). Check each value against the source before approving.',
        btn('History', 'sec sm', 'history'),
        table(
          ['NIN age group', 'App group', '#Vegetables', '#Fruit', '#Milk & curd', 'Status', ''],
          [
            [
              '<b>1–3 years</b>',
              'Child',
              '<b class="mono">150 g</b>',
              '<b class="mono">75–100 g</b>',
              '500 ml',
              pill('To verify', 'warn'),
              pen(),
            ],
            [
              '<b>4–6 years</b>',
              'Child',
              '<b class="mono">250 g</b>',
              '<b class="mono">100 g</b>',
              '500 ml',
              pill('To verify', 'warn'),
              pen(),
            ],
            [
              '<b>7–12 years</b>',
              'Child',
              '<b class="mono">250–300 g</b>',
              '<b class="mono">100 g</b>',
              '500 ml',
              pill('To verify', 'warn'),
              pen(),
            ],
            [
              '<b>13–17 years</b>',
              'Teen',
              '<b class="mono">400 g</b>',
              '<b class="mono">100 g</b>',
              '500 ml',
              pill('To verify', 'warn'),
              pen(),
            ],
            [
              '<b>18 years and above</b>',
              'Adult',
              '<b class="mono">400 g</b>',
              '<b class="mono">100 g</b>',
              '300 ml',
              pill('Needs approval', 'warn'),
              pen(),
            ],
          ],
        ) +
          `<div style="padding:12px 18px 16px;display:flex;flex-direction:column;gap:8px">${note('The app’s Child group (0–12) spans three NIN rows, from 150 g to 300 g of vegetables a day. Decide one value for Child, or split it into 1–6 and 7–12. Babies under 1 aren’t counted (breastfeeding).')}${note('Milk amounts are shown for reference. Suggestions use vegetables and fruit only, and stay off for any age group without an approved amount.')}</div>`,
      ),
      card(
        'Nutrient highlights',
        '“High in …” labels in the app',
        '',
        list([
          setrow(
            'Rule',
            'Chosen in phase M2-4, for example the FSSAI nutrition-claim thresholds',
            pill('DEV', 'warn', false),
          ),
          setrow(
            'Arrows',
            'Green up arrow = high in, red down arrow = low in (decision 84)',
            `${I('up', 15, '#15803D', 2.8)} ${I('down', 15, '#DC2626', 2.8)}`,
            false,
          ),
          setrow(
            'Shown on',
            'Every product card, product row and product detail in the app',
            'App',
            false,
          ),
        ]),
      ),
      card(
        'IFCT 2017 data',
        'Indian Food Composition Tables, ICMR–National Institute of Nutrition',
        '',
        list([
          setrow(
            'Dataset',
            'Community digitisation, checked against the official PDF',
            'Loaded Fri, 11 Dec',
            false,
          ),
          setrow(
            'NIN permission',
            'Needed before production (decision 69)',
            pill('Pending', 'warn', false),
            false,
          ),
          setrow(
            'Disclaimer text',
            'Shown with every value: a guide only, not medical advice',
            pill('Needs approval', 'warn', false),
          ),
        ]),
      ),
    ]),
  );

  const skel = (w, head) =>
    `<div class="skel" style="width:${w}%;${head ? 'height:12px;background:var(--tint-2);margin-top:20px' : ''}"></div>`;
  const policySettings = settingsPage(
    'Policies',
    'Policies',
    list([
      card(
        'Policies',
        'Public pages show “Content pending founder/legal approval” until a version is published (decision 55).',
        btn('New version', 'sm', 'plus'),
        table(
          ['Policy', 'Published version', 'Status', 'Last change', 'Public page', ''],
          [
            [
              '<b>Privacy policy</b>',
              'v1 · Fri, 4 Dec',
              pill('Published · DEV text', 'ok'),
              'Anil Kumar',
              '<span class="link2">/privacy-policy</span>',
              more(),
            ],
            [
              '<b>Terms of service</b>',
              '—',
              pill('Pending approval', 'warn'),
              'Draft v1 · Mon, 7 Dec',
              '<span class="link2">/terms</span>',
              more(),
            ],
            [
              '<b>Refunds and cancellations</b>',
              '—',
              pill('Pending approval', 'warn'),
              'Add the wallet rules (decisions 81–82)',
              '<span class="link2">/refunds-and-cancellations</span>',
              more(),
            ],
            [
              '<b>Delivery policy</b>',
              '—',
              pill('Pending approval', 'warn'),
              '—',
              '<span class="link2">/delivery-policy</span>',
              more(),
            ],
            [
              `<b>Milk and wallet terms</b>${newTag}`,
              '—',
              pill('Not written', 'mute'),
              'Proposed for m2',
              '<span class="dim">New page</span>',
              more(),
            ],
          ],
        ),
      ),
      card(
        'Terms of service · draft v1',
        'Saved Mon, 7 Dec by Anil Kumar',
        btn('Preview', 'sec sm', 'eye'),
        `<div style="padding:0 18px 18px;display:flex;flex-direction:column;gap:14px"><div class="fgrid">${input('Title', 'Terms of service', { req: true })}${input('Effective from', 'Set when you publish', { ic: 'cal' })}</div>
<div><div class="flabel">Text <b>*</b></div><div class="card" style="border-radius:12px"><div style="display:flex;gap:16px;padding:10px 14px;border-bottom:1px solid var(--line);font-size:12.5px;font-weight:600" class="muted"><span>B</span><span>I</span><span>H2</span><span>• List</span><span>Link</span></div><div style="padding:2px 16px 16px">${skel(36, true)}${skel(96)}${skel(91)}${skel(94)}${skel(58)}${skel(30, true)}${skel(95)}${skel(88)}</div></div></div>
<div style="display:flex;gap:10px;justify-content:flex-end">${btn('Save draft', 'sec')}${btn('Publish with a reason', '', 'check')}</div></div>`,
      ),
    ]),
  );

  FLOWS.push([
    'M2-G · Admin',
    'System health gains the m2 jobs. Settings gains Packs and Nutrition targets, and Fees & limits gains pack and milk rules. The NIN daily amounts you shared are shown as "To verify".',
    [
      ['System health', health],
      ['Settings · fees & limits', feesSettings],
      ['Settings · packs', packSettings],
      ['Settings · nutrition targets', nutritionSettings],
      ['Settings · policies', policySettings],
    ],
  ]);

  /* ================= M2-H · PUBLIC PAGES & ACCOUNT ================= */
  const brandTop = `<div class="top" style="padding:0 28px"><img src="${LOGO_C}" alt="" style="height:26px"><span style="font-size:10.5px;font-weight:700;letter-spacing:1px;color:var(--deep);background:var(--tint-2);padding:3px 8px;border-radius:6px">ADMIN</span></div>`;
  const payPage = `<div class="screen phone">${sb()}<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 16px;border-bottom:1px solid var(--line)"><img src="${LOGO_C}" alt="" style="height:22px"><span class="dim" style="font-size:11.5px;display:flex;gap:4px;align-items:center">${I('lock', 13)} Secure payment</span></div>
<div style="flex:1;background:var(--surface);padding:14px;display:flex;flex-direction:column;gap:12px">
  <div class="card" style="padding:16px"><div class="dim" style="font-size:12px">Order #SK-104702</div><div style="font-size:26px;font-weight:700;margin-top:2px">₹317</div><div class="muted" style="font-size:12.5px">3-day pack · 7 items · Tue, 15 Dec, 8–10 AM</div><div class="hr" style="margin:12px 0"></div>${kv('3-day pack', '₹267')}${kv('Delivery fee', '₹50')}</div>
  <div class="card" style="padding:12px 14px;display:flex;gap:10px;align-items:center">${I('clock', 18, DEEP)}<span style="font-size:12.5px">Your items are held for <b>14:32</b> more minutes.</span></div>
  <span class="btn lg" style="width:100%;justify-content:center">Pay ₹317 with Razorpay</span>
  <div class="dim" style="font-size:11.5px;text-align:center;line-height:16px">UPI, cards and net banking. You'll come back to the SAMKRUSHI app when you're done.</div>
  <div style="flex:1"></div>
  <div style="display:flex;justify-content:center;gap:14px;font-size:11.5px" class="dim"><span>Privacy</span><span>Terms</span><span>Refunds</span></div>
</div></div>`;

  const legal = `<div class="screen" style="flex-direction:column;background:#fff">
<div class="pubbar"><img src="${LOGO_C}" alt="" style="height:28px;margin-right:auto">${['Privacy policy', 'Terms', 'Refunds &amp; cancellations', 'Delivery policy', 'Milk &amp; wallet', 'Contact'].map((t, i) => `<span class="${i === 0 ? 'on' : ''}">${t}</span>`).join('')}</div>
<div style="flex:1;overflow:hidden;display:flex;justify-content:center;background:var(--surface);padding:36px 0">
  <div class="card" style="width:820px;padding:34px 44px;align-self:start">
    <div class="dim" style="font-size:11.5px;font-weight:600;letter-spacing:1px">POLICY</div>
    <div style="font-size:30px;font-weight:700;margin-top:6px;letter-spacing:-.4px">Privacy policy</div>
    <div class="muted" style="font-size:13px;margin:6px 0 16px">Version 1 · effective Fri, 4 Dec 2026</div>
    ${note('This mockup shows placeholder lines. The approved text comes from Settings › Policies.')}
    ${[
      '1. What we collect',
      '2. Family members',
      '3. How we use your data',
      '4. Your choices and deletion',
      '5. Contact and grievances',
    ]
      .map(
        (h, i) =>
          `<div style="font-size:16px;font-weight:700;margin-top:22px">${h}</div>${skel(97)}${skel(92)}${i % 2 ? skel(60) : skel(84) + skel(45)}`,
      )
      .join('')}
  </div>
</div>
<div class="pubfoot"><span>© 2026 SAMKRUSHI</span><span>Grievance officer details: pending founder approval</span></div></div>`;

  const otpBox2 = (d, on) =>
    `<div style="width:48px;height:54px;border-radius:12px;border:${on ? '2px solid #F98029' : '1.5px solid rgba(0,0,0,.18)'};display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700">${d}</div>`;
  const deleteAccount = `<div class="screen" style="flex-direction:column;background:#fff">
<div class="pubbar"><img src="${LOGO_C}" alt="" style="height:28px;margin-right:auto"><span>Privacy policy</span><span>Contact</span></div>
<div style="flex:1;overflow:hidden;display:flex;justify-content:center;align-items:flex-start;background:var(--surface);padding:48px 0">
  <div class="card" style="width:560px;padding:32px 36px;display:flex;flex-direction:column;gap:16px">
    ${ibox('userx', 52)}
    <div><div style="font-size:24px;font-weight:700;letter-spacing:-.3px">Delete your SAMKRUSHI account</div><div class="muted" style="font-size:13.5px;margin-top:6px;line-height:20px">You can also do this in the app: Account › Delete account. We'll confirm it's you with a code sent to your phone.</div></div>
    ${input('Phone number', '+91 98765 43210', { req: true, ic: 'phone' })}
    <div><div class="flabel">6-digit code <b>*</b></div><div style="display:flex;gap:10px">${otpBox2('4')}${otpBox2('8')}${otpBox2('1')}${otpBox2('', true)}${otpBox2('')}${otpBox2('')}</div><div class="help">Code sent to +91 98765 43210 · resend in 0:42</div></div>
    ${note('We can’t delete an account while an order or a milk booking is active, a refund is pending, or your SAMKRUSHI wallet has money in it. Contact us and we’ll pay the balance to you. Your family details are deleted with the account.')}
    <span class="btn lg" style="justify-content:center">Request deletion</span>
  </div>
</div>
<div class="pubfoot"><span>© 2026 SAMKRUSHI</span><span>Required by Google Play for apps with accounts</span></div></div>`;

  const forbidden = `<div class="screen" style="flex-direction:column">${brandTop}
<div style="flex:1;display:flex;align-items:center;justify-content:center">
  <div class="card" style="width:500px;padding:36px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:12px">
    <div style="width:72px;height:72px;border-radius:50%;background:var(--tint-2);display:flex;align-items:center;justify-content:center">${I('ban', 34, DEEP)}</div>
    <div style="font-size:21px;font-weight:700">You don't have access to this page</div>
    <div class="muted" style="font-size:13.5px;line-height:20px">Your role is <b style="color:#000">Viewer</b>. If you need this page, ask a super admin to change your roles.</div>
    <div style="display:flex;gap:10px;margin-top:8px">${btn('Go to Overview', '', 'dash')}${btn('Sign out', 'sec', 'logout')}</div>
  </div>
</div></div>`;

  const rule = (t) =>
    `<div style="display:flex;gap:8px;align-items:center;font-size:12.5px">${I('check', 15, DEEP, 2.6)}<span>${t}</span></div>`;
  const changePassword = `<div class="screen" style="flex-direction:column">${brandTop}
<div style="flex:1;display:flex;align-items:center;justify-content:center">
  <div class="card" style="width:460px;padding:32px 34px;display:flex;flex-direction:column;gap:14px">
    <div><div style="font-size:21px;font-weight:700">Choose a new password</div><div class="muted" style="font-size:13px;margin-top:4px;line-height:19px">A super admin set a temporary password for you. Choose your own before you continue.</div></div>
    ${input('Current password', '••••••••••••', { req: true, ic: 'lock' })}
    ${input('New password', '••••••••••••••', { req: true, ic: 'lock', cls: 'focus' })}
    <div style="display:flex;flex-direction:column;gap:6px;padding:2px 2px 0">${rule('At least 12 characters')}${rule('Upper and lower case letters')}${rule('At least one number')}</div>
    ${input('Confirm new password', '', { req: true, ic: 'lock', ph: 'Type it again' })}
    <span class="btn lg" style="justify-content:center">Save password</span>
  </div>
</div></div>`;

  FLOWS.push([
    'M2-H · Public pages & account',
    'The hosted payment page (opened from the app), the public legal and delete-account pages, and the no-access and change-password screens, in the same style as the dashboard.',
    [
      ['Payment page (mobile web)', payPage],
      ['Privacy policy (public)', legal],
      ['Delete account (public)', deleteAccount],
      ['No access', forbidden],
      ['Change password', changePassword],
    ],
  ]);

  /* ---------- Board ---------- */
  const only = new URLSearchParams(location.search).get('flow');
  if (only && FLOWS[Number(only) - 1]) document.title = `${FLOWS[Number(only) - 1][0]} · rev 2`;
  document.getElementById('m2board').innerHTML = FLOWS.filter(
    (_, i) => !only || String(i + 1) === only,
  )
    .map(
      ([t, d, items]) =>
        `<section class="flow"><h2>${t} <span style="font-weight:500;color:rgba(0,0,0,.45)">· rev 2</span></h2><p>${d}</p><div class="row">${items.map(([l, h]) => shot(l, h)).join('')}</div></section>`,
    )
    .join('');
})();
