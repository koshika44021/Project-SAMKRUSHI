/* SAMKRUSHI admin web portal: high-fidelity mockups (desktop 1440 × 900).
   Sample content for design only. Names, phones, quantities, prices and IDs are illustrative. */

const P = {
  dash: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  sprout:
    '<path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>',
  leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  clipboard:
    '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  cliphk:
    '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  layers:
    '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  alert:
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  package:
    '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  truck:
    '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  inbox:
    '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  wallet:
    '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  chart:
    '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  shield:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  history:
    '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  settings:
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  cal: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  chevD: '<path d="m6 9 6 6 6-6"/>',
  chevR: '<path d="m9 18 6-6-6-6"/>',
  chevL: '<path d="m15 18-6-6 6-6"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z"/>',
  download:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  upload:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  phone:
    '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  logout:
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  pencil:
    '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  arrowUR: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
  route: '<polygon points="3 11 22 2 13 21 11 13 3 11"/>',
  msg: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  image:
    '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  refresh:
    '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  pause: '<circle cx="12" cy="12" r="10"/><path d="M10 15V9"/><path d="M14 15V9"/>',
  key: '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
};
const I = (n, s = 18, c = 'currentColor', w = 1.8) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" style="flex:0 0 auto">${P[n]}</svg>`;

const IMG = '../mockups/img';
const PHOTO = new Set(['spinach', 'coriander', 'beans', 'methi', 'papaya']);
const src = (k) =>
  PHOTO.has(k) || k.startsWith('hero') ? `${IMG}/raw/${k}.jpg` : `${IMG}/cut/${k}.png`;
const th = (k) =>
  `<div class="thumb"><img class="${PHOTO.has(k) ? 'photo' : ''}" src="${src(k)}" alt=""></div>`;
const LOGO_C = '../brand/samkrushi-logo-color.png';
const LOGO_W = '../brand/samkrushi-logo-white.png';

/* ---------- shell ---------- */
const NAV = [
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
      ['Orders', 'cart'],
      ['Picking & packing', 'package'],
      ['Dispatch', 'truck'],
    ],
  ],
  [
    'CUSTOMERS',
    [
      ['Customers', 'user'],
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
      ['Settings', 'settings'],
    ],
  ],
];
const side = (
  on,
) => `<aside class="side"><div class="brand"><img src="${LOGO_C}"><span>ADMIN</span></div><nav>${NAV.map(([g, items]) => `${g ? `<div class="grp">${g}</div>` : ''}${items.map(([l, ic, c]) => `<div class="it ${l === on ? 'on' : ''}">${I(ic, 18, l === on ? '#CF490C' : 'rgba(0,0,0,.6)')}${l}${c ? `<span class="cnt">${c}</span>` : ''}</div>`).join('')}`).join('')}</nav>
<div class="me"><div class="av dk">AK</div><div style="flex:1;min-width:0"><div style="font-weight:600;font-size:13px">Anil Kumar</div><div class="dim" style="font-size:11.5px">Super admin</div></div>${I('logout', 18, 'rgba(0,0,0,.5)')}</div></aside>`;
const topbar = () =>
  `<header class="top"><div class="gsearch">${I('search', 17)}Search farmers, products, orders…<kbd>Ctrl K</kbd></div><div style="flex:1"></div><div class="bdate">${I('cal', 16, '#CF490C')}<span class="muted">Business date</span><b>Wed, 2 Dec 2026</b><span class="dim">IST</span></div><div class="iconbtn">${I('bell', 18)}<span class="dot"></span></div><div class="iconbtn">${I('info', 18)}</div></header>`;
const shell = (on, body, opts = {}) =>
  `<div class="screen ${opts.tall ? 'tall' : ''}" style="${opts.h ? `height:${opts.h}px` : ''}">${side(on)}<div class="main">${topbar()}<div class="content">${body}</div></div>${opts.overlay || ''}</div>`;
const head = (crumb, title, sub, acts = '') =>
  `<div class="ph"><div>${crumb ? `<div class="crumb">${crumb}</div>` : ''}<h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="acts">${acts}</div></div>`;
const cr = (...parts) =>
  parts
    .map((p, i) => (i === parts.length - 1 ? `<b>${p}</b>` : `${p} ${I('chevR', 12)}`))
    .join(' ');
const btn = (l, cls = '', ic) => `<span class="btn ${cls}">${ic ? I(ic, 16) : ''}${l}</span>`;
const pill = (l, cls = 'ok', dot = true) =>
  `<span class="pill ${cls}">${dot ? '<i></i>' : ''}${l}</span>`;
const sel = (l, on = false, ic) =>
  `<span class="sel ${on ? 'on' : ''}">${ic ? I(ic, 15) : ''}${l} ${I('chevD', 14)}</span>`;
const kpi = (label, icon, value, unit, delta) =>
  `<div class="card kpi"><div class="k">${label}<span class="ic">${I(icon, 17, '#CF490C')}</span></div><div class="v">${value}${unit ? `<small>${unit}</small>` : ''}</div><div class="d">${delta}</div></div>`;
const tabs = (items, on) =>
  `<div class="tabs" style="padding:0 12px">${items.map(([l, c]) => `<span class="${l === on ? 'on' : ''}">${l}${c !== undefined ? `<em>${c}</em>` : ''}</span>`).join('')}</div>`;
const pager = (txt, pages = ['1', '2', '3', '…', '15']) =>
  `<div class="pager"><span>${txt}</span><div class="pages"><span>${I('chevL', 14)}</span>${pages.map((p, i) => `<span class="${i === 0 ? 'on' : ''}">${p}</span>`).join('')}<span>${I('chevR', 14)}</span></div></div>`;
