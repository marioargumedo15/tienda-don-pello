// api/_lib.js
// ---------------------------------------------------------------------------
// Lógica compartida: saldos, puntos, quincena y ajustes de la tienda.
// Todo el dinero se maneja en pesos colombianos enteros (sin decimales).
// ---------------------------------------------------------------------------

import { getCollection, storeGet, storeSet } from './_store.js';

export const ADMIN_USERNAME = '@ARGUMEDO';

export const DEFAULT_SETTINGS = {
  pointsPer1000: 1000, // 1 punto por cada $1.000 comprados
  comboProductId: null, // producto del combo del día (null = sin combo)
  comboPrice: 0, // precio promocional del combo
  quincenaDay1: 15, // primer día de pago de la quincena
  quincenaDay2: 30, // segundo día de pago (30 o 31 según el mes)
  nequiNumber: '', // número Nequi para pagos por transferencia
  nequiQr: null, // foto del código QR de Nequi (data URL) o null
  promoText: '', // texto de la promo del día que ven los clientes
  brebKey: '@ARGUMEDO525', // llave Bre-B para pagos por transferencia
};

export async function getSettings() {
  const saved = await storeGet('settings');
  return { ...DEFAULT_SETTINGS, ...(saved || {}) };
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await storeSet('settings', next);
  return next;
}

// --- Cuentas ---------------------------------------------------------------

// Saldo de un cliente = compras no canceladas − pagos confirmados no anulados.
// Se calcula siempre desde los pedidos y pagos, nunca se guarda aparte,
// así nunca se desincroniza.
export function computeBalance(clientId, orders, payments) {
  let total = 0;
  for (const order of Object.values(orders)) {
    if (order.clientId === clientId && order.status !== 'cancelado') {
      total += order.total;
    }
  }
  for (const payment of Object.values(payments)) {
    if (
      payment.clientId === clientId &&
      payment.status === 'confirmado'
    ) {
      total -= payment.amount;
    }
  }
  return Math.max(0, total);
}

// Puntos de fidelidad = 1 punto por cada $pointsPer1000 comprados
// (pedidos no cancelados).
export function computePoints(clientId, orders, settings) {
  let spent = 0;
  for (const order of Object.values(orders)) {
    if (order.clientId === clientId && order.status !== 'cancelado') {
      spent += order.total;
    }
  }
  const per = settings.pointsPer1000 > 0 ? settings.pointsPer1000 : 1000;
  return Math.floor(spent / per);
}

// Resumen completo de la cuenta de un cliente.
export async function getAccount(clientId) {
  const clients = await getCollection('clients');
  const orders = await getCollection('orders');
  const payments = await getCollection('payments');
  const settings = await getSettings();
  const client = clients[clientId];
  if (!client) return null;
  const balance = computeBalance(clientId, orders, payments);
  const myOrders = Object.values(orders)
    .filter((o) => o.clientId === clientId)
    .sort((a, b) => b.createdAt - a.createdAt);
  const myPayments = Object.values(payments)
    .filter((p) => p.clientId === clientId)
    .sort((a, b) => b.createdAt - a.createdAt);
  return {
    id: client.id,
    name: client.name,
    phone: client.phone,
    balance,
    points: computePoints(clientId, orders, settings),
    alDia: balance === 0,
    totalComprado: myOrders
      .filter((o) => o.status !== 'cancelado')
      .reduce((sum, o) => sum + o.total, 0),
    totalPagado: myPayments
      .filter((p) => p.status === 'confirmado')
      .reduce((sum, p) => sum + p.amount, 0),
    hasPendingTransfer: myPayments.some((p) => p.status === 'pendiente'),
    pendingTransferAmount: myPayments
      .filter((p) => p.status === 'pendiente')
      .reduce((sum, p) => sum + p.amount, 0),
    orders: myOrders,
    payments: myPayments,
    createdAt: client.createdAt,
  };
}

// --- Quincena --------------------------------------------------------------

// Próxima fecha de pago de la quincena (15 o 30/31 del mes).
// Devuelve { label: '15 de diciembre de 2026', iso: '2026-12-15' }.
export function nextQuincena(settings, fromDate = new Date()) {
  const year = fromDate.getFullYear();
  const month = fromDate.getMonth();
  const day = fromDate.getDate();
  const lastDay = new Date(year, month + 1, 0).getDate();
  const day2 = Math.min(settings.quincenaDay2 || 30, lastDay);
  const day1 = settings.quincenaDay1 || 15;

  let target;
  if (day < day1) {
    target = new Date(year, month, day1);
  } else if (day < day2) {
    target = new Date(year, month, day2);
  } else {
    const nextMonth = new Date(year, month + 1, 1);
    const lastNext = new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate();
    target = new Date(nextMonth.getFullYear(), nextMonth.getMonth(), day1);
    void lastNext;
  }
  return {
    iso: target.toISOString().slice(0, 10),
    label: target.toLocaleDateString('es-CO', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
  };
}

// Precio efectivo de un producto (precio de combo si es el combo del día).
export function effectivePrice(product, settings) {
  if (
    settings.comboProductId &&
    settings.comboProductId === product.id &&
    settings.comboPrice > 0
  ) {
    return settings.comboPrice;
  }
  return product.price;
}

// Normaliza un celular: solo dígitos.
export function normalizePhone(value) {
  return String(value || '').replace(/\D/g, '');
}

// Solo permite métodos GET/POST/PUT/DELETE según la ruta.
export function methodNotAllowed(res, allowed) {
  res.setHeader('Allow', allowed.join(', '));
  return res.status(405).json({ error: 'Método no permitido.' });
}
