// Tienda Don Pello — lógica del navegador (sin frameworks).
// Habla con la API en /api/* enviando el token de sesión como
// Authorization: Bearer <token>. El token se guarda en localStorage.

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

// Pesos colombianos sin decimales: $12.500
const fmt = (n) => '$' + Number(n || 0).toLocaleString('es-CO');
const fmtDate = (ts) =>
  new Date(ts).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDateTime = (ts) =>
  new Date(ts).toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const CATEGORY_EMOJI = {
  dulces: '🍭',
  papas: '🍟',
  bebidas: '🥤',
  galletas: '🍪',
  otros: '📦',
};
const ORDER_STATUS = { pendiente: 'Pendiente', entregado: 'Entregado', cancelado: 'Cancelado' };
const PAY_STATUS = { pendiente: 'Pendiente de confirmación', confirmado: 'Confirmado', anulado: 'Anulado' };

let token = localStorage.getItem('tdp_token') || null;
let me = null; // { role, user }
let products = [];
let settings = {};
let cart = {}; // productId -> qty
let adminAccounts = [];
let currentAccount = null; // cuenta abierta en Cuentas (admin)

// --- Utilidades ------------------------------------------------------------

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.hidden = true; }, 3500);
}

function showError(el, msg) {
  el.textContent = msg || '';
  el.hidden = !msg;
}

async function api(path, method = 'GET', body = null) {
  const res = await fetch(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : null,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Ocurrió un error.');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function setToken(t) {
  token = t;
  if (t) localStorage.setItem('tdp_token', t);
  else localStorage.removeItem('tdp_token');
}

function showView(name) {
  $('#view-login').hidden = name !== 'login';
  $('#view-client').hidden = name !== 'client';
  $('#view-admin').hidden = name !== 'admin';
}

// --- Inicio de sesión ------------------------------------------------------

$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const identifier = $('#login-id').value.trim();
  const password = $('#login-pass').value;
  showError($('#login-error'), '');
  try {
    const data = await api('/api/auth/login', 'POST', { identifier, password });
    if (data.needsSetup) {
      // Primera vez del administrador: crear su clave.
      $('#form-login').hidden = true;
      $('#form-register').hidden = true;
      $('#form-setup-admin').hidden = false;
      toast('Primera vez: crea tu clave de administrador.');
      return;
    }
    setToken(data.token);
    await enterApp();
  } catch (err) {
    showError($('#login-error'), err.message);
  }
});

$('#show-recover').addEventListener('click', () => {
  $('#form-login').hidden = true;
  $('#form-register').hidden = true;
  $('#form-setup-admin').hidden = true;
  $('#form-recover').hidden = false;
});
$('#hide-recover').addEventListener('click', () => {
  $('#form-recover').hidden = true;
  $('#form-login').hidden = false;
});
$('#form-recover').addEventListener('submit', async (e) => {
  e.preventDefault();
  showError($('#recover-error'), '');
  showError($('#recover-ok'), '');
  const id = $('#rec-id').value.trim();
  try {
    let data;
    if (id.toLowerCase() === '@argumedo') {
      data = await api('/api/auth/login', 'POST', {
        action: 'recover-admin',
        recoveryCode: $('#rec-code').value.trim(),
        newPassword: $('#rec-new').value,
      });
    } else if ($('#rec-code').value.trim() && $('#rec-new').value) {
      data = await api('/api/auth/login', 'POST', {
        action: 'validate-reset-code', phone: id,
        code: $('#rec-code').value.trim(), newPin: $('#rec-new').value.trim(),
      });
    } else {
      data = await api('/api/auth/login', 'POST', { action: 'request-client-reset', phone: id });
      data.message = 'Solicitud enviada a Don Pello. Cuando te entregue tu código de autorización, vuelve aquí, escríbelo con tu PIN nuevo y toca Restablecer.';
    }
    showError($('#recover-ok'), data.message);
    $('#form-recover').reset();
  } catch (err) {
    showError($('#recover-error'), err.message);
  }
});
const btnGenRecovery = $('#btn-gen-recovery');
if (btnGenRecovery) btnGenRecovery.addEventListener('click', async () => {
  try {
    const data = await api('/api/auth/change-password', 'POST', { action: 'generate-recovery' });
    const out = $('#recovery-code-out');
    out.textContent = data.recoveryCode;
    out.hidden = false;
    toast('Guarda tu código de recuperación en un lugar seguro.');
  } catch (err) { toast(err.message); }
});

$('#show-register').addEventListener('click', () => {
  $('#form-login').hidden = true;
  $('#form-register').hidden = false;
  $('#form-setup-admin').hidden = true;
});
$('#hide-register').addEventListener('click', () => {
  $('#form-register').hidden = true;
  $('#form-login').hidden = false;
});

$('#form-register').addEventListener('submit', async (e) => {
  e.preventDefault();
  showError($('#register-error'), '');
  showError($('#register-ok'), '');
  try {
    const data = await api('/api/auth/register', 'POST', {
      name: $('#reg-name').value.trim(),
      phone: $('#reg-phone').value.trim(),
      pin: $('#reg-pin').value.trim(),
    });
    showError($('#register-ok'), data.message + ' Ya puedes iniciar sesión.');
    $('#form-register').reset();
  } catch (err) {
    showError($('#register-error'), err.message);
  }
});

$('#form-setup-admin').addEventListener('submit', async (e) => {
  e.preventDefault();
  showError($('#setup-error'), '');
  const pw = $('#setup-pass').value;
  try {
    await api('/api/auth/setup-admin', 'POST', { password: pw, confirm: $('#setup-pass2').value });
    // Clave creada: entrar con ella de inmediato.
    const data = await api('/api/auth/login', 'POST', { identifier: '@ARGUMEDO', password: pw });
    setToken(data.token);
    await enterApp();
    toast('Clave creada. Bienvenido, Don Pello.');
  } catch (err) {
    showError($('#setup-error'), err.message);
  }
});

async function logout() {
  try { await api('/api/auth/logout', 'POST'); } catch { /* da igual */ }
  setToken(null);
  me = null;
  cart = {};
  $('#form-login').hidden = false;
  $('#form-register').hidden = true;
  $('#form-setup-admin').hidden = true;
  showView('login');
}
$('#client-logout').addEventListener('click', logout);
$('#client-logout-menu').addEventListener('click', logout);