const table = (cols, rows) =>
  `<table><thead><tr>${cols.map((c) => `<th class="${c.startsWith('#') ? 'num' : ''}">${c.replace(/^#/, '')}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${cols[i].startsWith('#') ? 'num' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const who = (ini, name, sub, cls = 'lt') =>
  `<div class="who"><div class="av sm ${cls}">${ini}</div><div><b>${name}</b><small>${sub}</small></div></div>`;
const prod = (k, name, sub) =>
  `<div class="who">${th(k)}<div><b>${name}</b><small>${sub}</small></div></div>`;
const more = () => I('more', 18, 'rgba(0,0,0,.45)');
const input = (label, val, opts = {}) =>
  `<div style="${opts.span ? 'grid-column:span 2' : ''}"><div class="flabel">${label}${opts.req ? ' <b>*</b>' : ''}</div><div class="input ${opts.cls || ''}">${opts.ic ? I(opts.ic, 16, 'rgba(0,0,0,.5)') : ''}${val ? `<span style="flex:1">${val}</span>` : `<span class="ph" style="flex:1">${opts.ph || ''}</span>`}${opts.right || ''}</div>${opts.help ? `<div class="help ${opts.cls === 'err' ? 'err' : ''}">${opts.help}</div>` : ''}</div>`;
const sw = (on) =>
  `<span style="width:40px;height:24px;border-radius:12px;background:${on ? '#F98029' : 'rgba(0,0,0,.18)'};display:inline-flex;align-items:center;justify-content:${on ? 'flex-end' : 'flex-start'};padding:3px"><i style="width:18px;height:18px;border-radius:50%;background:#fff"></i></span>`;

/* ================= 01 ACCESS ================= */
const login = `<div class="screen" style="background:#fff">
<div style="width:56%;position:relative;overflow:hidden"><img src="${src('hero-market')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"><div style="position:absolute;inset:0;background:linear-gradient(160deg,rgba(249,128,41,.92) 0%,rgba(207,73,12,.88) 55%,rgba(0,0,0,.75) 100%)"></div>
  <div style="position:absolute;inset:0;padding:56px 64px;display:flex;flex-direction:column;color:#fff"><img src="${LOGO_W}" style="width:200px"><div style="flex:1"></div>
  <div style="font-size:42px;font-weight:700;line-height:52px;letter-spacing:-1px;max-width:560px">Run the farm-to-home operation in one place.</div>
  <div style="font-size:16px;opacity:.9;margin-top:14px;max-width:520px;line-height:25px">Farmers, daily supply, procurement, inventory, orders and dispatch, for the SAMKRUSHI team.</div>
  <div style="display:flex;gap:28px;margin-top:40px;font-size:13px;opacity:.9">${[
    ['shield', 'Role-based access'],
    ['history', 'Every action audited'],
    ['cal', 'IST business dates'],
  ]
    .map(
      ([i, t]) =>
        `<span style="display:flex;gap:8px;align-items:center">${I(i, 18, '#fff')}${t}</span>`,
    )
    .join('')}</div></div></div>
<div style="flex:1;display:flex;align-items:center;justify-content:center"><div style="width:400px">
  <div style="font-size:12px;font-weight:600;letter-spacing:1.2px;color:var(--deep)">STAFF PORTAL</div>
  <div style="font-size:30px;font-weight:700;letter-spacing:-.6px;margin-top:6px">Sign in</div>
  <div class="muted" style="font-size:14px;margin-top:4px">Use the work email your administrator set up for you.</div>
  <div style="display:flex;flex-direction:column;gap:18px;margin-top:32px">${input('Work email', 'anil.kumar@samkrushi.in', { ic: 'mail', cls: 'focus' })}${input('Password', '••••••••••••', { ic: 'lock', right: I('eye', 17, 'rgba(0,0,0,.5)') })}</div>
  <div style="display:flex;justify-content:space-between;align-items:center;margin:16px 0 24px;font-size:13px"><span style="display:flex;gap:8px;align-items:center"><span style="width:18px;height:18px;border-radius:5px;background:var(--orange);display:inline-flex;align-items:center;justify-content:center">${I('check', 12, '#fff', 3)}</span>Keep me signed in</span><span class="muted">Forgot password? <b style="color:var(--deep);font-weight:600">Ask an admin</b></span></div>
  <span class="btn lg" style="width:100%">Sign in</span>
  <div class="note" style="margin-top:24px">${I('info', 17, '#CF490C')}<span>Accounts are created by a super admin. Repeated failed attempts are temporarily blocked.</span></div>
</div></div></div>`;

/* ================= 02 CORE (MVP) ================= */
const bars = () => {
  const d = [
    ['Thu', 2.1],
    ['Fri', 2.4],
    ['Sat', 2.9],
    ['Sun', 1.6],
    ['Mon', 2.6],
    ['Tue', 2.8],
    ['Wed', 3.1],
    ['Thu', 3.4],
  ];
  const max = 3.6;
  return `<svg width="100%" height="230" viewBox="0 0 640 230">${[0, 1, 2, 3].map((g) => `<line x1="40" x2="630" y1="${20 + g * 55}" y2="${20 + g * 55}" stroke="rgba(0,0,0,.07)"/><text x="0" y="${24 + g * 55}" font-size="11" fill="rgba(0,0,0,.45)" font-family="Poppins">${3 - g} t</text>`).join('')}${d
    .map(([l, v], i) => {
      const h = (v / max) * 185;
      const x = 60 + i * 72;
      const last = i === d.length - 1;
      return `<rect x="${x}" y="${185 - h + 20}" width="40" height="${h}" rx="8" fill="${last ? '#F98029' : i === d.length - 2 ? '#CF490C' : '#FFE0C8'}"/><text x="${x + 20}" y="222" text-anchor="middle" font-size="11.5" fill="rgba(0,0,0,.55)" font-family="Poppins">${l}</text>${last ? `<text x="${x + 20}" y="${185 - h + 12}" text-anchor="middle" font-size="12" font-weight="600" fill="#000" font-family="Poppins">${v} t</text>` : ''}`;
    })
    .join('')}</svg>`;
};
const alertRow = (ic, t, s, tag) =>
  `<div class="feed" style="align-items:center"><span class="kpi" style="padding:0"><span class="ic" style="width:36px;height:36px;border-radius:10px;background:var(--tint);display:flex;align-items:center;justify-content:center">${I(ic, 17, '#CF490C')}</span></span><div style="flex:1"><div style="font-weight:600">${t}</div><div class="dim" style="font-size:12px">${s}</div></div>${tag}</div>`;
const feedRow = (ini, txt, when, cls = 'lt') =>
  `<div class="feed"><div class="av sm ${cls}">${ini}</div><div style="flex:1;font-size:12.5px;line-height:18px">${txt}<div class="dim" style="font-size:11.5px">${when}</div></div></div>`;
const overview = shell(
  'Overview',
  `${head('', 'Good morning, Anil', "Here's the supply picture for the next delivery date, Thu 3 Dec.", `<span class="seg"><span>Today</span><span class="on">Thu, 3 Dec</span><span>Fri, 4 Dec</span></span>${btn('Add supply', '', 'plus')}`)}
<div class="kpis">${kpi('Active farmers', 'sprout', '128', '', `<span class="up">+6</span> registered this week`)}${kpi('Products available to list', 'leaf', '42', 'of 58', 'ATP above zero for 3 Dec')}${kpi('Supply records for 3 Dec', 'clipboard', '186', '', `From <b>94</b> farmers`)}${kpi('Low or zero supply', 'alert', '9', 'products', `<span class="up">4 hidden</span> from the app`)}</div>
<div style="display:grid;grid-template-columns:2fr 1fr;gap:16px">
  <div class="card"><div class="card-h"><div><h3>Farmer-confirmed supply</h3><div class="sub">All products, tonnes, by business date</div></div><span class="seg"><span class="on">8 days</span><span>30 days</span></span></div><div style="padding:8px 18px 14px">${bars()}</div></div>
  <div class="card"><div class="card-h" style="padding-bottom:6px"><h3>Needs attention</h3><span class="btn ghost sm">View all</span></div>
    ${alertRow('alert', 'Zero supply', 'Coriander Leaves, Methi, Papaya, Lemon', pill('4', 'dk', false))}${alertRow('clock', 'Expired supply records', 'Past business date, not cleaned up', pill('7', 'ok', false))}${alertRow('clipboard', 'POs awaiting receipt', 'Expected today by 5 AM', pill('3', 'ok', false))}${alertRow('wallet', 'Payment exceptions', 'Amount mismatch, capture after release', pill('2', 'go', false))}</div>
</div>
<div style="display:grid;grid-template-columns:2fr 1fr;gap:16px">
  <div class="card" style="overflow:hidden"><div class="card-h" style="padding-bottom:12px"><div><h3>Low supply for Thu, 3 Dec</h3><div class="sub">Below the product's low-supply threshold</div></div><span class="btn sec sm">Open availability</span></div>
  ${table(
    ['Product', '#Confirmed', '#Threshold', 'Available to list (ATP)', 'Farmers'],
    [
      [
        prod('tomato', 'Tomato – Hybrid', 'Vegetables · kg'),
        '<span class="mono">38 kg</span>',
        '<span class="dim">60 kg</span>',
        `<div style="display:flex;gap:10px;align-items:center"><div class="bar" style="flex:1"><i style="width:40%"></i></div><span class="mono" style="width:44px">38 kg</span></div>`,
        '3',
      ],
      [
        prod('spinach', 'Palak (Spinach)', 'Leafy & herbs · bunch'),
        '<span class="mono">45 bunch</span>',
        '<span class="dim">80 bunch</span>',
        `<div style="display:flex;gap:10px;align-items:center"><div class="bar" style="flex:1"><i style="width:56%"></i></div><span class="mono" style="width:44px">45</span></div>`,
        '2',
      ],
      [
        prod('mango', 'Mango – Banganapalli', 'Fruits · kg'),
        '<span class="mono">22 kg</span>',
        '<span class="dim">40 kg</span>',
        `<div style="display:flex;gap:10px;align-items:center"><div class="bar" style="flex:1"><i style="width:30%"></i></div><span class="mono" style="width:44px">22 kg</span></div>`,
        '1',
      ],
    ],
  )}</div>
  <div class="card"><div class="card-h" style="padding-bottom:6px"><h3>Recent updates</h3><span class="btn ghost sm">Audit</span></div>
    ${feedRow('SR', '<b>Sravani R.</b> added 120 kg Tomato – Hybrid for <b>Ramesh Goud</b>, 3 Dec', '8 min ago · Phone call')}${feedRow('VK', '<b>Vinod K.</b> changed Onion supply from 200 to 150 kg. Reason: <i>rain damage</i>', '24 min ago')}${feedRow('AK', '<b>Anil Kumar</b> registered farmer <b>Padma Rani</b> (SAM-FRM-000143)', '1 h ago', 'dk')}</div>
</div>`,
  { h: 1000 },
);

const FARMERS = [
  [
    'RG',
    'Ramesh Goud',
    'SAM-FRM-000123',
    '+91 98480 12345',
    'Chevella',
    'Chevella · Rangareddy',
    ['tomato', 'onion', 'chilli'],
    2,
    '8 min ago',
    'Active',
  ],
  [
    'LD',
    'Lakshmi Devi',
    'SAM-FRM-000118',
    '+91 99490 22871',
    'Shabad',
    'Shabad · Rangareddy',
    ['spinach', 'coriander', 'methi'],
    0,
    '2 h ago',
    'Active',
  ],
  [
    'SR',
    'Srinivas Reddy',
    'SAM-FRM-000097',
    '+91 90000 41562',
    'Moinabad',
    'Moinabad · Rangareddy',
    ['carrot', 'beetroot', 'cabbage'],
    1,
    'Yesterday',
    'Active',
  ],
  [
    'PR',
    'Padma Rani',
    'SAM-FRM-000143',
    '+91 97010 55320',
    'Nawabpet',
    'Nawabpet · Vikarabad',
    ['brinjal', 'okra'],
    0,
    '—',
    'Pending verification',
  ],
  [
    'VY',
    'Venkatesh Yadav',
    'SAM-FRM-000086',
    '+91 98661 30987',
    'Shankarpally',
    'Shankarpally · Rangareddy',
    ['cauliflower', 'capsicum', 'beans'],
    3,
    '3 h ago',
    'Active',
  ],
  [
    'MN',
    'Mahesh Naik',
    'SAM-FRM-000131',
    '+91 81210 77654',
    'Pargi',
    'Pargi · Vikarabad',
    ['mango', 'papaya'],
    0,
    '5 days ago',
    'Suspended',
  ],
  [
    'SB',
    'Sujatha Bai',
    'SAM-FRM-000112',
    '+91 94401 60213',
    'Kandukur',
    'Kandukur · Rangareddy',
    ['cucumber', 'chilli', 'tomato'],
    1,
    'Today, 6:10 AM',
    'Active',
  ],
  [
    'KR',
    'Krishna Rao',
    'SAM-FRM-000074',
    '+91 99851 44102',
    'Mominpet',
    'Mominpet · Vikarabad',
    ['banana', 'coconut'],
    0,
    '12 days ago',
    'Inactive',
  ],
];
const stPill = (s) =>
  ({
    Active: pill('Active', 'ok'),
    'Pending verification': pill('Pending verification', 'out'),
    Suspended: pill('Suspended', 'warn'),
    Inactive: pill('Inactive', 'mute'),
  })[s];
const stack = (ks, extra) =>
  `<div style="display:flex;align-items:center">${ks.map((k, i) => `<div style="width:30px;height:30px;border-radius:50%;background:#fff;border:2px solid #fff;box-shadow:0 0 0 1px var(--line);margin-left:${i ? -8 : 0}px;overflow:hidden;display:flex;align-items:center;justify-content:center;background:var(--tint)"><img src="${src(k)}" style="${PHOTO.has(k) ? 'width:100%;height:100%;object-fit:cover' : 'width:24px;height:24px;object-fit:contain'}"></div>`).join('')}${extra ? `<span class="dim" style="font-size:12px;margin-left:6px">+${extra}</span>` : ''}</div>`;
const farmers = shell(
  'Farmers',
  `${head(cr('Catalog &amp; supply', 'Farmers'), 'Farmers', '128 active · 9 pending verification · 142 total', `${btn('Export', 'sec', 'download')}${btn('Register farmer', '', 'plus')}`)}
<div class="card" style="overflow:hidden;flex:1;display:flex;flex-direction:column">
  ${tabs(
    [
      ['All', 142],
      ['Active', 128],
      ['Pending verification', 9],
      ['Suspended', 3],
      ['Inactive', 2],
    ],
    'All',
  )}
  <div class="tbar"><div class="field" style="width:340px">${I('search', 16)}Search by name, code, phone or village</div>${sel('District: All')}${sel('Product: Any')}${sel('Has supply for 3 Dec', true)}<div style="flex:1"></div>${sel('Sort: Last update', false, 'filter')}</div>
  ${table(
    [
      'Farmer',
      'Primary contact',
      'Location',
      'Products supplied',
      'Last supply update',
      'Status',
      '',
    ],
    FARMERS.map(([ini, n, code, ph, v, loc, ks, ex, upd, st]) => [
      who(ini, n, code),
      `<span class="mono">${ph}</span>`,
      `<b style="font-weight:500">${v}</b><div class="dim" style="font-size:11.5px">${loc}</div>`,
      stack(ks, ex),
      `<span class="muted">${upd}</span>`,
      stPill(st),
      more(),
    ]),
  )}
  <div style="flex:1"></div>${pager('Showing 1–8 of 142 farmers')}
</div>`,
  { h: 980 },
);

const farmerDetail = shell(
  'Farmers',
  `${head(cr('Farmers', 'Ramesh Goud'), '', '', '')}
<div class="card" style="padding:20px 22px;display:flex;gap:18px;align-items:center;margin-top:-18px"><div class="av" style="width:64px;height:64px;font-size:22px">RG</div><div style="flex:1"><div style="display:flex;gap:10px;align-items:center"><span style="font-size:22px;font-weight:700;letter-spacing:-.3px">Ramesh Goud</span>${pill('Active')}${pill('Verified', 'out', false)}</div>
  <div style="display:flex;gap:22px;margin-top:6px;font-size:13px" class="muted"><span class="code">SAM-FRM-000123</span><span style="display:flex;gap:6px;align-items:center">${I('phone', 15)} +91 98480 12345</span><span style="display:flex;gap:6px;align-items:center">${I('pin', 15)} Chevella, Rangareddy · 501503</span><span style="display:flex;gap:6px;align-items:center">${I('leaf', 15)} 4.5 acres</span></div></div>
  <div class="acts">${btn('Edit', 'sec', 'pencil')}${btn('Add supply', '', 'plus')}<span class="iconbtn">${more()}</span></div></div>
<div class="tabs">${['Overview', 'Products', 'Availability', 'Purchase orders', 'Receipts &amp; quality', 'Documents', 'Activity'].map((t, i) => `<span class="${i === 0 ? 'on' : ''}">${t}</span>`).join('')}</div>
<div style="display:grid;grid-template-columns:2fr 1fr;gap:16px;flex:1;min-height:0">
  <div style="display:flex;flex-direction:column;gap:16px">
    <div class="kpis" style="grid-template-columns:repeat(3,1fr)">${kpi('Supply confirmed for 3 Dec', 'clipboard', '310', 'kg', '3 products')}${kpi('Delivered to us (30 days)', 'truck', '2.4', 't', '<span class="up">96%</span> accepted on receipt')}${kpi('Open purchase orders', 'cliphk', '1', '', 'SAM-PO-000231 · due today')}</div>
    <div class="card" style="overflow:hidden"><div class="card-h" style="padding-bottom:12px"><h3>Farmer-confirmed supply</h3>${sel('Next 3 days')}</div>
    ${table(
      ['Product', 'Date', '#Quantity', 'Confirmed', 'Status'],
      [
        [
          prod('tomato', 'Tomato – Hybrid', 'Phone call'),
          'Thu, 3 Dec',
          '<span class="mono">120 kg</span>',
          '<span class="muted">Sravani R. · 9:42 AM</span>',
          pill('Active'),
        ],
        [
          prod('onion', 'Onion – Nashik', 'In person'),
          'Thu, 3 Dec',
          '<span class="mono">150 kg</span>',
          '<span class="muted">Vinod K. · 8:15 AM</span>',
          pill('Active'),
        ],
        [
          prod('chilli', 'Green Chilli', 'Message'),
          'Thu, 3 Dec',
          '<span class="mono">40 kg</span>',
          '<span class="muted">Sravani R. · Yesterday</span>',
          pill('Active'),
        ],
        [
          prod('tomato', 'Tomato – Hybrid', 'Phone call'),
          'Wed, 2 Dec',
          '<span class="mono">0 kg</span>',
          '<span class="muted">Vinod K. · 1 Dec</span>',
          pill('Zero · rain damage', 'warn'),
        ],
      ],
    )}</div>
  </div>
  <div style="display:flex;flex-direction:column;gap:16px">
    <div class="card" style="padding:16px 18px"><h3 style="font-size:15px;font-weight:600;margin-bottom:12px">Profile</h3>${[
      ['Supplier type', 'Farmer'],
      ['Village / locality', 'Kammeta'],
      ['Mandal', 'Chevella'],
      ['District', 'Rangareddy, Telangana'],
      ['Secondary phone', '+91 90309 88112'],
      ['Registered', '14 Oct 2026 by Anil Kumar'],
    ]
      .map(
        ([k, v]) =>
          `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line);font-size:12.5px"><span class="muted">${k}</span><b style="font-weight:500;text-align:right">${v}</b></div>`,
      )
      .join('')}</div>
    <div class="card"><div class="card-h" style="padding-bottom:4px"><h3>Activity</h3></div>${feedRow('VK', '<b>Vinod K.</b> set Tomato for 2 Dec to 0 kg. Reason: <i>rain damage</i>', '1 Dec, 6:40 PM')}${feedRow('AK', '<b>Anil Kumar</b> verified this farmer', '15 Oct, 11:02 AM', 'dk')}</div>
  </div>
