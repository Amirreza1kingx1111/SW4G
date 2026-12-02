import { db } from 'hatchable';

export const access = 'admin';
export const methods = ['GET', 'POST'];

export default async function (req, res) {
  if (req.method === 'GET') {
    const result = await db.query(
      'SELECT id, slug, title_fa, title_en, category, price_stars, delivery_mode, is_active, sort_order, created_at FROM products ORDER BY created_at DESC LIMIT 200'
    );
    return res.json({ products: result.rows });
  }

  const body = req.body || {};
  const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
  const titleFa = typeof body.title_fa === 'string' ? body.title_fa.trim() : '';
  const titleEn = typeof body.title_en === 'string' ? body.title_en.trim() : '';
  const category = body.category;
  const price = Number(body.price_stars);
  const deliveryMode = body.delivery_mode === 'instant' ? 'instant' : 'manual';
  const deliveryText = typeof body.delivery_text === 'string' ? body.delivery_text.trim() : null;

  if (!/^[a-z0-9-]{3,80}$/.test(slug) || titleFa.length < 2 || titleEn.length < 2 ||
      !['exclusive','telegram_gifts','telegram_stars','telegram_premium','telegram_services','software','gaming'].includes(category) ||
      !Number.isSafeInteger(price) || price < 1 || price > 100000 ||
      (deliveryMode === 'instant' && (!deliveryText || deliveryText.length > 4000))) {
    return res.status(400).json({ error: 'invalid_product_data' });
  }

  let imageUrl = null;
  if (typeof body.image_url === 'string' && body.image_url.trim()) {
    try {
      const parsed = new URL(body.image_url.trim());
      if (parsed.protocol !== 'https:') return res.status(400).json({ error: 'image_url_must_use_https' });
      imageUrl = parsed.href.slice(0, 1000);
    } catch {
      return res.status(400).json({ error: 'invalid_image_url' });
    }
  }

  try {
    const result = await db.query(
      'INSERT INTO products (slug, title_fa, title_en, description_fa, description_en, category, price_stars, image_url, delivery_mode, delivery_text, is_active, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id, slug, title_fa, title_en, price_stars, is_active',
      [slug, titleFa, titleEn, String(body.description_fa || '').slice(0, 2000), String(body.description_en || '').slice(0, 2000), category, price, imageUrl, deliveryMode, deliveryText, body.is_active === true, Number.isSafeInteger(Number(body.sort_order)) ? Number(body.sort_order) : 100]
    );
    return res.status(201).json({ product: result.rows[0] });
  } catch (error) {
    if (String(error.message || '').toLowerCase().includes('unique')) {
      return res.status(409).json({ error: 'product_slug_exists' });
    }
    return res.status(500).json({ error: 'product_create_failed' });
  }
}