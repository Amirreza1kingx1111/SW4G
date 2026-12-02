import { db } from 'hatchable';
import { requireChannel } from 'lib/telegram.js';

export const access = 'public';
export const methods = ['POST'];

export default async function (req, res) {
  const initData = req.body && req.body.initData;
  if (!initData) return res.status(400).json({ error: 'telegram_init_data_required' });

  try {
    const auth = await requireChannel(initData);
    if (!auth.isMember) return res.status(403).json({ error: 'channel_membership_required', channel: '@Lil_SW4G' });

    const result = await db.query(
      "INSERT INTO daily_claims (telegram_user_id, claim_date, reward_code) VALUES ($1, CURRENT_DATE, 'DAILY-CHECKIN') ON CONFLICT (telegram_user_id, claim_date) DO NOTHING RETURNING id, claim_date, reward_code",
      [auth.user.id]
    );
    if (!result.rows.length) {
      return res.status(409).json({ error: 'already_claimed_today' });
    }
    return res.status(201).json({
      claim: result.rows[0],
      reward: { type: 'checkin', amount: 1, description: 'یک امتیاز حضور رایگان و غیرقابل‌خرید' }
    });
  } catch (error) {
    if (error.message === 'telegram_bot_token_missing') return res.status(503).json({ error: 'telegram_setup_required' });
    if (error.message && error.message.startsWith('telegram_')) return res.status(401).json({ error: 'telegram_identity_invalid' });
    return res.status(502).json({ error: 'daily_claim_unavailable' });
  }
}