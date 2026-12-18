// api/auth/login.js
// POST { identifier, password }
//  - identifier "@ARGUMEDO" (sin importar mayúsculas) → administrador.
//    Si aún no tiene clave creada, responde { needsSetup: true }.
//  - cualquier otro identifier → se toma como celular de cliente + PIN.
// Responde { token, role, user } o { needsSetup: true }.
import { createSession, getSession, verifySecret } from '../_auth.js';
import { ADMIN_USERNAME, methodNotAllowed, normalizePhone } from '../_lib.js';
import { storeGet } from '../_store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);

  const { identifier, password } = req.body || {};
  const id = String(identifier || '').trim();
  const secret = String(password || '');

  if (!id || !secret) {
    return res.status(400).json({ error: 'Escribe tu usuario o celular y tu clave o PIN.' });
  }

  // --- Administrador -------------------------------------------------------
  if (id.toLowerCase() === ADMIN_USERNAME.toLowerCase()) {
    const admin = await storeGet('admin');
    if (!admin || !admin.passwordHash) {
      // Primera vez: todavía no hay clave. La app mostrará "Crear mi clave".
      return res.status(200).json({ needsSetup: true, role: 'admin' });
    }
    if (!verifySecret(secret, admin.salt, admin.passwordHash)) {
      return res.status(401).json({ error: 'Usuario o clave incorrectos.' });
    }
    const token = await createSession('admin', 'admin');
    return res.status(200).json({
      token,
      role: 'admin',
      user: { username: ADMIN_USERNAME },
    });
  }

  // --- Cliente (celular + PIN) ---------------------------------------------
  const phone = normalizePhone(id);
  const byPhone = (await storeGet('clientsByPhone')) || {};
  const clientId = byPhone[phone];
  if (!clientId) {
    return res.status(401).json({ error: 'Usuario o clave incorrectos.' });
  }
  const clients = (await storeGet('clients')) || {};
  const client = clients[clientId];
  if (!client || !verifySecret(secret, client.pinSalt, client.pinHash)) {
    return res.status(401).json({ error: 'Usuario o clave incorrectos.' });
  }
  const token = await createSession(client.id, 'client');
  return res.status(200).json({
    token,
    role: 'client',
    user: { id: client.id, name: client.name, phone: client.phone },
  });
}
