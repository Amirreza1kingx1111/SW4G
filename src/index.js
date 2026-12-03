const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const encoder = new TextEncoder();
let accessJwksCache = null;
let accessJwksExpiry = 0;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
function fail(error, status) { return json({ error }, status); }
function appUrl(env) {
  try {
    const url = new URL(String(env.APP_URL || ""));
    if (url.protocol !== "https:" || url.username || url.password) return "";
    return url.origin;
  } catch { return ""; }
}
async function readJson(request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 32_000) throw new Error("body_too_large");
  const raw = await request.text();
  if (raw.length > 32_000) throw new Error("body_too_large");
  try { return raw ? JSON.parse(raw) : {}; } catch { throw new Error("invalid_json"); }
}
function randomId() { return crypto.randomUUID(); }
function dateUtc() { return new Date().toISOString(); }

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function toHex(buffer) {
  return Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, "0")).join("");
}
async function verifyInitData(initData, token) {
  if (typeof initData !== "string" || initData.length < 20 || initData.length > 8192) throw new Error("telegram_init_data_invalid");
  const params = new URLSearchParams(initData);
  const supplied = params.get("hash");
  if (!supplied || !/^[a-f0-9]{64}$/i.test(supplied)) throw new Error("telegram_init_hash_invalid");
  params.delete("hash");
  const check = Array.from(params.entries()).sort((a,b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0).map(([k,v]) => k + "=" + v).join("\n");
  const tokenKey = await crypto.subtle.importKey("raw", encoder.encode(token), { name:"HMAC", hash:"SHA-256" }, false, ["sign"]);
  const secret = await crypto.subtle.sign("HMAC", tokenKey, encoder.encode("WebAppData"));
  const dataKey = await crypto.subtle.importKey("raw", secret, { name:"HMAC", hash:"SHA-256" }, false, ["sign"]);
  const calculated = toHex(await crypto.subtle.sign("HMAC", dataKey, encoder.encode(check)));
  if (!safeEqual(calculated.toLowerCase(), supplied.toLowerCase())) throw new Error("telegram_init_signature_invalid");
  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now()/1000);
  if (!Number.isInteger(authDate) || authDate > now + 60 || now - authDate > 86400) throw new Error("telegram_init_data_expired");
  let user;
  try { user = JSON.parse(params.get("user") || "null"); } catch { throw new Error("telegram_user_invalid"); }
  if (!user || !Number.isSafeInteger(Number(user.id))) throw new Error("telegram_user_missing");
  return { id:String(user.id), username:typeof user.username === "string" ? user.username.slice(0,64) : null };
}
async function telegramCall(token, method, payload) {
  const response = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
    method:"POST", headers:{ "content-type":"application/json" }, body:JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw new Error("telegram_api_error");
  return result.result;
}
async function requireChannel(initData, env) {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error("telegram_bot_token_missing");
  const user = await verifyInitData(initData, env.TELEGRAM_BOT_TOKEN);
  const member = await telegramCall(env.TELEGRAM_BOT_TOKEN, "getChatMember", {
    chat_id:env.TELEGRAM_CHANNEL || "@Lil_SW4G", user_id:Number(user.id)
  });
  const s = member.status;
  const isMember = s === "creator" || s === "administrator" || s === "member" || (s === "restricted" && member.is_member === true);
  return { user, isMember };
}
function telegramError(error, fallback) {
  if (error.message === "telegram_bot_token_missing") return fail("telegram_setup_required",503);
  if (String(error.message || "").startsWith("telegram_") && error.message !== "telegram_api_error") return fail("telegram_identity_invalid",401);
  if (error.message === "telegram_api_error") return fail(fallback,502);
  return fail(fallback,502);
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g,"+").replace(/_/g,"/");
  const binary = atob(normalized + "=".repeat((4-normalized.length%4)%4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function getAccessKeys(teamDomain) {
  const now = Date.now();
  if (accessJwksCache && accessJwksExpiry > now) return accessJwksCache;
  const host = teamDomain.replace(/^https?:\/\//,"").replace(/\/$/,"");
  const response = await fetch("https://" + host + "/cdn-cgi/access/certs");
  if (!response.ok) throw new Error("access_certs_unavailable");
  const data = await response.json();
  if (!Array.isArray(data.keys)) throw new Error("access_certs_invalid");
  accessJwksCache = data.keys;
  accessJwksExpiry = now + 10 * 60 * 1000;
  return accessJwksCache;
}
async function requireAdmin(request, env) {
  const team = env.CF_ACCESS_TEAM_DOMAIN;
  const audience = env.CF_ACCESS_AUD;
  if (!team || !audience) return fail("admin_access_not_configured",503);
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token) return fail("admin_auth_required",401);
  try {
    const parts = token.split(".");
    if (parts.length !== 3) throw new Error("jwt_invalid");
    const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0])));
    const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1])));
    if (header.alg !== "RS256" || typeof header.kid !== "string") throw new Error("jwt_header_invalid");
    const host = team.replace(/^https?:\/\//,"").replace(/\/$/,"");
    if (claims.iss !== "https://" + host || !(Array.isArray(claims.aud) ? claims.aud.includes(audience) : claims.aud === audience)) throw new Error("jwt_claims_invalid");
    if (!Number.isFinite(claims.exp) || claims.exp <= Date.now()/1000) throw new Error("jwt_expired");
    if (claims.nbf && claims.nbf > Date.now()/1000 + 60) throw new Error("jwt_not_yet_valid");
    if (env.ADMIN_EMAIL && String(claims.email || "").toLowerCase() !== String(env.ADMIN_EMAIL).toLowerCase()) throw new Error("admin_email_not_allowed");
    const jwks = await getAccessKeys(team);
    const jwk = jwks.find(k => k.kid === header.kid);
    if (!jwk) throw new Error("jwt_key_not_found");
    const key = await crypto.subtle.importKey("jwk", jwk, { name:"RSASSA-PKCS1-v1_5", hash:"SHA-256" }, false, ["verify"]);
    const signed = encoder.encode(parts[0] + "." + parts[1]);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, decodeBase64Url(parts[2]), signed);
    if (!valid) throw new Error("jwt_signature_invalid");
    return null;
  } catch {
    return fail("admin_auth_required",401);
  }
}
async function rows(statement) { return (await statement.all()).results || []; }
async function first(statement) { return await statement.first(); }
async function run(statement) { return await statement.run(); }

