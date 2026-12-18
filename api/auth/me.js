// api/auth/me.js
// GET — devuelve quién está conectado (según su token) y, si es cliente,
// su saldo, sus puntos y su próxima quincena.
import { requireAuth } from '../_auth.js';
import { getAccount, getSettings, methodNotAllowed, nextQuincena, ADMIN_USERNAME } from '../_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return methodNotAllowed(res, ['GET']);
  const session = await requireAuth(req, res);
  if (!session) return;

  if (session.role === 'admin') {
    return res.status(200).json({
      role: 'admin',
      user: { username: ADMIN_USERNAME },
    });
  }

  const account = await getAccount(session.userId);
  if (!account) return res.status(404).json({ error: 'Cliente no encontrado.' });
  const settings = await getSettings();
  return res.status(200).json({
    role: 'client',
    user: {
      id: account.id,
      name: account.name,
      phone: account.phone,
      balance: account.balance,
      points: account.points,
      alDia: account.alDia,
      nextPayment: nextQuincena(settings),
    },
  });
}