</div>`,
);

const registerFarmer = shell(
  'Farmers',
  `${head(cr('Farmers', 'Register farmer'), 'Register farmer', 'Fields marked * are required. A farmer code is assigned on save.', `${btn('Cancel', 'sec')}${btn('Save farmer', '', 'check')}`)}
<div style="display:grid;grid-template-columns:1fr 340px;gap:16px;align-items:start">
<div class="card">
  <div class="fsec"><h4>Identity</h4><div class="d">How this farmer appears across SAMKRUSHI.</div><div class="fgrid">${input('Full name', 'Padma Rani', { req: true, cls: 'focus' })}${input('Farmer code', 'Assigned on save', { right: pill('Auto', 'mute', false) })}${input('Supplier type', 'Farmer', { req: true, right: I('chevD', 16) })}${input('Status', 'Pending verification', { right: I('chevD', 16) })}</div></div>
  <div class="fsec"><h4>Contact</h4><div class="d">Phone numbers are checked for duplicates.</div><div class="fgrid">${input('Primary phone', '+91 97010 55320', { req: true, cls: 'err', help: 'This number is already used by Srinivas Reddy (SAM-FRM-000097).' })}${input('Secondary phone', '', { ph: '+91' })}</div>
    <div class="note" style="margin-top:14px">${I('alert', 17, '#CF490C')}<div style="flex:1"><b>Duplicate phone.</b> Family members sometimes share a number. To continue, confirm and give a reason; this is recorded in the audit log.</div><span class="btn sec sm">Confirm with reason</span></div></div>
  <div class="fsec"><h4>Location</h4><div class="d">Village and mandal help plan collection routes.</div><div class="fgrid">${input('Address', 'H.No 4-12, near Hanuman temple', { req: true, span: true })}${input('Village / locality', 'Nawabpet', { req: true })}${input('Mandal', 'Nawabpet', { req: true })}${input('District', 'Vikarabad', { req: true, right: I('chevD', 16) })}${input('PIN code', '501111', { req: true })}</div></div>
  <div class="fsec"><h4>Farm</h4><div class="d">Optional until the founders decide which fields are mandatory.</div><div class="fgrid"><div><div class="flabel">Land area</div><div style="display:flex;gap:8px"><div class="input" style="flex:1">3.0</div><span class="seg"><span class="on">acre</span><span>hectare</span></span></div></div>
    <div><div class="flabel">Farmer photo</div><div style="height:42px;border:1.5px dashed rgba(249,128,41,.6);border-radius:11px;display:flex;align-items:center;gap:8px;padding:0 12px;color:var(--deep);font-weight:600;background:var(--tint)">${I('upload', 16, '#CF490C')}Upload JPG, PNG or WebP · max 5 MB</div></div></div></div>
</div>
<div style="display:flex;flex-direction:column;gap:16px">
  <div class="card" style="padding:18px"><h3 style="font-size:15px;font-weight:600">Before you save</h3><div style="display:flex;flex-direction:column;gap:12px;margin-top:14px;font-size:12.5px">${[
    ['Name and phone', true],
    ['Location with PIN code', true],
    ['Duplicate phone resolved', false],
    ['Photo (optional)', false],
  ]
    .map(
      ([t, ok]) =>
        `<div style="display:flex;gap:10px;align-items:center"><span style="width:20px;height:20px;border-radius:50%;${ok ? 'background:var(--orange)' : 'border:1.5px solid var(--line-2)'};display:flex;align-items:center;justify-content:center">${ok ? I('check', 12, '#fff', 3) : ''}</span>${t}</div>`,
    )
    .join('')}</div></div>
  <div class="note">${I('lock', 17, '#CF490C')}<span>Photos are stored privately. Viewers see masked phone numbers and no photo.</span></div>
</div></div>`,
  { h: 1230 },
);

const AV = [
  ['tomato', 'Tomato – Hybrid', 'Vegetables', 'kg', 340, 6, 60, 'Listed'],
  ['onion', 'Onion – Nashik', 'Vegetables', 'kg', 520, 8, 80, 'Listed'],
  ['potato', 'Potato', 'Vegetables', 'kg', 410, 5, 80, 'Listed'],
  ['spinach', 'Palak (Spinach)', 'Leafy & herbs', 'bunch', 45, 2, 80, 'Low'],
  ['coriander', 'Coriander Leaves', 'Leafy & herbs', 'bunch', 0, 0, 60, 'Hidden'],
  ['carrot', 'Carrot – Ooty', 'Vegetables', 'kg', 160, 3, 40, 'Listed'],
  ['mango', 'Mango – Banganapalli', 'Fruits', 'kg', 22, 1, 40, 'Low'],
  ['banana', 'Banana – Robusta', 'Fruits', 'piece', 900, 4, 120, 'Listed'],
  ['cauliflower', 'Cauliflower', 'Vegetables', 'piece', 140, 3, 30, 'Listed'],
];
const avPill = (s) =>
  ({
    Listed: pill('Listed in app', 'ok'),
    Low: pill('Low supply', 'go'),
    Hidden: pill('Hidden · zero supply', 'dk'),
  })[s];
const availabilityBody =
  () => `${head(cr('Catalog &amp; supply', 'Products &amp; availability'), 'Products &amp; availability', 'Sellable quantity (ATP) per product for the selected business date. ATP = accepted on-hand + open confirmed supply − reservations.', `${sel('Thu, 3 Dec 2026', true, 'cal')}${btn('Supply history', 'sec', 'history')}${btn('Add supply', '', 'plus')}`)}
<div class="card" style="overflow:hidden;flex:1;display:flex;flex-direction:column">
  ${tabs(
    [
      ['All products', 58],
      ['Vegetables', 31],
      ['Leafy & herbs', 12],
      ['Fruits', 15],
    ],
    'All products',
  )}
  <div class="tbar"><div class="field" style="width:300px">${I('search', 16)}Search products</div>${sel('Status: Any')}${sel('Farmer: Any')}<div style="flex:1"></div><span class="dim" style="font-size:12px">Updated 2 min ago</span></div>
  ${table(
    [
      'Product',
      'Base unit',
      '#Open confirmed supply',
      'Farmers',
      '#Low threshold',
      'Available to list (ATP)',
      'Status',
      '',
    ],
    AV.map(([k, n, c, u, q, f, t, s]) => [
      prod(k, n, c),
      `<span class="pill mute" style="height:22px">${u}</span>`,
      `<span class="mono">${q} ${u}</span>`,
      f,
      `<span class="dim mono">${t} ${u}</span>`,
      `<div style="display:flex;gap:10px;align-items:center;width:200px"><div class="bar" style="flex:1"><i style="width:${Math.min(100, (q / (t * 4)) * 100)}%;${s !== 'Listed' ? 'background:#CF490C' : ''}"></i></div><span class="mono" style="width:70px;text-align:right">${q} ${u}</span></div>`,
      avPill(s),
      I('chevR', 16, 'rgba(0,0,0,.4)'),
    ]),
  )}
  <div style="flex:1"></div>${pager('Showing 1–9 of 58 products', ['1', '2', '...', '7'])}
