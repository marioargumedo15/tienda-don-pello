// api/pay-settle.js
// "Poner al día" (solo admin).
// POST { clientId, method, force? }
// Registra el pago TOTAL del saldo de un cliente: el saldo queda en $0
// y el cliente queda marcado "Al día". Genera el comprobante.
//
// Si el cliente ya tiene una transferencia pendiente de confirmación,
// responde 409 con { warning: true, pendingAmount } para evitar cobrar
// dos veces lo mismo. La app muestra el aviso y, si Don Pello confirma
// que igual quiere ponerlo al día, vuelve a llamar con force: true.
import { requireAdmin } from './_auth.js';
import { computeBalance, methodNotAllowed } from './_lib.js';
import { getCollection, newId, saveCollection } from './_store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { clientId, method, force } = req.body || {};
  if (method !== 'efectivo' && method !== 'transferencia') {
    return res.status(400).json({ error: 'El método debe ser efectivo o transferencia.' });
  }

  const clients = await getCollection('clients');
  const client = clients[String(clientId || '')];
  if (!client) return res.status(404).json({ error: 'Cliente no encontrado.' });

  const orders = await getCollection('orders');
  const payments = await getCollection('payments');
  const balance = computeBalance(client.id, orders, payments);
  if (balance <= 0) {
    return res.status(400).json({ error: 'Este cliente ya está al día (saldo $0).' });
  }

  const pendingAmount = Object.values(payments)
    .filter((p) => p.clientId === client.id && p.status === 'pendiente')
    .reduce((sum, p) => sum + p.amount, 0);

  if (pendingAmount > 0 && !force) {
    return res.status(409).json({
      warning: true,
      pendingAmount,
      error:
        `Este cliente tiene una transferencia pendiente por $${pendingAmount.toLocaleString('es-CO')} sin confirmar. ` +
        'Confírmala o anúlala primero, o vuelve a intentarlo para ponerlo al día de todas formas.',
    });
  }

  const id = newId();
  const payment = {
    id,
    clientId: client.id,
    amount: balance,
    method,
    kind: 'total',
    status: method === 'transferencia' ? 'pendiente' : 'confirmado',
    createdAt: Date.now(),
    confirmedAt: method === 'transferencia' ? null : Date.now(),
    createdBy: 'admin',
    settle: true, // marca que fue un "Poner al día"
  };
  payments[id] = payment;
  await saveCollection('payments', payments);

  const newBalance = computeBalance(client.id, orders, payments);
  return res.status(201).json({
    payment,
    receipt: {
      id: payment.id,
      date: new Date(payment.createdAt).toISOString(),
      clientName: client.name,
      clientPhone: client.phone,
      method: payment.method,
      amount: payment.amount,
      kind: payment.kind,
      status: payment.status,
    },
    newBalance,
    alDia: newBalance === 0,
  });
}
