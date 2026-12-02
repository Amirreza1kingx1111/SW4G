import { db } from 'hatchable';

export const access = 'public';
export const methods = ['GET'];

export default async function (req, res) {
  try {
    const result = await db.query(
      "SELECT id, slug, title_fa, title_en, description_fa, description_en, category, price_stars, image_url, sort_order FROM products WHERE is_active = TRUE ORDER BY sort_order ASC, created_at DESC LIMIT 100"
    );
    return res.json({ products: result.rows, currency: 'XTR' });
  } catch {
    return res.status(500).json({ error: 'catalog_unavailable' });
  }
}