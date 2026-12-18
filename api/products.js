// api/products.js
// Productos del inventario.
//  GET    — lista de productos (cualquier usuario con sesión). Incluye el
//            precio efectivo (combo del día si aplica) y si está agotado.
//  POST   — crear producto (solo admin).
//  PUT    — editar producto (solo admin).
//  DELETE — borrar producto (solo admin). ?id=... o { id } en el cuerpo.
//
// Foto: el navegador envía la foto como data URL (base64). Se rechazan
// imágenes de más de ~500 KB para no llenar la base de datos.
// Si el producto no tiene foto, la app muestra una ilustración según
// su categoría (dulces, papas, bebidas, galletas, otros).
import { requireAdmin, requireAuth } from './_auth.js';
import { effectivePrice, getSettings, methodNotAllowed } from './_lib.js';
import { getCollection, newId, saveCollection } from './_store.js';

export const CATEGORIES = ['dulces', 'papas', 'bebidas', 'galletas', 'otros'];

// ~500 KB de archivo ≈ 680.000 caracteres en base64 (data URL).
const MAX_PHOTO_CHARS = 700000;

function validateProduct(body) {
  const name = String(body?.name || '').trim();
  const category = String(body?.category || 'otros').toLowerCase();
  const price = Number(body?.price);
  const costPrice = Number(body?.costPrice ?? 0);
  const stock = Number(body?.stock);
  const lowStock = Number(body?.lowStock ?? 5);
  const photo = body?.photo ? String(body.photo) : null;

  if (name.length < 2) return { error: 'El producto necesita un nombre.' };
  if (!CATEGORIES.includes(category)) return { error: 'Categoría no válida.' };
  if (!Number.isInteger(price) || price <= 0) {
    return { error: 'El precio debe ser un número entero mayor que 0 (en pesos).' };
  }
  if (!Number.isInteger(costPrice) || costPrice < 0) {
    return { error: 'El precio de compra debe ser un número entero mayor o igual a 0.' };
  }
  if (!Number.isInteger(stock) || stock < 0) {
    return { error: 'El inventario debe ser un número entero mayor o igual a 0.' };
  }
  if (!Number.isInteger(lowStock) || lowStock < 0) {
    return { error: 'El aviso de poco inventario debe ser un número entero.' };
  }
  if (photo) {
    if (!photo.startsWith('data:image/')) {
      return { error: 'La foto no tiene un formato válido.' };
    }
    if (photo.length > MAX_PHOTO_CHARS) {
      return { error: 'La foto es muy pesada (máximo ~500 KB). Elige una más pequeña.' };
    }
  }
  return { value: { name, category, price, costPrice, stock, lowStock, photo } };
}

function withEffectivePrice(product, settings) {
  return {
    ...product,
    effectivePrice: effectivePrice(product, settings),
    isCombo: settings.comboProductId === product.id && settings.comboPrice > 0,
    available: product.stock > 0,
  };
}

export default async function handler(req, res) {
  const settings = await getSettings();

  if (req.method === 'GET') {
    const session = await requireAuth(req, res);
    if (!session) return;
    const products = await getCollection('products');
    const list = Object.values(products)
      .map((p) => withEffectivePrice(p, settings))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    return res.status(200).json({ products: list, settings });
  }

  if (req.method === 'POST') {
    const session = await requireAdmin(req, res);
    if (!session) return;
    const check = validateProduct(req.body);
    if (check.error) return res.status(400).json({ error: check.error });
    const products = await getCollection('products');
    const id = newId();
    products[id] = { id, ...check.value, createdAt: Date.now() };
    await saveCollection('products', products);
    return res.status(201).json({ product: withEffectivePrice(products[id], settings) });
  }

  if (req.method === 'PUT') {
    const session = await requireAdmin(req, res);
    if (!session) return;
    const id = String(req.body?.id || '');
    const products = await getCollection('products');
    if (!products[id]) return res.status(404).json({ error: 'Producto no encontrado.' });
    const check = validateProduct(req.body);
    if (check.error) return res.status(400).json({ error: check.error });
    products[id] = { ...products[id], ...check.value };
    await saveCollection('products', products);
    return res.status(200).json({ product: withEffectivePrice(products[id], settings) });
  }

  if (req.method === 'DELETE') {
    const session = await requireAdmin(req, res);
    if (!session) return;
    const id = String(req.query?.id || req.body?.id || '');
    const products = await getCollection('products');
    if (!products[id]) return res.status(404).json({ error: 'Producto no encontrado.' });
    delete products[id];
    await saveCollection('products', products);
    return res.status(200).json({ ok: true });
  }

  return methodNotAllowed(res, ['GET', 'POST', 'PUT', 'DELETE']);
}