// Hojas del cliente: una vista a la vez, tipo menú, sin tanto scroll.
function showSheet(name) {
  $$('.client-sheet').forEach((sh) => { sh.hidden = sh.id !== 'sheet-' + name; });
  $$('.client-tab').forEach((t) => t.classList.toggle('active', t.dataset.sheet === name));
  window.scrollTo({ top: 0 });
}
$$('.client-tab').forEach((t) => t.addEventListener('click', () => showSheet(t.dataset.sheet)));
$$('[data-go-sheet]').forEach((b) => b.addEventListener('click', () => showSheet(b.dataset.goSheet)));
$('#admin-logout').addEventListener('click', logout);

async function enterApp() {
  me = await api('/api/auth/me');
  if (me.role === 'admin') {
    showView('admin');
    await loadAdmin();
  } else {
    showView('client');
    $('#client-name').textContent = me.user.name;
    await loadClient();
  }
}

// --- Comprobante -----------------------------------------------------------

function showReceipt(receipt) {
  const status = receipt.status === 'pendiente'
    ? 'Pendiente de confirmación'
    : receipt.status === 'confirmado' ? 'Confirmado' : 'Anulado';
  $('#receipt-body').innerHTML = `
    <div class="receipt-row"><span>Fecha</span><strong>${fmtDateTime(receipt.date)}</strong></div>
    <div class="receipt-row"><span>Cliente</span><strong>${escapeHtml(receipt.clientName)}</strong></div>
    <div class="receipt-row"><span>Celular</span><strong>${escapeHtml(receipt.clientPhone || '')}</strong></div>
    <div class="receipt-row"><span>Tipo</span><strong>${receipt.kind === 'total' ? 'Pago total (poner al día)' : 'Abono'}</strong></div>
    <div class="receipt-row"><span>Método</span><strong>${receipt.method === 'efectivo' ? 'Efectivo' : 'Transferencia'}</strong></div>
    <div class="receipt-row"><span>Estado</span><strong>${status}</strong></div>
    <div class="receipt-row"><span>Monto</span><strong>${fmt(receipt.amount)}</strong></div>
    <div class="receipt-row"><span>Comprobante</span><strong>#${String(receipt.id).slice(0, 8)}</strong></div>`;
  $('#receipt-modal').hidden = false;
}
$('#btn-close-receipt').addEventListener('click', () => { $('#receipt-modal').hidden = true; });
$('#btn-print-receipt').addEventListener('click', () => window.print());

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// ===========================================================================
//  VISTA DEL CLIENTE
// ===========================================================================

async function loadClient() {
  const [prodData, accountData] = await Promise.all([
    api('/api/products'),
    api('/api/accounts'),
  ]);
  products = prodData.products;
  settings = prodData.settings;
  renderClientHeader(accountData.account);
  renderCatalog();
  renderClientOrders(accountData.account.orders);
  renderClientPayments(accountData.account.payments);
}

function renderClientHeader(account) {
  $('#client-balance').textContent = fmt(account.balance);
  $('#client-points').textContent = account.points;
  $('#client-points-note').textContent =
    `1 punto por cada $${Number(settings.pointsPer1000 || 1000).toLocaleString('es-CO')} comprados.`;
  $('#client-aldia').hidden = !account.alDia;
  const next = me.user.nextPayment;
  $('#client-next-pay').textContent = next
    ? `Próximo pago: quincena del ${next.label}`
    : '';
  // Combo del día
  const combo = products.find((p) => p.isCombo);
  if (combo) {
    $('#combo-banner').hidden = false;
    $('#combo-name').textContent = combo.name;
    $('#combo-price').textContent = `${fmt(combo.effectivePrice)} (antes ${fmt(combo.price)})`;
  } else {
    $('#combo-banner').hidden = true;
  }
  // Promo del día también en Mi cuenta
  const promoParts = [];
  if (combo) promoParts.push(`${combo.name} a ${fmt(combo.effectivePrice)} (antes ${fmt(combo.price)})`);
  if (settings.promoText) promoParts.push(settings.promoText);
  $('#client-promo').hidden = promoParts.length === 0;
  $('#client-promo-text').textContent = promoParts.join(' · ');
  // Pagar: Nequi o llave Bre-B, según lo que elija el cliente
  $('#pay-balance').textContent = fmt(account.balance);
  $('#nequi-number').textContent = settings.nequiNumber || 'Sin número configurado';
  const qr = $('#nequi-qr');
  qr.hidden = !settings.nequiQr;
  if (settings.nequiQr) qr.src = settings.nequiQr;
  $('#breb-key').textContent = settings.brebKey || 'Sin llave configurada';
  $('#pay-not-configured').hidden = Boolean(settings.nequiNumber || settings.nequiQr || settings.brebKey);
  $('#btn-pay-nequi').dataset.balance = account.balance;
  $('#btn-pay-breb').dataset.balance = account.balance;
  $('#btn-pay-efectivo').dataset.balance = account.balance;
  $('#efectivo-balance').textContent = account.balance > 0 ? `A pagar: ${fmt(account.balance)}` : 'Estás al día ✓';
}

function renderCatalog() {
  const wrap = $('#catalog');
  wrap.innerHTML = '';
  if (!products.length) {
    wrap.innerHTML = '<p class="muted">Aún no hay productos en la tienda.</p>';
    return;
  }
  for (const p of products) {
    const card = document.createElement('div');
    card.className = 'product-card' + (p.available ? '' : ' out');
    const thumb = p.photo
      ? `<img class="product-thumb" src="${p.photo}" alt="${escapeHtml(p.name)}">`
      : `<div class="product-emoji">${CATEGORY_EMOJI[p.category] || '📦'}</div>`;
    card.innerHTML = `
      ${thumb}
      <p class="product-name">${escapeHtml(p.name)}</p>
      <p class="product-price">${p.isCombo ? `<s>${fmt(p.price)}</s>` : ''}${fmt(p.effectivePrice)}</p>
      ${p.isCombo ? '<span class="badge badge-warn">🔥 Combo del día</span>' : ''}
      ${p.available
        ? `<span class="badge badge-ok">Disponible (${p.stock})</span>`
        : '<span class="badge badge-bad">Agotado</span>'}
      <div class="qty-row">
        <button type="button" data-act="dec" ${p.available ? '' : 'disabled'}>−</button>
        <span data-qty>${cart[p.id] || 0}</span>
        <button type="button" data-act="inc" ${p.available ? '' : 'disabled'}>+</button>
      </div>`;
    card.querySelector('[data-act="inc"]').addEventListener('click', () => {
      if ((cart[p.id] || 0) >= p.stock) { toast(`Solo quedan ${p.stock} de ${p.name}.`); return; }
      cart[p.id] = (cart[p.id] || 0) + 1;
      renderCatalog();
      renderCart();
    });
    card.querySelector('[data-act="dec"]').addEventListener('click', () => {
      if (!cart[p.id]) return;
      cart[p.id] -= 1;
      if (cart[p.id] <= 0) delete cart[p.id];
      renderCatalog();
      renderCart();
    });
    wrap.appendChild(card);
  }
}

