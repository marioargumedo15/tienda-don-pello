// api/stats.js
// GET (solo admin) — Resumen para el panel de Don Pello:
//  - 4 tarjetas KPI: total por cobrar, clientes que deben, pedidos de hoy,
//    productos con poco inventario.
//  - Tabla de pedidos recientes (10 últimos).
//  - Productos más vendidos (top 5 por cantidad).
//  - Productos con poco inventario (alerta).
import { requireAdmin } from './_auth.js';
import { computeBalance, methodNotAllowed } from './_lib.js';
import { getCollection } from './_store.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  const session = await requireAdmin(req, res);
  if (!session) return;

  const clients = await getCollection('clients');
  const products = await getCollection('products');
  const orders = await getCollection('orders');
  const payments = await getCollection('payments');

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayStart = today.getTime();

  let totalPorCobrar = 0;
  let clientesQueDeben = 0;
  for (const client of Object.values(clients)) {
    const balance = computeBalance(client.id, orders, payments);
    if (balance > 0) {
      totalPorCobrar += balance;
      clientesQueDeben += 1;
    }
  }

  const allOrders = Object.values(orders).sort((a, b) => b.createdAt - a.createdAt);
  const pedidosHoy = allOrders.filter(
    (o) => o.createdAt >= todayStart && o.status !== 'cancelado',
  ).length;

  const pocoStock = Object.values(products)
    .filter((p) => p.stock <= p.lowStock)
    .sort((a, b) => a.stock - b.stock)
    .map((p) => ({ id: p.id, name: p.name, stock: p.stock, lowStock: p.lowStock }));

  // Más vendidos: cantidad total por producto en pedidos no cancelados.
  const sold = {};
  for (const order of Object.values(orders)) {
    if (order.status === 'cancelado') continue;
    for (const line of order.items) {
      sold[line.productId] = (sold[line.productId] || 0) + line.qty;
    }
  }
  const bestSellers = Object.entries(sold)
    .map(([productId, qty]) => ({
      productId,
      name: products[productId]?.name || 'Producto',
      qty,
    }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);

  const recentOrders = allOrders.slice(0, 10).map((o) => ({
    ...o,
    clientName: clients[o.clientId]?.name || o.buyerName || 'Venta esporádica',
  }));

  // Ganancias: venta - costo, con el precio de compra guardado en cada
  // línea del pedido. Incluye ventas esporádicas. Pedidos viejos sin
  // costo cuentan costo $0 hasta que se les ponga precio de compra.
  function profitOf(list) {
    let ventas = 0, costo = 0, unidades = 0;
    for (const order of list) {
      if (order.status === 'cancelado') continue;
      ventas += order.total;
      for (const line of order.items) {
        costo += (line.costPrice || 0) * line.qty;
        unidades += line.qty;
      }
    }
    return { ventas, costo, ganancia: ventas - costo, unidades,
      margen: ventas > 0 ? Math.round(((ventas - costo) / ventas) * 100) : 0 };
  }
  const gananciasPorProducto = {};
  for (const order of allOrders) {
    if (order.status === 'cancelado') continue;
    for (const line of order.items) {
      const g = gananciasPorProducto[line.productId] ||= {
        productId: line.productId, name: line.name, qty: 0, ventas: 0, costo: 0, ganancia: 0 };
      g.qty += line.qty;
      g.ventas += line.price * line.qty;
      g.costo += (line.costPrice || 0) * line.qty;
      g.ganancia = g.ventas - g.costo;
    }
  }
  const ganancias = {
    total: profitOf(allOrders),
    hoy: profitOf(allOrders.filter((o) => o.createdAt >= todayStart)),
    esporadicas: profitOf(allOrders.filter((o) => o.sporadic)),
    porProducto: Object.values(gananciasPorProducto).sort((a, b) => b.ganancia - a.ganancia),
    inventario: Object.values(products).map((p) => ({
      id: p.id, name: p.name, stock: p.stock,
      costPrice: p.costPrice || 0, price: p.price,
      gananciaUnidad: p.price - (p.costPrice || 0),
    })).sort((a, b) => a.name.localeCompare(b.name, 'es')),
  };

  return res.status(200).json({
    kpis: {
      totalPorCobrar,
      clientesQueDeben,
      pedidosHoy,
      pocoStockCount: pocoStock.length,
    },
    recentOrders,
    bestSellers,
    pocoStock,
    ganancias,
  });
}
