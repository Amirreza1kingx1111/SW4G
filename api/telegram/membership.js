import { requireChannel } from 'lib/telegram.js';

export const access = 'public';
export const methods = ['POST'];

export default async function (req, res) {
  const initData = req.body && req.body.initData;
  if (!initData) return res.status(400).json({ error: 'telegram_init_data_required' });

  try {
    const result = await requireChannel(initData);
    return res.json({ verified: true, is_member: result.isMember, channel: '@Lil_SW4G' });
  } catch (error) {
    if (error.message === 'telegram_bot_token_missing') {
      return res.status(503).json({ error: 'telegram_setup_required' });
    }
    if (error.message && error.message.startsWith('telegram_')) {
      return res.status(401).json({ error: 'telegram_identity_invalid' });
    }
    return res.status(502).json({ error: 'membership_check_unavailable' });
  }
}