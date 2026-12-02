import { db } from 'hatchable';
import { requireChannel } from 'lib/telegram.js';

export const access = 'public';
export const methods = ['POST'];

export default async function (req, res) {
  const body = req.body || {};
  if (!body.initData) return res.status(400).json({ error: 'telegram_init_data_required' });
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 100) : '';
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : '';
  if (subject.length < 4 || message.length < 10) {
    return res.status(400).json({ error: 'subject_or_message_invalid' });
  }

  try {
    const auth = await requireChannel(body.initData);
    if (!auth.isMember) return res.status(403).json({ error: 'channel_membership_required', channel: '@Lil_SW4G' });

    const recent = await db.query(
      "SELECT count(*)::int AS total FROM support_tickets WHERE telegram_user_id = $1 AND created_at > now() - interval '1 hour'",
      [auth.user.id]
    );
    if (Number(recent.rows[0].total) >= 3) {
      return res.status(429).json({ error: 'ticket_rate_limit' });
    }

    const result = await db.query(
      'INSERT INTO support_tickets (telegram_user_id, telegram_username, subject, message) VALUES ($1, $2, $3, $4) RETURNING id, ticket_code, status, created_at',
      [auth.user.id, auth.user.username, subject, message]
    );
    return res.status(201).json({ ticket: result.rows[0] });
  } catch (error) {
    if (error.message === 'telegram_bot_token_missing') return res.status(503).json({ error: 'telegram_setup_required' });
    if (error.message && error.message.startsWith('telegram_')) return res.status(401).json({ error: 'telegram_identity_invalid' });
    return res.status(502).json({ error: 'ticket_creation_unavailable' });
  }
}