</div>`;
const availability = shell('Products & availability', availabilityBody());

const addSupply = shell('Products & availability', availabilityBody(), {
  overlay: `<div class="scrim"></div><div class="drawer"><div class="dh"><div><div style="font-size:18px;font-weight:700">Add farmer-confirmed supply</div><div class="muted" style="font-size:12.5px;margin-top:2px">Quantity the farmer has confirmed for one business date.</div></div><span class="iconbtn">${I('x', 18)}</span></div>
<div class="db">
  <div><div class="flabel">Farmer <b>*</b></div><div class="input">${'<div class="av sm lt">RG</div>'}<span style="flex:1"><b style="font-weight:600">Ramesh Goud</b> <span class="dim">· SAM-FRM-000123 · Chevella</span></span>${I('chevD', 16)}</div></div>
  <div><div class="flabel">Catalog product <b>*</b></div><div class="input">${th('tomato').replace('class="thumb"', 'class="thumb" style="width:28px;height:28px"')}<span style="flex:1"><b style="font-weight:600">Tomato – Hybrid</b> <span class="dim">· base unit kg</span></span>${I('chevD', 16)}</div></div>
  <div class="fgrid">${input('Business date', 'Thu, 3 Dec 2026', { req: true, ic: 'cal' })}<div><div class="flabel">Quantity <b>*</b></div><div class="input focus"><span style="flex:1;font-weight:600">120</span><span class="pill mute">kg</span></div></div></div>
  <div><div class="flabel">Confirmation source <b>*</b></div><span class="seg" style="width:100%;display:flex">${['Phone call', 'In person', 'Message', 'Other'].map((t, i) => `<span class="${i === 0 ? 'on' : ''}" style="flex:1;text-align:center">${t}</span>`).join('')}</span></div>
  ${input('Note', '', { ph: 'Anything the packing team should know' })}
  <div><div class="flabel">Evidence (optional)</div><div style="border:1.5px dashed var(--line-2);border-radius:12px;padding:16px;display:flex;gap:12px;align-items:center">${I('image', 22, 'rgba(0,0,0,.45)')}<div style="font-size:12.5px"><b style="font-weight:600">Upload a photo or screenshot</b><div class="dim">Stored privately · max 5 MB</div></div></div></div>
  <div class="note">${I('check', 17, '#CF490C', 2.4)}<span>No active record for this farmer, product and date. ATP for Tomato on 3 Dec becomes <b>460 kg</b>.</span></div>
</div><div class="df">${btn('Cancel', 'sec')}${btn('Save supply', '', 'check')}</div></div>`,
});

/* ================= 03 PROCUREMENT & INVENTORY ================= */
const shortCard = (k, n, need, have) =>
  `<div class="card" style="padding:14px 16px;display:flex;gap:12px;align-items:center">${th(k)}<div style="flex:1"><div style="font-weight:600">${n}</div><div class="dim" style="font-size:12px">Demand ${need} · supply ${have}</div></div><div style="text-align:right"><div class="up" style="font-size:15px">−${need - have} kg</div><span class="btn ghost sm" style="padding:0">Create PO</span></div></div>`;
const poPill = (s) =>
  ({
    Draft: pill('Draft', 'mute'),
    Sent: pill('Sent', 'out'),
    Partial: pill('Partially received', 'go'),
    Received: pill('Received', 'ok'),
    Cancelled: pill('Cancelled', 'dk'),
  })[s];
const procurement = shell(
  'Procurement',
  `${head(cr('Operations', 'Procurement'), 'Purchase orders', 'Raising a PO never changes stock. Stock is created only when goods are received and accepted.', `${btn('Export', 'sec', 'download')}${btn('New purchase order', '', 'plus')}`)}
<div><div style="font-size:13px;font-weight:600;margin-bottom:10px;display:flex;gap:8px;align-items:center">${I('alert', 16, '#CF490C')} Shortfall for Thu, 3 Dec</div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px">${shortCard('tomato', 'Tomato – Hybrid', 420, 340)}${shortCard('mango', 'Mango – Banganapalli', 60, 22)}${shortCard('spinach', 'Palak (Spinach)', 90, 45).replace(/kg/g, 'bunch')}</div></div>
<div class="card" style="overflow:hidden;flex:1;display:flex;flex-direction:column">
  ${tabs(
    [
      ['All', 64],
      ['Draft', 4],
      ['Sent', 6],
      ['Partially received', 2],
      ['Received', 49],
      ['Cancelled', 3],
    ],
    'All',
  )}
  ${table(
    [
      'PO number',
      'Supplier',
      'Expected',
      'Lines',
      '#Ordered',
      'Received',
      'Status',
      'Created by',
      '',
    ],
    [
      [
        '<span class="code" style="color:#000">SAM-PO-000231</span>',
        who('RG', 'Ramesh Goud', 'Chevella'),
        'Thu, 3 Dec · 5 AM',
        '3 items',
        '<span class="mono">310 kg</span>',
        `<div style="display:flex;gap:8px;align-items:center;width:130px"><div class="bar" style="flex:1"><i style="width:0%"></i></div><span class="mono dim">0%</span></div>`,
        poPill('Sent'),
        'Vinod K.',
        more(),
      ],
      [
        '<span class="code" style="color:#000">SAM-PO-000230</span>',
        who('LD', 'Lakshmi Devi', 'Shabad'),
        'Thu, 3 Dec · 5 AM',
        '3 items',
        '<span class="mono">140 bunch</span>',
        `<div style="display:flex;gap:8px;align-items:center;width:130px"><div class="bar" style="flex:1"><i style="width:60%"></i></div><span class="mono">60%</span></div>`,
        poPill('Partial'),
        'Vinod K.',
        more(),
      ],
      [
        '<span class="code" style="color:#000">SAM-PO-000229</span>',
        who('VY', 'Venkatesh Yadav', 'Shankarpally'),
        'Wed, 2 Dec · 5 AM',
        '3 items',
        '<span class="mono">260 kg</span>',
        `<div style="display:flex;gap:8px;align-items:center;width:130px"><div class="bar" style="flex:1"><i style="width:100%"></i></div><span class="mono">100%</span></div>`,
        poPill('Received'),
        'Sravani R.',
        more(),
      ],
      [
        '<span class="code" style="color:#000">SAM-PO-000228</span>',
        who('SB', 'Sujatha Bai', 'Kandukur'),
        'Wed, 2 Dec · 5 AM',
        '2 items',
        '<span class="mono">90 kg</span>',
        `<div style="display:flex;gap:8px;align-items:center;width:130px"><div class="bar" style="flex:1"><i style="width:100%"></i></div><span class="mono">100%</span></div>`,
        poPill('Received'),
        'Sravani R.',
        more(),
      ],
      [
        '<span class="code" style="color:#000">SAM-PO-000227</span>',
        who('SR', 'Srinivas Reddy', 'Moinabad'),
        'Fri, 4 Dec · 5 AM',
        '2 items',
        '<span class="mono">180 kg</span>',
        '<span class="dim">—</span>',
        poPill('Draft'),
        'Anil Kumar',
        more(),
      ],
      [
        '<span class="code" style="color:#000">SAM-PO-000226</span>',
        who('MN', 'Mahesh Naik', 'Pargi'),
        'Tue, 1 Dec · 5 AM',
        '1 item',
        '<span class="mono">50 kg</span>',
        '<span class="dim">—</span>',
        poPill('Cancelled'),
        'Vinod K.',
        more(),
      ],
    ],
  )}<div style="flex:1"></div>${pager('Showing 1–6 of 64', ['1', '2', '...', '11'])}
</div>`,
);

const box = (v, err) =>
  `<div class="input ${err ? 'err' : ''}" style="height:34px;width:64px;justify-content:flex-end;padding:0 10px"><span class="mono">${v}</span></div>`;
const rcvRow = (k, n, ord, rec, acc, rej, dmg, ok) => [
  prod(k, n, `Ordered ${ord} kg`),
  box(rec),
  box(acc, !ok),
  box(rej),
  box(dmg),
  '<span class="pill out" style="height:24px">A</span>',
  ok ? pill('OK', 'ok') : pill(`Off ${rec - acc - rej - dmg} kg`, 'warn'),
];
const receive = shell(
  'Receiving & quality',
  `${head(cr('Procurement', 'SAM-PO-000231', 'Receive'), 'Receive goods', 'Accepted + rejected + damaged must equal received. Only accepted quantity becomes sellable stock.', `${btn('Save draft', 'sec')}${btn('Post receipt', '', 'check')}`)}
<div class="card" style="padding:14px 18px;display:flex;gap:40px;font-size:12.5px">${[
    ['Supplier', 'Ramesh Goud · SAM-FRM-000123'],
    ['Purchase order', 'SAM-PO-000231 · Sent'],
    ['Expected', 'Thu, 3 Dec · 5:00 AM'],
    ['Location', 'Kokapet collection centre'],
    ['Received by', 'Vinod K.'],
  ]
    .map(([k, v]) => `<div><div class="dim">${k}</div><b style="font-weight:600">${v}</b></div>`)
    .join('')}</div>
<div style="display:grid;grid-template-columns:1fr 320px;gap:16px;flex:1;min-height:0">
  <div class="card" style="overflow:hidden">${table(['Product', 'Received', 'Accepted', 'Rejected', 'Damaged', 'Grade', 'Check'], [rcvRow('tomato', 'Tomato – Hybrid', 120, 118, 110, 5, 3, true), rcvRow('onion', 'Onion – Nashik', 150, 150, 140, 4, 0, false), rcvRow('chilli', 'Green Chilli', 40, 40, 40, 0, 0, true)])}
  <div class="note" style="margin:16px">${I('alert', 17, '#CF490C')}<span><b>Onion – Nashik</b> is off by 6 kg. Fix the quantities or record the difference as an exception before posting.</span></div></div>
  <div style="display:flex;flex-direction:column;gap:16px">
    <div class="card" style="padding:16px"><h3 style="font-size:15px;font-weight:600;margin-bottom:12px">Evidence photos</h3><div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">${['hero-veg-basket', 'hero-roots', 'hero-radish'].map((k) => `<img src="${src(k)}" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px">`).join('')}</div><span class="btn sec sm" style="margin-top:12px;width:100%;justify-content:center">${I('upload', 15)}Add photos</span></div>
    <div class="card" style="padding:16px"><h3 style="font-size:15px;font-weight:600;margin-bottom:10px">Batches on posting</h3>${[
      ['SAM-B-000514', 'Tomato · 110 kg'],
      ['SAM-B-000515', 'Onion · 140 kg'],
      ['SAM-B-000516', 'Chilli · 40 kg'],
    ]
      .map(
        ([b, t]) =>
          `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line);font-size:12.5px"><span class="code" style="color:#000">${b}</span><span class="muted">${t}</span></div>`,
      )
      .join('')}</div>
  </div>
