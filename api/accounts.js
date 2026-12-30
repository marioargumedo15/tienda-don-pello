// api/accounts.js
// Cuentas.
//  GET — admin: resumen de todas las cuentas (saldo, total comprado,
//        total pagado, "Al día" si el saldo es $0).
//        admin con ?clientId=... : detalle completo de ese cliente
//        (pedidos, pagos, aviso de transferencia pendiente).
//        cliente: solo su propia cuenta (pedir la de otro devuelve 403).
import { forbidden, hashSecret, requireAuth } from './_auth.js';
import { getAccount, methodNotAllowed } from './_lib.js';
import { getCollection, saveCollection } from './_store.js';

export default async function handler(req, res) {
  const session = await requireAuth(req, res);
  if (!session) return;
  if (req.method === 'POST') {
    // Admin asigna PIN nuevo a un cliente que pidió restablecer su clave.
    if (session.role !== 'admin') return forbidden(res);
    const { clientId, newPin, action } = req.body || {};
    if (action === 'generate-reset-code') {
      const clients = await getCollection('clients');
      if (!clients[clientId]) return res.status(404).json({ error: 'Cliente no encontrado.' });
      const code = String(Math.floor(100000 + Math.random() * 900000));
      const { salt, hash } = hashSecret(code);
      const codes = await getCollection('resetCodes');
      codes[clientId] = { hash, salt, exp: Date.now() + 30 * 60 * 1000 };
      await saveCollection('resetCodes', codes);
      return res.status(200).json({ ok: true, code, message: 'Código válido por 30 minutos.' });
    }
    if (!/^\d{4,6}$/.test(String(newPin || ''))) {
      return res.status(400).json({ error: 'El PIN nuevo debe tener entre 4 y 6 números.' });
    }
    const clients = await getCollection('clients');
    const client = clients[clientId];
    if (!client) return res.status(404).json({ error: 'Cliente no encontrado.' });
    const { salt, hash } = hashSecret(String(newPin));
    clients[clientId] = { ...client, pinHash: hash, pinSalt: salt };
    await saveCollection('clients', clients);
    const requests = await getCollection('resetRequests');
    delete requests[clientId];
    await saveCollection('resetRequests', requests);
    return res.status(200).json({ ok: true, message: 'PIN nuevo asignado.' });
  }
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET', 'POST']);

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
  const requests = await getCollection('resetRequests');
  for (const a of accounts) a.resetRequested = Boolean(requests[a.id]);
  accounts.sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name, 'es'));
  return res.status(200).json({ accounts });
}
