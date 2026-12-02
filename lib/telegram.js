import { config } from 'hatchable';

const encoder = new TextEncoder();

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function getTelegramBotToken() {
  const token = await config.get('TELEGRAM_BOT_TOKEN');
  if (!token || typeof token !== 'string') throw new Error('telegram_bot_token_missing');
  return token;
}

export async function getTelegramWebhookSecret() {
  const secret = await config.get('TELEGRAM_WEBHOOK_SECRET');
  if (!secret || typeof secret !== 'string') throw new Error('telegram_webhook_secret_missing');
  return secret;
}

export async function verifyTelegramInitData(initData, botToken) {
  if (typeof initData !== 'string' || initData.length < 20 || initData.length > 8192) {
    throw new Error('telegram_init_data_invalid');
  }

  const params = new URLSearchParams(initData);
  const suppliedHash = params.get('hash');
  if (!suppliedHash || !/^[a-f0-9]{64}$/i.test(suppliedHash)) throw new Error('telegram_init_hash_invalid');

  params.delete('hash');
  const entries = Array.from(params.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const checkString = entries.map(([key, value]) => key + '=' + value).join('\n');

  const tokenKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(botToken),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const secretKeyBytes = await crypto.subtle.sign('HMAC', tokenKey, encoder.encode('WebAppData'));
  const dataKey = await crypto.subtle.importKey(
    'raw',
    secretKeyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const calculatedHash = toHex(await crypto.subtle.sign('HMAC', dataKey, encoder.encode(checkString)));
  if (!safeEqual(calculatedHash.toLowerCase(), suppliedHash.toLowerCase())) {
    throw new Error('telegram_init_signature_invalid');
  }

  const authDate = Number(params.get('auth_date'));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(authDate) || authDate > now + 60 || now - authDate > 86400) {
    throw new Error('telegram_init_data_expired');
  }

  let user;
  try {
    user = JSON.parse(params.get('user') || 'null');
  } catch {
    throw new Error('telegram_user_invalid');
  }
  if (!user || !Number.isSafeInteger(Number(user.id))) throw new Error('telegram_user_missing');

  return {
    id: String(user.id),
    username: typeof user.username === 'string' ? user.username.slice(0, 64) : null,
    firstName: typeof user.first_name === 'string' ? user.first_name.slice(0, 64) : ''
  };
}

export async function telegramCall(token, method, payload) {
  const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    const error = new Error('telegram_api_error');
    error.telegramDescription = result.description || 'Telegram API request failed';
    throw error;
  }
  return result.result;
}

export async function verifyChannelMembership(token, userId) {
  const result = await telegramCall(token, 'getChatMember', {
    chat_id: '@Lil_SW4G',
    user_id: Number(userId)
  });
  const status = result.status;
  return status === 'creator' || status === 'administrator' || status === 'member' ||
    (status === 'restricted' && result.is_member === true);
}

export async function authenticateMiniApp(initData) {
  const token = await getTelegramBotToken();
  const user = await verifyTelegramInitData(initData, token);
  return { token, user };
}

export async function requireChannel(initData) {
  const { token, user } = await authenticateMiniApp(initData);
  const isMember = await verifyChannelMembership(token, user.id);
  return { token, user, isMember };
}