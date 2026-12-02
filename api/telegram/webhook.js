import { config, db } from 'hatchable';
import { telegramCall } from 'lib/telegram.js';

export const access = 'public';
export const methods = ['POST'];

function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default async function (req, res) {
  let secret;
  let token;
  try {
    secret = await config.get('TELEGRAM_WEBHOOK_SECRET');
    token = await config.get('TELEGRAM_BOT_TOKEN');
  } catch {
    return res.status(503).json({ error: 'telegram_setup_required' });
  }

  const supplied = req.headers['x-telegram-bot-api-secret-token'] || '';
  if (!secret || !token || !sameSecret(supplied, secret)) {
    return res.status(401).json({ error: 'webhook_unauthorized' });
  }

  const update = req.body || {};
  if (!Number.isSafeInteger(Number(update.update_id))) {
    return res.status(400).json({ error: 'invalid_update' });
  }

  const updateId = Number(update.update_id);
  const updateType = update.pre_checkout_query ? 'pre_checkout_query' :
    (update.message && update.message.successful_payment ? 'successful_payment' : 'other');

  const seen = await db.query(
    'INSERT INTO telegram_updates (update_id, update_type) VALUES ($1, $2) ON CONFLICT (update_id) DO NOTHING RETURNING update_id',
    [updateId, updateType]
  );
  if (!seen.rows.length) return res.json({ ok: true, duplicate: true });

  try {
    const incomingMessage = update.message;
    if (incomingMessage && typeof incomingMessage.text === 'string' && incomingMessage.chat && incomingMessage.chat.id) {
      const command = incomingMessage.text.trim().split(/\s+/)[0].split('@')[0];
      if (command === '/start') {
        await telegramCall(token, 'sendMessage', {
          chat_id: incomingMessage.chat.id,
          text: '🟠 به SW4G خوش آمدی.\n\nیک فضای دیجیتال برای کشف محصولات، پیگیری سفارش‌ها و دریافت پشتیبانی.\n\nاز دکمه‌های زیر استفاده کن؛ قیمت و شرایط هر محصول پیش از خرید نمایش داده می‌شود.',
          reply_markup: {
            inline_keyboard: [
              [{ text: '🛍 ورود به فروشگاه SW4G', web_app: { url: 'https://sw4g-store.hatchable.site' } }],
              [{ text: '📡 کانال رسمی', url: 'https://t.me/Lil_SW4G' }, { text: '📋 شرایط خرید', url: 'https://sw4g-store.hatchable.site/terms.html' }]
            ]
          }
        });
      } else if (command === '/store') {
        await telegramCall(token, 'sendMessage', {
          chat_id: incomingMessage.chat.id,
          text: 'فروشگاه SW4G آماده است. برای دیدن محصولات فعال، قیمت و شرایط تحویل وارد مینی‌اپ شو.',
          reply_markup: { inline_keyboard: [[{ text: 'باز کردن فروشگاه', web_app: { url: 'https://sw4g-store.hatchable.site' } }]] }
        });
      } else if (command === '/help') {
        await telegramCall(token, 'sendMessage', {
          chat_id: incomingMessage.chat.id,
          text: 'راهنمای SW4G\n\n/start  شروع و نمایش منوی اصلی\n/store  ورود به فروشگاه\n/terms  شرایط خرید\n/paysupport  پشتیبانی پرداخت\n\nبرای پیگیری سفارش یا ثبت درخواست، از بخش سفارش‌ها و پشتیبانی داخل مینی‌اپ استفاده کن.'
        });
      } else if (command === '/support') {
        await telegramCall(token, 'sendMessage', {
          chat_id: incomingMessage.chat.id,
          text: 'برای پیگیری سفارش یا ثبت درخواست پشتیبانی، از پنل پشتیبانی SW4G استفاده کن.',
          reply_markup: { inline_keyboard: [[{ text: 'باز کردن پشتیبانی', web_app: { url: 'https://sw4g-store.hatchable.site/#support' } }]] }
        });
      } else if (command === '/terms') {
        await telegramCall(token, 'sendMessage', {
          chat_id: incomingMessage.chat.id,
          text: 'شرایط خرید، پرداخت با Telegram Stars، تحویل و پشتیبانی در این صفحه آمده است: https://sw4g-store.hatchable.site/terms.html'
        });
      } else if (command === '/paysupport') {
        await telegramCall(token, 'sendMessage', {
          chat_id: incomingMessage.chat.id,
          text: 'برای پیگیری پرداخت، شماره سفارش و شرح مشکل را از بخش تیکت پشتیبانی مینی‌اپ SW4G ارسال کن.',
          reply_markup: {
            inline_keyboard: [[{ text: 'بازکردن پشتیبانی SW4G', web_app: { url: 'https://sw4g-store.hatchable.site/#products' } }]]
          }
        });
      }
    }

    if (update.pre_checkout_query) {
      const query = update.pre_checkout_query;
      const orderResult = await db.query(
        "SELECT order_ref FROM orders WHERE invoice_payload = $1 AND status = 'pending' AND amount_stars = $2 AND currency = $3 AND telegram_user_id = $4 LIMIT 1",
        [query.invoice_payload, Number(query.total_amount), query.currency, String(query.from && query.from.id || '')]
      );
      const valid = query.currency === 'XTR' && orderResult.rows.length === 1;
      await telegramCall(token, 'answerPreCheckoutQuery', {
        pre_checkout_query_id: query.id,
        ok: valid,
        ...(valid ? {} : { error_message: 'این سفارش معتبر یا آماده پرداخت نیست. لطفاً دوباره تلاش کنید.' })
      });
    }

    const payment = update.message && update.message.successful_payment;
    if (payment) {
      if (payment.currency !== 'XTR') throw new Error('unexpected_payment_currency');
      const paid = await db.query(
        "UPDATE orders SET status = 'paid', telegram_payment_charge_id = $1, paid_at = COALESCE(paid_at, now()) WHERE invoice_payload = $2 AND status = 'pending' AND amount_stars = $3 AND currency = 'XTR' AND telegram_user_id = $4 RETURNING order_ref, telegram_user_id, product_id",
        [payment.telegram_payment_charge_id, payment.invoice_payload, Number(payment.total_amount), String(update.message && update.message.from && update.message.from.id || '')]
      );
      let order = paid.rows[0] || null;
      if (!order) {
        const retryDelivery = await db.query(
          "SELECT order_ref, telegram_user_id, product_id FROM orders WHERE invoice_payload = $1 AND status = 'paid' AND delivery_status = 'pending' AND amount_stars = $2 AND telegram_user_id = $3 LIMIT 1",
          [payment.invoice_payload, Number(payment.total_amount), String(update.message && update.message.from && update.message.from.id || '')]
        );
        order = retryDelivery.rows[0] || null;
      }
      if (order) {
        const product = await db.query(
          'SELECT title_fa, delivery_mode, delivery_text FROM products WHERE id = $1 LIMIT 1',
          [order.product_id]
        );
        const item = product.rows[0];
        const text = item && item.delivery_mode === 'instant' && item.delivery_text
          ? 'پرداخت شما با موفقیت تأیید شد.\n\n' + item.delivery_text
          : 'پرداخت شما با موفقیت تأیید شد.\nشماره سفارش: ' + order.order_ref + '\nتیم پشتیبانی برای تکمیل سفارش پیگیری می‌کند.';
        await telegramCall(token, 'sendMessage', {
          chat_id: Number(order.telegram_user_id),
          text
        });
        await db.query(
          "UPDATE orders SET delivery_status = $1 WHERE order_ref = $2 AND delivery_status = 'pending'",
          [item && item.delivery_mode === 'instant' && item.delivery_text ? 'delivered' : 'manual_review', order.order_ref]
        );
      }
    }

    return res.json({ ok: true });
  } catch (error) {
    await db.query('DELETE FROM telegram_updates WHERE update_id = $1', [updateId]);
    return res.status(500).json({ error: 'webhook_processing_failed' });
  }
}