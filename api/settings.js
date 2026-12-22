// api/settings.js
// Ajustes de la tienda.
//  GET — ajustes actuales (cualquier usuario con sesión).
//  PUT — cambiar ajustes (solo admin): puntos por cada $1.000, combo del
//        día (producto + precio promocional) y días de la quincena.
import { requireAdmin, requireAuth } from './_auth.js';
import { getSettings, methodNotAllowed, saveSettings } from './_lib.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const session = await requireAuth(req, res);
    if (!session) return;
    return res.status(200).json({ settings: await getSettings() });
  }

  if (req.method === 'PUT') {
    const session = await requireAdmin(req, res);
    if (!session) return;
    const patch = {};
    const body = req.body || {};

    if (body.pointsPer1000 !== undefined) {
      const v = Number(body.pointsPer1000);
      if (!Number.isInteger(v) || v <= 0) {
        return res.status(400).json({ error: 'Los puntos por cada $1.000 deben ser un número mayor que 0.' });
      }
      patch.pointsPer1000 = v;
    }
    if (body.comboProductId !== undefined) {
      patch.comboProductId = body.comboProductId ? String(body.comboProductId) : null;
    }
    if (body.comboPrice !== undefined) {
      const v = Number(body.comboPrice);
      if (!Number.isInteger(v) || v < 0) {
        return res.status(400).json({ error: 'El precio del combo debe ser un número entero.' });
      }
      patch.comboPrice = v;
    }
    if (body.quincenaDay1 !== undefined) {
      const v = Number(body.quincenaDay1);
      if (!Number.isInteger(v) || v < 1 || v > 28) {
        return res.status(400).json({ error: 'El primer día de quincena debe estar entre 1 y 28.' });
      }
      patch.quincenaDay1 = v;
    }
    if (body.quincenaDay2 !== undefined) {
      const v = Number(body.quincenaDay2);
      if (!Number.isInteger(v) || v < 1 || v > 31) {
        return res.status(400).json({ error: 'El segundo día de quincena debe estar entre 1 y 31.' });
      }
      patch.quincenaDay2 = v;
    }

    if (body.nequiNumber !== undefined) {
      patch.nequiNumber = String(body.nequiNumber || '').replace(/\D/g, '').slice(0, 15);
    }
    if (body.nequiQr !== undefined) {
      const qr = body.nequiQr ? String(body.nequiQr) : null;
      if (qr && (!qr.startsWith('data:image/') || qr.length > 700000)) {
        return res.status(400).json({ error: 'El código QR debe ser una imagen de máximo ~500 KB.' });
      }
      patch.nequiQr = qr;
    }
    if (body.brebKey !== undefined) {
      patch.brebKey = String(body.brebKey || '').trim().slice(0, 80);
    }
    if (body.promoText !== undefined) {
      patch.promoText = String(body.promoText || '').trim().slice(0, 200);
    }

    const settings = await saveSettings(patch);
    return res.status(200).json({ settings });
  }

  return methodNotAllowed(res, ['GET', 'PUT']);
}