</div>`,
);

const btPill = (s) =>
  ({
    Available: pill('Available', 'ok'),
    Held: pill('On hold', 'go'),
    Recalled: pill('Recalled', 'dk'),
    Low: pill('Low', 'warn'),
  })[s];
const inventory = shell(
  'Inventory & batches',
  `${head(cr('Operations', 'Inventory &amp; batches'), 'Inventory &amp; batches', "Accepted stock by batch. Held and recalled batches can't be reserved.", `${btn('Stock adjustment', 'sec', 'pencil')}${btn('Export', 'sec', 'download')}`)}
<div class="kpis">${kpi('On hand (accepted)', 'layers', '1.82', 't', 'Across 46 batches')}${kpi('Reserved for orders', 'cart', '640', 'kg', '212 orders for 3 Dec')}${kpi('Available (on-hand ATP)', 'leaf', '1.18', 't', 'Plus open farmer supply')}${kpi('Held or recalled', 'alert', '3', 'batches', '<span class="up">1 recall</span> open')}</div>
<div class="card" style="overflow:hidden;flex:1;display:flex;flex-direction:column">
  <div class="tbar"><span class="seg"><span class="on">By batch</span><span>By product</span></span><div class="field" style="width:280px">${I('search', 16)}Batch, product or supplier</div>${sel('Status: Any')}${sel('Received: Last 7 days')}</div>
  ${table(
    [
      'Batch',
      'Product',
      'Supplier',
      'Received',
      '#On hand',
      '#Reserved',
      '#Available',
      'Status',
      '',
    ],
    [
      [
        '<span class="code" style="color:#000">SAM-B-000512</span>',
        prod('tomato', 'Tomato – Hybrid', 'Grade A'),
        'Ramesh Goud',
        '2 Dec, 5:20 AM',
        '<span class="mono">110 kg</span>',
        '<span class="mono">84 kg</span>',
        '<b class="mono">26 kg</b>',
        btPill('Low'),
        more(),
      ],
      [
        '<span class="code" style="color:#000">SAM-B-000511</span>',
        prod('onion', 'Onion – Nashik', 'Grade A'),
        'Venkatesh Yadav',
        '2 Dec, 5:05 AM',
        '<span class="mono">240 kg</span>',
        '<span class="mono">96 kg</span>',
        '<b class="mono">144 kg</b>',
        btPill('Available'),
        more(),
      ],
      [
        '<span class="code" style="color:#000">SAM-B-000509</span>',
        prod('spinach', 'Palak (Spinach)', 'Grade A'),
        'Lakshmi Devi',
        '2 Dec, 4:50 AM',
        '<span class="mono">60 bunch</span>',
        '<span class="mono">60 bunch</span>',
        '<b class="mono">0</b>',
        btPill('Available'),
        more(),
      ],
      [
        '<span class="code" style="color:#000">SAM-B-000506</span>',
        prod('carrot', 'Carrot – Ooty', 'Grade B'),
        'Srinivas Reddy',
        '1 Dec, 5:30 AM',
        '<span class="mono">80 kg</span>',
        '<span class="mono">0 kg</span>',
        '<b class="mono">0 kg</b>',
        btPill('Held'),
        more(),
      ],
      [
        '<span class="code" style="color:#000">SAM-B-000503</span>',
        prod('cucumber', 'Cucumber – English', 'Grade A'),
        'Sujatha Bai',
        '1 Dec, 5:10 AM',
        '<span class="mono">45 kg</span>',
        '<span class="mono">0 kg</span>',
        '<b class="mono">0 kg</b>',
        btPill('Recalled'),
        more(),
      ],
      [
        '<span class="code" style="color:#000">SAM-B-000501</span>',
        prod('banana', 'Banana – Robusta', 'Grade A'),
        'Krishna Rao',
        '1 Dec, 4:45 AM',
        '<span class="mono">600 pc</span>',
        '<span class="mono">210 pc</span>',
        '<b class="mono">390 pc</b>',
        btPill('Available'),
        more(),
      ],
    ],
  )}<div style="flex:1"></div>${pager('Showing 1–6 of 46 batches', ['1', '2', '...', '8'])}
</div>`,
  { h: 940 },
);

/* ================= 04 ORDERS & DISPATCH ================= */
const oPill = (s) =>
  ({
    Placed: pill('Placed', 'out'),
    Packed: pill('Packed', 'ok'),
    Out: pill('Out for delivery', 'go'),
    Delivered: pill('Delivered', 'mute'),
    Cancelled: pill('Cancelled', 'dk'),
  })[s];
const payPill = (s) =>
  ({
    Paid: pill('Paid', 'ok', false),
    Pending: pill('Pending', 'warn', false),
    COD: pill('COD due', 'out', false),
    Refund: pill('Refund processing', 'mute', false),
  })[s];
const orders = shell(
  'Orders',
  `${head(cr('Orders', 'All orders'), 'Orders', 'Delivery date Thu, 3 Dec · 212 orders · ₹38,460 gross', `${sel('Thu, 3 Dec 2026', true, 'cal')}${btn('Export', 'sec', 'download')}`)}
<div class="card" style="overflow:hidden;flex:1;display:flex;flex-direction:column">
  ${tabs(
    [
      ['All', 212],
      ['Placed', 148],
      ['Packed', 41],
      ['Out for delivery', 0],
      ['Delivered', 0],
      ['Cancelled', 6],
      ['Needs attention', 3],
    ],
    'All',
  )}
  <div class="tbar"><div class="field" style="width:300px">${I('search', 16)}Order ID, customer or phone</div>${sel('Slot: All')}${sel('Zone: All')}${sel('Payment: Any')}</div>
  ${table(
    ['Order', 'Customer', 'Slot', 'Zone', 'Items', '#Amount', 'Payment', 'Status', 'Placed'],
    [
      [
        '<b>#SK-104238</b>',
        who('PR', 'Priya Reddy', '+91 98765 •••10'),
        '6–8 AM',
        'Madhapur',
        '4',
        '<b class="mono">₹160</b>',
        payPill('Paid'),
        oPill('Packed'),
        '<span class="muted">1 Dec, 7:42 PM</span>',
      ],
      [
        '<b>#SK-104237</b>',
        who('AS', 'Arjun Sharma', '+91 99082 •••43'),
        '6–8 AM',
        'Kondapur',
        '7',
        '<b class="mono">₹412</b>',
        payPill('Paid'),
        oPill('Placed'),
        '<span class="muted">1 Dec, 7:31 PM</span>',
      ],
      [
        '<b>#SK-104236</b>',
        who('MK', 'Meena K.', '+91 90147 •••88'),
        '8–10 AM',
        'Gachibowli',
        '3',
        '<b class="mono">₹98</b>',
        payPill('Pending'),
        oPill('Placed'),
        '<span class="muted">1 Dec, 7:20 PM</span>',
      ],
      [
        '<b>#SK-104235</b>',
        who('RV', 'Rahul V.', '+91 81065 •••21'),
        '6–8 AM',
        'Madhapur',
        '5',
        '<b class="mono">₹236</b>',
        payPill('COD'),
        oPill('Packed'),
        '<span class="muted">1 Dec, 7:02 PM</span>',
      ],
      [
        '<b>#SK-104234</b>',
        who('SN', 'Sneha N.', '+91 96660 •••54'),
        '8–10 AM',
        'HITEC City',
        '2',
        '<b class="mono">₹74</b>',
        payPill('Refund'),
        oPill('Cancelled'),
        '<span class="muted">1 Dec, 6:48 PM</span>',
      ],
      [
        '<b>#SK-104233</b>',
        who('KG', 'Kiran G.', '+91 97048 •••76'),
        '6–8 AM',
        'Kondapur',
        '9',
        '<b class="mono">₹540</b>',
        payPill('Paid'),
        oPill('Placed'),
        '<span class="muted">1 Dec, 6:40 PM</span>',
      ],
    ],
  )}<div style="flex:1"></div>${pager('Showing 1–6 of 212 orders', ['1', '2', '...', '36'])}
</div>`,
);

const tstep = (t, s, st, last) =>
  `<div style="display:flex;gap:12px"><div style="display:flex;flex-direction:column;align-items:center"><div style="width:20px;height:20px;border-radius:50%;${st === 'done' ? 'background:#F98029' : st === 'now' ? 'border:2px solid #F98029;box-shadow:0 0 0 4px rgba(249,128,41,.18)' : 'border:2px solid rgba(0,0,0,.18)'};display:flex;align-items:center;justify-content:center">${st === 'done' ? I('check', 12, '#fff', 3) : ''}</div>${last ? '' : `<div style="width:2px;flex:1;min-height:20px;background:${st === 'done' ? '#F98029' : 'rgba(0,0,0,.12)'}"></div>`}</div><div style="padding-bottom:${last ? 0 : 12}px"><div style="font-weight:${st === 'now' ? 700 : 500};${st === 'up' ? 'color:rgba(0,0,0,.42)' : ''}">${t}</div><div class="dim" style="font-size:11.5px">${s}</div></div></div>`;
const orderDetail = shell(
  'Orders',
  `${head(cr('Orders', '#SK-104238'), `#SK-104238 &nbsp;${oPill('Packed')}`, 'Placed 1 Dec, 7:42 PM · Delivery Thu, 3 Dec, 6–8 AM · Madhapur zone', `${btn('Request refund', 'sec', 'wallet')}${btn('Cancel order', 'danger', 'x')}`)}
