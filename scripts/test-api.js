'use strict';
/**
 * End-to-end API test. Start a fresh server first, e.g.
 *   DATA_DIR=/tmp/go-test ADMIN_PASSWORD=testpass123 PORT=3700 npm start
 *   BASE=http://localhost:3700 ADMIN_PASSWORD=testpass123 npm test
 */
const assert = require('node:assert/strict');
const BASE = process.env.BASE || 'http://localhost:3000';
const PASS = process.env.ADMIN_PASSWORD || 'testpass123';
let cookie = '';
let passed = 0;

// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function call(method, path, body, { form = false, admin = true, expect = 200 } = {}) {
  const headers = { 'X-Requested-With': 'go-manager' };
  if (admin && cookie) headers.Cookie = cookie;
  let payload;
  if (form) {
    payload = new FormData();
    for (const [k, v] of Object.entries(body)) {
      if (v instanceof Blob) payload.append(k, v, k + '.png'); else payload.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    }
  } else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  const set = res.headers.get('set-cookie');
  if (set && set.startsWith('gom_session=')) cookie = set.split(';')[0];
  const data = await res.json().catch(() => ({}));
  if (res.status !== expect) throw new Error(`${method} ${path} → ${res.status} (expected ${expect}): ${JSON.stringify(data)}`);
  return data;
}
const ok = (name) => { passed++; console.log('  ✓', name); };

