// api/auth/setup-admin.js
// POST { password, confirm }
// Crea la clave del administrador la primera vez que entra con @ARGUMEDO.
// Solo funciona si todavía no hay clave; después ya no se puede usar
// (para cambiar la clave se usa /api/auth/change-password desde el panel).
import { hashSecret } from '../_auth.js';
import { ADMIN_USERNAME, methodNotAllowed } from '../_lib.js';
import { storeGet, storeSet } from '../_store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);

  const { password, confirm } = req.body || {};
  const pw = String(password || '');
  const cf = String(confirm || '');

  const existing = await storeGet('admin');
  if (existing && existing.passwordHash) {
    return res.status(409).json({
      error: 'La clave del administrador ya fue creada. Inicia sesión con ella.',
    });
  }
  if (pw.length < 6) {
    return res.status(400).json({ error: 'La clave debe tener al menos 6 caracteres.' });
  }
  if (pw !== cf) {
    return res.status(400).json({ error: 'Las dos claves no coinciden.' });
  }

  const { salt, hash } = hashSecret(pw);
  await storeSet('admin', {
    username: ADMIN_USERNAME,
    passwordHash: hash,
    salt,
    createdAt: Date.now(),
  });
  return res.status(200).json({ ok: true, message: 'Clave creada. Ya puedes entrar.' });
}