async function telegramHealth(env) {
  const config = {
    bot_token_configured: Boolean(env.TELEGRAM_BOT_TOKEN),
    webhook_secret_configured: Boolean(env.TELEGRAM_WEBHOOK_SECRET),
    app_url_valid: Boolean(appUrl(env)),
    database_binding_present: Boolean(env.DB)
  };
  if (!config.bot_token_configured || !config.webhook_secret_configured || !config.app_url_valid || !config.database_binding_present) {
    return json({ ok:false, config }, 503);
  }
  try {
    await first(env.DB.prepare("SELECT (SELECT COUNT(*) FROM telegram_updates) AS updates_total, (SELECT COUNT(*) FROM orders) AS orders_total"));
    return json({ ok:true, config, database_query:"ok" });
  } catch {
    return json({ ok:false, config, database_query:"failed" }, 503);
  }
}
async function telegramStatus(request, env) {
  const authFailure = await requireAdmin(request,env);
  if (authFailure) return authFailure;
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET || !appUrl(env)) return fail("telegram_setup_required",503);
  try {
    const [bot, webhookInfo] = await Promise.all([
      telegramCall(env.TELEGRAM_BOT_TOKEN,"getMe",{}),
      telegramCall(env.TELEGRAM_BOT_TOKEN,"getWebhookInfo",{})
    ]);
    const expected = appUrl(env) + "/api/telegram/webhook";
    return json({
      bot:{ id:bot.id, username:bot.username, is_bot:bot.is_bot },
      webhook:{
        configured:Boolean(webhookInfo.url),
        matches_expected_url:webhookInfo.url===expected,
        url:webhookInfo.url || null,
        pending_update_count:Number(webhookInfo.pending_update_count || 0),
        last_error_date:webhookInfo.last_error_date || null,
        last_error_message:webhookInfo.last_error_message || null
      }
    });
  } catch {
    return fail("telegram_status_unavailable",502);
  }
}
async function catalog(env) {
  const products = await rows(env.DB.prepare("SELECT id,slug,title_fa,title_en,description_fa,description_en,category,price_stars,image_url,sort_order FROM products WHERE is_active = 1 ORDER BY sort_order ASC, created_at DESC LIMIT 100"));
  return json({ products, currency:"XTR" });
}
async function membership(body, env) {
  if (!body.initData) return fail("telegram_init_data_required",400);
  try {
    const auth = await requireChannel(body.initData,env);
    return json({ verified:true,is_member:auth.isMember,channel:env.TELEGRAM_CHANNEL || "@Lil_SW4G" });
  } catch(e) { return telegramError(e,"membership_check_unavailable"); }
}
async function dailyClaim(body, env) {
  if (!body.initData) return fail("telegram_init_data_required",400);
  try {
    const auth = await requireChannel(body.initData,env);
    if (!auth.isMember) return fail("channel_membership_required",403);
    const result = await run(env.DB.prepare("INSERT INTO daily_claims (telegram_user_id,claim_date,reward_code) VALUES (?,date('now'), 'DAILY-CHECKIN') ON CONFLICT(telegram_user_id,claim_date) DO NOTHING").bind(auth.user.id));
    if (!result.meta.changes) return fail("already_claimed_today",409);
    const claim = await first(env.DB.prepare("SELECT id,claim_date,reward_code FROM daily_claims WHERE telegram_user_id = ? AND claim_date = date('now')").bind(auth.user.id));
    return json({ claim, reward:{ type:"checkin",amount:1,description:"یک امتیاز حضور رایگان و غیرقابل‌خرید" } },201);
  } catch(e) { return telegramError(e,"daily_claim_unavailable"); }
}
async function createOrder(body, env) {
  const productId = Number(body.productId);
  if (!body.initData || !Number.isSafeInteger(productId) || productId < 1) return fail("invalid_order_request",400);
  let orderRef;
  try {
    const auth = await requireChannel(body.initData,env);
    if (!auth.isMember) return fail("channel_membership_required",403);
    const product = await first(env.DB.prepare("SELECT id,title_fa,title_en,description_fa,description_en,price_stars FROM products WHERE id=? AND is_active=1 LIMIT 1").bind(productId));
    if (!product) return fail("product_not_found",404);
    orderRef = randomId();
    const payload = "sw4g:" + orderRef;
    await run(env.DB.prepare("INSERT INTO orders (order_ref,telegram_user_id,telegram_username,product_id,amount_stars,currency,invoice_payload) VALUES (?,?,?,?,?,'XTR',?)").bind(orderRef,auth.user.id,auth.user.username,product.id,product.price_stars,payload));
    const title = String(product.title_en || product.title_fa).slice(0,32);
    const description = String(product.description_en || product.description_fa || product.title_en).slice(0,255);
    const invoiceUrl = await telegramCall(env.TELEGRAM_BOT_TOKEN,"createInvoiceLink",{title,description,payload,currency:"XTR",prices:[{label:title,amount:product.price_stars}]});
    await run(env.DB.prepare("UPDATE orders SET invoice_url=? WHERE order_ref=?").bind(invoiceUrl,orderRef));
    return json({ order:{reference:orderRef,status:"pending",amount_stars:product.price_stars,currency:"XTR"},invoice_url:invoiceUrl },201);
  } catch(e) {
    if (orderRef) await run(env.DB.prepare("UPDATE orders SET status='cancelled' WHERE order_ref=? AND status='pending'").bind(orderRef)).catch(()=>{});
    return telegramError(e,"order_creation_failed");
  }
}
async function myOrders(body, env) {
  if (!body.initData) return fail("telegram_init_data_required",400);
  try {
    const auth = await requireChannel(body.initData,env);
    if (!auth.isMember) return fail("channel_membership_required",403);
    const orders = await rows(env.DB.prepare("SELECT o.order_ref,o.amount_stars,o.currency,o.status,o.delivery_status,o.created_at,o.paid_at,p.title_fa,p.title_en FROM orders o JOIN products p ON p.id=o.product_id WHERE o.telegram_user_id=? ORDER BY o.created_at DESC LIMIT 50").bind(auth.user.id));
    return json({orders});
  } catch(e) { return telegramError(e,"orders_unavailable"); }
}
async function createTicket(body, env) {
  if (!body.initData) return fail("telegram_init_data_required",400);
  const subject = typeof body.subject === "string" ? body.subject.trim().slice(0,100) : "";
  const message = typeof body.message === "string" ? body.message.trim().slice(0,3000) : "";
  if (subject.length < 4 || message.length < 10) return fail("subject_or_message_invalid",400);
  try {
    const auth = await requireChannel(body.initData,env);
    if (!auth.isMember) return fail("channel_membership_required",403);
    const recent = await first(env.DB.prepare("SELECT count(*) AS total FROM support_tickets WHERE telegram_user_id=? AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 hour')").bind(auth.user.id));
    if (Number(recent.total) >= 3) return fail("ticket_rate_limit",429);
    const code = "SW4G-" + crypto.randomUUID().replace(/-/g,"").slice(0,8).toUpperCase();
    const result = await run(env.DB.prepare("INSERT INTO support_tickets (ticket_code,telegram_user_id,telegram_username,subject,message) VALUES (?,?,?,?,?)").bind(code,auth.user.id,auth.user.username,subject,message));
    const ticket = await first(env.DB.prepare("SELECT id,ticket_code,status,created_at FROM support_tickets WHERE id=?").bind(result.meta.last_row_id));
    return json({ticket},201);
  } catch(e) { return telegramError(e,"ticket_creation_unavailable"); }
}
async function ticketsMine(body, env) {
  if (!body.initData) return fail("telegram_init_data_required",400);
  try {
    const auth = await requireChannel(body.initData,env);
    if (!auth.isMember) return fail("channel_membership_required",403);
    const tickets = await rows(env.DB.prepare("SELECT id,ticket_code,subject,status,created_at,updated_at FROM support_tickets WHERE telegram_user_id=? ORDER BY created_at DESC LIMIT 50").bind(auth.user.id));
    return json({tickets});
  } catch(e) { return telegramError(e,"tickets_unavailable"); }
}
async function ticketById(id, body, env) {
  const ticketId = Number(id);
  if (!Number.isSafeInteger(ticketId) || ticketId < 1) return fail("invalid_ticket_id",400);
  if (!body.initData) return fail("telegram_init_data_required",400);
  try {
    const auth = await requireChannel(body.initData,env);
    if (!auth.isMember) return fail("channel_membership_required",403);
    const ticket = await first(env.DB.prepare("SELECT id,ticket_code,subject,message,status,created_at,updated_at FROM support_tickets WHERE id=? AND telegram_user_id=? LIMIT 1").bind(ticketId,auth.user.id));
    if (!ticket) return fail("ticket_not_found",404);
    if (body.action === "read") {
      const messages = await rows(env.DB.prepare("SELECT sender_role,message,created_at FROM ticket_messages WHERE ticket_id=? ORDER BY created_at ASC LIMIT 100").bind(ticketId));
      return json({ticket,messages});
    }
    const message = typeof body.message === "string" ? body.message.trim().slice(0,3000) : "";
    if (message.length < 2) return fail("message_too_short",400);
    if (["resolved","closed"].includes(ticket.status)) return fail("ticket_is_closed",409);
    await run(env.DB.prepare("INSERT INTO ticket_messages (ticket_id,sender_role,message) VALUES (?,'customer',?)").bind(ticketId,message));
    await run(env.DB.prepare("UPDATE support_tickets SET status='open',updated_at=? WHERE id=?").bind(dateUtc(),ticketId));
    return json({sent:true},201);
  } catch(e) { return telegramError(e,"ticket_message_unavailable"); }
}

