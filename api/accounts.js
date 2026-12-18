// api/accounts.js
// Cuentas.
//  GET — admin: resumen de todas las cuentas (saldo, total comprado,
//        total pagado, "Al día" si el saldo es $0).
//        admin con ?clientId=... : detalle completo de ese cliente
//        (pedidos, pagos, aviso de transferencia pendiente).
//        cliente: solo su propia cuenta (pedir la de otro devuelve 403).
import { forbidden, requireAuth } from './_auth.js';
import { getAccount, methodNotAllowed } from './_lib.js';
import { getCollection } from './_store.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  const session = await requireAuth(req, res);
  if (!session) return;

  if (session.role === 'client') {
    // Un cliente solo ve su propia cuenta: pedir la de otro es 403.
    const requested = String(req.query?.clientId || '');
    if (requested && requested !== session.userId) {
      return forbidden(res);
    }
    const account = await getAccount(session.userId);
    if (!account) return res.status(404).json({ error: 'Cliente no encontrado.' });
    return res.status(200).json({ account });
  }

  // Administrador
  const clientId = String(req.query?.clientId || '');
  if (clientId) {
    const account = await getAccount(clientId);
    if (!account) return res.status(404).json({ error: 'Cliente no encontrado.' });
    return res.status(200).json({ account });
  }

  const clients = await getCollection('clients');
  const accounts = [];
  for (const client of Object.values(clients)) {
    accounts.push(await getAccount(client.id));
  }
  accounts.sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name, 'es'));
  return res.status(200).json({ accounts });
}