function cartItems() {
  return Object.entries(cart)
    .map(([productId, qty]) => {
      const p = products.find((x) => x.id === productId);
      return p ? { productId, qty, name: p.name, price: p.effectivePrice } : null;
    })
    .filter(Boolean);
}

function renderCart() {
  const items = cartItems();
  $('#cart-section').hidden = items.length === 0;
  const total = items.reduce((s, i) => s + i.price * i.qty, 0);
  $('#cart-total').textContent = fmt(total);
  $('#cart-list').innerHTML = items
    .map((i) => `<li><span>${escapeHtml(i.name)} × ${i.qty}</span><strong>${fmt(i.price * i.qty)}</strong></li>`)
    .join('');
}

$('#btn-clear-cart').addEventListener('click', () => { cart = {}; renderCatalog(); renderCart(); });

$('#btn-place-order').addEventListener('click', async () => {
  const items = cartItems().map((i) => ({ productId: i.productId, qty: i.qty }));
  if (!items.length) return;
  try {
    await api('/api/orders', 'POST', { items });
    cart = {};
    renderCatalog();
    renderCart();
    toast('Pedido registrado. Se sumó a tu cuenta.');
    await loadClient();
  } catch (err) {
    toast(err.message);
  }
});

$('#btn-repeat-order').addEventListener('click', async () => {
  try {
    const data = await api('/api/orders');
    const last = data.orders.find((o) => o.status !== 'cancelado');
    if (!last) { toast('Aún no tienes pedidos para repetir.'); return; }
    cart = {};
    for (const line of last.items) {
      const p = products.find((x) => x.id === line.productId);
      if (p && p.available) cart[line.productId] = Math.min(line.qty, p.stock);
    }
    if (!Object.keys(cart).length) { toast('Los productos de tu último pedido están agotados.'); return; }
    renderCatalog();
    renderCart();
    toast('Último pedido cargado en el carrito.');
    $('#cart-section').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    toast(err.message);
  }
});

function renderClientOrders(orders) {
  const wrap = $('#client-orders');
  if (!orders.length) { wrap.innerHTML = '<p class="muted">Aún no tienes pedidos.</p>'; return; }
  wrap.innerHTML = orders.map((o) => `
    <div class="history-item">
      <strong>${fmt(o.total)}</strong> — ${ORDER_STATUS[o.status] || o.status}
      <span class="muted"> · ${fmtDateTime(o.createdAt)}</span><br>
      <span class="muted">${o.items.map((i) => `${escapeHtml(i.name)} × ${i.qty}`).join(', ')}</span>
    </div>`).join('');
}

function renderClientPayments(payments) {
  const wrap = $('#client-payments');
  if (!payments.length) { wrap.innerHTML = '<p class="muted">Aún no tienes pagos registrados.</p>'; return; }
  wrap.innerHTML = payments.map((p) => `
    <div class="history-item">
      <strong>${fmt(p.amount)}</strong> — ${p.method === 'efectivo' ? 'Efectivo' : 'Transferencia'}
      · ${p.kind === 'total' ? 'Pago total' : 'Abono'}
      · <span class="badge ${p.status === 'confirmado' ? 'badge-ok' : p.status === 'pendiente' ? 'badge-warn' : 'badge-bad'}">${PAY_STATUS[p.status]}</span>
      <span class="muted"> · ${fmtDateTime(p.createdAt)}</span>
      <button type="button" class="link" data-receipt="${p.id}">Ver comprobante</button>
    </div>`).join('');
  wrap.querySelectorAll('[data-receipt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = payments.find((x) => x.id === btn.dataset.receipt);
      if (!p) return;
      showReceipt({
        id: p.id,
        date: new Date(p.createdAt).toISOString(),
        clientName: me.user.name,
        clientPhone: me.user.phone,
        method: p.method,
        amount: p.amount,
        kind: p.kind,
        status: p.status,
      });
    });
  });
}