async function adminApi(path, request, env) {
  const authFailure = await requireAdmin(request,env);
  if (authFailure) return authFailure;
  if (path === "/api/admin/dashboard" && request.method === "GET") {
    const [p,po,paid,t,d] = await Promise.all([
      first(env.DB.prepare("SELECT count(*) AS total FROM products")),
      first(env.DB.prepare("SELECT count(*) AS total FROM orders WHERE status='pending'")),
      first(env.DB.prepare("SELECT count(*) AS total FROM orders WHERE status='paid'")),
      first(env.DB.prepare("SELECT count(*) AS total FROM support_tickets WHERE status IN ('open','in_progress')")),
      first(env.DB.prepare("SELECT count(*) AS total FROM daily_claims WHERE claim_date=date('now')"))
    ]);
    return json({products:p.total,pending_orders:po.total,paid_orders:paid.total,open_tickets:t.total,daily_checkins:d.total});
  }
  if (path === "/api/admin/products" && request.method === "GET") {
    const products = await rows(env.DB.prepare("SELECT id,slug,title_fa,title_en,category,price_stars,delivery_mode,is_active,sort_order,created_at FROM products ORDER BY created_at DESC LIMIT 200"));
    return json({products});
  }
  if (path === "/api/admin/products" && request.method === "POST") {
    const body = await readJson(request);
    const slug = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
    const titleFa = typeof body.title_fa === "string" ? body.title_fa.trim() : "";
    const titleEn = typeof body.title_en === "string" ? body.title_en.trim() : "";
    const category = body.category;
    const price = Number(body.price_stars);
    const mode = body.delivery_mode === "instant" ? "instant" : "manual";
    const delivery = typeof body.delivery_text === "string" ? body.delivery_text.trim() : null;
    const categories = ["exclusive","telegram_gifts","telegram_stars","telegram_premium","telegram_services","software","gaming"];
    if (!/^[a-z0-9-]{3,80}$/.test(slug) || titleFa.length<2 || titleEn.length<2 || !categories.includes(category) || !Number.isSafeInteger(price) || price<1 || price>100000 || (mode==="instant" && (!delivery || delivery.length>4000))) return fail("invalid_product_data",400);
    let imageUrl = null;
    if (typeof body.image_url === "string" && body.image_url.trim()) {
      try { const u = new URL(body.image_url.trim()); if (u.protocol!=="https:") return fail("image_url_must_use_https",400); imageUrl=u.href.slice(0,1000); }
      catch { return fail("invalid_image_url",400); }
    }
    try {
      const result = await run(env.DB.prepare("INSERT INTO products (slug,title_fa,title_en,description_fa,description_en,category,price_stars,image_url,delivery_mode,delivery_text,is_active,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").bind(slug,titleFa,titleEn,String(body.description_fa||"").slice(0,2000),String(body.description_en||"").slice(0,2000),category,price,imageUrl,mode,delivery,body.is_active===true?1:0,Number.isSafeInteger(Number(body.sort_order))?Number(body.sort_order):100));
      const product = await first(env.DB.prepare("SELECT id,slug,title_fa,title_en,price_stars,is_active FROM products WHERE id=?").bind(result.meta.last_row_id));
      return json({product},201);
    } catch { return fail("product_slug_exists",409); }
  }
  if (path === "/api/admin/orders" && request.method === "GET") {
    const status = new URL(request.url).searchParams.get("status") || "";
    const allowed = ["pending","paid","cancelled","refunded"];
    const sql = status && allowed.includes(status)
      ? "SELECT o.order_ref,o.telegram_user_id,o.telegram_username,o.amount_stars,o.status,o.delivery_status,o.created_at,o.paid_at,p.title_fa,p.title_en FROM orders o JOIN products p ON p.id=o.product_id WHERE o.status=? ORDER BY o.created_at DESC LIMIT 100"
      : "SELECT o.order_ref,o.telegram_user_id,o.telegram_username,o.amount_stars,o.status,o.delivery_status,o.created_at,o.paid_at,p.title_fa,p.title_en FROM orders o JOIN products p ON p.id=o.product_id ORDER BY o.created_at DESC LIMIT 100";
    const orders = await rows(status && allowed.includes(status) ? env.DB.prepare(sql).bind(status) : env.DB.prepare(sql));
    return json({orders});
  }
  if (path === "/api/admin/tickets" && request.method === "GET") {
    const status = new URL(request.url).searchParams.get("status") || "";
    const allowed = ["open","in_progress","resolved","closed"];
    const sql = status && allowed.includes(status)
      ? "SELECT id,ticket_code,telegram_user_id,telegram_username,subject,message,status,created_at,updated_at FROM support_tickets WHERE status=? ORDER BY created_at DESC LIMIT 100"
      : "SELECT id,ticket_code,telegram_user_id,telegram_username,subject,message,status,created_at,updated_at FROM support_tickets ORDER BY created_at DESC LIMIT 100";
    const tickets = await rows(status && allowed.includes(status) ? env.DB.prepare(sql).bind(status) : env.DB.prepare(sql));
    return json({tickets});
  }
  if (path === "/api/admin/telegram-status" && request.method === "GET") return await telegramStatus(request,env);
  if (path === "/api/admin/telegram-webhook" && request.method === "POST") {
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET || !appUrl(env)) return fail("telegram_setup_required",503);
    const url = appUrl(env) + "/api/telegram/webhook";
    try {
      const configured = await telegramCall(env.TELEGRAM_BOT_TOKEN,"setWebhook",{url,secret_token:env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:["message","pre_checkout_query"],drop_pending_updates:false});
      await telegramCall(env.TELEGRAM_BOT_TOKEN,"setMyCommands",{commands:[
        {command:"start",description:"شروع و منوی اصلی"},{command:"store",description:"ورود به فروشگاه"},{command:"help",description:"راهنمای استفاده"},{command:"support",description:"پشتیبانی سفارش‌ها"},{command:"terms",description:"شرایط خرید"},{command:"paysupport",description:"پشتیبانی پرداخت"}
      ]});
      await telegramCall(env.TELEGRAM_BOT_TOKEN,"setChatMenuButton",{menu_button:{type:"web_app",text:"SW4G Store",web_app:{url:appUrl(env)}}});
      return json({configured:configured===true,webhook_url:url});
    } catch { return fail("telegram_webhook_setup_failed",502); }
  }
  return fail("admin_route_not_found",404);
}