<div style="display:grid;grid-template-columns:2fr 1fr;gap:16px;flex:1;min-height:0">
  <div style="display:flex;flex-direction:column;gap:16px">
    <div class="card" style="overflow:hidden"><div class="card-h" style="padding-bottom:12px"><h3>Items</h3><span class="dim" style="font-size:12px">Snapshot at order time</span></div>
    ${table(
      ['Product', 'Pack', '#Qty', '#Unit price', '#Total', 'Batch'],
      [
        [
          prod('tomato', 'Tomato – Hybrid', 'SKU TOM-HYB-500G'),
          '500 g',
          '2',
          '₹24',
          '<b>₹48</b>',
          '<span class="code">SAM-B-000512</span>',
        ],
        [
          prod('onion', 'Onion – Nashik', 'SKU ONI-NSK-1KG'),
          '1 kg',
          '1',
          '₹38',
          '<b>₹38</b>',
          '<span class="code">SAM-B-000511</span>',
        ],
        [
          prod('coriander', 'Coriander Leaves', 'SKU COR-BUN'),
          '1 bunch',
          '1',
          '₹12',
          '<b>₹12</b>',
          '<span class="code">SAM-B-000510</span>',
        ],
        [
          prod('banana', 'Banana – Robusta', 'SKU BAN-ROB-6'),
          '6 pcs',
          '1',
          '₹42',
          '<b>₹42</b>',
          '<span class="code">SAM-B-000501</span>',
        ],
      ],
    )}
    <div style="padding:12px 16px;display:flex;justify-content:flex-end"><div style="width:280px;font-size:13px">${[
      ['Items total', '₹140'],
      ['Delivery fee', '₹20'],
    ]
      .map(
        ([k, v]) =>
          `<div style="display:flex;justify-content:space-between;padding:4px 0"><span class="muted">${k}</span><span>${v}</span></div>`,
      )
      .join(
        '',
      )}<div class="hr" style="margin:6px 0"></div><div style="display:flex;justify-content:space-between;font-weight:700;font-size:15px"><span>Total</span><span>₹160</span></div></div></div></div>
    <div class="card" style="padding:16px 18px"><h3 style="font-size:15px;font-weight:600;margin-bottom:14px">Status history</h3><div style="display:grid;grid-template-columns:1fr 1fr;gap:0 24px">${tstep('Order placed', '1 Dec, 7:42 PM · customer', 'done')}${tstep('Payment captured', '1 Dec, 7:43 PM · Razorpay webhook', 'done')}${tstep('Picked &amp; packed', '3 Dec, 5:10 AM · Vinod K.', 'done')}${tstep('Assigned to rider', 'Waiting for dispatch', 'now')}</div></div>
  </div>
  <div style="display:flex;flex-direction:column;gap:16px">
    <div class="card" style="padding:16px 18px"><h3 style="font-size:15px;font-weight:600;margin-bottom:12px">Customer</h3>${who('PR', 'Priya Reddy', '+91 98765 43210 · 14 orders')}<div class="hr" style="margin:12px 0"></div><div style="font-size:12.5px;line-height:19px"><div class="dim">Deliver to · Home</div>Flat 204, Green Residency, Road No. 36, Madhapur, Hyderabad 500081</div></div>
    <div class="card" style="padding:16px 18px"><h3 style="font-size:15px;font-weight:600;margin-bottom:10px">Payment</h3>${[
      ['Method', 'Razorpay · UPI'],
      ['Provider order', 'order_Nd8f2Lq…'],
      ['Captured', '₹160.00 INR'],
      ['Refunds', 'None'],
    ]
      .map(
        ([k, v]) =>
          `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line);font-size:12.5px"><span class="muted">${k}</span><b style="font-weight:500">${v}</b></div>`,
      )
      .join('')}<div style="margin-top:10px">${pill('Paid · verified by webhook', 'ok')}</div></div>
    <div class="card" style="padding:16px 18px"><h3 style="font-size:15px;font-weight:600;margin-bottom:10px">Delivery</h3><div style="display:flex;justify-content:space-between;align-items:center"><span class="muted" style="font-size:12.5px">Rider</span><span class="btn sec sm">Assign rider</span></div><div style="display:flex;justify-content:space-between;margin-top:10px;font-size:12.5px"><span class="muted">Substitution</span><b style="font-weight:500">No substitutions</b></div></div>
  </div>
</div>`,
  { h: 1000 },
);

const tk = (id, area, items, amt, tags, rider) =>
  `<div class="tk"><div style="display:flex;justify-content:space-between;align-items:center"><b>${id}</b>${tags}</div><div class="muted" style="font-size:12px;display:flex;gap:6px;align-items:center">${I('pin', 13)}${area}</div><div style="display:flex;justify-content:space-between;align-items:center;font-size:12px"><span class="dim">${items} items · <b style="color:#000">${amt}</b></span>${rider ? `<div class="av sm lt" style="width:26px;height:26px;font-size:10px">${rider}</div>` : '<span style="color:var(--deep);font-weight:600">Assign</span>'}</div></div>`;
const dispatch = shell(
  'Dispatch',
  `${head(cr('Orders', 'Dispatch'), 'Dispatch board', 'Thu, 3 Dec · drag orders onto a rider. Sequence is manual for now.', `<span class="seg"><span class="on">6–8 AM · 128</span><span>8–10 AM · 84</span></span>${sel('Zone: All')}${btn('Riders', 'sec', 'users')}`)}
<div class="kan">
  <div class="col"><div class="ch">Ready to assign <span class="pill out" style="height:22px">41</span></div>${tk('#SK-104238', 'Madhapur · Road 36', 4, '₹160', '', '')}${tk('#SK-104235', 'Madhapur · Ayyappa Soc.', 5, '₹236', pill('COD', 'out', false), '')}${tk('#SK-104229', 'Kondapur · Botanical Gdn', 3, '₹118', '', '')}${tk('#SK-104226', 'Kondapur · Kothaguda', 6, '₹305', '', '')}</div>
  <div class="col"><div class="ch">Assigned <span class="pill out" style="height:22px">52</span></div>${tk('#SK-104221', 'Gachibowli · DLF Rd', 2, '₹74', '', 'RT')}${tk('#SK-104219', 'Gachibowli · Indira Ngr', 8, '₹486', pill('COD', 'out', false), 'RT')}${tk('#SK-104214', 'HITEC City · Cyber Twrs', 4, '₹190', '', 'SM')}</div>
  <div class="col"><div class="ch">Out for delivery <span class="pill go" style="height:22px">29</span></div>${tk('#SK-104203', 'Madhapur · Image Gdns', 3, '₹142', '', 'RV')}${tk('#SK-104199', 'Kondapur · Raghavendra Col', 5, '₹260', pill('COD', 'out', false), 'RV')}${tk('#SK-104194', 'Gachibowli · Telecom Ngr', 2, '₹66', '', 'SM')}</div>
  <div class="col"><div class="ch">Delivered <span class="pill ok" style="height:22px">5</span></div>${tk('#SK-104188', 'Madhapur · Kavuri Hills', 6, '₹318', pill('OTP ✓', 'ok', false), 'RV')}${tk('#SK-104185', 'Kondapur · Whitefields', 4, '₹204', pill('OTP ✓', 'ok', false), 'SM')}<div class="tk" style="border-color:rgba(207,73,12,.4)"><div style="display:flex;justify-content:space-between"><b>#SK-104181</b>${pill('Failed', 'dk', false)}</div><div class="dim" style="font-size:12px">Customer not reachable · 6:52 AM</div></div></div>
</div>`,
);

const sb = (light) =>
  `<div style="height:30px;display:flex;align-items:center;justify-content:space-between;padding:0 20px;font-size:12px;font-weight:600;color:${light ? '#fff' : '#000'}"><span>6:12</span><span>●●● ▮</span></div>`;
const stop = (n, id, name, area, amt, cod, done) =>
  `<div class="card" style="padding:12px 14px;display:flex;gap:12px;align-items:center;${done ? 'opacity:.55' : ''}"><div style="width:32px;height:32px;border-radius:50%;${done ? 'background:var(--orange)' : 'background:var(--tint);color:var(--deep)'};display:flex;align-items:center;justify-content:center;font-weight:700">${done ? I('check', 16, '#fff', 3) : n}</div><div style="flex:1;min-width:0"><div style="font-weight:600">${name} <span class="dim" style="font-weight:500;font-size:11.5px">${id}</span></div><div class="dim" style="font-size:12px;white-space:nowrap;overflow:hidden">${area}</div>${cod ? `<span class="pill out" style="height:20px;font-size:10.5px;margin-top:4px">Collect ${amt} cash</span>` : ''}</div><div class="iconbtn" style="width:36px;height:36px;border-radius:50%;background:var(--tint);border:0">${I('phone', 16, '#CF490C')}</div></div>`;
const riderList = `<div class="screen phone"><div style="background:linear-gradient(160deg,#F98029,#CF490C);color:#fff;padding-bottom:18px">${sb(true)}<div style="padding:4px 18px 0"><div style="font-size:12px;opacity:.9">Rider · Ravi Teja</div><div style="font-size:21px;font-weight:700;margin-top:2px">Today, 6–8 AM</div><div style="display:flex;justify-content:space-between;font-size:12px;margin-top:12px"><span>2 of 9 delivered</span><span>3 COD · ₹708</span></div><div style="height:6px;border-radius:6px;background:rgba(255,255,255,.3);margin-top:6px"><i style="display:block;width:22%;height:100%;border-radius:6px;background:#fff"></i></div></div></div>
<div style="flex:1;background:var(--surface);padding:12px;display:flex;flex-direction:column;gap:10px">${stop(1, '#SK-104188', 'Lakshmi P.', 'Kavuri Hills, Phase 2', '₹318', false, true)}${stop(2, '#SK-104203', 'Arun M.', 'Image Gardens Rd, Madhapur', '₹142', false, true)}${stop(3, '#SK-104199', 'Divya S.', 'Raghavendra Colony, Kondapur', '₹260', true)}${stop(4, '#SK-104221', 'Naveen R.', 'DLF Road, Gachibowli', '₹74', false)}${stop(5, '#SK-104219', 'Sowmya K.', 'Indira Nagar, Gachibowli', '₹486', true)}</div></div>`;
const otpBox = (d) =>
  `<div style="width:56px;height:62px;border-radius:14px;border:${d ? '1.5px solid rgba(0,0,0,.18)' : '2px solid #F98029'};display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700">${d}</div>`;
const riderOtp = `<div class="screen phone">${sb()}<div style="display:flex;align-items:center;gap:10px;padding:6px 14px">${I('chevL', 22)}<b style="font-size:16px">Stop 3 · #SK-104199</b></div>
<div style="padding:8px 16px;display:flex;flex-direction:column;gap:12px;flex:1">
  <div class="card" style="padding:14px"><div style="display:flex;justify-content:space-between"><div><b style="font-size:15px">Divya S.</b><div class="dim" style="font-size:12px">Flat 3B, Sai Residency, Raghavendra Colony, Kondapur</div></div><div class="iconbtn" style="border-radius:50%;background:var(--tint);border:0">${I('phone', 17, '#CF490C')}</div></div><div class="hr" style="margin:12px 0"></div><div style="display:flex;justify-content:space-between;font-size:13px"><span class="muted">5 items</span><b style="color:var(--deep)">Collect ₹260 cash</b></div></div>
  <div style="font-size:15px;font-weight:600;margin-top:6px">Enter delivery code</div><div class="muted" style="font-size:12.5px;margin-top:-6px">Ask the customer for the 4-digit code in their app.</div>
  <div style="display:flex;gap:10px">${otpBox('7')}${otpBox('3')}${otpBox('')}${otpBox('')}</div>
  <div class="card" style="padding:12px 14px;display:flex;justify-content:space-between;align-items:center"><span style="font-size:13px">Cash collected</span><div class="input" style="width:120px;height:38px;justify-content:flex-end;font-weight:600">₹260</div></div>
  <div style="flex:1"></div>
  <span class="btn lg" style="width:100%">Mark delivered</span><span class="btn lg sec" style="width:100%;color:var(--deep)">Couldn't deliver</span>