$('#btn-copy-nequi').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(settings.nequiNumber || '');
    toast('Número Nequi copiado.');
  } catch { toast('Copia el número Nequi de la pantalla.'); }
});
function useBalanceAsAmount(btn, label) {
  const balance = Number(btn.dataset.balance || 0);
  if (balance > 0) $('#client-pay-amount').value = balance;
  $('#client-pay-method').value = 'transferencia';
  toast(`Haz la transferencia por ${label} y luego registra el abono aquí abajo.`);
  $('#form-client-payment').scrollIntoView({ behavior: 'smooth' });
}
$('#btn-pay-nequi').addEventListener('click', (e) => useBalanceAsAmount(e.currentTarget, 'Nequi'));
$('#btn-pay-breb').addEventListener('click', (e) => useBalanceAsAmount(e.currentTarget, 'Bre-B'));
function showPayBox(id) {
  ['nequi-box', 'breb-box', 'efectivo-box'].forEach((b) => { $('#' + b).hidden = b !== id; });
}
$('#btn-choose-nequi').addEventListener('click', () => showPayBox('nequi-box'));
$('#btn-choose-breb').addEventListener('click', () => showPayBox('breb-box'));
$('#btn-choose-efectivo').addEventListener('click', () => showPayBox('efectivo-box'));
$('#btn-pay-efectivo').addEventListener('click', (e) => {
  const balance = Number(e.currentTarget.dataset.balance || 0);
  if (balance > 0) $('#client-pay-amount').value = balance;
  $('#client-pay-method').value = 'efectivo';
  toast('Entrégale el efectivo a Don Pello y registra el abono aquí abajo.');
  $('#form-client-payment').scrollIntoView({ behavior: 'smooth' });
});
// Abrir la app del banco: primero copia el dato, luego intenta abrirla.
// Ningún banco deja precargar llave ni monto desde una web; el cliente
// pega el dato ya copiado y confirma el pago dentro de su app.
function openBankApp({ copyText, copyLabel, androidPackage, iosScheme, androidHost }) {
  // Copiar sin esperar: si se espera, el navegador pierde el toque del
  // usuario y Android bloquea la apertura de la app del banco.
  if (navigator.clipboard) navigator.clipboard.writeText(copyText || '').catch(() => {});
  toast(`${copyLabel} copiado. Abriendo la app… pégalo ahí para pagar.`);
  const isAndroid = /Android/i.test(navigator.userAgent);
  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (isIOS && iosScheme) { window.location.href = iosScheme; return; }
  if (!isAndroid) return;
  const scheme = iosScheme.replace('://', '');
  // Apertura directa en el mismo toque, como un enlace tocado por el
  // usuario. Nequi responde a su esquema; Mi Bancolombia se abre por su
  // paquete como app principal del celular.
  // Mi Bancolombia: directo a su pantalla principal, sin pasar por la
  // Play Store. Con solo el paquete, Android primero abría la tienda.
  const href = androidHost
    ? `intent://#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${androidPackage};category=android.intent.category.DEFAULT;i.launchFlags=268435456;end`
    : `intent://open#Intent;scheme=${scheme};package=${androidPackage};end`;
  const a = document.createElement('a');
  a.href = href;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (androidHost) {
    setTimeout(() => {
      if (document.visibilityState !== 'hidden') {
        toast('Si Mi Bancolombia no abrió, la llave ya quedó copiada: ábrela tú y pégala en Bre-B.');
      }
    }, 2500);
  }
}
$('#btn-open-nequi').addEventListener('click', () => openBankApp({
  copyText: settings.nequiNumber, copyLabel: 'Número Nequi',
  androidPackage: 'com.nequi.MobileApp', iosScheme: 'nequi://',
}));
// Mi Bancolombia no se deja abrir desde una página como Nequi: Android
// manda esos intentos a la Play Store. Este botón copia la llave y guía.
$('#btn-open-bancolombia').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(settings.brebKey || ''); } catch { /* sigue */ }
  toast('Llave Bre-B copiada. Abre Mi Bancolombia, entra a Bre-B y pega la llave para pagar.');
});
$('#btn-copy-breb').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(settings.brebKey || '');
    toast('Llave Bre-B copiada.');
  } catch { toast('Copia la llave Bre-B de la pantalla.'); }
});

$('#form-client-payment').addEventListener('submit', async (e) => {
  e.preventDefault();
  showError($('#client-pay-error'), '');
  showError($('#client-pay-ok'), '');
  try {
    const data = await api('/api/payments', 'POST', {
      amount: Number($('#client-pay-amount').value),
      method: $('#client-pay-method').value,
      kind: 'abono',
    });
    showError($('#client-pay-ok'), data.payment.status === 'pendiente'
      ? 'Abono registrado como transferencia pendiente. Don Pello debe confirmarlo.'
      : 'Abono registrado.');
    $('#form-client-payment').reset();
    showReceipt(data.receipt);
    await loadClient();
  } catch (err) {
    showError($('#client-pay-error'), err.message);
  }
});

$('#form-client-pin').addEventListener('submit', async (e) => {
  e.preventDefault();
  showError($('#client-pin-msg'), '');
  try {
    await api('/api/auth/change-password', 'POST', {
      current: $('#client-pin-current').value,
      next: $('#client-pin-new').value,
      confirm: $('#client-pin-confirm').value,
    });
    showError($('#client-pin-msg'), 'PIN actualizado.');
    $('#form-client-pin').reset();
  } catch (err) {
    showError($('#client-pin-msg'), err.message);
    $('#client-pin-msg').className = 'error';
    setTimeout(() => { $('#client-pin-msg').className = 'ok'; }, 4000);
  }
});

// ===========================================================================
//  VISTA DEL ADMINISTRADOR
// ===========================================================================

$$('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    $$('.nav-item').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    $$('.admin-section').forEach((s) => { s.hidden = true; });
    $('#admin-' + btn.dataset.section).hidden = false;
  });
});

async function loadAdmin() {
  await Promise.all([loadStats(), loadOrdersAdmin(), loadProductsAdmin(), loadAccountsAdmin(), loadSettingsAdmin()]);
}

async function loadStats() {
  const data = await api('/api/stats');
  $('#kpi-total').textContent = fmt(data.kpis.totalPorCobrar);
  $('#kpi-clients').textContent = data.kpis.clientesQueDeben;
  $('#kpi-orders').textContent = data.kpis.pedidosHoy;
  $('#kpi-lowstock').textContent = data.kpis.pocoStockCount;

  $('#table-recent-orders').innerHTML = `
    <tr><th>Cliente</th><th>Productos</th><th>Total</th><th>Estado</th><th>Fecha</th></tr>
    ${data.recentOrders.map((o) => `
      <tr>
        <td>${escapeHtml(o.clientName)}</td>
        <td>${o.items.map((i) => `${escapeHtml(i.name)} × ${i.qty}`).join(', ')}</td>
        <td>${fmt(o.total)}</td>
        <td>${ORDER_STATUS[o.status]}</td>
        <td>${fmtDateTime(o.createdAt)}</td>
      </tr>`).join('') || '<tr><td colspan="5" class="muted">Aún no hay pedidos.</td></tr>'}`;

  $('#best-sellers').innerHTML = data.bestSellers.length
    ? data.bestSellers.map((b) => `<div class="history-item">${escapeHtml(b.name)} — <strong>${b.qty} vendidos</strong></div>`).join('')
    : '<p class="muted">Aún no hay ventas.</p>';

  renderGanancias(data.ganancias);
  $('#low-stock-list').innerHTML = data.pocoStock.length
    ? data.pocoStock.map((p) => `<div class="history-item">${escapeHtml(p.name)} — quedan <strong>${p.stock}</strong> (aviso en ${p.lowStock})</div>`).join('')
    : '<p class="muted">Todo el inventario está bien.</p>';
}

