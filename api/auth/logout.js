// api/auth/logout.js
// POST — cierra la sesión actual (borra el token del servidor).
import { deleteSession, getSession } from '../_auth.js';
import { methodNotAllowed } from '../_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  const session = await getSession(req);
  if (session) await deleteSession(session.token);
  return res.status(200).json({ ok: true });
}
