// api/auth/register.js
// POST { name, phone, pin }
// Registro de un cliente nuevo: nombre + celular + PIN de 4 a 6 dígitos.
// El PIN se guarda hasheado. El celular debe ser único.
import { hashSecret } from '../_auth.js';
import { methodNotAllowed, normalizePhone } from '../_lib.js';
import { getCollection, newId, saveCollection, storeGet, storeSet } from '../_store.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);

  const { name, phone, pin } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanPhone = normalizePhone(phone);
  const cleanPin = String(pin || '').trim();

  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Escribe tu nombre.' });
  }
  if (cleanPhone.length < 7) {
    return res.status(400).json({ error: 'Escribe un número de celular válido.' });
  }
  if (!/^\d{4,6}$/.test(cleanPin)) {
    return res.status(400).json({ error: 'El PIN debe tener entre 4 y 6 números.' });
  }

  const byPhone = (await storeGet('clientsByPhone')) || {};
  if (byPhone[cleanPhone]) {
    return res.status(409).json({
      error: 'Ese celular ya tiene una cuenta. Inicia sesión con tu PIN.',
    });
  }

  const { salt, hash } = hashSecret(cleanPin);
  const id = newId();
  const clients = await getCollection('clients');
  clients[id] = {
    id,
    name: cleanName,
    phone: cleanPhone,
    pinHash: hash,
    pinSalt: salt,
    createdAt: Date.now(),
  };
  await saveCollection('clients', clients);
  byPhone[cleanPhone] = id;
  await storeSet('clientsByPhone', byPhone);

  return res.status(201).json({
    ok: true,
    message: 'Cuenta creada. Ya puedes entrar con tu celular y tu PIN.',
  });
}
