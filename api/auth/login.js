// api/auth/login.js
// POST { identifier, password }
//  - identifier "@ARGUMEDO" (sin importar mayúsculas) → administrador.
//    Si aún no tiene clave creada, responde { needsSetup: true }.
//  - cualquier otro identifier → se toma como celular de cliente + PIN.
// Responde { token, role, user } o { needsSetup: true }.
import { createSession, getSession, hashSecret, verifySecret } from '../_auth.js';
import { ADMIN_USERNAME, methodNotAllowed, normalizePhone } from '../_lib.js';
import { getCollection, saveCollection, storeGet, storeSet } from '../_store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);

  const { identifier, password, action } = req.body || {};

  // --- Módulo «¿Olvidó su clave?» -----------------------------------------
  if (action === 'recover-admin') {
    const admin = await storeGet('admin');
    const code = String(req.body.recoveryCode || '').trim().toUpperCase();
    const next = String(req.body.newPassword || '');
    if (!admin || !admin.recoveryHash) {
      return res.status(400).json({ error: 'Todavía no hay código de recuperación creado. Pídele a Friday que restablezca la clave.' });
    }
    if (!verifySecret(code, admin.recoverySalt, admin.recoveryHash)) {
      return res.status(401).json({ error: 'Código de recuperación incorrecto.' });
    }
    if (next.length < 6) return res.status(400).json({ error: 'La clave nueva debe tener al menos 6 caracteres.' });
    const { salt, hash } = hashSecret(next);
    await storeSet('admin', { ...admin, passwordHash: hash, salt });
    return res.status(200).json({ ok: true, message: 'Clave restablecida. Ya puedes iniciar sesión.' });
  }
  if (action === 'validate-reset-code') {
    const phone = normalizePhone(String(req.body.phone || ''));
    const code = String(req.body.code || '').trim();
    const newPin = String(req.body.newPin || '');
    if (!/^\d{4,6}$/.test(newPin)) {
      return res.status(400).json({ error: 'El PIN nuevo debe tener entre 4 y 6 números.' });
    }
    const byPhone = (await storeGet('clientsByPhone')) || {};
    const clientId = byPhone[phone];
    const codes = await getCollection('resetCodes');
    const entry = clientId ? codes[clientId] : null;
    if (!entry || Date.now() > entry.exp || !verifySecret(code, entry.salt, entry.hash)) {
      return res.status(401).json({ error: 'Código de autorización incorrecto o vencido. Pídele uno nuevo a Don Pello.' });
    }
    const clients = await getCollection('clients');
    const client = clients[clientId];
    if (!client) return res.status(404).json({ error: 'Cliente no encontrado.' });
    const { salt, hash } = hashSecret(newPin);
    clients[clientId] = { ...client, pinHash: hash, pinSalt: salt };
    await saveCollection('clients', clients);
    delete codes[clientId];
    await saveCollection('resetCodes', codes);
    const requests = await getCollection('resetRequests');
    delete requests[clientId];
    await saveCollection('resetRequests', requests);
    return res.status(200).json({ ok: true, message: 'PIN nuevo creado. Ya puedes iniciar sesión.' });
  }
  if (action === 'request-client-reset') {
    const phone = normalizePhone(String(req.body.phone || ''));
    const byPhone = (await storeGet('clientsByPhone')) || {};
    const clientId = byPhone[phone];
    if (clientId) {
      const requests = await getCollection('resetRequests');
      requests[clientId] = { at: new Date().toISOString() };
      await saveCollection('resetRequests', requests);
    }
    return res.status(200).json({ ok: true, message: 'Solicitud enviada. Don Pello te asignará un PIN nuevo.' });
  }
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
