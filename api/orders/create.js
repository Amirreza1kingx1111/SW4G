import { db } from 'hatchable';
import { requireChannel, telegramCall } from 'lib/telegram.js';

export const access = 'public';
export const methods = ['POST'];

export default async function (req, res) {
  const body = req.body || {};
  const productId = Number(body.productId);
  if (!body.initData || !Number.isSafeInteger(productId) || productId < 1) {
    return res.status(400).json({ error: 'invalid_order_request' });
  }

  let orderRef;
  try {
    const auth = await requireChannel(body.initData);
    if (!auth.isMember) return res.status(403).json({ error: 'channel_membership_required', channel: '@Lil_SW4G' });

    const productResult = await db.query(
      'SELECT id, title_fa, title_en, description_fa, description_en, price_stars FROM products WHERE id = $1 AND is_active = TRUE LIMIT 1',
      [productId]
    );
    if (!productResult.rows.length) return res.status(404).json({ error: 'product_not_found' });
    const product = productResult.rows[0];

    orderRef = crypto.randomUUID();
    const payload = 'sw4g:' + orderRef;
    await db.query(
      "INSERT INTO orders (order_ref, telegram_user_id, telegram_username, product_id, amount_stars, currency, invoice_payload) VALUES ($1, $2, $3, $4, $5, 'XTR', $6)",
      [orderRef, auth.user.id, auth.user.username, product.id, product.price_stars, payload]
    );

    const title = String(product.title_en || product.title_fa).slice(0, 32);
    const description = String(product.description_en || product.description_fa || product.title_en).slice(0, 255);
    const invoiceUrl = await telegramCall(auth.token, 'createInvoiceLink', {
      title,
      description,
      payload,
      currency: 'XTR',
      prices: [{ label: title, amount: product.price_stars }]
    });

    await db.query('UPDATE orders SET invoice_url = $1 WHERE order_ref = $2', [invoiceUrl, orderRef]);
    return res.status(201).json({
      order: { reference: orderRef, status: 'pending', amount_stars: product.price_stars, currency: 'XTR' },
      invoice_url: invoiceUrl
    });
  } catch (error) {
    if (orderRef) {
      try { await db.query("UPDATE orders SET status = 'cancelled' WHERE order_ref = $1 AND status = 'pending'", [orderRef]); } catch {}
    }
    if (error.message === 'telegram_bot_token_missing') return res.status(503).json({ error: 'telegram_setup_required' });
    if (error.message && error.message.startsWith('telegram_')) return res.status(401).json({ error: 'telegram_identity_invalid' });
    if (error.message === 'telegram_api_error') return res.status(502).json({ error: 'invoice_creation_failed' });
    return res.status(500).json({ error: 'order_creation_failed' });
  }
}