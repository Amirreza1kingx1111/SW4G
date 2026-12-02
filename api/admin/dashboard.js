import { db } from 'hatchable';

export const access = 'admin';
export const methods = ['GET'];

export default async function (req, res) {
  const [products, pendingOrders, paidOrders, openTickets, dailyClaims] = await Promise.all([
    db.query('SELECT count(*)::int AS total FROM products'),
    db.query("SELECT count(*)::int AS total FROM orders WHERE status = 'pending'"),
    db.query("SELECT count(*)::int AS total FROM orders WHERE status = 'paid'"),
    db.query("SELECT count(*)::int AS total FROM support_tickets WHERE status IN ('open','in_progress')"),
    db.query("SELECT count(*)::int AS total FROM daily_claims WHERE claim_date = CURRENT_DATE")
  ]);
  return res.json({
    products: products.rows[0].total,
    pending_orders: pendingOrders.rows[0].total,
    paid_orders: paidOrders.rows[0].total,
    open_tickets: openTickets.rows[0].total,
    daily_checkins: dailyClaims.rows[0].total
  });
}