function renderGanancias(g) {
  if (!g) return;
  $('#gain-total').textContent = fmt(g.total.ganancia);
  $('#gain-total-note').textContent = `margen ${g.total.margen}% · ${g.total.unidades} unidades vendidas`;
  $('#gain-today').textContent = fmt(g.hoy.ganancia);
  $('#gain-today-note').textContent = `ventas de hoy ${fmt(g.hoy.ventas)}`;
  $('#gain-sales').textContent = fmt(g.total.ventas);
  $('#gain-cost-note').textContent = `costo de lo vendido ${fmt(g.total.costo)}`;
  $('#gain-sporadic').textContent = fmt(g.esporadicas.ganancia);
  $('#table-gains').innerHTML = `
    <tr><th>Producto</th><th>Vendidos</th><th>Ventas</th><th>Costo</th><th>Ganancia</th></tr>
    ${g.porProducto.map((x) => `<tr><td>${escapeHtml(x.name)}</td><td>${x.qty}</td><td>${fmt(x.ventas)}</td><td>${fmt(x.costo)}</td><td><strong>${fmt(x.ganancia)}</strong></td></tr>`).join('')
      || '<tr><td colspan="5" class="muted">Aún no hay ventas.</td></tr>'}`;
  $('#table-margins').innerHTML = `
    <tr><th>Producto</th><th>Compra</th><th>Venta</th><th>Ganas por unidad</th><th>Stock</th></tr>
    ${g.inventario.map((x) => `<tr><td>${escapeHtml(x.name)}</td><td>${x.costPrice ? fmt(x.costPrice) : '<span class="muted">sin poner</span>'}</td><td>${fmt(x.price)}</td><td><strong>${fmt(x.gananciaUnidad)}</strong></td><td>${x.stock}</td></tr>`).join('')
      || '<tr><td colspan="5" class="muted">Aún no hay productos.</td></tr>'}`;
}

