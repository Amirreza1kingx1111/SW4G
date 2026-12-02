import { db } from 'hatchable';

export const access = 'admin';
export const methods = ['GET'];

export default async function (req, res) {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const allowed = ['pending','paid','cancelled','refunded'];
  const result = status && allowed.includes(status)
    ? await db.query('SELECT o.order_ref, o.telegram_user_id, o.telegram_username, o.amount_stars, o.status, o.delivery_status, o.created_at, o.paid_at, p.title_fa, p.title_en FROM orders o JOIN products p ON p.id = o.product_id WHERE o.status = $1 ORDER BY o.created_at DESC LIMIT 100', [status])
    : await db.query('SELECT o.order_ref, o.telegram_user_id, o.telegram_username, o.amount_stars, o.status, o.delivery_status, o.created_at, o.paid_at, p.title_fa, p.title_en FROM orders o JOIN products p ON p.id = o.product_id ORDER BY o.created_at DESC LIMIT 100');
  return res.json({ orders: result.rows });
}