(async () => {
  // access control
  await call('GET', '/api/admin/dashboard', undefined, { admin: false, expect: 401 }); ok('admin API blocked without login');
  await call('POST', '/api/admin/login', { username: 'admin', password: 'wrong' }, { expect: 401 }); ok('wrong password rejected');
  await call('POST', '/api/admin/login', { username: 'admin', password: PASS }); ok('admin login');
  const noCsrf = await fetch(BASE + '/api/admin/expenses', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(noCsrf.status, 403); ok('CSRF header required for admin writes');

  // products
  const img = new Blob([PNG], { type: 'image/png' });
  const { product: p1 } = await call('POST', '/api/admin/products', { name: 'Photocard Set', price: 50000, costPrice: 30000, quota: 10, variants: [{ name: 'Ver A' }, { name: 'Ver B', price: 55000 }], deadline: '2099-12-31', status: 'open', image: img }, { form: true });
  assert.ok(p1.image.startsWith('/files/public/')); ok('create product with image + variants');
  const { product: p2 } = await call('POST', '/api/admin/products', { name: 'Keychain', price: 20000, costPrice: 8000, status: 'open' });
  await call('POST', '/api/admin/products', { name: 'Old item', price: 10000, deadline: '2000-01-01', status: 'open' });
  await call('POST', '/api/admin/products', { name: '', price: 1 }, { expect: 422 }); ok('product validation');
  const pub = await call('GET', '/api/public/go', undefined, { admin: false });
  assert.equal(pub.products.find((x) => x.name === 'Old item').status, 'closed'); ok('deadline auto-closes product');
  assert.equal(pub.products[0].costPrice, undefined); ok('public page hides cost price');

  // public order
  const bad = await call('POST', '/api/public/orders', { name: 'A', username: 'x y', contact: '123', items: [] }, { admin: false, expect: 422 });
  assert.ok(bad.fields.name && bad.fields.username && bad.fields.contact); ok('order form validation');
  await call('POST', '/api/public/orders', { name: 'Nadia', username: 'nadia', contact: '081234561111', items: [{ productId: p1.id, qty: 1 }] }, { admin: false, expect: 422 }); ok('variant required');
  await call('POST', '/api/public/orders', { name: 'Nadia', username: 'nadia', contact: '081234561111', items: [{ productId: p1.id, variant: 'Ver A', qty: 11 }] }, { admin: false, expect: 422 }); ok('quota enforced');
  const { order: o1 } = await call('POST', '/api/public/orders', {
    name: 'Nadia', username: '@Nadia', contact: '+62 812-3456-1111',
    items: [{ productId: p1.id, variant: 'Ver A', qty: 2 }, { productId: p1.id, variant: 'Ver B', qty: 1 }, { productId: p2.id, qty: 1 }],
    orderLink: 'https://example.com/form', orderProof: img
  }, { form: true, admin: false });
  assert.equal(o1.total, 50000 * 2 + 55000 + 20000); assert.equal(o1.paymentStatus, 'Unpaid'); assert.equal(o1.items[0].cost, undefined);
  assert.match(o1.id, /^GO-\d{6}-[A-Z2-9]{4}$/); ok(`public order created ${o1.id}, total ${o1.total}`);
  const { order: o2 } = await call('POST', '/api/public/orders', { name: 'Mochi', username: 'mochi', contact: '085700002222', items: [{ productId: p2.id, qty: 3 }] }, { admin: false });

  // notifications
  const notes = await call('GET', '/api/admin/notifications');
  assert.equal(notes.unread, 2); ok('new order notifications');

  // member check & payment
  await call('POST', '/api/public/check', { orderId: o1.id, last4: '0000' }, { admin: false, expect: 404 }); ok('check needs right phone digits');
  const chk = await call('POST', '/api/public/check', { orderId: o1.id.toLowerCase(), last4: '1111' }, { admin: false });
  assert.equal(chk.order.remaining, 175000); ok('member can check order');
  await call('POST', '/api/public/payments', { orderId: o1.id, last4: '1111', amount: 999999, type: 'DP', proof: img }, { form: true, admin: false, expect: 422 }); ok('member cannot overpay');
  await call('POST', '/api/public/payments', { orderId: o1.id, last4: '1111', amount: 100000, type: 'DP' }, { form: true, admin: false, expect: 422 }); ok('member payment needs proof');
  await call('POST', '/api/public/payments', { orderId: o1.id, last4: '1111', amount: 100000, type: 'DP', date: '2026-12-10', proof: img }, { form: true, admin: false });
  const pays = await call('GET', '/api/admin/payments?status=pending');
  assert.equal(pays.rows.length, 1); ok('member payment waits for confirmation');
  let { order: after } = await call('PATCH', `/api/admin/payments/${pays.rows[0].id}/status`, { status: 'confirmed' });
  assert.equal(after.paid, 100000); assert.equal(after.remaining, 75000); assert.equal(after.paymentStatus, 'Partial'); ok('confirm DP → Partial, remaining 75.000');
  await call('POST', '/api/admin/payments', { orderId: o1.id, amount: 80000, type: 'Pelunasan' }, { expect: 422 }); ok('admin cannot overpay');
  ({ order: after } = await call('POST', '/api/admin/payments', { orderId: o1.id, amount: 75000, type: 'Pelunasan', date: '2026-12-15', method: 'BCA' }));
  assert.equal(after.paymentStatus, 'Paid'); assert.equal(after.status, 'Paid'); ok('pelunasan → Paid + status auto Paid');

  // admin order + edit
  const { order: o3 } = await call('POST', '/api/admin/orders', { name: 'Rara', username: 'rara', contact: '087800003333', items: [{ productId: p2.id, qty: 2 }], shippingFee: 15000, extraFee: 5000, status: 'Confirmed' });
  assert.equal(o3.total, 60000); ok('admin order with ongkir + biaya tambahan');
  const { order: o3b } = await call('PUT', `/api/admin/orders/${o3.id}`, { items: [{ productId: p2.id, qty: 4 }], shippingFee: 10000 });
  assert.equal(o3b.total, 4 * 20000 + 10000 + 5000); ok('edit order recalculates total');
  await call('PUT', `/api/admin/orders/${o2.id}`, { status: 'Cancelled' });
  const { order: o3c } = await call('PATCH', `/api/admin/orders/${o3.id}/shipping`, { courier: 'JNE', resi: 'JNE123', status: 'Dikirim', eta: '2026-12-30' });
  assert.equal(o3c.status, 'Shipped'); assert.ok(o3c.history.some((h) => h.text.includes('JNE123'))); ok('shipping update → order Shipped + tracking history');

  // members
  const mem = await call('GET', '/api/admin/members?q=nadia');
  assert.equal(mem.rows.length, 1); assert.equal(mem.rows[0].totalPaid, 175000); assert.equal(mem.rows[0].totalRemaining, 0); ok('member auto-created with totals');
  await call('DELETE', `/api/admin/members/${mem.rows[0].id}`, undefined, { expect: 409 }); ok('member with orders protected from delete');
  await call('DELETE', `/api/admin/products/${p1.id}`, undefined, { expect: 409 }); ok('product with orders protected from delete');

  // expenses + recap
  await call('POST', '/api/admin/expenses', { date: '2026-12-12', category: 'Ongkir internasional', amount: 30000, productId: p1.id });
  await call('POST', '/api/admin/expenses', { date: '2026-12-12', category: 'Biaya tambahan', amount: 10000, note: 'Packing' });
  const rc = await call('GET', '/api/admin/recap');
  const s = rc.summary;
  // active orders: o1 (175000), o3 (95000); o2 cancelled
  assert.equal(s.orders, 2); assert.equal(s.cancelled, 1);
  assert.equal(s.transaksi, 175000 + 95000);
  assert.equal(s.pemasukan, 175000);
  assert.equal(s.belumLunas, 95000);
  const modal = 2 * 30000 + 30000 + 8000 + 4 * 8000; // cost snapshots
  assert.equal(s.modal, modal);
  assert.equal(s.totalPengeluaran, modal + 30000 + 10000);
  assert.equal(s.profitBersih, 175000 - (modal + 40000));
  assert.equal(s.estimasiProfit, 270000 - (modal + 40000));
  ok(`recap numbers correct (profit bersih ${s.profitBersih}, estimasi ${s.estimasiProfit})`);
  const pc = rc.byProduct.find((x) => x.productId === p1.id);
  assert.equal(pc.qty, 3); assert.equal(pc.value, 155000); assert.equal(pc.expenses, 30000); ok('recap per product');
  const rcP = await call('GET', `/api/admin/recap?productId=${p1.id}`);
  assert.equal(rcP.summary.transaksi, 155000); assert.equal(rcP.summary.pemasukan, Math.round(175000 * 155000 / 175000)); ok('recap filtered by product');
  const rcM = await call('GET', '/api/admin/recap?month=2026-11');
  assert.equal(rcM.summary.pemasukan, 0); ok('recap filtered by month');
  assert.ok(rc.monthly.length >= 1); ok('monthly summary');

  // dashboard & lists
  const d = await call('GET', '/api/admin/dashboard');
  assert.equal(d.totals.members, 3); assert.equal(d.totals.products, 3); assert.equal(d.totals.pemasukan, 175000); ok('dashboard totals');
  const list = await call('GET', '/api/admin/orders?payment=Unpaid');
  assert.equal(list.rows.length, 1); assert.equal(list.rows[0].id, o3.id); ok('order filter by payment status');
  const pg = await call('GET', '/api/admin/orders?pageSize=5&page=1');
  assert.equal(pg.total, 3); ok('pagination');

  // vouchers
  await call('POST', '/api/admin/vouchers', { code: 'x', type: 'amount', value: 1000 }, { expect: 422 }); ok('voucher code validation');
  await call('POST', '/api/admin/vouchers', { code: 'HEMAT10', type: 'percent', value: 10, maxDiscount: 15000, minOrder: 50000, quota: 2, oncePerMember: true });
  await call('POST', '/api/admin/vouchers', { code: 'POTONG5K', type: 'amount', value: 5000 });
  await call('POST', '/api/admin/vouchers', { code: 'LAMA', type: 'amount', value: 5000, endDate: '2000-01-01' });
  const vchk = await call('POST', '/api/public/voucher', { code: 'hemat10', items: [{ productId: p2.id, qty: 3 }], username: 'vee' }, { admin: false });
  assert.equal(vchk.voucher.discount, 6000); ok('percent voucher = 10% of 60.000');
  await call('POST', '/api/public/voucher', { code: 'HEMAT10', items: [{ productId: p2.id, qty: 1 }] }, { admin: false, expect: 422 }); ok('voucher min order enforced');
  await call('POST', '/api/public/voucher', { code: 'LAMA', items: [{ productId: p2.id, qty: 1 }] }, { admin: false, expect: 422 }); ok('expired voucher rejected');
  const { order: ov } = await call('POST', '/api/public/orders', { name: 'Vee', username: 'vee', contact: '081255556666', voucherCode: 'HEMAT10', items: [{ productId: p1.id, variant: 'Ver A', qty: 4 }] }, { admin: false });
  assert.equal(ov.discount, 15000); assert.equal(ov.total, 200000 - 15000); ok('voucher applied with max discount cap (total 185.000)');
  await call('POST', '/api/public/orders', { name: 'Vee', username: 'vee', contact: '081255556666', voucherCode: 'HEMAT10', items: [{ productId: p2.id, qty: 3 }] }, { admin: false, expect: 422 }); ok('once-per-member voucher enforced');
  const { order: ov2 } = await call('PUT', `/api/admin/orders/${ov.id}`, { items: [{ productId: p1.id, variant: 'Ver A', qty: 2 }] });
  assert.equal(ov2.discount, 10000); assert.equal(ov2.total, 90000); ok('editing order recalculates voucher');
  await call('PUT', `/api/admin/orders/${ov.id}`, { voucherCode: '' });
  const { order: ov3 } = await call('GET', `/api/admin/orders/${ov.id}`);
  assert.equal(ov3.total, 100000); ok('voucher can be removed');
  await call('PUT', `/api/admin/orders/${ov.id}`, { voucherCode: 'POTONG5K' });
  const vl = await call('GET', '/api/admin/vouchers');
  assert.equal(vl.vouchers.find((v) => v.code === 'POTONG5K').used, 1); assert.equal(vl.vouchers.find((v) => v.code === 'LAMA').state, 'berakhir'); ok('voucher usage & state tracked');
  await call('DELETE', `/api/admin/vouchers/${vl.vouchers.find((v) => v.code === 'POTONG5K').id}`, undefined, { expect: 409 }); ok('used voucher protected from delete');
  const rcV = await call('GET', '/api/admin/recap');
  assert.equal(rcV.summary.diskon, 5000); ok('recap shows voucher discount');

  // testimonials
  await call('POST', '/api/public/testimonials', { orderId: ov.id, last4: '6666', rating: 5, text: 'Barangnya lucu banget!' }, { form: true, admin: false, expect: 422 }); ok('testimonial only after arrival');
  await call('PUT', `/api/admin/orders/${ov.id}`, { status: 'Completed' });
  const chkR = await call('POST', '/api/public/check', { orderId: ov.id, last4: '6666' }, { admin: false });
  assert.equal(chkR.order.canReview, true); ok('member can review completed order');
  await call('POST', '/api/public/testimonials', { orderId: ov.id, last4: '6666', rating: 5, text: 'Barangnya lucu banget, adminnya ramah!', photo: img }, { form: true, admin: false });
  await call('POST', '/api/public/testimonials', { orderId: ov.id, last4: '6666', rating: 4, text: 'Kirim lagi ah testimoninya' }, { form: true, admin: false, expect: 409 }); ok('one testimonial per order');
  let pubT = await call('GET', '/api/public/go', undefined, { admin: false });
  assert.equal(pubT.testimonials.length, 0); ok('testimonial hidden until approved');
  const tl = await call('GET', '/api/admin/testimonials');
  await call('PATCH', `/api/admin/testimonials/${tl.testimonials[0].id}`, { status: 'approved' });
  pubT = await call('GET', '/api/public/go', undefined, { admin: false });
  assert.equal(pubT.testimonials.length, 1); assert.equal(pubT.testimonials[0].name, 'Vee'); assert.equal(pubT.testimonials[0].username, undefined); ok('approved testimonial shown (first name only)');

  // reminders, announcement & faq
  const rem = await call('GET', '/api/admin/reminders');
  assert.ok(rem.orders.length >= 1 && rem.template.includes('{sisa}')); ok(`reminder list (${rem.orders.length} unpaid orders)`);
  await call('POST', `/api/admin/orders/${rem.orders[0].id}/reminded`);
  const rem2 = await call('GET', '/api/admin/reminders', undefined);
  assert.ok(rem2.orders.find((o) => o.id === rem.orders[0].id).lastReminderAt); ok('mark order as reminded');
  await call('PUT', '/api/admin/settings', { announcement: { enabled: true, title: 'Halo', text: 'Info', countdownTo: '2099-01-01T10:00' }, faq: [{ q: 'Tanya?', a: 'Jawab.' }, { q: '', a: 'x' }] });
  const pubA = await call('GET', '/api/public/go', undefined, { admin: false });
  assert.equal(pubA.announcement.title, 'Halo'); assert.equal(pubA.announcement.countdownTo, '2099-01-01T10:00'); assert.equal(pubA.faq.length, 1); ok('announcement, countdown & FAQ saved');

  // delete
  await call('DELETE', `/api/admin/orders/${o2.id}`); ok('delete order');
  await call('POST', '/api/admin/logout');
  await call('GET', '/api/admin/dashboard', undefined, { expect: 401 }); ok('logout ends session');

  console.log(`\n  All ${passed} checks passed ♡`);
})().catch((e) => { console.error('\n  ✗', e.message); process.exit(1); });
