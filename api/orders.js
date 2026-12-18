// api/orders.js
// Pedidos.
//  GET  — admin: todos los pedidos (o ?clientId= para uno solo).
//         cliente: solo los suyos.
//  POST — cliente hace un pedido { items: [{ productId, qty }] }.
//         Descuenta el inventario, registra el pedido y el saldo del
//         cliente sube (se calcula desde los pedidos). Los puntos se
//         calculan desde el total comprado.
//  PUT  — admin cambia el estado { id, status }:
//         pendiente | entregado | cancelado (cancelar devuelve el stock).
import { forbidden, requireAdmin, requireAuth } from './_auth.js';
import { effectivePrice, getSettings, methodNotAllowed } from './_lib.js';
import { getCollection, newId, saveCollection } from './_store.js';

const STATUSES = ['pendiente', 'entregado', 'cancelado'];

function publicOrder(order, clients) {
  return {
    ...order,
    clientName: clients[order.clientId]?.name || order.buyerName || 'Venta esporádica',
    clientPhone: clients[order.clientId]?.phone || '',
  };
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const session = await requireAuth(req, res);
    if (!session) return;
    const orders = await getCollection('orders');
    const clients = await getCollection('clients');
    let list = Object.values(orders).sort((a, b) => b.createdAt - a.createdAt);
    if (session.role === 'admin') {
      const clientId = String(req.query?.clientId || '');
      if (clientId) list = list.filter((o) => o.clientId === clientId);
    } else {
      // Un cliente solo ve sus pedidos: pedir los de otro es 403.
      const requested = String(req.query?.clientId || '');
      if (requested && requested !== session.userId) {
        return forbidden(res);
      }
      list = list.filter((o) => o.clientId === session.userId);
    }
    return res.status(200).json({ orders: list.map((o) => publicOrder(o, clients)) });
  }

  if (req.method === 'POST') {
    const session = await requireAuth(req, res);
    if (!session) return;
    const sporadic = session.role === 'admin' && req.body?.sporadic === true;
    if (session.role !== 'client' && !sporadic) {
      return forbidden(res); // pedidos de clientes, o venta esporádica del admin
    }
    const sporadicMethod = req.body?.method === 'transferencia' ? 'transferencia' : 'efectivo';
    const items = req.body?.items;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'El pedido está vacío.' });
    }
    const products = await getCollection('products');
    const settings = await getSettings();

    const lines = [];
    let total = 0;
    for (const item of items) {
      const product = products[String(item?.productId || '')];
      const qty = Number(item?.qty);
      if (!product) return res.status(400).json({ error: 'Hay un producto que ya no existe.' });
      if (!Number.isInteger(qty) || qty <= 0) {
        return res.status(400).json({ error: 'La cantidad debe ser mayor que 0.' });
      }
      if (product.stock < qty) {
        return res.status(400).json({
          error: `No hay suficiente inventario de ${product.name} (quedan ${product.stock}).`,
        });
      }
      const price = effectivePrice(product, settings);
      lines.push({ productId: product.id, name: product.name, price, costPrice: product.costPrice || 0, qty });
      total += price * qty;
    }

    // Descontar inventario
    for (const line of lines) {
      products[line.productId].stock -= line.qty;
    }
    await saveCollection('products', products);

    const orders = await getCollection('orders');
    const id = newId();
    orders[id] = sporadic
      ? {
          id,
          clientId: null,
          buyerName: String(req.body?.buyerName || '').trim().slice(0, 60) || 'Venta esporádica',
          sporadic: true,
          paidMethod: sporadicMethod,
          items: lines,
          total,
          status: 'entregado',
          createdAt: Date.now(),
        }
      : {
          id,
          clientId: session.userId,
          items: lines,
          total,
          status: 'pendiente',
          createdAt: Date.now(),
        };
    await saveCollection('orders', orders);

    return res.status(201).json({ order: orders[id] });
  }

  if (req.method === 'PUT') {
    const session = await requireAdmin(req, res);
    if (!session) return;
    const { id, status } = req.body || {};
    if (!STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Estado no válido.' });
    }
    const orders = await getCollection('orders');
    const order = orders[String(id || '')];
    if (!order) return res.status(404).json({ error: 'Pedido no encontrado.' });

    // Cancelar un pedido que no estaba cancelado devuelve el inventario.
    if (status === 'cancelado' && order.status !== 'cancelado') {
      const products = await getCollection('products');
      for (const line of order.items) {
        if (products[line.productId]) products[line.productId].stock += line.qty;
      }
      await saveCollection('products', products);
    }
    // Sacar de cancelado vuelve a descontar el inventario (si hay).
    if (order.status === 'cancelado' && status !== 'cancelado') {
      const products = await getCollection('products');
      for (const line of order.items) {
        if (!products[line.productId] || products[line.productId].stock < line.qty) {
          return res.status(400).json({
            error: `No hay suficiente inventario de ${line.name} para reactivar el pedido.`,
          });
        }
      }
      for (const line of order.items) {
        products[line.productId].stock -= line.qty;
      }
      await saveCollection('products', products);
    }

    order.status = status;
    await saveCollection('orders', orders);
    return res.status(200).json({ order });
  }

  return methodNotAllowed(res, ['GET', 'POST', 'PUT']);
}
