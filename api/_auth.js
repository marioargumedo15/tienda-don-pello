// api/_auth.js
// ---------------------------------------------------------------------------
// Sesiones y contraseñas.
//
//  - La clave del administrador y el PIN de cada cliente se guardan
//    HASHEADOS con scrypt (nunca en texto plano).
//  - Al iniciar sesión se crea un token aleatorio que dura 7 días. El
//    navegador lo envía en cada llamada como: Authorization: Bearer <token>
//  - Ninguna ruta confía en un id que mande el cliente: el servidor deduce
//    quién llama a partir del token.
// ---------------------------------------------------------------------------

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { storeGet, storeSet } from './_store.js';

const SESSION_DAYS = 7;

// --- Contraseñas -----------------------------------------------------------

export function hashSecret(secret) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(secret, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifySecret(secret, salt, hash) {
  try {
    const attempt = scryptSync(secret, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    return attempt.length === expected.length && timingSafeEqual(attempt, expected);
  } catch {
    return false;
  }
}

// --- Sesiones --------------------------------------------------------------

// Lee el token del encabezado Authorization y devuelve la sesión
// { token, userId, role, expiresAt } o null si no es válida.
export async function getSession(req) {
  const header = req.headers?.authorization || req.headers?.Authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  const sessions = await storeGet('sessions');
  const session = sessions?.[token];
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    delete sessions[token];
    await storeSet('sessions', sessions);
    return null;
  }
  return { token, ...session };
}

export async function createSession(userId, role) {
  const token = randomBytes(32).toString('hex');
  const sessions = (await storeGet('sessions')) || {};
  sessions[token] = {
    userId,
    role, // 'admin' o 'client'
    expiresAt: Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000,
  };
  await storeSet('sessions', sessions);
  return token;
}

export async function deleteSession(token) {
  const sessions = (await storeGet('sessions')) || {};
  if (sessions[token]) {
    delete sessions[token];
    await storeSet('sessions', sessions);
  }
}

// --- Respuestas de error comunes -------------------------------------------

export function unauthorized(res) {
  return res.status(401).json({ error: 'Sesión no válida. Vuelve a iniciar sesión.' });
}

export function forbidden(res) {
  return res.status(403).json({ error: 'No tienes permiso para ver esto.' });
}

// Solo deja pasar al administrador. Devuelve la sesión o null (ya respondió).
export async function requireAdmin(req, res) {
  const session = await getSession(req);
  if (!session) {
    unauthorized(res);
    return null;
  }
  if (session.role !== 'admin') {
    forbidden(res);
    return null;
  }
  return session;
}

// Deja pasar a cualquier usuario con sesión. Devuelve la sesión o null.
export async function requireAuth(req, res) {
  const session = await getSession(req);
  if (!session) {
    unauthorized(res);
    return null;
  }
  return session;
}