</div><div style="height:20px"></div></div>`;

/* ================= 05 FINANCE & SUPPORT ================= */
const payments = shell(
  'Payments & refunds',
  `${head(cr('Finance', 'Payments &amp; refunds'), 'Payments &amp; refunds', 'Razorpay events are verified on the server. Nothing is shown as refunded until the provider confirms.', `${sel('Last 7 days', false, 'cal')}${btn('Export', 'sec', 'download')}`)}
<div class="kpis">${kpi('Captured (7 days)', 'wallet', '₹2.84L', '', '1,642 payments')}${kpi('Open exceptions', 'alert', '3', '', 'Oldest 5 h ago')}${kpi('Refunds in progress', 'refresh', '5', '', '₹1,184 total')}${kpi('COD to reconcile', 'truck', '₹6,920', '', 'From 4 riders')}</div>
<div class="card" style="overflow:hidden"><div class="card-h" style="padding-bottom:12px"><div><h3>Payment exceptions</h3><div class="sub">Resolve with a reason; every action is audited</div></div></div>
${table(
  ['Type', 'Order', 'Provider payment', '#Expected', '#Captured', 'Age', ''],
  [
    [
      pill('Capture after release', 'go'),
      '<b>#SK-104119</b>',
      '<span class="code">pay_Nd2kQ8…</span>',
      '₹312',
      '₹312',
      '5 h',
      `${btn('Re-reserve', 'sec sm')} ${btn('Refund', 'sm')}`,
    ],
    [
      pill('Amount mismatch', 'warn'),
      '<b>#SK-104152</b>',
      '<span class="code">pay_Nd4aL1…</span>',
      '₹210',
      '₹201',
      '2 h',
      btn('Review', 'sec sm'),
    ],
    [
      pill('Duplicate capture', 'dk'),
      '<b>#SK-104170</b>',
      '<span class="code">pay_Nd5xP3…</span>',
      '₹96',
      '₹192',
      '48 min',
      btn('Refund duplicate', 'sm'),
    ],
  ],
)}</div>
<div class="card" style="overflow:hidden;flex:1"><div class="card-h" style="padding-bottom:12px"><h3>Refunds</h3>${sel('Status: Any')}</div>
${table(
  ['Refund', 'Order', 'Reason', '#Amount', 'Requested by', 'Status'],
  [
    [
      'RF-2291',
      '#SK-104234',
      'Cancelled before cutoff',
      '₹74',
      'Customer',
      pill('Refund is being processed', 'go'),
    ],
    [
      'RF-2290',
      '#SK-104011',
      'Missing item · support',
      '₹24',
      'Asha (support)',
      pill('Manual review', 'warn'),
    ],
    [
      'RF-2287',
      '#SK-103555',
      'Cancelled by customer',
      '₹96',
      'Customer',
      pill('Refund completed', 'ok'),
    ],
  ],
)}</div>`,
  { h: 1000 },
);

const ticket = (s, n, o, st, t, on) =>
  `<div style="padding:14px 16px;border-bottom:1px solid var(--line);${on ? 'background:var(--tint);box-shadow:inset 3px 0 0 #F98029' : ''}"><div style="display:flex;justify-content:space-between"><b style="font-size:13px">${s}</b><span class="dim" style="font-size:11px">${t}</span></div><div class="muted" style="font-size:12px;margin:2px 0 6px">${n} · ${o}</div>${st}</div>`;
const msg = (mine, internal, who, txt, t) =>
  `<div style="display:flex;${mine ? 'justify-content:flex-end' : ''}"><div style="max-width:520px;border-radius:14px;padding:12px 14px;${internal ? 'background:#fff;border:1.5px dashed rgba(207,73,12,.5)' : mine ? 'background:var(--tint)' : 'background:#fff;border:1px solid var(--line)'}"><div style="font-size:11.5px;font-weight:600;margin-bottom:4px;${internal ? 'color:var(--deep)' : ''}">${who}${internal ? ' · Internal note, not visible to customer' : ''}</div><div style="font-size:13px;line-height:20px">${txt}</div><div class="dim" style="font-size:11px;margin-top:6px">${t}</div></div></div>`;
const support = shell(
  'Support',
  `${head(cr('Customers', 'Support'), 'Support', '5 open · 2 waiting on customer · average first reply 14 min', `${sel('Assigned to me', true)}${btn('New ticket', '', 'plus')}`)}
<div class="card" style="flex:1;display:grid;grid-template-columns:340px 1fr 280px;overflow:hidden;min-height:0">
  <div style="border-right:1px solid var(--line);overflow:hidden"><div class="tbar"><div class="field" style="flex:1">${I('search', 16)}Search tickets</div></div>${ticket('Missing item', 'Priya Reddy', '#SK-103912', pill('Open', 'go'), '9:20 AM', true)}${ticket('Delivery came late', 'Arjun Sharma', '#SK-103988', pill('Open', 'go'), '8:02 AM')}${ticket('Refund not received', 'Sneha N.', '#SK-104234', pill('Waiting on customer', 'out'), 'Yesterday')}${ticket('Change delivery address', 'Meena K.', '#SK-104236', pill('Resolved', 'mute'), 'Yesterday')}</div>
  <div style="display:flex;flex-direction:column;min-width:0"><div style="padding:14px 18px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center"><div><b style="font-size:15px">Missing item</b><div class="dim" style="font-size:12px">TKT-0412 · Priya Reddy · order #SK-103912</div></div><div class="acts">${btn('Request refund', 'sec sm')}${btn('Resolve', 'sm', 'check')}</div></div>
    <div style="flex:1;padding:18px;display:flex;flex-direction:column;gap:12px;background:#fcfbfa">${msg(false, false, 'Priya Reddy', 'One bunch of coriander was missing from my order today. Everything else was fine.', 'Sat, 28 Nov · 9:02 AM')}${msg(true, true, 'Asha (support)', 'Packing log shows 1 bunch packed from SAM-B-000510. Checking with Vinod.', '9:12 AM')}${msg(true, false, 'Asha (support)', "Sorry about that, Priya. We're checking with the packing team and will update you here shortly.", '9:20 AM')}</div>
    <div style="padding:12px 18px;border-top:1px solid var(--line)"><span class="seg"><span class="on">Reply to customer</span><span>Internal note</span></span><div class="input" style="margin-top:10px;height:56px;align-items:flex-start;padding-top:10px"><span class="ph">Write a reply…</span></div><div style="display:flex;justify-content:flex-end;margin-top:10px">${btn('Send reply', 'sm')}</div></div></div>
  <div style="border-left:1px solid var(--line);padding:16px">${who('PR', 'Priya Reddy', '14 orders · since Sep 2026')}<div class="hr" style="margin:14px 0"></div><div style="font-size:12px;font-weight:600;letter-spacing:.6px" class="dim">ORDER #SK-103912</div><div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">${[
    ['mango', 'Mango – Banganapalli', '1 kg'],
    ['potato', 'Potato', '1 kg'],
    ['coriander', 'Coriander Leaves', '1 bunch'],
  ]
    .map(([k, n, p]) => prod(k, n, p))
    .join('')}</div><div class="hr" style="margin:14px 0"></div>${[
    ['Delivered', '28 Nov, 7:12 AM'],
    ['Paid', '₹212 · UPI'],
    ['Rider', 'Ravi Teja'],
  ]
    .map(
      ([k, v]) =>
        `<div style="display:flex;justify-content:space-between;padding:4px 0;font-size:12.5px"><span class="muted">${k}</span><b style="font-weight:500">${v}</b></div>`,
    )
    .join('')}</div>
</div>`,
);

/* ================= 06 ADMIN ================= */
const role = (r) =>
  `<span class="pill ${r === 'Super admin' ? 'dk' : 'ok'}" style="height:22px">${r}</span>`;
const staffBody =
  () => `${head(cr('Admin', 'Staff &amp; roles'), 'Staff &amp; roles', 'One person can hold several roles. Deactivating someone signs them out everywhere.', btn('Add staff', '', 'plus'))}
<div class="card" style="overflow:hidden;flex:1;display:flex;flex-direction:column">
  ${tabs(
    [
      ['Active', 14],
      ['Deactivated', 2],
    ],
    'Active',
  )}
  ${table(
    ['Name', 'Roles', 'Status', 'Last sign-in', 'Added', ''],
    [
      [
        who('AK', 'Anil Kumar', 'anil.kumar@samkrushi.in', 'dk'),
        role('Super admin'),
        pill('Active'),
        'Today, 8:02 AM',
        '23 Nov 2026',
        more(),
      ],
      [
        who('VK', 'Vinod K.', 'vinod.k@samkrushi.in'),
        `${role('Operations')} ${role('Dispatch')}`,
        pill('Active'),
        'Today, 4:41 AM',
        '24 Nov 2026',
        more(),
      ],
      [
        who('SR', 'Sravani R.', 'sravani.r@samkrushi.in'),
        role('Operations'),
        pill('Active'),
        'Today, 9:30 AM',
        '24 Nov 2026',
        more(),
      ],
      [
        who('AS', 'Asha S.', 'asha.s@samkrushi.in'),
        role('Support'),
        pill('Active'),
        'Today, 9:05 AM',
        '26 Nov 2026',
        more(),
      ],
      [
        who('NB', 'Nikhil B.', 'nikhil.b@samkrushi.in'),
        role('Finance'),
        pill('Must change password', 'out'),
        'Never',
        '1 Dec 2026',
        more(),
      ],
      [
        who('RT', 'Ravi Teja', 'Rider · phone sign-in TBD'),
        role('Rider'),
        pill('Active'),
        'Today, 5:55 AM',
        '28 Nov 2026',
        more(),
      ],
    ],
  )}<div style="flex:1"></div>
</div>`;
const roleChk = (r, d, on) =>
  `<div style="display:flex;gap:12px;align-items:flex-start;padding:10px 12px;border-radius:12px;border:${on ? '1.5px solid #F98029' : '1px solid var(--line)'};background:${on ? 'var(--tint)' : '#fff'}"><span style="width:20px;height:20px;border-radius:6px;${on ? 'background:var(--orange)' : 'border:1.5px solid var(--line-2)'};display:flex;align-items:center;justify-content:center;flex:0 0 auto;margin-top:1px">${on ? I('check', 12, '#fff', 3) : ''}</span><div><b style="font-weight:600">${r}</b><div class="dim" style="font-size:12px">${d}</div></div></div>`;
const staff = shell('Staff & roles', staffBody(), {
  overlay: `<div class="scrim"></div><div class="modal"><div style="padding:22px 24px 0;display:flex;justify-content:space-between"><div><div style="font-size:19px;font-weight:700">Add staff member</div><div class="muted" style="font-size:12.5px">They'll set a new password on first sign-in.</div></div><span class="iconbtn">${I('x', 18)}</span></div>