async function webhook(request, env) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET) return fail("telegram_setup_required",503);
  if (!safeEqual(request.headers.get("x-telegram-bot-api-secret-token") || "",env.TELEGRAM_WEBHOOK_SECRET)) return fail("webhook_unauthorized",401);
  const update = await readJson(request);
  if (!Number.isSafeInteger(Number(update.update_id))) return fail("invalid_update",400);
  const id = Number(update.update_id);
  const type = update.pre_checkout_query ? "pre_checkout_query" : (update.message && update.message.successful_payment ? "successful_payment" : "other");
  const inserted = await run(env.DB.prepare("INSERT INTO telegram_updates(update_id,update_type) VALUES(?,?) ON CONFLICT(update_id) DO NOTHING").bind(id,type));
  if (!inserted.meta.changes) return json({ok:true,duplicate:true});
  try {
    const msg = update.message;
    if (msg && typeof msg.text === "string" && msg.chat && msg.chat.id) {
      const command = msg.text.trim().split(/\s+/)[0].split("@")[0];
      const storeUrl = appUrl(env);
      const replies = {
        "/start": {text:"🟠 به SW4G خوش آمدی.\n\nیک فضای دیجیتال برای کشف محصولات، پیگیری سفارش‌ها و دریافت پشتیبانی.\n\nاز دکمه‌های زیر استفاده کن؛ قیمت و شرایط هر محصول پیش از خرید نمایش داده می‌شود.",markup:{inline_keyboard:[[{text:"🛍 ورود به فروشگاه SW4G",web_app:{url:storeUrl}}],[{text:"📡 کانال رسمی",url:"https://t.me/Lil_SW4G"},{text:"📋 شرایط خرید",url:storeUrl+"/terms.html"}]]}},
        "/store": {text:"فروشگاه SW4G آماده است. برای دیدن محصولات فعال، قیمت و شرایط تحویل وارد مینی‌اپ شو.",markup:{inline_keyboard:[[{text:"باز کردن فروشگاه",web_app:{url:storeUrl}}]]}},
        "/support": {text:"برای پیگیری سفارش یا ثبت درخواست پشتیبانی، از پنل پشتیبانی SW4G استفاده کن.",markup:{inline_keyboard:[[{text:"باز کردن پشتیبانی",web_app:{url:storeUrl+"/#support"}}]]}}
      };
      if (replies[command]) await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text:replies[command].text,reply_markup:replies[command].markup});
      else if (command === "/help") await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text:"راهنمای SW4G\n\n/start  شروع و نمایش منوی اصلی\n/store  ورود به فروشگاه\n/terms  شرایط خرید\n/paysupport  پشتیبانی پرداخت\n\nبرای پیگیری سفارش یا ثبت درخواست، از بخش سفارش‌ها و پشتیبانی داخل مینی‌اپ استفاده کن."});
      else if (command === "/terms") await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text:"شرایط خرید، پرداخت با Telegram Stars، تحویل و پشتیبانی در این صفحه آمده است: "+storeUrl+"/terms.html"});
      else if (command === "/paysupport") await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text:"برای پیگیری پرداخت، شماره سفارش و شرح مشکل را از بخش تیکت پشتیبانی مینی‌اپ SW4G ارسال کن.",reply_markup:{inline_keyboard:[[{text:"بازکردن پشتیبانی SW4G",web_app:{url:storeUrl+"/#support"}}]]}});
    }
    if (update.pre_checkout_query) {
      const q = update.pre_checkout_query;
      const orderCheck = await first(env.DB.prepare("SELECT order_ref FROM orders WHERE invoice_payload=? AND status='pending' AND amount_stars=? AND currency=? AND telegram_user_id=? LIMIT 1").bind(q.invoice_payload,Number(q.total_amount),q.currency,String(q.from && q.from.id || "")));
      const valid = q.currency === "XTR" && !!orderCheck;
      await telegramCall(env.TELEGRAM_BOT_TOKEN,"answerPreCheckoutQuery",{
        pre_checkout_query_id:q.id,
        ok:valid,
        ...(valid?{}:{error_message:"این سفارش معتبر یا آماده پرداخت نیست. لطفاً دوباره تلاش کنید."})
      });
    }
    const payment = update.message && update.message.successful_payment;
    if (payment) {
      if (payment.currency !== "XTR") throw new Error("unexpected_payment_currency");
      const userId = String(update.message.from && update.message.from.id || "");
      let order = await first(env.DB.prepare("SELECT order_ref,telegram_user_id,product_id FROM orders WHERE invoice_payload=? AND status='pending' AND amount_stars=? AND currency='XTR' AND telegram_user_id=? LIMIT 1").bind(payment.invoice_payload,Number(payment.total_amount),userId));
      if (order) {
        const updated = await run(env.DB.prepare("UPDATE orders SET status='paid',telegram_payment_charge_id=?,paid_at=? WHERE order_ref=? AND status='pending'").bind(payment.telegram_payment_charge_id,dateUtc(),order.order_ref));
        if (!updated.meta.changes) order = null;
      }
      if (!order) {
        order = await first(env.DB.prepare("SELECT order_ref,telegram_user_id,product_id FROM orders WHERE invoice_payload=? AND status='paid' AND delivery_status='pending' AND amount_stars=? AND currency='XTR' AND telegram_user_id=? LIMIT 1").bind(payment.invoice_payload,Number(payment.total_amount),userId));
      }
      if (order) {
        const product = await first(env.DB.prepare("SELECT title_fa,delivery_mode,delivery_text FROM products WHERE id=? LIMIT 1").bind(order.product_id));
        const instant = product && product.delivery_mode === "instant" && product.delivery_text;
        const messageText = instant
          ? "پرداخت شما با موفقیت تأیید شد.\n\n" + product.delivery_text
          : "پرداخت شما با موفقیت تأیید شد.\nشماره سفارش: " + order.order_ref + "\nتیم پشتیبانی برای تکمیل سفارش پیگیری می‌کند.";
        await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:Number(order.telegram_user_id),text:messageText});
        await run(env.DB.prepare("UPDATE orders SET delivery_status=? WHERE order_ref=? AND delivery_status='pending'").bind(instant?"delivered":"manual_review",order.order_ref));
      }
    }
    return json({ok:true});
  } catch {
    await run(env.DB.prepare("DELETE FROM telegram_updates WHERE update_id=?").bind(id)).catch(()=>{});
    return fail("webhook_processing_failed",500);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === "/api/catalog" && request.method === "GET") return await catalog(env);
      if (path === "/api/telegram/health" && request.method === "GET") return await telegramHealth(env);
      if (request.method === "OPTIONS" && path.startsWith("/api/")) return new Response(null,{status:204,headers:{"access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type,x-telegram-bot-api-secret-token"}});
      if (path === "/api/telegram/webhook" && request.method === "POST") return await webhook(request,env);
      if (path === "/api/telegram/membership" && request.method === "POST") return await membership(await readJson(request),env);
      if (path === "/api/daily-claim" && request.method === "POST") return await dailyClaim(await readJson(request),env);
      if (path === "/api/orders/create" && request.method === "POST") return await createOrder(await readJson(request),env);
      if (path === "/api/orders/mine" && request.method === "POST") return await myOrders(await readJson(request),env);
      if (path === "/api/tickets" && request.method === "POST") return await createTicket(await readJson(request),env);
      if (path === "/api/tickets/mine" && request.method === "POST") return await ticketsMine(await readJson(request),env);
      const ticketMatch = path.match(/^\/api\/tickets\/(\d+)$/);
      if (ticketMatch && request.method === "POST") return await ticketById(ticketMatch[1],await readJson(request),env);
      if (path.startsWith("/api/admin/")) return await adminApi(path,request,env);
      if (path.startsWith("/api/")) return fail("api_route_not_found",404);
      return env.ASSETS.fetch(request);
    } catch(e) {
      if (e.message === "body_too_large") return fail("request_too_large",413);
      if (e.message === "invalid_json") return fail("invalid_json",400);
      return fail("internal_error",500);
    }
  }
};