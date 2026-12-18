// scripts/smoke-test.mjs
// Prueba de humo: importa los handlers de /api con un req/res simulado
// y recorre el flujo completo SIN variables KV (usa la memoria interna).
// No toca la red ni la base de datos real.
// Uso: npm test   (o: node scripts/smoke-test.mjs)
import login from '../api/auth/login.js';
import setupAdmin from '../api/auth/setup-admin.js';
import register from '../api/auth/register.js';
import products from '../api/products.js';
import orders from '../api/orders.js';
import accounts from '../api/accounts.js';
import payments from '../api/payments.js';
import stats from '../api/stats.js';
import settings from '../api/settings.js';

// Asegurar que no se use KV (memoria interna).
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;

// --- Simulación de req/res de Vercel ---------------------------------------
function mockReq({ method = 'GET', token = null, body = null, query = {} } = {}) {
  return {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body,
    query,
  };
}

function mockRes() {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(obj) {
      this.body = obj;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
  };
  return res;
}

async function call(handler, opts) {
  const res = mockRes();
  await handler(mockReq(opts), res);
  return res;
}

// --- Mini framework de pruebas ---------------------------------------------
let passed = 0;
let failed = 0;
const results = [];

async function step(name, fn) {
  try {
    const detail = await fn();
    passed += 1;
    results.push(`  ✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    failed += 1;
    results.push(`  ❌ ${name} — ${err.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'afirmación fallida');
}

// --- Flujo completo ---------------------------------------------------------
let adminToken;
let clientToken;
let clientBToken;
let clientAId;
let clientBId;
let productId;
let pendingPaymentId;

await step('1. Primer login como @ARGUMEDO pide crear la clave', async () => {
  const res = await call(login, { method: 'POST', body: { identifier: '@ARGUMEDO', password: 'cualquiera' } });
  assert(res.statusCode === 200, `esperaba 200, llegó ${res.statusCode}`);
  assert(res.body.needsSetup === true, 'esperaba needsSetup: true');
  return 'needsSetup: true';
});

await step('2. Crear la clave del administrador', async () => {
  const res = await call(setupAdmin, { method: 'POST', body: { password: 'secreta1', confirm: 'secreta1' } });
  assert(res.statusCode === 200, `esperaba 200, llegó ${res.statusCode}: ${JSON.stringify(res.body)}`);
  assert(res.body.ok === true, 'esperaba ok: true');
  return 'clave creada';
});

await step('3. No se puede crear la clave dos veces', async () => {
  const res = await call(setupAdmin, { method: 'POST', body: { password: 'otra123', confirm: 'otra123' } });
  assert(res.statusCode === 409, `esperaba 409, llegó ${res.statusCode}`);
  return 'rechazado con 409';
});

await step('4. Login de admin con clave incorrecta es rechazado', async () => {
  const res = await call(login, { method: 'POST', body: { identifier: '@ARGUMEDO', password: 'equivocada' } });
  assert(res.statusCode === 401, `esperaba 401, llegó ${res.statusCode}`);
  return 'rechazado con 401';
});

await step('5. Login de admin con clave correcta entrega token', async () => {
  const res = await call(login, { method: 'POST', body: { identifier: '@argumedo', password: 'secreta1' } });
  assert(res.statusCode === 200, `esperaba 200, llegó ${res.statusCode}`);
  assert(res.body.role === 'admin', 'esperaba role admin');
  assert(typeof res.body.token === 'string' && res.body.token.length > 20, 'falta el token');
  adminToken = res.body.token;
  return 'token recibido (usuario en minúsculas también funciona)';
});

await step('6. Sin sesión no se puede ver el catálogo', async () => {
  const res = await call(products, { method: 'GET' });
  assert(res.statusCode === 401, `esperaba 401, llegó ${res.statusCode}`);
  return 'rechazado con 401';
});

await step('7. Admin crea un producto (Chocolatina, $2.500, stock 10)', async () => {
  const res = await call(products, {
    method: 'POST',
    token: adminToken,
    body: { name: 'Chocolatina Jet', category: 'dulces', price: 2500, costPrice: 1500, stock: 10, lowStock: 3, photo: null },
  });
  assert(res.statusCode === 201, `esperaba 201, llegó ${res.statusCode}: ${JSON.stringify(res.body)}`);
  productId = res.body.product.id;
  assert(res.body.product.stock === 10, 'el stock inicial debe ser 10');
  return `id ${productId.slice(0, 8)}…`;
});

await step('8. Cliente se registra con nombre + celular + PIN', async () => {
  const res = await call(register, {
    method: 'POST',
    body: { name: 'María Pérez', phone: '3001234567', pin: '1234' },
  });
  assert(res.statusCode === 201, `esperaba 201, llegó ${res.statusCode}: ${JSON.stringify(res.body)}`);
  return 'cuenta creada';
});

await step('9. Login de cliente con PIN incorrecto es rechazado', async () => {
  const res = await call(login, { method: 'POST', body: { identifier: '3001234567', password: '9999' } });
  assert(res.statusCode === 401, `esperaba 401, llegó ${res.statusCode}`);
  return 'rechazado con 401';
});

await step('10. Cliente entra con celular + PIN', async () => {
  const res = await call(login, { method: 'POST', body: { identifier: '3001234567', password: '1234' } });
  assert(res.statusCode === 200, `esperaba 200, llegó ${res.statusCode}`);
  assert(res.body.role === 'client', 'esperaba role client');
  clientToken = res.body.token;
  clientAId = res.body.user.id;
  return `cliente ${res.body.user.name}`;
});

await step('11. Cliente hace un pedido de 2 chocolatinas ($5.000)', async () => {
  const res = await call(orders, {
    method: 'POST',
    token: clientToken,
    body: { items: [{ productId, qty: 2 }] },
  });
  assert(res.statusCode === 201, `esperaba 201, llegó ${res.statusCode}: ${JSON.stringify(res.body)}`);
  assert(res.body.order.total === 5000, `el total debe ser 5000, llegó ${res.body.order.total}`);
  return 'pedido registrado, total $5.000';
});

await step('12. El inventario bajó de 10 a 8', async () => {
  const res = await call(products, { method: 'GET', token: adminToken });
  const p = res.body.products.find((x) => x.id === productId);
  assert(p && p.stock === 8, `el stock debe ser 8, llegó ${p?.stock}`);
  return 'stock = 8';
});

await step('13. La cuenta del cliente: saldo $5.000 y 5 puntos', async () => {
  const res = await call(accounts, { method: 'GET', token: clientToken });
  assert(res.statusCode === 200, `esperaba 200, llegó ${res.statusCode}`);
  assert(res.body.account.balance === 5000, `el saldo debe ser 5000, llegó ${res.body.account.balance}`);
  assert(res.body.account.points === 5, `los puntos deben ser 5, llegó ${res.body.account.points}`);
  assert(res.body.account.alDia === false, 'no debe estar al día');
  return 'saldo $5.000, puntos 5';
});

await step('14. Abono por transferencia queda PENDIENTE y no baja el saldo', async () => {
  const res = await call(payments, {
    method: 'POST',
    token: clientToken,
    body: { amount: 2000, method: 'transferencia', kind: 'abono' },
  });
  assert(res.statusCode === 201, `esperaba 201, llegó ${res.statusCode}: ${JSON.stringify(res.body)}`);
  assert(res.body.payment.status === 'pendiente', `esperaba pendiente, llegó ${res.body.payment.status}`);
  assert(res.body.newBalance === 5000, `el saldo debe seguir en 5000, llegó ${res.body.newBalance}`);
  pendingPaymentId = res.body.payment.id;
  return 'pendiente, saldo sigue en $5.000';
});

await step('15. Admin confirma la transferencia: saldo baja a $3.000', async () => {
  const res = await call(payments, {
    method: 'PUT',
    token: adminToken,
    body: { id: pendingPaymentId, action: 'confirm' },
  });
  assert(res.statusCode === 200, `esperaba 200, llegó ${res.statusCode}: ${JSON.stringify(res.body)}`);
  assert(res.body.newBalance === 3000, `el saldo debe ser 3000, llegó ${res.body.newBalance}`);
  return 'saldo $3.000';
});

await step('16. "Poner al día" en efectivo: saldo $0 y cliente Al día', async () => {
  const res = await call(payments, {
    method: 'POST',
    token: adminToken,
    body: { clientId: clientAId, method: 'efectivo', settle: true },
  });
  assert(res.statusCode === 201, `esperaba 201, llegó ${res.statusCode}: ${JSON.stringify(res.body)}`);
  assert(res.body.newBalance === 0, `el saldo debe ser 0, llegó ${res.body.newBalance}`);
  assert(res.body.alDia === true, 'debe quedar Al día');
  assert(res.body.payment.amount === 3000, `el pago total debe ser 3000, llegó ${res.body.payment.amount}`);
  return 'saldo $0, Al día ✓, comprobante generado';
});

await step('17. Nuevo pedido de 1 chocolatina: saldo $2.500 otra vez', async () => {
  const res = await call(orders, {
    method: 'POST',
    token: clientToken,
    body: { items: [{ productId, qty: 1 }] },
  });
  assert(res.statusCode === 201, `esperaba 201, llegó ${res.statusCode}`);
  const acc = await call(accounts, { method: 'GET', token: clientToken });
  assert(acc.body.account.balance === 2500, `el saldo debe ser 2500, llegó ${acc.body.account.balance}`);
  return 'saldo $2.500';
});

await step('18. Abono parcial en efectivo ($1.000): saldo $1.500', async () => {
  const res = await call(payments, {
    method: 'POST',
    token: clientToken,
    body: { amount: 1000, method: 'efectivo', kind: 'abono' },
  });
  assert(res.statusCode === 201, `esperaba 201, llegó ${res.statusCode}`);
  assert(res.body.payment.status === 'confirmado', 'el efectivo se confirma de inmediato');
  assert(res.body.newBalance === 1500, `el saldo debe ser 1500, llegó ${res.body.newBalance}`);
  return 'saldo $1.500';
});

await step('19. Cliente B no puede leer la cuenta del cliente A (403)', async () => {
  const reg = await call(register, {
    method: 'POST',
    body: { name: 'Carlos Ruiz', phone: '3109876543', pin: '5678' },
  });
  assert(reg.statusCode === 201, 'el registro de B falló');
  const loginB = await call(login, { method: 'POST', body: { identifier: '3109876543', password: '5678' } });
  assert(loginB.statusCode === 200, 'el login de B falló');
  clientBToken = loginB.body.token;
  clientBId = loginB.body.user.id;
  const res = await call(accounts, {
    method: 'GET',
    token: clientBToken,
    query: { clientId: clientAId },
  });
  assert(res.statusCode === 403, `esperaba 403, llegó ${res.statusCode}`);
  return 'rechazado con 403';
});

await step('20. Cliente B solo ve su propia cuenta (saldo $0)', async () => {
  const res = await call(accounts, { method: 'GET', token: clientBToken });
  assert(res.statusCode === 200, `esperaba 200, llegó ${res.statusCode}`);
  assert(res.body.account.id === clientBId, 'la cuenta no es la de B');
  assert(res.body.account.balance === 0, 'B no debe tener saldo');
  return 'cuenta propia, saldo $0';
});

await step('21. "Poner al día" avisa si hay transferencia pendiente (409)', async () => {
  // B pide fiado y paga por transferencia (queda pendiente).
  await call(orders, { method: 'POST', token: clientBToken, body: { items: [{ productId, qty: 1 }] } });
  await call(payments, {
    method: 'POST',
    token: clientBToken,
    body: { amount: 1000, method: 'transferencia', kind: 'abono' },
  });
  const res = await call(payments, {
    method: 'POST',
    token: adminToken,
    body: { clientId: clientBId, method: 'efectivo', settle: true },
  });
  assert(res.statusCode === 409, `esperaba 409, llegó ${res.statusCode}`);
  assert(res.body.warning === true, 'esperaba warning: true');
  assert(res.body.pendingAmount === 1000, `el pendiente debe ser 1000, llegó ${res.body.pendingAmount}`);
  return 'aviso con 409, pendiente $1.000';
});

await step('22. Venta esporádica sin cuenta: descuenta stock y no crea deuda', async () => {
  const res = await call(orders, {
    method: 'POST', token: adminToken,
    body: { sporadic: true, buyerName: 'Pedro', method: 'transferencia', items: [{ productId, qty: 1 }] },
  });
  assert(res.statusCode === 201, `esperaba 201, llegó ${res.statusCode}: ${JSON.stringify(res.body)}`);
  assert(res.body.order.sporadic === true && res.body.order.clientId === null, 'debe ser esporádica sin cliente');
  return 'venta esporádica registrada';
});

await step('23. Ganancias: venta menos compra, con esporádicas', async () => {
  const res = await call(stats, { method: 'GET', token: adminToken });
  assert(res.statusCode === 200, `esperaba 200, llegó ${res.statusCode}`);
  const g = res.body.ganancias;
  assert(g && g.total.ventas > 0 && g.total.costo > 0, 'faltan ventas/costo');
  assert(g.total.ganancia === g.total.ventas - g.total.costo, 'ganancia debe ser ventas - costo');
  assert(g.esporadicas.ganancia === 1000, `esporádica debe ganar 1000, llegó ${g.esporadicas.ganancia}`);
  return `ganancia total $${g.total.ganancia}`;
});

await step('24. Ajustes Nequi y promo del día', async () => {
  const res = await call(settings, {
    method: 'PUT', token: adminToken,
    body: { nequiNumber: '3508222575', promoText: 'Promo de prueba' },
  });
  assert(res.statusCode === 200, `esperaba 200, llegó ${res.statusCode}`);
  assert(res.body.settings.nequiNumber === '3508222575', 'falta número Nequi');
  assert(res.body.settings.promoText === 'Promo de prueba', 'falta promo');
  return 'Nequi y promo guardados';
});

// --- Resumen ----------------------------------------------------------------
console.log('\nPrueba de humo — Tienda Don Pello (sin KV, memoria interna)');
console.log(results.join('\n'));
console.log(`\n${passed} pasaron, ${failed} fallaron.`);
if (failed > 0) process.exit(1);