<div style="padding:18px 24px;display:flex;flex-direction:column;gap:14px"><div class="fgrid">${input('Full name', 'Nikhil B.', { req: true })}${input('Work email', 'nikhil.b@samkrushi.in', { req: true, cls: 'focus' })}</div>
<div><div class="flabel">Roles <b>*</b></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${roleChk('Operations', 'Farmers, supply, procurement', false)}${roleChk('Finance', 'Payments, refunds, reports', true)}${roleChk('Dispatch', 'Riders and deliveries', false)}${roleChk('Support', 'Tickets, refund requests', false)}${roleChk('Viewer', 'Read-only, masked data', false)}${roleChk('Super admin', 'Everything incl. audit', false)}</div></div>
<div class="note">${I('key', 17, '#CF490C')}<span>A one-time temporary password is shown once after you save. Share it privately.</span></div></div>
<div style="padding:16px 24px;border-top:1px solid var(--line);display:flex;justify-content:flex-end;gap:10px">${btn('Cancel', 'sec')}${btn('Create account', '', 'check')}</div></div>`,
});

const act = (a) =>
  `<span class="pill mute" style="height:22px;font-family:monospace;font-size:11.5px">${a}</span>`;
const auditBody =
  () => `${head(cr('Admin', 'Audit history'), 'Audit history', 'Append-only record of every change. Visible to super admins only.', btn('Export CSV', 'sec', 'download'))}
<div class="card" style="overflow:hidden;flex:1;display:flex;flex-direction:column">
  <div class="tbar">${sel('Actor: Anyone')}${sel('Entity: Any')}${sel('Action: Any')}${sel('Last 24 hours', true, 'cal')}<div class="field" style="flex:1">${I('search', 16)}Entity ID or request ID</div></div>
  ${table(
    ['When', 'Actor', 'Action', 'Entity', 'Reason', 'Request'],
    [
      [
        '<span class="mono">2 Dec, 10:14:08</span>',
        who('SR', 'Sravani R.', 'operations_admin'),
        act('supply.create'),
        'Tomato – Hybrid · Ramesh Goud',
        '<span class="dim">—</span>',
        '<span class="code">req_8f2a…</span>',
      ],
      [
        '<span class="mono">2 Dec, 09:58:41</span>',
        who('VK', 'Vinod K.', 'operations_admin'),
        act('supply.update'),
        'Onion – Nashik · Venkatesh Yadav',
        'Rain damage',
        '<span class="code">req_7c11…</span>',
      ],
      [
        '<span class="mono">2 Dec, 09:12:20</span>',
        who('AK', 'Anil Kumar', 'super_admin', 'dk'),
        act('farmer.create'),
        'SAM-FRM-000143 · Padma Rani',
        '<span class="dim">—</span>',
        '<span class="code">req_6b90…</span>',
      ],
      [
        '<span class="mono">2 Dec, 08:40:02</span>',
        who('AK', 'Anil Kumar', 'super_admin', 'dk'),
        act('staff.roles.update'),
        'Vinod K.',
        'Covering dispatch',
        '<span class="code">req_5d3e…</span>',
      ],
      [
        '<span class="mono">2 Dec, 05:22:17</span>',
        who('VK', 'Vinod K.', 'operations_admin'),
        act('receipt.post'),
        'SAM-GRN-000188',
        '<span class="dim">—</span>',
        '<span class="code">req_4a7f…</span>',
      ],
      [
        '<span class="mono">2 Dec, 04:51:09</span>',
        who('VK', 'Vinod K.', 'operations_admin'),
        act('batch.hold'),
        'SAM-B-000506 · Carrot',
        'Soft spots on 20%',
        '<span class="code">req_3e02…</span>',
      ],
    ],
  )}<div style="flex:1"></div>${pager('Showing 1–6 of 1,284 events', ['1', '2', '...', '214'])}
</div>`;
const diff = (k, a, b) =>
  `<div style="display:grid;grid-template-columns:120px 1fr 1fr;gap:8px;font-size:12.5px;padding:8px 0;border-bottom:1px solid var(--line)"><span class="muted">${k}</span><span style="background:#f3f1ef;border-radius:6px;padding:3px 8px;text-decoration:line-through;color:rgba(0,0,0,.55)">${a}</span><span style="background:var(--tint-2);border-radius:6px;padding:3px 8px;color:var(--deep);font-weight:600">${b}</span></div>`;
const audit = shell('Audit history', auditBody(), {
  overlay: `<div class="scrim"></div><div class="drawer"><div class="dh"><div>${act('supply.update')}<div style="font-size:18px;font-weight:700;margin-top:8px">Onion – Nashik · Venkatesh Yadav</div><div class="muted" style="font-size:12.5px">2 Dec 2026, 09:58:41 IST · request req_7c11e9</div></div><span class="iconbtn">${I('x', 18)}</span></div>
<div class="db">${who('VK', 'Vinod K.', 'operations_admin · source: admin-web')}<div class="note">${I('msg', 17, '#CF490C')}<span><b>Reason:</b> Rain damage reported by farmer on call.</span></div>
<div><div style="display:grid;grid-template-columns:120px 1fr 1fr;gap:8px;font-size:11px;font-weight:600;letter-spacing:.6px" class="dim"><span>FIELD</span><span>BEFORE</span><span>AFTER</span></div>${diff('quantity', '200 kg', '150 kg')}${diff('version', '3', '4')}${diff('updated_at', '1 Dec, 18:40', '2 Dec, 09:58')}</div>
<div class="note" style="background:#f7f5f3">${I('lock', 17, 'rgba(0,0,0,.5)')}<span class="muted">Phone numbers and private keys are redacted in audit snapshots.</span></div></div></div>`,
});

const slotRow = (w, cut, cap, used, on) => [
  `<b>${w}</b>`,
  `<span class="muted">${cut}</span>`,
  `<span class="mono">${cap}</span>`,
  `<div style="display:flex;gap:10px;align-items:center;width:180px"><div class="bar" style="flex:1"><i style="width:${(used / cap) * 100}%"></i></div><span class="mono dim">${used}/${cap}</span></div>`,
  sw(on),
  I('pencil', 16, 'rgba(0,0,0,.45)'),
];
const settings = shell(
  'Settings',
  `${head(cr('Admin', 'Settings'), 'Settings', 'Changes apply immediately and are audited. Production values need founder approval.', '')}
<div style="display:grid;grid-template-columns:240px 1fr;gap:16px;flex:1;min-height:0">
  <div class="card" style="padding:10px">${[
    ['Store &amp; contacts', 'inbox'],
    ['Service zones &amp; PINs', 'pin'],
    ['Delivery slots', 'clock'],
    ['Fees &amp; limits', 'wallet'],
    ['Policies', 'file'],
    ['Pause deliveries', 'pause'],
  ]
    .map(
      ([t, i], n) =>
        `<div class="side" style="width:auto;border:0;background:none"><div class="it ${n === 2 ? 'on' : ''}" style="height:40px">${I(i, 17, n === 2 ? '#CF490C' : 'rgba(0,0,0,.6)')}${t}</div></div>`,
    )
    .join('')}</div>
  <div style="display:flex;flex-direction:column;gap:16px">
    <div class="card" style="overflow:hidden"><div class="card-h" style="padding-bottom:12px"><div><h3>Delivery slots · DEV Zone</h3><div class="sub">Customers can order until the cutoff the evening before</div></div>${btn('Add slot', 'sec sm', 'plus')}</div>
    ${table(['Window', 'Order cutoff', '#Capacity', 'Booked for 3 Dec', 'Active', ''], [slotRow('6:00 – 8:00 AM', '11:00 PM, previous day', 150, 128, true), slotRow('8:00 – 10:00 AM', '11:00 PM, previous day', 150, 84, true), slotRow('10:00 AM – 12:00 PM', '11:00 PM, previous day', 80, 0, false)])}</div>
    <div class="card" style="padding:16px 18px;display:flex;gap:16px;align-items:center"><div style="width:44px;height:44px;border-radius:12px;background:var(--tint);display:flex;align-items:center;justify-content:center">${I('pause', 20, '#CF490C')}</div><div style="flex:1"><b style="font-size:14px">Pause all deliveries</b><div class="muted" style="font-size:12.5px">Customers see your message and can't place orders until you resume.</div></div>${btn('Pause store', 'danger')}</div>
    <div class="note">${I('info', 17, '#CF490C')}<span>Slot windows, cutoff and capacity shown are DEV placeholders from the seed. Real values are set before launch.</span></div>
  </div>
</div>`,
);

/* ---------- Board ---------- */
const shot = (label, html) =>
  `<div class="shot" data-label="${label}"><div class="label">${label}</div>${html}</div>`;
const flows = [
  [
    '01 · Access',
    'Staff sign-in. Accounts are created by a super admin; there is no public sign-up.',
    [['Login', login]],
  ],
  [
    '02 · Farmers & availability (MVP)',
    'Overview, farmer management and farmer-confirmed supply. These ship first (master Phase 3).',
    [
      ['Overview', overview],
      ['Farmers', farmers],
      ['Farmer detail', farmerDetail],
      ['Register farmer', registerFarmer],
      ['Products & availability', availability],
      ['Add supply (drawer)', addSupply],
    ],
  ],
  [
    '03 · Procurement & inventory',
    'Purchase orders with shortfall, goods receiving with quality and reconciliation, and batch inventory.',
    [
      ['Purchase orders', procurement],
      ['Receive goods', receive],
      ['Inventory & batches', inventory],
    ],
  ],
  [
    '04 · Orders & dispatch',
    'Order list and detail, dispatch board by slot, and the restricted rider route (mobile web).',
    [
      ['Orders', orders],
      ['Order detail', orderDetail],
      ['Dispatch board', dispatch],
      ['Rider · deliveries', riderList],
      ['Rider · delivery code', riderOtp],
    ],
  ],
  [
    '05 · Finance & support',
    'Payment exceptions, refunds with approved status labels, and the support inbox with internal notes.',
    [
      ['Payments & refunds', payments],
      ['Support', support],
    ],
  ],
  [
    '06 · Admin',
    'Staff and roles, the audit log with change details, and settings for slots and pausing deliveries.',
    [
      ['Staff & roles (add staff)', staff],
      ['Audit history (event detail)', audit],
      ['Settings', settings],
    ],
  ],
];
const only = new URLSearchParams(location.search).get('flow');
if (only && flows[Number(only) - 1])
  document.title = `SAMKRUSHI Admin · ${flows[Number(only) - 1][0]}`;
document.getElementById('board').innerHTML = flows
  .filter((_, i) => !only || String(i + 1) === only)
  .map(
    ([t, d, items]) =>
      `<section class="flow"><h2>${t}</h2><p>${d}</p><div class="row">${items.map(([l, h]) => shot(l, h)).join('')}</div></section>`,
  )
  .join('');
