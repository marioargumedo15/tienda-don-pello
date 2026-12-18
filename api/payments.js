// api/payments.js
// Pagos (abonos y pagos de la quincena).
//  GET — admin: todos los pagos (o ?clientId=). Cliente: solo los suyos.
//  POST — registrar un pago { clientId?, amount, method, kind }.
//         kind: 'abono' (pago parcial) o 'total' (paga todo el saldo).
//         method: 'efectivo' → confirmado de inmediato.
//                 'transferencia' → queda 'pendiente' hasta que el admin
//                 lo confirme (así se evita cobrar dos veces lo mismo).
//         Un cliente solo puede pagar su propia cuenta.
//  PUT — admin: { id, action } con action 'confirm' (confirma una
//        transferencia pendiente) o 'annul' (anula un pago, por ejemplo
//        si fue un error; el saldo se recalcula solo).
import { forbidden, requireAdmin, requireAuth } from './_auth.js';
import { computeBalance, methodNotAllowed } from './_lib.js';
import { getCollection, newId, saveCollection } from './_store.js';

const METHODS = ['efectivo', 'transferencia'];

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const session = await requireAuth(req, res);
    if (!session) return;
    const payments = await getCollection('payments');
    const clients = await getCollection('clients');
    let list = Object.values(payments).sort((a, b) => b.createdAt - a.createdAt);
    if (session.role === 'admin') {
      const clientId = String(req.query?.clientId || '');
      if (clientId) list = list.filter((p) => p.clientId === clientId);
    } else {
      // Un cliente solo ve sus pagos: pedir los de otro es 403.
      const requested = String(req.query?.clientId || '');
      if (requested && requested !== session.userId) {
        return forbidden(res);
      }
      list = list.filter((p) => p.clientId === session.userId);
    }
    return res.status(200).json({
      payments: list.map((p) => ({
        ...p,
        clientName: clients[p.clientId]?.name || 'Cliente',
      })),
    });
  }

  if (req.method === 'POST') {
    const session = await requireAuth(req, res);
    if (!session) return;

    const { amount, method, kind, settle, force } = req.body || {};
    // "Poner al día" (settle: true) va en esta misma función para no
    // pasar el límite de 12 funciones del plan Hobby de Vercel.
    if (settle && session.role !== 'admin') return forbidden(res);
    const requestedClientId = String(req.body?.clientId || '');

    // Un cliente solo puede pagar su propia cuenta: intentar pagar la
    // de otro es 403. El admin puede registrar un pago para cualquier cliente.
    if (session.role === 'client' && requestedClientId && requestedClientId !== session.userId) {
      return forbidden(res);
    }
    const clientId = session.role === 'admin' ? requestedClientId : session.userId;
    if (!clientId) {
      return res.status(400).json({ error: 'Falta el cliente del pago.' });
    }

    const clients = await getCollection('clients');
    if (!clients[clientId]) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }
    if (!METHODS.includes(method)) {
      return res.status(400).json({ error: 'El método debe ser efectivo o transferencia.' });
    }

    const orders = await getCollection('orders');
    const payments = await getCollection('payments');
    const balance = computeBalance(clientId, orders, payments);
    if (balance <= 0) {
      return res.status(400).json({ error: settle ? 'Este cliente ya está al día (saldo $0).' : 'Este cliente no tiene saldo pendiente.' });
    }
    if (settle) {
      const pendingAmount = Object.values(payments)
        .filter((x) => x.clientId === clientId && x.status === 'pendiente')
        .reduce((sum, x) => sum + x.amount, 0);
      if (pendingAmount > 0 && !force) {
        return res.status(409).json({
          warning: true,
          pendingAmount,
          error:
            `Este cliente tiene una transferencia pendiente por $${pendingAmount.toLocaleString('es-CO')} sin confirmar. ` +
            'Confírmala o anúlala primero, o vuelve a intentarlo para ponerlo al día de todas formas.',
        });
      }
    }

    let finalAmount = Number(amount);
    if (kind === 'total' || settle) {
      finalAmount = balance; // pagar todo lo que debe
    }
    if (!Number.isInteger(finalAmount) || finalAmount <= 0) {
      return res.status(400).json({ error: 'El monto debe ser mayor que $0.' });
    }
    if (finalAmount > balance) {
      return res.status(400).json({
        error: `El monto no puede ser mayor que el saldo pendiente (${balance}).`,
      });
    }

    const id = newId();
    const payment = {
      id,
      clientId,
      amount: finalAmount,
      method,
      kind: kind === 'total' || settle ? 'total' : 'abono',
      ...(settle ? { settle: true } : {}),
      // La transferencia queda pendiente hasta que Don Pello la confirme.
      status: method === 'transferencia' ? 'pendiente' : 'confirmado',
      createdAt: Date.now(),
      confirmedAt: method === 'transferencia' ? null : Date.now(),
      createdBy: session.role,
    };
    payments[id] = payment;
    await saveCollection('payments', payments);

    const newBalance = computeBalance(clientId, orders, payments);
    return res.status(201).json({
      payment,
      receipt: {
        id: payment.id,
        date: new Date(payment.createdAt).toISOString(),
        clientName: clients[clientId].name,
        clientPhone: clients[clientId].phone,
        method: payment.method,
        amount: payment.amount,
        kind: payment.kind,
        status: payment.status,
      },
      newBalance,
      alDia: newBalance === 0,
    });
  }

  if (req.method === 'PUT') {
    const session = await requireAdmin(req, res);
    if (!session) return;
    const { id, action } = req.body || {};
    const payments = await getCollection('payments');
    const payment = payments[String(id || '')];
    if (!payment) return res.status(404).json({ error: 'Pago no encontrado.' });

    if (action === 'confirm') {
      if (payment.status !== 'pendiente') {
        return res.status(400).json({ error: 'Solo se puede confirmar un pago pendiente.' });
      }
      payment.status = 'confirmado';
      payment.confirmedAt = Date.now();
    } else if (action === 'annul') {
      if (payment.status === 'anulado') {
        return res.status(400).json({ error: 'Ese pago ya está anulado.' });
      }
      payment.status = 'anulado';
      payment.annulledAt = Date.now();
    } else {
      return res.status(400).json({ error: 'Acción no válida.' });
    }

    await saveCollection('payments', payments);
    const orders = await getCollection('orders');
    const newBalance = computeBalance(payment.clientId, orders, payments);
    return res.status(200).json({ payment, newBalance, alDia: newBalance === 0 });
  }

  return methodNotAllowed(res, ['GET', 'POST', 'PUT']);
}
