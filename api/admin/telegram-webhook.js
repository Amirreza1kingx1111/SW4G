import { config } from 'hatchable';
import { telegramCall } from 'lib/telegram.js';

export const access = 'admin';
export const methods = ['POST'];

export default async function (req, res) {
  let token;
  let secret;
  try {
    token = await config.get('TELEGRAM_BOT_TOKEN');
    secret = await config.get('TELEGRAM_WEBHOOK_SECRET');
  } catch {
    return res.status(503).json({ error: 'telegram_setup_required' });
  }
  if (!token || !secret) return res.status(503).json({ error: 'telegram_setup_required' });

  try {
    const result = await telegramCall(token, 'setWebhook', {
      url: 'https://sw4g-store.hatchable.site/api/telegram/webhook',
      secret_token: secret,
      allowed_updates: ['message','pre_checkout_query'],
      drop_pending_updates: false
    });
    await telegramCall(token, 'setChatMenuButton', {
      menu_button: {
        type: 'web_app',
        text: 'SW4G Store',
        web_app: { url: 'https://sw4g-store.hatchable.site' }
      }
    });
    await telegramCall(token, 'setMyCommands', {
      commands: [
        { command: 'start', description: 'شروع و منوی اصلی' },
        { command: 'store', description: 'ورود به فروشگاه' },
        { command: 'help', description: 'راهنمای استفاده' },
        { command: 'support', description: 'پشتیبانی سفارش‌ها' },
        { command: 'terms', description: 'شرایط خرید' },
        { command: 'paysupport', description: 'پشتیبانی پرداخت' }
      ]
    });
    return res.json({ configured: result === true, webhook_url: 'https://sw4g-store.hatchable.site/api/telegram/webhook' });
  } catch {
    return res.status(502).json({ error: 'telegram_webhook_setup_failed' });
  }
}