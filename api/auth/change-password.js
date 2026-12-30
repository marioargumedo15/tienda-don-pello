// api/auth/change-password.js
// POST { current, next, confirm } (con sesión)
//  - Administrador: cambia su clave (mínimo 6 caracteres).
//  - Cliente: cambia su PIN (4 a 6 dígitos).
import { getSession, hashSecret, requireAuth, verifySecret } from '../_auth.js';
import { methodNotAllowed } from '../_lib.js';
import { getCollection, saveCollection, storeGet, storeSet } from '../_store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const session = await requireAuth(req, res);
  if (!session) return;

  const { current, next, confirm, action } = req.body || {};
  if (action === 'generate-recovery' && session.role === 'admin') {
    const admin = await storeGet('admin');
    if (!admin) return res.status(404).json({ error: 'Administrador no encontrado.' });
    const code = 'PELLO-' + Math.random().toString(36).slice(2, 6).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
    const { salt, hash } = hashSecret(code);
    await storeSet('admin', { ...admin, recoveryHash: hash, recoverySalt: salt });
    return res.status(200).json({ ok: true, recoveryCode: code });
  }
  const cur = String(current || '');
  const nxt = String(next || '');
  const cf = String(confirm || '');

  if (nxt !== cf) {
    return res.status(400).json({ error: 'La clave nueva y su confirmación no coinciden.' });
  }

  if (session.role === 'admin') {
    if (nxt.length < 6) {
      return res.status(400).json({ error: 'La clave nueva debe tener al menos 6 caracteres.' });
    }
    const admin = await storeGet('admin');
    if (!admin || !verifySecret(cur, admin.salt, admin.passwordHash)) {
      return res.status(401).json({ error: 'La clave actual no es correcta.' });
    }
    const { salt, hash } = hashSecret(nxt);
    await storeSet('admin', { ...admin, passwordHash: hash, salt });
    return res.status(200).json({ ok: true, message: 'Clave actualizada.' });
  }

  // Cliente: cambio de PIN
  if (!/^\d{4,6}$/.test(nxt)) {
    return res.status(400).json({ error: 'El PIN nuevo debe tener entre 4 y 6 números.' });
  }
  const clients = await getCollection('clients');
  const client = clients[session.userId];
  if (!client) return res.status(404).json({ error: 'Cliente no encontrado.' });
  if (!verifySecret(cur, client.pinSalt, client.pinHash)) {
    return res.status(401).json({ error: 'El PIN actual no es correcto.' });
  }
  const { salt, hash } = hashSecret(nxt);
  clients[session.userId] = { ...client, pinHash: hash, pinSalt: salt };
  await saveCollection('clients', clients);
  return res.status(200).json({ ok: true, message: 'PIN actualizado.' });
}
