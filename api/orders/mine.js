import { db } from 'hatchable';
import { requireChannel } from 'lib/telegram.js';

export const access = 'public';
export const methods = ['POST'];

export default async function (req, res) {
  const initData = req.body && req.body.initData;
  if (!initData) return res.status(400).json({ error: 'telegram_init_data_required' });
  try {
    const auth = await requireChannel(initData);
    if (!auth.isMember) return res.status(403).json({ error: 'channel_membership_required' });
    const result = await db.query(
      'SELECT o.order_ref, o.amount_stars, o.currency, o.status, o.delivery_status, o.created_at, o.paid_at, p.title_fa, p.title_en FROM orders o JOIN products p ON p.id = o.product_id WHERE o.telegram_user_id = $1 ORDER BY o.created_at DESC LIMIT 50',
      [auth.user.id]
    );
    return res.json({ orders: result.rows });
  } catch (error) {
    if (error.message === 'telegram_bot_token_missing') return res.status(503).json({ error: 'telegram_setup_required' });
    if (error.message && error.message.startsWith('telegram_')) return res.status(401).json({ error: 'telegram_identity_invalid' });
    return res.status(502).json({ error: 'orders_unavailable' });
  }
}