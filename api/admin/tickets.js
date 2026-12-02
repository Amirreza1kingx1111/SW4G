import { db } from 'hatchable';

export const access = 'admin';
export const methods = ['GET'];

export default async function (req, res) {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const allowed = ['open','in_progress','resolved','closed'];
  const result = status && allowed.includes(status)
    ? await db.query('SELECT id, ticket_code, telegram_user_id, telegram_username, subject, message, status, created_at, updated_at FROM support_tickets WHERE status = $1 ORDER BY created_at DESC LIMIT 100', [status])
    : await db.query('SELECT id, ticket_code, telegram_user_id, telegram_username, subject, message, status, created_at, updated_at FROM support_tickets ORDER BY created_at DESC LIMIT 100');
  return res.json({ tickets: result.rows });
}