async function loadOrdersAdmin() {
  const data = await api('/api/orders');
  $('#table-orders').innerHTML = `
    <tr><th>Cliente</th><th>Productos</th><th>Total</th><th>Estado</th><th>Fecha</th><th></th></tr>
    ${data.orders.map((o) => `
      <tr>
        <td>${escapeHtml(o.clientName)}</td>
        <td>${o.items.map((i) => `${escapeHtml(i.name)} × ${i.qty}`).join(', ')}</td>
        <td>${fmt(o.total)}</td>
        <td>
          <select data-order-status="${o.id}">
            ${Object.entries(ORDER_STATUS).map(([v, l]) => `<option value="${v}" ${o.status === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </td>
        <td>${fmtDateTime(o.createdAt)}</td>
        <td></td>
      </tr>`).join('') || '<tr><td colspan="6" class="muted">Aún no hay pedidos.</td></tr>'}`;
  $$('#table-orders [data-order-status]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      try {
        await api('/api/orders', 'PUT', { id: sel.dataset.orderStatus, status: sel.value });
        toast('Pedido actualizado.');
        await loadStats();
      } catch (err) {
        toast(err.message);
        await loadOrdersAdmin();
      }
    });
  });
  const sporadic = data.orders.filter((o) => o.sporadic);
  $('#sporadic-list').innerHTML = sporadic.length ? sporadic.slice(0, 10).map((o) => `
    <div class="history-item"><strong>${fmt(o.total)}</strong> — ${escapeHtml(o.clientName)}
    · ${o.paidMethod === 'transferencia' ? 'Transferencia / Nequi' : 'Efectivo'}
    <span class="muted"> · ${fmtDateTime(o.createdAt)}</span><br>
    <span class="muted">${o.items.map((i) => `${escapeHtml(i.name)} × ${i.qty}`).join(', ')}</span></div>`).join('')
    : '<p class="muted">Aún no hay ventas esporádicas.</p>';
}

// --- Inventario ------------------------------------------------------------

async function loadProductsAdmin() {
  const data = await api('/api/products');
  products = data.products;
  settings = data.settings;
  $('#table-products').innerHTML = `
    <tr><th></th><th>Producto</th><th>Categoría</th><th>Compra</th><th>Venta</th><th>Inventario</th><th></th></tr>
    ${products.map((p) => `
      <tr>
        <td>${p.photo ? `<img class="thumb-small" src="${p.photo}" alt="">` : `<span class="emoji-small">${CATEGORY_EMOJI[p.category] || '📦'}</span>`}</td>
        <td>${escapeHtml(p.name)} ${p.isCombo ? '<span class="badge badge-warn">Combo</span>' : ''}</td>
        <td>${p.category}</td>
        <td>${p.costPrice ? fmt(p.costPrice) : '<span class="muted">sin poner</span>'}</td>
        <td>${fmt(p.effectivePrice)}${p.isCombo ? ` <s class="muted">${fmt(p.price)}</s>` : ''}</td>
        <td>${p.stock <= p.lowStock ? `<span class="badge badge-warn">${p.stock} (poco)</span>` : p.stock}</td>
        <td>
          <button type="button" class="btn btn-small" data-edit="${p.id}">Editar</button>
          <button type="button" class="btn btn-small btn-danger" data-del="${p.id}">Borrar</button>
        </td>
      </tr>`).join('') || '<tr><td colspan="7" class="muted">No hay productos. Agrega el primero arriba.</td></tr>'}`;
  $('#sporadic-product').innerHTML = products.filter((p) => p.available)
    .map((p) => `<option value="${p.id}">${escapeHtml(p.name)} — ${fmt(p.effectivePrice)} (quedan ${p.stock})</option>`).join('')
    || '<option value="">Sin productos disponibles</option>';

  // Opciones del combo en Ajustes
  const comboSel = $('#set-combo-product');
  comboSel.innerHTML = '<option value="">— Sin combo —</option>' +
    products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
  if (settings.comboProductId) comboSel.value = settings.comboProductId;

  $$('#table-products [data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = products.find((x) => x.id === btn.dataset.edit);
      if (!p) return;
      $('#prod-id').value = p.id;
      $('#prod-name').value = p.name;
      $('#prod-category').value = p.category;
      $('#prod-price').value = p.price;
      $('#prod-cost').value = p.costPrice || 0;
      $('#prod-stock').value = p.stock;
      $('#prod-lowstock').value = p.lowStock;
      $('#prod-photo').value = '';
      const prev = $('#prod-photo-preview');
      prev.hidden = !p.photo;
      prev.innerHTML = p.photo ? `<img src="${p.photo}" alt="Foto actual">` : '';
      prev.dataset.keepPhoto = p.photo || '';
      $('#product-form-title').textContent = 'Editar producto';
      $('#btn-cancel-edit').hidden = false;
      $('#form-product').scrollIntoView({ behavior: 'smooth' });
    });
  });
  $$('#table-products [data-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('¿Borrar este producto?')) return;
      try {
        await api('/api/products?'+ new URLSearchParams({ id: btn.dataset.del }), 'DELETE');
        toast('Producto borrado.');
        await loadProductsAdmin();
        await loadStats();
      } catch (err) { toast(err.message); }
    });
  });
}

let pendingPhoto = null; // data URL de la foto elegida (si la hay)

$('#prod-photo').addEventListener('change', (e) => {
  const file = e.target.files[0];
  showError($('#product-error'), '');
  pendingPhoto = null;
  const prev = $('#prod-photo-preview');
  if (!file) { prev.hidden = true; prev.innerHTML = ''; return; }
  if (file.size > 500 * 1024) {
    showError($('#product-error'), 'La foto es muy pesada (máximo ~500 KB). Elige una más pequeña o tómala con menos calidad.');
    e.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    pendingPhoto = reader.result;
    prev.hidden = false;
    prev.innerHTML = `<img src="${pendingPhoto}" alt="Vista previa">`;
  };
  reader.readAsDataURL(file);
});

$('#form-product').addEventListener('submit', async (e) => {
  e.preventDefault();
  showError($('#product-error'), '');
  const id = $('#prod-id').value;
  const prev = $('#prod-photo-preview');
  const body = {
    name: $('#prod-name').value.trim(),
    category: $('#prod-category').value,
    price: Number($('#prod-price').value),
    costPrice: Number($('#prod-cost').value || 0),
    stock: Number($('#prod-stock').value),
    lowStock: Number($('#prod-lowstock').value),
    photo: pendingPhoto !== null ? pendingPhoto : (prev.dataset.keepPhoto || null),
  };
  try {
    if (id) {
      await api('/api/products', 'PUT', { id, ...body });
      toast('Producto actualizado.');
    } else {
      await api('/api/products', 'POST', body);
      toast('Producto agregado.');
    }
    resetProductForm();
    await loadProductsAdmin();
    await loadStats();
  } catch (err) {
    showError($('#product-error'), err.message);
  }
});

function resetProductForm() {
  $('#form-product').reset();
  $('#prod-id').value = '';
  $('#prod-lowstock').value = 5;
  $('#prod-cost').value = 0;
  $('#prod-photo-preview').hidden = true;
  $('#prod-photo-preview').innerHTML = '';
  $('#prod-photo-preview').dataset.keepPhoto = '';
  pendingPhoto = null;
  $('#product-form-title').textContent = 'Agregar producto';
  $('#btn-cancel-edit').hidden = true;
}
$('#btn-cancel-edit').addEventListener('click', resetProductForm);

// --- Cuentas ---------------------------------------------------------------

async function loadAccountsAdmin() {
  const data = await api('/api/accounts');
  adminAccounts = data.accounts;
  $('#table-accounts').innerHTML = `
    <tr><th>Cliente</th><th>Celular</th><th>Saldo</th><th>Comprado</th><th>Pagado</th><th>Estado</th><th></th></tr>
    ${adminAccounts.map((a) => `
      <tr>
        <td>${escapeHtml(a.name)}</td>
        <td>${escapeHtml(a.phone)}</td>
        <td>${fmt(a.balance)}</td>
        <td>${fmt(a.totalComprado)}</td>
        <td>${fmt(a.totalPagado)}</td>
        <td>${a.alDia ? '<span class="badge badge-ok">Al día ✓</span>' : `<span class="badge badge-warn">Debe ${fmt(a.balance)}</span>`}${a.hasPendingTransfer ? ' <span class="badge badge-info">Transferencia pendiente</span>' : ''}${a.resetRequested ? ' <span class="badge badge-warn">Olvidó su clave</span>' : ''}</td>
        <td><button type="button" class="btn btn-small" data-account="${a.id}">Ver cuenta</button> <button type="button" class="btn btn-small" data-gen-code="${a.id}">Generar código de autorización</button>${a.resetRequested ? ` <button type="button" class="btn btn-small" data-reset-pin="${a.id}">Asignar PIN nuevo</button>` : ''}</td>
      </tr>`).join('') || '<tr><td colspan="7" class="muted">Aún no hay clientes registrados.</td></tr>'}`;
  $$('#table-accounts [data-account]').forEach((btn) => {
    btn.addEventListener('click', () => openAccount(btn.dataset.account));
  });
  $$('#table-accounts [data-gen-code]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const data = await api('/api/accounts', 'POST', { action: 'generate-reset-code', clientId: btn.dataset.genCode });
        prompt('Código de autorización para este cliente (válido 30 minutos). Entrégaselo y que lo escriba en «¿Olvidó su clave?» con su PIN nuevo:', data.code);
      } catch (err) { toast(err.message); }
    });
  });
  $$('#table-accounts [data-reset-pin]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pin = prompt('PIN nuevo para este cliente (4 a 6 números):');
      if (!pin) return;
      try {
        await api('/api/accounts', 'POST', { clientId: btn.dataset.resetPin, newPin: pin.trim() });
        toast('PIN nuevo asignado. Avísale al cliente.');
        loadAccountsAdmin();
      } catch (err) { toast(err.message); }
    });
  });
}

async function openAccount(clientId) {
  const data = await api('/api/accounts?clientId=' + encodeURIComponent(clientId));
  currentAccount = data.account;
  $('#account-detail').hidden = false;
  $('#account-detail-name').textContent = `${currentAccount.name} — ${currentAccount.phone}`;
  $('#account-detail-info').innerHTML =
    `Saldo: <strong>${fmt(currentAccount.balance)}</strong> · Puntos: <strong>${currentAccount.points}</strong> · ` +
    (currentAccount.alDia ? '<span class="badge badge-ok">Al día ✓</span>' : '<span class="badge badge-warn">Con saldo pendiente</span>') +
    (currentAccount.hasPendingTransfer ? ` · <span class="badge badge-info">Transferencia pendiente por ${fmt(currentAccount.pendingTransferAmount)}</span>` : '');
  $('#btn-settle').disabled = currentAccount.balance <= 0;
  $('#settle-box').hidden = true;
  $('#abono-box').hidden = true;
  $('#account-orders').innerHTML = currentAccount.orders.length
    ? currentAccount.orders.map((o) => `
      <div class="history-item"><strong>${fmt(o.total)}</strong> — ${ORDER_STATUS[o.status]}
      <span class="muted"> · ${fmtDateTime(o.createdAt)}</span><br>
      <span class="muted">${o.items.map((i) => `${escapeHtml(i.name)} × ${i.qty}`).join(', ')}</span></div>`).join('')
    : '<p class="muted">Sin pedidos.</p>';
  $('#account-payments').innerHTML = currentAccount.payments.length
    ? currentAccount.payments.map((p) => `
      <div class="history-item">
        <strong>${fmt(p.amount)}</strong> — ${p.method === 'efectivo' ? 'Efectivo' : 'Transferencia'}
        · ${p.kind === 'total' ? 'Pago total' : 'Abono'}
        · <span class="badge ${p.status === 'confirmado' ? 'badge-ok' : p.status === 'pendiente' ? 'badge-warn' : 'badge-bad'}">${PAY_STATUS[p.status]}</span>
        <span class="muted"> · ${fmtDateTime(p.createdAt)}</span>
        <button type="button" class="link" data-receipt="${p.id}">Ver comprobante</button>
        ${p.status === 'pendiente' ? ` <button type="button" class="link" data-confirm="${p.id}">Confirmar transferencia</button>` : ''}
        ${p.status !== 'anulado' ? ` <button type="button" class="link" data-annul="${p.id}">Anular</button>` : ''}
      </div>`).join('')
    : '<p class="muted">Sin pagos.</p>';

  $$('#account-payments [data-receipt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = currentAccount.payments.find((x) => x.id === btn.dataset.receipt);
      if (p) showReceipt({
        id: p.id,
        date: new Date(p.createdAt).toISOString(),
        clientName: currentAccount.name,
        clientPhone: currentAccount.phone,
        method: p.method,
        amount: p.amount,
        kind: p.kind,
        status: p.status,
      });
    });
  });
  $$('#account-payments [data-confirm]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api('/api/payments', 'PUT', { id: btn.dataset.confirm, action: 'confirm' });
        toast('Transferencia confirmada.');
        await refreshAccount();
      } catch (err) { toast(err.message); }
    });
  });
  $$('#account-payments [data-annul]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('¿Anular este pago? El saldo del cliente se recalculará.')) return;
      try {
        await api('/api/payments', 'PUT', { id: btn.dataset.annul, action: 'annul' });
        toast('Pago anulado.');
        await refreshAccount();
      } catch (err) { toast(err.message); }
    });
  });
  $('#account-detail').scrollIntoView({ behavior: 'smooth' });
}

async function refreshAccount() {
  if (!currentAccount) return;
  await openAccount(currentAccount.id);
  await loadAccountsAdmin();
  await loadStats();
}

// Poner al día
$('#btn-settle').addEventListener('click', () => {
  if (!currentAccount) return;
  $('#settle-box').hidden = false;
  $('#abono-box').hidden = true;
  $('#settle-amount').textContent = fmt(currentAccount.balance);
  showError($('#settle-warning'), currentAccount.hasPendingTransfer
    ? `Ojo: este cliente tiene una transferencia pendiente por ${fmt(currentAccount.pendingTransferAmount)} sin confirmar. Si la confirmas primero, el saldo bajará.`
    : '');
});
$('#btn-cancel-settle').addEventListener('click', () => { $('#settle-box').hidden = true; });

$('#btn-confirm-settle').addEventListener('click', async () => {
  if (!currentAccount) return;
  const method = $('#settle-method').value;
  try {
    const data = await api('/api/payments', 'POST', { clientId: currentAccount.id, method, settle: true });
    showReceipt(data.receipt);
    toast(data.alDia ? 'Cliente al día. Saldo en $0.' : 'Pago registrado (transferencia pendiente de confirmación).');
    $('#settle-box').hidden = true;
    await refreshAccount();
  } catch (err) {
    if (err.status === 409 && err.data?.warning) {
      // Aviso de transferencia pendiente: pedir confirmación explícita.
      if (confirm(err.message + '\n\n¿Ponerlo al día de todas formas?')) {
        try {
          const data = await api('/api/payments', 'POST', { clientId: currentAccount.id, method, settle: true, force: true });
          showReceipt(data.receipt);
          toast('Cliente al día. Saldo en $0.');
          $('#settle-box').hidden = true;
          await refreshAccount();
        } catch (err2) { toast(err2.message); }
      }
    } else {
      toast(err.message);
    }
  }
});

// Registrar abono (admin)
$('#btn-abono').addEventListener('click', () => {
  if (!currentAccount) return;
  $('#abono-box').hidden = false;
  $('#settle-box').hidden = true;
  showError($('#abono-error'), '');
});
$('#btn-cancel-abono').addEventListener('click', () => { $('#abono-box').hidden = true; });
$('#btn-confirm-abono').addEventListener('click', async () => {
  if (!currentAccount) return;
  showError($('#abono-error'), '');
  try {
    const data = await api('/api/payments', 'POST', {
      clientId: currentAccount.id,
      amount: Number($('#abono-amount').value),
      method: $('#abono-method').value,
      kind: 'abono',
    });
    showReceipt(data.receipt);
    toast('Abono registrado.');
    $('#abono-box').hidden = true;
    $('#abono-amount').value = '';
    await refreshAccount();
  } catch (err) {
    showError($('#abono-error'), err.message);
  }
});

$('#form-sporadic').addEventListener('submit', async (e) => {
  e.preventDefault();
  showError($('#sporadic-error'), '');
  showError($('#sporadic-ok'), '');
  try {
    const data = await api('/api/orders', 'POST', {
      sporadic: true,
      buyerName: $('#sporadic-name').value.trim(),
      method: $('#sporadic-method').value,
      items: [{ productId: $('#sporadic-product').value, qty: Number($('#sporadic-qty').value) }],
    });
    showError($('#sporadic-ok'), `Venta registrada por ${fmt(data.order.total)}. Ya sumó a tus ganancias.`);
    $('#form-sporadic').reset();
    $('#sporadic-qty').value = 1;
    await Promise.all([loadStats(), loadOrdersAdmin(), loadProductsAdmin()]);
  } catch (err) {
    showError($('#sporadic-error'), err.message);
  }
});

// --- Ajustes ---------------------------------------------------------------

async function loadSettingsAdmin() {
  const data = await api('/api/settings');
  settings = data.settings;
  $('#set-combo-price').value = settings.comboPrice || 0;
  $('#set-points').value = settings.pointsPer1000 || 1000;
  $('#set-day1').value = settings.quincenaDay1 || 15;
  $('#set-day2').value = settings.quincenaDay2 || 30;
  $('#set-promo-text').value = settings.promoText || '';
  $('#set-nequi-number').value = settings.nequiNumber || '';
  $('#set-breb-key').value = settings.brebKey || '';
  const prev = $('#nequi-qr-preview');
  prev.hidden = !settings.nequiQr;
  prev.innerHTML = settings.nequiQr ? `<img src="${settings.nequiQr}" alt="QR de Nequi actual">` : '';
  prev.dataset.keepQr = settings.nequiQr || '';
}

let pendingQr = null;
$('#set-nequi-qr').addEventListener('change', (e) => {
  const file = e.target.files[0];
  pendingQr = null;
  if (!file) return;
  if (file.size > 500 * 1024) { toast('El QR es muy pesado (máximo ~500 KB).'); e.target.value = ''; return; }
  const reader = new FileReader();
  reader.onload = () => {
    pendingQr = reader.result;
    const prev = $('#nequi-qr-preview');
    prev.hidden = false;
    prev.innerHTML = `<img src="${pendingQr}" alt="Vista previa del QR">`;
  };
  reader.readAsDataURL(file);
});

$('#form-settings').addEventListener('submit', async (e) => {
  e.preventDefault();
  showError($('#settings-msg'), '');
  try {
    const comboId = $('#set-combo-product').value;
    const comboPrice = Number($('#set-combo-price').value);
    const data = await api('/api/settings', 'PUT', {
      comboProductId: comboId || null,
      comboPrice: comboId ? comboPrice : 0,
      pointsPer1000: Number($('#set-points').value),
      quincenaDay1: Number($('#set-day1').value),
      quincenaDay2: Number($('#set-day2').value),
      promoText: $('#set-promo-text').value.trim(),
      nequiNumber: $('#set-nequi-number').value.trim(),
      brebKey: $('#set-breb-key').value.trim(),
      nequiQr: pendingQr !== null ? pendingQr : ($('#nequi-qr-preview').dataset.keepQr || null),
    });
    settings = data.settings;
    showError($('#settings-msg'), 'Ajustes guardados.');
    await loadProductsAdmin();
  } catch (err) {
    showError($('#settings-msg'), err.message);
    $('#settings-msg').className = 'error';
    setTimeout(() => { $('#settings-msg').className = 'ok'; }, 4000);
  }
});

$('#form-admin-pass').addEventListener('submit', async (e) => {
  e.preventDefault();
  showError($('#admin-pass-msg'), '');
  showError($('#admin-pass-error'), '');
  try {
    await api('/api/auth/change-password', 'POST', {
      current: $('#admin-pass-current').value,
      next: $('#admin-pass-new').value,
      confirm: $('#admin-pass-confirm').value,
    });
    showError($('#admin-pass-msg'), 'Clave actualizada.');
    $('#form-admin-pass').reset();
  } catch (err) {
    showError($('#admin-pass-error'), err.message);
  }
});

// --- Arranque ---------------------------------------------------------------

(async function init() {
  if (!token) { showView('login'); return; }
  try {
    await enterApp();
  } catch {
    setToken(null);
    showView('login');
  }
})();

// --- Lluvia azul nocturna con destellos ------------------------------------
// Gotas que caen pausadas con estela corta y cabeza brillante, más
// destellos que titilan. Detrás de todo, sin bloquear toques.
(function lluvia() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  canvas.id = 'lluvia-canvas';
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, drops = [], sparks = [];
  function resize() {
    W = canvas.width = window.innerWidth;
    H = canvas.height = window.innerHeight;
    const n = Math.min(90, Math.floor(W / 14));
    drops = Array.from({ length: n }, () => nuevaGota(true));
    sparks = Array.from({ length: 70 }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      r: Math.random() * 1.6 + 0.4, fase: Math.random() * Math.PI * 2,
      vel: 0.008 + Math.random() * 0.02,
    }));
  }
  function nuevaGota(enPantalla) {
    return {
      x: Math.random() * W,
      y: enPantalla ? Math.random() * H : -30,
      len: 12 + Math.random() * 22,
      vel: 0.7 + Math.random() * 1.1, // pausada
      grosor: Math.random() < 0.18 ? 2 : 1,
      brillo: 0.35 + Math.random() * 0.55,
    };
  }
  function frame() {
    ctx.clearRect(0, 0, W, H);
    // Destellos
    for (const s of sparks) {
      s.fase += s.vel;
      const a = 0.25 + 0.75 * Math.abs(Math.sin(s.fase));
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(191, 219, 254, ${0.55 * a})`;
      ctx.shadowColor = 'rgba(125, 211, 252, 0.9)';
      ctx.shadowBlur = 6 * a;
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    // Gotas cayendo con estela y cabeza brillante
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const grad = ctx.createLinearGradient(d.x, d.y - d.len, d.x, d.y);
      grad.addColorStop(0, 'rgba(96, 165, 250, 0)');
      grad.addColorStop(1, `rgba(147, 197, 253, ${d.brillo})`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = d.grosor;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(d.x, d.y - d.len);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.grosor + 0.6, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(224, 242, 254, ${Math.min(1, d.brillo + 0.25)})`;
      ctx.shadowColor = 'rgba(125, 211, 252, 0.95)';
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
      d.y += d.vel;
      if (d.y - d.len > H) drops[i] = nuevaGota(false);
    }
    requestAnimationFrame(frame);
  }
  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
})();
