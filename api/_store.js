// api/_store.js
// ---------------------------------------------------------------------------
// Capa de datos de Tienda Don Pello.
//
// Cómo funciona:
//  - Si en Vercel están configuradas las variables KV_REST_API_URL y
//    KV_REST_API_TOKEN (se crean solas al conectar una base de datos KV en
//    Vercel → Storage → Create Database → KV), los datos se guardan en
//    Vercel KV y PERSISTEN entre visitas y despliegues.
//  - Si esas variables NO están, los datos se guardan solo en la memoria del
//    servidor (un Map). ADVERTENCIA: en Vercel la memoria no persiste: cada
//    vez que el servidor se reinicia los datos se pierden. Por eso en
//    producción es obligatorio conectar la base de datos KV (ver
//    README_DEPLOY.md, paso 3).
//
// Para mantenerlo simple, toda la tienda se guarda en unas pocas claves:
//   admin           → { username, passwordHash, salt, createdAt }
//   clients         → { [id]: cliente }
//   clientsByPhone  → { [celular]: id }
//   products        → { [id]: producto }
//   orders          → { [id]: pedido }
//   payments        → { [id]: pago }
//   settings        → { pointsPer1000, comboProductId, comboPrice, ... }
//   sessions        → { [token]: { userId, role, expiresAt } }
// ---------------------------------------------------------------------------

import { randomUUID } from 'node:crypto';

let kv = null; // cliente de Vercel KV, o null si no hay variables
let kvChecked = false; // para intentarlo una sola vez

async function getKv() {
  if (kvChecked) return kv;
  kvChecked = true;
  if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
    try {
      const mod = await import('@vercel/kv');
      kv = mod.kv;
    } catch {
      kv = null; // si algo falla, se usa la memoria (sin romper la app)
    }
  }
  return kv;
}

// Memoria de respaldo (solo cuando no hay KV).
const memory = new Map();

// Lee un valor por clave. Devuelve null si no existe.
export async function storeGet(key) {
  const client = await getKv();
  if (client) {
    const value = await client.get(key);
    return value === undefined ? null : value;
  }
  return memory.has(key) ? memory.get(key) : null;
}

// Guarda un valor por clave (objeto, arreglo, texto, número...).
export async function storeSet(key, value) {
  const client = await getKv();
  if (client) {
    await client.set(key, value);
    return;
  }
  memory.set(key, value);
}

// Borra una clave.
export async function storeDel(key) {
  const client = await getKv();
  if (client) {
    await client.del(key);
    return;
  }
  memory.delete(key);
}

// Devuelve una "colección" (objeto {} con registros por id).
// Si no existe, devuelve {}.
export async function getCollection(key) {
  const value = await storeGet(key);
  return value && typeof value === 'object' ? value : {};
}

export async function saveCollection(key, obj) {
  await storeSet(key, obj);
}

// ¿Los datos están persistiendo de verdad (KV) o solo en memoria?
export async function isPersistent() {
  return (await getKv()) !== null;
}

export function newId() {
  return randomUUID();
}
