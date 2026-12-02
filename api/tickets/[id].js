import { db } from 'hatchable';
import { requireChannel } from 'lib/telegram.js';

export const access = 'public';
export const methods = ['POST'];

export default async function (req, res) {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'invalid_ticket_id' });
  const body = req.body || {};
  const initData = body.initData;
  if (!initData) return res.status(400).json({ error: 'telegram_init_data_required' });

  try {
    const auth = await requireChannel(initData);
    if (!auth.isMember) return res.status(403).json({ error: 'channel_membership_required' });
    const ticketResult = await db.query(
      'SELECT id, ticket_code, subject, message, status, created_at, updated_at FROM support_tickets WHERE id = $1 AND telegram_user_id = $2 LIMIT 1',
      [id, auth.user.id]
    );
    if (!ticketResult.rows.length) return res.status(404).json({ error: 'ticket_not_found' });

    if (body.action === 'read') {
      const messages = await db.query(
        'SELECT sender_role, message, created_at FROM ticket_messages WHERE ticket_id = $1 ORDER BY created_at ASC LIMIT 100',
        [id]
      );
      return res.json({ ticket: ticketResult.rows[0], messages: messages.rows });
    }

    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : '';
    if (message.length < 2) return res.status(400).json({ error: 'message_too_short' });
    if (['resolved','closed'].includes(ticketResult.rows[0].status)) {
      return res.status(409).json({ error: 'ticket_is_closed' });
    }
    await db.query(
      "INSERT INTO ticket_messages (ticket_id, sender_role, message) VALUES ($1, 'customer', $2)",
      [id, message]
    );
    await db.query(
      "UPDATE support_tickets SET status = 'open', updated_at = now() WHERE id = $1",
      [id]
    );
    return res.status(201).json({ sent: true });
  } catch (error) {
    if (error.message === 'telegram_bot_token_missing') return res.status(503).json({ error: 'telegram_setup_required' });
    if (error.message && error.message.startsWith('telegram_')) return res.status(401).json({ error: 'telegram_identity_invalid' });
    return res.status(502).json({ error: 'ticket_message_unavailable' });
  }
}