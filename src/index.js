import { calculateCombatStats, getPlayerProgress, resolveCombatTurn } from "./anime-combat.js";
import { resolveArenaRound } from "./anime-group-arena.js";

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
  return {
    id:String(user.id),
    username:typeof user.username === "string" ? user.username.slice(0,64) : null,
    firstName:typeof user.first_name === "string" ? user.first_name.slice(0,64) : "",
    lastName:typeof user.last_name === "string" ? user.last_name.slice(0,64) : ""
  };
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
  if (error.message === "telegram_init_data_required") return fail("telegram_init_data_required",400);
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
    const legacyExpected = appUrl(env) + "/telegram/webhook";
    return json({
      bot:{ id:bot.id, username:bot.username, is_bot:bot.is_bot },
      webhook:{
        configured:Boolean(webhookInfo.url),
        matches_expected_url:webhookInfo.url===expected || webhookInfo.url===legacyExpected,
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
    const offer = await first(env.DB.prepare("SELECT offer_type,game_code FROM game_product_offers WHERE product_id=?").bind(productId));
    if (offer?.offer_type === "game_unlock") {
      const owned = await first(env.DB.prepare("SELECT id FROM game_entitlements WHERE telegram_user_id=? AND game_code=? LIMIT 1").bind(auth.user.id,offer.game_code));
      if (owned) return fail("game_already_unlocked",409);
    }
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


async function gameUser(body, env) {
  if (!body || typeof body.initData !== "string" || !body.initData) throw new Error("telegram_init_data_required");
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error("telegram_bot_token_missing");
  return await verifyInitData(body.initData, env.TELEGRAM_BOT_TOKEN);
}

async function ensureGameProfile(user, env) {
  const displayName = [user.firstName, user.lastName].filter(Boolean).join(" ").slice(0,128);
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO game_profiles(telegram_user_id,username,display_name) VALUES(?,?,?) " +
      "ON CONFLICT(telegram_user_id) DO UPDATE SET username=excluded.username, " +
      "display_name=CASE WHEN excluded.display_name<>'' THEN excluded.display_name ELSE game_profiles.display_name END, " +
      "updated_at=?"
    ).bind(user.id, user.username || null, displayName, dateUtc()),
    env.DB.prepare(
      "INSERT INTO token_wallets(telegram_user_id) VALUES(?) ON CONFLICT(telegram_user_id) DO NOTHING"
    ).bind(user.id)
  ]);
}

async function gameProfile(body, env) {
  try {
    const user = await gameUser(body, env);
    await ensureGameProfile(user, env);
    const [profile, wallet] = await Promise.all([
      first(env.DB.prepare(
        "SELECT telegram_user_id,username,display_name,xp,elo,rank_code,created_at FROM game_profiles WHERE telegram_user_id=?"
      ).bind(user.id)),
      first(env.DB.prepare(
        "SELECT balance,updated_at FROM token_wallets WHERE telegram_user_id=?"
      ).bind(user.id))
    ]);
    const progress=getPlayerProgress(Number(profile?.xp||0));
    return json({ profile:{...profile,level:progress.level,level_progress:progress.progress_percent,xp_to_next_level:Math.max(0,progress.total_xp_for_next_level-progress.xp)}, wallet:{ balance:Number(wallet?.balance || 0), updated_at:wallet?.updated_at || null } });
  } catch (error) {
    if (error.message === "telegram_init_data_required" || error.message === "telegram_bot_token_missing") return telegramError(error,"game_profile_unavailable");
    return fail("game_profile_unavailable",503);
  }
}

async function wheelStatus(body, env) {
  try {
    const user = await gameUser(body, env);
    await ensureGameProfile(user, env);
    const today = new Date().toISOString().slice(0,10);
    const [spin, wallet, config] = await Promise.all([
      first(env.DB.prepare(
        "SELECT spin_ref,spin_date,reward_code,token_amount,created_at FROM wheel_spins WHERE telegram_user_id=? AND spin_date=? LIMIT 1"
      ).bind(user.id,today)),
      first(env.DB.prepare(
        "SELECT balance FROM token_wallets WHERE telegram_user_id=?"
      ).bind(user.id)),
      first(env.DB.prepare(
        "SELECT COUNT(*) AS total FROM wheel_reward_config WHERE is_active=1"
      ))
    ]);
    const configured = Number(config?.total || 0) > 0;
    return json({
      eligible:configured && !spin,
      configured,
      spin:spin || null,
      wallet:{balance:Number(wallet?.balance || 0)},
      spin_date:today
    });
  } catch (error) {
    if (error.message === "telegram_init_data_required" || error.message === "telegram_bot_token_missing") return telegramError(error,"wheel_status_unavailable");
    return fail("wheel_status_unavailable",503);
  }
}


async function gameCatalog(body, env) {
  try {
    const user = await gameUser(body, env);
    await ensureGameProfile(user, env);
    const [games, tokenPacks] = await Promise.all([
      rows(env.DB.prepare(
        "SELECT g.game_code,g.title_fa,g.category,g.access_tier,g.rules_version," +
        "CASE WHEN g.access_tier='free' OR EXISTS (" +
        "SELECT 1 FROM game_entitlements e WHERE e.telegram_user_id=? AND e.game_code=g.game_code" +
        ") THEN 1 ELSE 0 END AS unlocked," +
        "p.id AS product_id,p.price_stars " +
        "FROM game_catalog g " +
        "LEFT JOIN game_product_offers o ON o.game_code=g.game_code AND o.offer_type='game_unlock' " +
        "LEFT JOIN products p ON p.id=o.product_id AND p.is_active=1 " +
        "WHERE g.is_active=1 ORDER BY g.sort_order ASC,g.title_fa ASC"
      ).bind(user.id)),
      rows(env.DB.prepare(
        "SELECT p.id,p.title_fa,p.description_fa,p.price_stars,o.token_amount " +
        "FROM game_product_offers o JOIN products p ON p.id=o.product_id " +
        "WHERE o.offer_type='token_pack' AND p.is_active=1 ORDER BY p.sort_order ASC,p.price_stars ASC"
      ))
    ]);
    return json({games,token_packs:tokenPacks});
  } catch (error) {
    if (error.message === "telegram_init_data_required" || error.message === "telegram_bot_token_missing") return telegramError(error,"game_catalog_unavailable");
    return fail("game_catalog_unavailable",503);
  }
}

async function performAnimeSummon(user, env) {
  await ensureGameProfile(user, env);
  const today = new Date().toISOString().slice(0,10);
  const existing = await first(env.DB.prepare(
    "SELECT s.summon_ref,s.summon_date,s.rarity,c.character_id,c.character_name_fa,c.character_name_en,c.anime_title_fa,c.anime_title_en,c.tier_code,c.art_status,c.art_asset_url " +
    "FROM anime_summons s JOIN anime_character_catalog c ON c.character_id=s.character_id " +
    "WHERE s.telegram_user_id=? AND s.summon_date=? LIMIT 1"
  ).bind(user.id,today));
  if (existing) {
    const wallet = await first(env.DB.prepare("SELECT balance FROM token_wallets WHERE telegram_user_id=?").bind(user.id));
    return { already_summoned:true, character:existing, wallet:{balance:Number(wallet?.balance||0)} };
  }

  const candidates = await rows(env.DB.prepare(
    "SELECT c.character_id,c.character_name_fa,c.character_name_en,c.anime_title_fa,c.anime_title_en,c.rarity,c.tier_code,c.weight,c.art_status,c.art_asset_url " +
    "FROM anime_character_catalog c WHERE c.is_active=1 " +
    "AND NOT EXISTS (SELECT 1 FROM anime_character_ownership o WHERE o.telegram_user_id=? AND o.character_id=c.character_id) " +
    "ORDER BY c.character_id"
  ).bind(user.id));
  if (!candidates.length) return { collection_complete:true, character:null, wallet:{balance:0} };
  const totalWeight = candidates.reduce((sum,c)=>sum+Number(c.weight),0);
  if (!Number.isSafeInteger(totalWeight) || totalWeight < 1 || totalWeight > 0x100000000) throw new Error("anime_pool_invalid");
  let roll = secureRandomInt(totalWeight);
  let selected = candidates[candidates.length-1];
  for (const candidate of candidates) {
    roll -= Number(candidate.weight);
    if (roll < 0) { selected = candidate; break; }
  }

  const summonRef = crypto.randomUUID();
  try {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO anime_summons(summon_ref,telegram_user_id,summon_date,character_id,rarity) VALUES(?,?,?,?,?)"
      ).bind(summonRef,user.id,today,selected.character_id,selected.rarity),
      env.DB.prepare(
        "INSERT INTO anime_character_ownership(telegram_user_id,character_id,first_summon_ref) VALUES(?,?,?)"
      ).bind(user.id,selected.character_id,summonRef),
      env.DB.prepare(
        "UPDATE game_profiles SET xp=xp+10,updated_at=? WHERE telegram_user_id=?"
      ).bind(dateUtc(),user.id)
    ]);
  } catch {
    const raced = await first(env.DB.prepare(
      "SELECT s.summon_ref,s.summon_date,s.rarity,c.character_id,c.character_name_fa,c.character_name_en,c.anime_title_fa,c.anime_title_en,c.art_status,c.art_asset_url " +
      "FROM anime_summons s JOIN anime_character_catalog c ON c.character_id=s.character_id " +
      "WHERE s.telegram_user_id=? AND s.summon_date=? LIMIT 1"
    ).bind(user.id,today));
    if (raced) return { already_summoned:true, character:raced };
    throw new Error("anime_summon_conflict");
  }
  const [wallet, count] = await Promise.all([
    first(env.DB.prepare("SELECT balance FROM token_wallets WHERE telegram_user_id=?").bind(user.id)),
    first(env.DB.prepare("SELECT COUNT(*) AS total FROM anime_character_ownership WHERE telegram_user_id=?").bind(user.id))
  ]);
  return {
    already_summoned:false,
    character:{...selected,summon_ref:summonRef},
    wallet:{balance:Number(wallet?.balance||0)},
    owned_count:Number(count?.total||0)
  };
}

async function animeCatalog(body, env) {
  try {
    const user = await gameUser(body,env);
    await ensureGameProfile(user,env);
    const [characters, today, count] = await Promise.all([
      rows(env.DB.prepare(
        "SELECT c.character_id,c.character_name_fa,c.character_name_en,c.anime_title_fa,c.anime_title_en,c.rarity,c.tier_code,c.art_status,c.art_asset_url," +
        "CASE WHEN o.character_id IS NULL THEN 0 ELSE 1 END AS owned " +
        "FROM anime_character_catalog c LEFT JOIN anime_character_ownership o " +
        "ON o.character_id=c.character_id AND o.telegram_user_id=? " +
        "WHERE c.is_active=1 ORDER BY CASE c.tier_code WHEN 'mythic' THEN 1 WHEN 'legendary' THEN 2 WHEN 'epic' THEN 3 WHEN 'rare' THEN 4 ELSE 5 END,c.character_name_en"
      ).bind(user.id)),
      first(env.DB.prepare("SELECT summon_ref FROM anime_summons WHERE telegram_user_id=? AND summon_date=? LIMIT 1").bind(user.id,new Date().toISOString().slice(0,10))),
      first(env.DB.prepare("SELECT COUNT(*) AS total FROM anime_character_ownership WHERE telegram_user_id=?").bind(user.id))
    ]);
    return json({characters,summoned_today:!!today,owned_count:Number(count?.total||0)});
  } catch (error) {
    if (error.message==="telegram_init_data_required" || error.message==="telegram_bot_token_missing") return telegramError(error,"anime_catalog_unavailable");
    return fail("anime_catalog_unavailable",503);
  }
}

async function animeCollection(body, env) {
  try {
    const user = await gameUser(body,env);
    await ensureGameProfile(user,env);
    const characters = await rows(env.DB.prepare(
      "SELECT c.character_id,c.character_name_fa,c.character_name_en,c.anime_title_fa,c.anime_title_en,c.rarity,c.tier_code,c.art_status,c.art_asset_url,o.acquired_at " +
      "FROM anime_character_ownership o JOIN anime_character_catalog c ON c.character_id=o.character_id " +
      "WHERE o.telegram_user_id=? ORDER BY o.acquired_at DESC,c.character_name_en"
    ).bind(user.id));
    return json({characters,total:characters.length});
  } catch (error) {
    if (error.message==="telegram_init_data_required" || error.message==="telegram_bot_token_missing") return telegramError(error,"anime_collection_unavailable");
    return fail("anime_collection_unavailable",503);
  }
}

async function animeSummon(body, env) {
  try {
    const user = await gameUser(body,env);
    const result = await performAnimeSummon(user,env);
    return json(result);
  } catch (error) {
    if (error.message==="telegram_init_data_required" || error.message==="telegram_bot_token_missing") return telegramError(error,"anime_summon_unavailable");
    return fail("anime_summon_unavailable",503);
  }
}


async function groupSettings(chat,env){
 const id=String(chat.id);
 await run(env.DB.prepare("INSERT INTO telegram_group_settings(chat_id) VALUES(?) ON CONFLICT(chat_id) DO NOTHING").bind(id));
 return await first(env.DB.prepare("SELECT language,game_enabled FROM telegram_group_settings WHERE chat_id=?").bind(id));
}
function isGroupChat(chat){return !!chat&&(chat.type==="group"||chat.type==="supergroup");}
async function groupOwner(chatId,userId,env){
 try{return (await telegramCall(env.TELEGRAM_BOT_TOKEN,"getChatMember",{chat_id:chatId,user_id:Number(userId)})).status==="creator";}catch{return false;}
}
async function groupReply(chatId,text,env,markup){
 return telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:chatId,text,...(markup?{reply_markup:markup}:{})});
}

async function strongestAnimeCombatant(userId,env){
 const [p,c]=await Promise.all([
  first(env.DB.prepare("SELECT xp FROM game_profiles WHERE telegram_user_id=?").bind(userId)),
  first(env.DB.prepare("SELECT c.character_id,c.character_name_fa,c.character_name_en,c.tier_code,COALESCE(cp.level,1) character_level,COALESCE(cp.power_bonus,0) power_bonus,COALESCE(t.base_power,0) technique_power,COALESCE(pt.level,0) technique_level FROM anime_character_ownership o JOIN anime_character_catalog c ON c.character_id=o.character_id LEFT JOIN anime_character_progression cp ON cp.telegram_user_id=o.telegram_user_id AND cp.character_id=o.character_id LEFT JOIN anime_player_techniques pt ON pt.telegram_user_id=o.telegram_user_id AND pt.technique_code=(SELECT p2.technique_code FROM anime_player_techniques p2 JOIN anime_technique_catalog t2 ON t2.technique_code=p2.technique_code WHERE p2.telegram_user_id=o.telegram_user_id AND p2.equipped_slot IS NOT NULL ORDER BY t2.base_power*p2.level DESC LIMIT 1) LEFT JOIN anime_technique_catalog t ON t.technique_code=pt.technique_code WHERE o.telegram_user_id=? ORDER BY CASE c.tier_code WHEN 'mythic' THEN 5 WHEN 'legendary' THEN 4 WHEN 'epic' THEN 3 WHEN 'rare' THEN 2 ELSE 1 END DESC,COALESCE(cp.level,1) DESC,COALESCE(cp.power_bonus,0) DESC LIMIT 1").bind(userId))
 ]);
 if(!p||!c)return null;
 const progress=getPlayerProgress(Number(p.xp||0));
 const stats=calculateCombatStats({tierCode:c.tier_code,characterLevel:Number(c.character_level),powerBonus:Number(c.power_bonus),playerLevel:progress.level,techniquePower:Number(c.technique_power),techniqueLevel:Number(c.technique_level)});
 return {character:c,progress,stats};
}
async function createAnimeGroupDuel(msg,chatId,userId,env,en){
 await run(env.DB.prepare("UPDATE anime_group_battles SET status='expired',updated_at=? WHERE chat_id=? AND status IN ('waiting','active') AND expires_at<=?").bind(dateUtc(),chatId,dateUtc()));
 const target=msg.reply_to_message?.from;
 if(!target||!Number.isSafeInteger(Number(target.id))||target.is_bot||String(target.id)===userId){await groupReply(chatId,en?"Reply to a real player's message with /duel.":"روی پیام بازیکن موردنظر ریپلای کن و /duel بفرست.",env);return true;}
 const opponentId=String(target.id),makeProfile=u=>({id:String(u.id),username:u.username||null,firstName:u.first_name||"",lastName:u.last_name||""});
 await Promise.all([ensureGameProfile(makeProfile(msg.from),env),ensureGameProfile(makeProfile(target),env)]);
 const existing=await first(env.DB.prepare("SELECT battle_code FROM anime_group_battles WHERE chat_id=? AND status IN ('waiting','active') AND (challenger_user_id IN (?,?) OR opponent_user_id IN (?,?)) LIMIT 1").bind(chatId,userId,opponentId,userId,opponentId));
 if(existing){await groupReply(chatId,en?"An unfinished duel already exists: "+existing.battle_code:"یکی از بازیکنان نبرد ناتمام دارد: "+existing.battle_code,env);return true;}
 const [a,b]=await Promise.all([strongestAnimeCombatant(userId,env),strongestAnimeCombatant(opponentId,env)]);
 if(!a||!b){await groupReply(chatId,en?"Both players need a character first. Use /summon.":"هر دو بازیکن باید اول با /summon کاراکتر بگیرند.",env);return true;}
 const [ca,cb]=await Promise.all([
  first(env.DB.prepare("SELECT clan_id FROM game_clans c JOIN game_clan_members m ON m.clan_id=c.clan_id WHERE c.chat_id=? AND m.telegram_user_id=?").bind(chatId,userId)),
  first(env.DB.prepare("SELECT clan_id FROM game_clans c JOIN game_clan_members m ON m.clan_id=c.clan_id WHERE c.chat_id=? AND m.telegram_user_id=?").bind(chatId,opponentId))
 ]);
 let war=null;
 if(ca&&cb&&ca.clan_id!==cb.clan_id)war=await first(env.DB.prepare("SELECT war_id FROM game_clan_wars WHERE chat_id=? AND status='active' AND starts_at<=? AND ends_at>? AND ((clan_a_id=? AND clan_b_id=?) OR (clan_a_id=? AND clan_b_id=?)) LIMIT 1").bind(chatId,dateUtc(),dateUtc(),ca.clan_id,cb.clan_id,cb.clan_id,ca.clan_id));
 const id=crypto.randomUUID(),code=crypto.randomUUID().replace(/-/g,"").slice(0,8).toUpperCase(),expiry=new Date(Date.now()+600000).toISOString();
 await run(env.DB.prepare("INSERT INTO anime_group_battles(battle_id,battle_code,chat_id,challenger_user_id,opponent_user_id,challenger_character_id,opponent_character_id,challenger_hp,opponent_hp,challenger_max_hp,opponent_max_hp,challenger_power,opponent_power,battle_mode,war_id,status,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'waiting',?)").bind(id,code,chatId,userId,opponentId,a.character.character_id,b.character.character_id,a.stats.max_hp,b.stats.max_hp,a.stats.max_hp,b.stats.max_hp,a.stats.power,b.stats.power,war?"clan_war":"friendly",war?.war_id||null,expiry));
 await groupReply(chatId,"⚔️ "+(war?(en?"CLAN WAR":"جنگ کلن‌ها"):(en?"ANIME DUEL":"نبرد انیمه‌ای"))+"\n"+(en?"Challenger: ":"چالش‌دهنده: ")+(msg.from.first_name||userId)+"\n"+(en?"Opponent: ":"حریف: ")+(target.first_name||opponentId)+"\n"+(en?"Fighter: ":"مبارز: ")+a.character.character_name_en+" · "+a.character.tier_code.toUpperCase()+" · "+a.stats.power+" POW\n"+(en?"Code: ":"کد: ")+code+"\n"+(en?"Opponent accepts: /accept ":"حریف برای پذیرش: /accept ")+code,env);return true;
}
async function acceptAnimeGroupDuel(msg,chatId,userId,args,env,en){
 const code=String(args[0]||"").toUpperCase();
 const b=code?await first(env.DB.prepare("SELECT * FROM anime_group_battles WHERE battle_code=? AND chat_id=? AND opponent_user_id=? AND status='waiting'").bind(code,chatId,userId)):await first(env.DB.prepare("SELECT * FROM anime_group_battles WHERE chat_id=? AND opponent_user_id=? AND status='waiting' ORDER BY created_at DESC LIMIT 1").bind(chatId,userId));
 if(!b){await groupReply(chatId,en?"No pending duel found.":"نبرد درانتظاری برای تو پیدا نشد.",env);return true;}
 if(b.expires_at<=dateUtc()){await run(env.DB.prepare("UPDATE anime_group_battles SET status='expired',updated_at=? WHERE battle_id=? AND status='waiting'").bind(dateUtc(),b.battle_id));await groupReply(chatId,en?"Challenge expired.":"مهلت چالش تمام شده است.",env);return true;}
 const r=await run(env.DB.prepare("UPDATE anime_group_battles SET status='active',turn_user_id=challenger_user_id,revision=revision+1,expires_at=?,updated_at=? WHERE battle_id=? AND status='waiting' AND opponent_user_id=? AND expires_at>?").bind(new Date(Date.now()+1800000).toISOString(),dateUtc(),b.battle_id,userId,dateUtc()));
 await groupReply(chatId,r.meta.changes?(en?"Accepted! Challenger starts.":"چالش پذیرفته شد! چالش‌دهنده شروع می‌کند.")+" /strike "+b.battle_code:(en?"Already accepted or expired.":"این نبرد قبلاً پذیرفته شده یا منقضی شده است."),env);return true;
}
async function strikeAnimeGroupDuel(msg,chatId,userId,args,env,en){
 const code=String(args[0]||"").toUpperCase();
 const b=await first(env.DB.prepare("SELECT b.*,ca.character_name_fa ca_fa,ca.character_name_en ca_en,cb.character_name_fa cb_fa,cb.character_name_en cb_en FROM anime_group_battles b JOIN anime_character_catalog ca ON ca.character_id=b.challenger_character_id JOIN anime_character_catalog cb ON cb.character_id=b.opponent_character_id WHERE b.battle_code=? AND b.chat_id=?").bind(code,chatId));
 if(!b){await groupReply(chatId,en?"Duel not found.":"نبرد پیدا نشد.",env);return true;}
 if(b.status!=="active"){await groupReply(chatId,en?"Duel is not active.":"نبرد فعال نیست.",env);return true;}
 if(b.expires_at<=dateUtc()){await run(env.DB.prepare("UPDATE anime_group_battles SET status='expired',updated_at=? WHERE battle_id=? AND status='active'").bind(dateUtc(),b.battle_id));await groupReply(chatId,en?"Duel expired.":"زمان نبرد تمام شده است.",env);return true;}
 if(String(b.turn_user_id)!==userId){await groupReply(chatId,en?"Not your turn.":"الان نوبت تو نیست.",env);return true;}
 const a=userId===b.challenger_user_id,defenderHp=Number(a?b.opponent_hp:b.challenger_hp);
 const hit=resolveCombatTurn({attackerHp:Number(a?b.challenger_hp:b.opponent_hp),defenderHp,attackerPower:Number(a?b.challenger_power:b.opponent_power),defenderPower:Number(a?b.opponent_power:b.challenger_power),randomInt:secureRandomInt});
 const rev=Number(b.revision)+1,winner=hit.defeated?userId:null,status=hit.defeated?"completed":"active";
 const hpA=a?Number(b.challenger_hp):hit.defender_hp,hpB=a?hit.defender_hp:Number(b.opponent_hp),nextTurn=hit.defeated?null:(a?b.opponent_user_id:b.challenger_user_id);
 const requestId=String(chatId)+":"+String(msg.message_id);
 const results=await env.DB.batch([
  env.DB.prepare("UPDATE anime_group_battles SET challenger_hp=?,opponent_hp=?,turn_user_id=?,status=?,winner_user_id=?,revision=revision+1,updated_at=? WHERE battle_id=? AND status='active' AND turn_user_id=? AND revision=?").bind(hpA,hpB,nextTurn,status,winner,dateUtc(),b.battle_id,userId,Number(b.revision)),
  env.DB.prepare("INSERT OR IGNORE INTO anime_group_battle_events(event_id,battle_id,request_id,revision,actor_user_id,action_code,damage,defender_hp_after) SELECT ?,battle_id,?,?,?,'strike',?,? FROM anime_group_battles WHERE battle_id=? AND revision=?").bind(crypto.randomUUID(),b.battle_id,requestId,rev,userId,hit.damage,hit.defender_hp,b.battle_id,rev),
  env.DB.prepare("INSERT OR IGNORE INTO anime_group_battle_rewards(battle_id,telegram_user_id,xp_delta) SELECT battle_id,challenger_user_id,CASE WHEN winner_user_id=challenger_user_id THEN 35 ELSE 20 END FROM anime_group_battles WHERE battle_id=? AND status='completed' UNION ALL SELECT battle_id,opponent_user_id,CASE WHEN winner_user_id=opponent_user_id THEN 35 ELSE 20 END FROM anime_group_battles WHERE battle_id=? AND status='completed'").bind(b.battle_id,b.battle_id),
  env.DB.prepare("INSERT OR IGNORE INTO game_clan_war_actions(war_id,telegram_user_id,action_date,clan_id) SELECT b.war_id,b.winner_user_id,date('now'),m.clan_id FROM anime_group_battles b JOIN game_clan_wars w ON w.war_id=b.war_id AND w.status='active' AND w.ends_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') JOIN game_clan_members m ON m.telegram_user_id=b.winner_user_id AND m.clan_id IN (w.clan_a_id,w.clan_b_id) WHERE b.battle_id=? AND b.status='completed' AND b.battle_mode='clan_war' AND b.winner_user_id IS NOT NULL").bind(b.battle_id)
 ]);
 if(!results[0]?.meta?.changes){await groupReply(chatId,en?"Turn already processed. Use /battle "+code+".":"این نوبت قبلاً ثبت شده؛ وضعیت را با /battle "+code+" ببین.",env);return true;}
 const attacker=a?b.ca_fa:b.cb_fa,defender=a?b.cb_fa:b.ca_fa;
 if(hit.defeated)await groupReply(chatId,"🏆 "+(en?"Winner: ":"برنده: ")+attacker+" · "+hit.damage+" "+(en?"damage":"آسیب")+"\n"+(en?"Rewards: winner +35 XP, opponent +20 XP.":"پاداش: برنده ۳۵ تجربه و حریف ۲۰ تجربه."),env);
 else await groupReply(chatId,"⚔️ "+attacker+" → "+defender+" · "+hit.damage+" "+(en?"damage":"آسیب")+(hit.critical?(en?" · CRITICAL":" · ضربه بحرانی"):"")+"\n"+(en?"Defender HP: ":"جان حریف: ")+hit.defender_hp+"\n"+(en?"Next turn: ":"نوبت بعد: ")+(a?b.cb_en:b.ca_en)+"\n/battle "+code,env);
 return true;
}
async function showAnimeGroupBattle(msg,chatId,userId,args,env,en){
 const code=String(args[0]||"").toUpperCase();
 const b=code?await first(env.DB.prepare("SELECT b.*,ca.character_name_fa ca_fa,cb.character_name_fa cb_fa FROM anime_group_battles b JOIN anime_character_catalog ca ON ca.character_id=b.challenger_character_id JOIN anime_character_catalog cb ON cb.character_id=b.opponent_character_id WHERE b.battle_code=? AND b.chat_id=?").bind(code,chatId)):await first(env.DB.prepare("SELECT b.*,ca.character_name_fa ca_fa,cb.character_name_fa cb_fa FROM anime_group_battles b JOIN anime_character_catalog ca ON ca.character_id=b.challenger_character_id JOIN anime_character_catalog cb ON cb.character_id=b.opponent_character_id WHERE b.chat_id=? AND (b.challenger_user_id=? OR b.opponent_user_id=?) ORDER BY b.created_at DESC LIMIT 1").bind(chatId,userId,userId));
 if(!b){await groupReply(chatId,en?"No duel found.":"نبردی پیدا نشد.",env);return true;}
 const state={waiting:en?"WAITING":"در انتظار",active:en?"ACTIVE":"در حال نبرد",completed:en?"COMPLETED":"پایان‌یافته",expired:en?"EXPIRED":"منقضی",declined:en?"DECLINED":"ردشده"}[b.status]||b.status;
 await groupReply(chatId,"⚔️ "+state+" · "+b.battle_code+"\n"+b.ca_fa+" "+b.challenger_hp+"/"+b.challenger_max_hp+"\n"+b.cb_fa+" "+b.opponent_hp+"/"+b.opponent_max_hp+(b.status==="waiting"?"\n/accept "+b.battle_code:"")+(b.status==="active"?"\n/strike "+b.battle_code:"")+(b.winner_user_id?"\n"+(en?"Winner ID: ":"شناسه برنده: ")+b.winner_user_id:""),env);return true;
}

function arenaToken() { return crypto.randomUUID().replace(/-/g,"").slice(0,10); }
function arenaSeed() { return secureRandomInt(0x7fffffff); }
async function arenaPlayers(roomId,env) {
 return await rows(env.DB.prepare(
  "SELECT p.*,COALESCE(g.display_name,'') display_name,c.art_asset_url FROM anime_arena_players p JOIN game_profiles g ON g.telegram_user_id=p.telegram_user_id JOIN anime_character_catalog c ON c.character_id=p.character_id WHERE p.room_id=? ORDER BY p.joined_at,p.telegram_user_id"
 ).bind(roomId));
}
async function arenaRoomByCode(code,chatId,env) {
 return await first(env.DB.prepare("SELECT * FROM anime_arena_rooms WHERE arena_code=? AND chat_id=? LIMIT 1").bind(code,chatId));
}
function safeArenaImageUrl(value) { try { const url=new URL(String(value||'')); return url.protocol==='https:'&&url.href.length<=1000?url.href:''; } catch { return ''; } }
function arenaHealthBar(hp,maxHp) {
 const total=10,filled=Math.max(0,Math.min(total,Math.round(Number(hp)*total/Math.max(1,Number(maxHp)))));
 return "█".repeat(filled)+"░".repeat(total-filled);
}
function arenaKeyboard(room,players) {
 const living=players.filter(p=>Number(p.is_alive)===1);
 const rows=[];
 for(const target of living){
  const buttons=[];
  for(const action of ["attack","special"]){
   buttons.push({text:(action==="attack"?"⚔️ ":"✦ ")+String(target.display_name||target.character_name||"بازیکن").slice(0,16),callback_data:"sw4g_arena:"+room.arena_code+":"+room.round_no+":"+action+":"+target.player_token});
  }
  rows.push(buttons);
 }
 rows.push([{text:"🛡 دفاع و بازیابی انرژی",callback_data:"sw4g_arena:"+room.arena_code+":"+room.round_no+":guard:-"}]);
 return {inline_keyboard:rows};
}
function arenaBoardText(room,players,locked,recentEvents=[]) {
 const title=room.status==="lobby"?"⚔️ SW4G GROUP ARENA · LOBBY":
  room.status==="selecting"?"⚡ SW4G ARENA · ROUND "+room.round_no:
  room.status==="resolving"?"✦ SW4G ARENA · RESOLVING":
  room.status==="completed"?"🏆 SW4G ARENA · FINISHED":room.status==="cancelled"?"⛔ SW4G ARENA · CANCELLED":room.status==="expired"?"⌛ SW4G ARENA · EXPIRED":"⚔️ SW4G ARENA";
 const lines=[title,"━━━━━━━━━━━━━━━━━━"];
 if(room.status==="lobby"){
  lines.push("بازیکنان: "+players.length+" / 8","برای ورود: /join "+room.arena_code,"شروع توسط سازنده: /startarena "+room.arena_code,"کد آرنا: "+room.arena_code);
 } else {
  lines.push("بازیکنان زنده: "+players.filter(p=>Number(p.is_alive)===1).length+" / "+players.length);
  if(room.status==="selecting") lines.push("انتخاب‌های قفل‌شده: "+locked+" / "+players.filter(p=>Number(p.is_alive)===1).length);
  for(const p of players){
   const name=String(p.display_name||p.character_name||p.telegram_user_id).slice(0,22);
   const state=Number(p.is_alive)===1?"":" · حذف‌شده";
   lines.push((Number(p.is_alive)===1?"🟢 ":"⚫ ")+name+" | "+p.character_name+" ["+p.tier_code.toUpperCase()+"]"+state);
   lines.push(arenaHealthBar(p.hp,p.max_hp)+" "+p.hp+"/"+p.max_hp+" HP · "+p.energy+" EN");
  }
  if(recentEvents.length){
   lines.push("━━━━━━━━━━━━━━━━━━","📜 گزارش راند قبل");
   for(const e of recentEvents.slice(-8)){
    const actor=String(e.actor_name||e.actor_user_id).slice(0,18);
    const target=e.target_name?String(e.target_name).slice(0,18):"";
    if(e.action_code==="guard") lines.push("🛡 "+actor+" حالت دفاع گرفت");
    else if(e.text_code==="target_evaded") lines.push("💨 حرکت "+actor+" به هدف نرسید");
    else lines.push((e.action_code==="special"?"✦ ":"⚔️ ")+actor+(target?" → "+target:"")+" · "+e.damage+" آسیب"+(e.critical?" · CRIT":"")+(e.text_code==="knockout"?" · K.O.":""));
   }
  }
  if(room.status==="selecting") lines.push("━━━━━━━━━━━━━━━━━━","حرکتت را با دکمه‌ها انتخاب کن؛ انتخاب‌ها تا پایان راند مخفی می‌مانند.");
  if(room.status==="completed") lines.push("━━━━━━━━━━━━━━━━━━","برنده: "+(players.find(p=>p.telegram_user_id===room.winner_user_id)?.display_name||"بدون برنده"));
 }
 return lines.join("\n").slice(0,3900);
}
async function refreshArenaBoard(roomId,env) {
 let room=await first(env.DB.prepare("SELECT * FROM anime_arena_rooms WHERE room_id=?").bind(roomId));
 if(!room)return null;
 if(room.status==="lobby"&&room.expires_at<=dateUtc()){
  await run(env.DB.prepare("UPDATE anime_arena_rooms SET status='expired',revision=revision+1,updated_at=? WHERE room_id=? AND status='lobby'").bind(dateUtc(),roomId));
  room=await first(env.DB.prepare("SELECT * FROM anime_arena_rooms WHERE room_id=?").bind(roomId));
 }
 if(room.status==="selecting"&&room.expires_at<=dateUtc()){
  const living=await rows(env.DB.prepare("SELECT telegram_user_id FROM anime_arena_players WHERE room_id=? AND is_alive=1").bind(roomId));
  const locked=await rows(env.DB.prepare("SELECT telegram_user_id FROM anime_arena_actions WHERE room_id=? AND round_no=?").bind(roomId,room.round_no));
  const lockedIds=new Set(locked.map(row=>String(row.telegram_user_id)));
  const timeoutBatch=living.filter(player=>!lockedIds.has(String(player.telegram_user_id))).map(player=>
   env.DB.prepare("INSERT OR IGNORE INTO anime_arena_actions(room_id,round_no,telegram_user_id,action_code,target_token,request_id) VALUES(?,?,?,'guard',NULL,?)")
    .bind(roomId,room.round_no,player.telegram_user_id,"timeout:"+roomId+":"+room.round_no+":"+player.telegram_user_id)
  );
  timeoutBatch.push(env.DB.prepare(
   "UPDATE anime_arena_rooms SET status='resolving',revision=revision+1,updated_at=? " +
   "WHERE room_id=? AND status='selecting' AND expires_at<=? " +
   "AND (SELECT COUNT(*) FROM anime_arena_actions WHERE room_id=? AND round_no=anime_arena_rooms.round_no) >= " +
   "(SELECT COUNT(*) FROM anime_arena_players WHERE room_id=anime_arena_rooms.room_id AND is_alive=1)"
  ).bind(dateUtc(),roomId,dateUtc(),roomId));
  const timeoutResults=await env.DB.batch(timeoutBatch);
  if(timeoutResults[timeoutResults.length-1]?.meta?.changes) await resolveArenaRoom(roomId,env);
  room=await first(env.DB.prepare("SELECT * FROM anime_arena_rooms WHERE room_id=?").bind(roomId));
 }
 if(room.status==="resolving"){
  await resolveArenaRoom(roomId,env);
  room=await first(env.DB.prepare("SELECT * FROM anime_arena_rooms WHERE room_id=?").bind(roomId));
 }
 const players=await arenaPlayers(roomId,env);
 const actions=room.status==="selecting"?await rows(env.DB.prepare("SELECT telegram_user_id FROM anime_arena_actions WHERE room_id=? AND round_no=?").bind(roomId,room.round_no)):[];
 const recent=room.round_no>0?await rows(env.DB.prepare(
  "SELECT e.*,a.display_name actor_name,t.display_name target_name FROM anime_arena_events e JOIN game_profiles a ON a.telegram_user_id=e.actor_user_id LEFT JOIN game_profiles t ON t.telegram_user_id=e.target_user_id WHERE e.room_id=? AND e.round_no=? ORDER BY e.sequence_no"
 ).bind(roomId,room.status==="selecting"?Number(room.round_no)-1:Number(room.round_no))):[];
 const text=arenaBoardText(room,players,actions.length,recent);
 const markup=room.status==="selecting"?arenaKeyboard(room,players):{inline_keyboard:[]};
 const visualActor=recent.length?players.find(p=>p.telegram_user_id===recent[recent.length-1].actor_user_id):null;
 const visualPlayer=safeArenaImageUrl(visualActor?.art_asset_url)?visualActor:players.find(p=>safeArenaImageUrl(p.art_asset_url));
 const imageUrl=safeArenaImageUrl(visualPlayer?.art_asset_url);
 if(imageUrl&&(!room.current_art_url||room.current_art_url!==imageUrl)){
  if(room.image_message_id){
   try{
    await telegramCall(env.TELEGRAM_BOT_TOKEN,"editMessageMedia",{chat_id:room.chat_id,message_id:Number(room.image_message_id),media:{type:"photo",media:imageUrl,caption:"⚡ SW4G ARENA · "+(room.status==="selecting"?"ROUND "+room.round_no:room.status.toUpperCase())}});
    await run(env.DB.prepare("UPDATE anime_arena_rooms SET current_art_url=?,updated_at=? WHERE room_id=?").bind(imageUrl,dateUtc(),roomId));
   }catch{}
  }else{
   try{
    const photo=await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendPhoto",{chat_id:room.chat_id,photo:imageUrl,caption:"⚔️ SW4G GROUP ARENA · "+room.arena_code});
    await run(env.DB.prepare("UPDATE anime_arena_rooms SET image_message_id=?,current_art_url=?,updated_at=? WHERE room_id=?").bind(Number(photo.message_id),imageUrl,dateUtc(),roomId));
    room.image_message_id=Number(photo.message_id);room.current_art_url=imageUrl;
   }catch{}
  }
 }
 if(room.message_id){
  try{
   await telegramCall(env.TELEGRAM_BOT_TOKEN,"editMessageText",{chat_id:room.chat_id,message_id:Number(room.message_id),text,reply_markup:markup});
  }catch{}
  return room;
 }
 const sent=await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:room.chat_id,text,reply_markup:markup});
 await run(env.DB.prepare("UPDATE anime_arena_rooms SET message_id=?,updated_at=? WHERE room_id=?").bind(Number(sent.message_id),dateUtc(),roomId));
 return {...room,message_id:Number(sent.message_id)};
}
async function sweepExpiredArenaRooms(env) {
 const due=await rows(env.DB.prepare(
  "SELECT room_id FROM anime_arena_rooms WHERE status IN ('lobby','selecting') AND expires_at<=? ORDER BY expires_at LIMIT 50"
 ).bind(dateUtc()));
 for(const item of due){
  try{await refreshArenaBoard(item.room_id,env);}catch{}
 }
}

async function resolveArenaRoom(roomId,env) {
 const room=await first(env.DB.prepare("SELECT * FROM anime_arena_rooms WHERE room_id=? AND status='resolving'").bind(roomId));
 if(!room)return false;
 const players=await arenaPlayers(roomId,env);
 const actions=await rows(env.DB.prepare("SELECT telegram_user_id user_id,action_code,target_token FROM anime_arena_actions WHERE room_id=? AND round_no=? ORDER BY telegram_user_id").bind(roomId,room.round_no));
 if(actions.length!==players.filter(p=>Number(p.is_alive)===1).length)return false;
 const result=resolveArenaRound({
  players:players.map(p=>({user_id:p.telegram_user_id,token:p.player_token,hp:Number(p.hp),max_hp:Number(p.max_hp),power:Number(p.power),speed:Number(p.speed),energy:Number(p.energy),alive:Number(p.is_alive)})),
  actions,
  seed:Number(room.round_seed)
 });
 const statements=[];
 for(const p of result.players){
  statements.push(env.DB.prepare("UPDATE anime_arena_players SET hp=?,energy=?,is_alive=? WHERE room_id=? AND telegram_user_id=?").bind(p.hp,p.energy,p.alive,roomId,p.user_id));
 }
 for(const e of result.events){
  statements.push(env.DB.prepare("INSERT OR IGNORE INTO anime_arena_events(event_id,room_id,round_no,sequence_no,actor_user_id,target_user_id,action_code,damage,critical,target_hp_after,text_code) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
   .bind(crypto.randomUUID(),roomId,room.round_no,e.sequence,e.actor_user_id,e.target_user_id,e.action_code,e.damage,e.critical?1:0,e.target_hp_after,e.text_code));
 }
 if(result.completed){
  statements.push(env.DB.prepare("INSERT OR IGNORE INTO anime_arena_rewards(room_id,telegram_user_id,xp_delta) SELECT room_id,telegram_user_id,CASE WHEN ? IS NOT NULL AND telegram_user_id=? THEN 60 ELSE 30 END FROM anime_arena_players WHERE room_id=?")
   .bind(result.winner_user_id,result.winner_user_id,roomId));
  statements.push(env.DB.prepare("UPDATE anime_arena_rooms SET status='completed',winner_user_id=?,revision=revision+1,updated_at=? WHERE room_id=? AND status='resolving' AND round_no=?")
   .bind(result.winner_user_id,dateUtc(),roomId,room.round_no));
 }else{
  statements.push(env.DB.prepare("UPDATE anime_arena_rooms SET status='selecting',round_no=round_no+1,round_seed=?,revision=revision+1,expires_at=?,updated_at=? WHERE room_id=? AND status='resolving' AND round_no=?")
   .bind(arenaSeed(),new Date(Date.now()+90000).toISOString(),dateUtc(),roomId,room.round_no));
 }
 await env.DB.batch(statements);
 return true;
}
async function createGroupArena(msg,chatId,userId,env,en) {
 const existing=await first(env.DB.prepare("SELECT room_id,arena_code FROM anime_arena_rooms WHERE chat_id=? AND status IN ('lobby','selecting','resolving') LIMIT 1").bind(chatId));
 if(existing){const active=await refreshArenaBoard(existing.room_id,env);if(active&&!["expired","cancelled","completed"].includes(active.status))return true;}
 const user=msg.from||{};
 await ensureGameProfile({id:userId,username:user.username||null,firstName:user.first_name||"",lastName:user.last_name||""},env);
 const fighter=await strongestAnimeCombatant(userId,env);
 if(!fighter){await groupReply(chatId,en?"Use /summon first to get your fighter.":"اول با دستور /summon یک کاراکتر دریافت کن.",env);return true;}
 const roomId=crypto.randomUUID(),code=crypto.randomUUID().replace(/-/g,"").slice(0,8).toUpperCase();
 const expires=new Date(Date.now()+600000).toISOString(),playerToken=arenaToken();
 const speed=Math.min(1000,100+fighter.progress.level*2+Math.floor(fighter.stats.power/10));
 try{
  await env.DB.batch([
   env.DB.prepare("INSERT INTO anime_arena_rooms(room_id,arena_code,chat_id,host_user_id,mode,status,max_players,round_seed,expires_at) VALUES(?,?,?,?,'free_for_all','lobby',8,?,?)").bind(roomId,code,chatId,userId,arenaSeed(),expires),
   env.DB.prepare("INSERT INTO anime_arena_players(room_id,telegram_user_id,player_token,character_id,character_name,tier_code,hp,max_hp,power,speed,energy,is_alive) VALUES(?,?,?,?,?,?,?,?,?,?,60,1)")
    .bind(roomId,userId,playerToken,fighter.character.character_id,fighter.character.character_name_fa,fighter.character.tier_code,fighter.stats.max_hp,fighter.stats.max_hp,fighter.stats.power,speed)
  ]);
 }catch{
  const raced=await first(env.DB.prepare("SELECT room_id FROM anime_arena_rooms WHERE chat_id=? AND status IN ('lobby','selecting','resolving') LIMIT 1").bind(chatId));
  if(raced)await refreshArenaBoard(raced.room_id,env);
  else await groupReply(chatId,en?"Arena could not be created.":"ساخت آرنا انجام نشد؛ دوباره تلاش کن.",env);
  return true;
 }
 await refreshArenaBoard(roomId,env);
 return true;
}
async function joinGroupArena(msg,chatId,userId,args,env,en) {
 const code=String(args[0]||"").toUpperCase(),room=await arenaRoomByCode(code,chatId,env);
 if(!room||room.status!=="lobby"||room.expires_at<=dateUtc()){await groupReply(chatId,en?"Lobby not found or no longer joinable.":"لابی پیدا نشد یا مهلت ورود تمام شده است.",env);return true;}
 const user=msg.from||{};
 await ensureGameProfile({id:userId,username:user.username||null,firstName:user.first_name||"",lastName:user.last_name||""},env);
 const fighter=await strongestAnimeCombatant(userId,env);
 if(!fighter){await groupReply(chatId,en?"Get a character first with /summon.":"اول با /summon کاراکتر بگیر.",env);return true;}
 const playerToken=arenaToken(),speed=Math.min(1000,100+fighter.progress.level*2+Math.floor(fighter.stats.power/10));
 try{
  const inserted=await run(env.DB.prepare(
   "INSERT INTO anime_arena_players(room_id,telegram_user_id,player_token,character_id,character_name,tier_code,hp,max_hp,power,speed,energy,is_alive) SELECT ?,?,?,?,?,?,?,?,?,?,60,1 WHERE EXISTS(SELECT 1 FROM anime_arena_rooms WHERE room_id=? AND status='lobby' AND expires_at>?) AND (SELECT COUNT(*) FROM anime_arena_players WHERE room_id=?)<8"
  ).bind(room.room_id,userId,playerToken,fighter.character.character_id,fighter.character.character_name_fa,fighter.character.tier_code,fighter.stats.max_hp,fighter.stats.max_hp,fighter.stats.power,speed,room.room_id,dateUtc(),room.room_id));
  if(!inserted.meta.changes){await groupReply(chatId,en?"Lobby is full or has started.":"ظرفیت لابی پر شده یا نبرد شروع شده است.",env);return true;}
 }catch{
  await groupReply(chatId,en?"You are already in this lobby or it is full.":"قبلاً وارد این آرنا شده‌ای یا ظرفیت آن تکمیل است.",env);return true;
 }
 await refreshArenaBoard(room.room_id,env);
 return true;
}
async function startGroupArena(msg,chatId,userId,args,env,en) {
 const room=await arenaRoomByCode(String(args[0]||"").toUpperCase(),chatId,env);
 if(!room||room.status!=="lobby"||room.expires_at<=dateUtc()){await groupReply(chatId,en?"Lobby not found or expired.":"لابی پیدا نشد یا منقضی شده است.",env);return true;}
 if(room.host_user_id!==userId){await groupReply(chatId,en?"Only the arena host can start.":"فقط سازندهٔ آرنا می‌تواند بازی را شروع کند.",env);return true;}
 const count=await first(env.DB.prepare("SELECT COUNT(*) total FROM anime_arena_players WHERE room_id=?").bind(room.room_id));
 if(Number(count?.total||0)<2){await groupReply(chatId,en?"At least two players are required.":"برای شروع حداقل دو بازیکن لازم است.",env);return true;}
 const started=await run(env.DB.prepare("UPDATE anime_arena_rooms SET status='selecting',round_no=1,round_seed=?,revision=revision+1,expires_at=?,updated_at=? WHERE room_id=? AND status='lobby' AND host_user_id=?")
  .bind(arenaSeed(),new Date(Date.now()+90000).toISOString(),dateUtc(),room.room_id,userId));
 if(!started.meta.changes){await groupReply(chatId,en?"Arena has already started.":"آرنا قبلاً شروع شده است.",env);return true;}
 await refreshArenaBoard(room.room_id,env);
 return true;
}
async function leaveGroupArena(msg,chatId,userId,args,env,en) {
 const room=await arenaRoomByCode(String(args[0]||"").toUpperCase(),chatId,env);
 if(!room||room.status!=="lobby"){await groupReply(chatId,en?"You can only leave an open lobby.":"فقط از لابیِ شروع‌نشده می‌توان خارج شد.",env);return true;}
 const player=await first(env.DB.prepare("SELECT telegram_user_id FROM anime_arena_players WHERE room_id=? AND telegram_user_id=?").bind(room.room_id,userId));
 if(!player){await groupReply(chatId,en?"You are not in this lobby.":"عضو این لابی نیستی.",env);return true;}
 if(room.host_user_id===userId){
  await run(env.DB.prepare("UPDATE anime_arena_rooms SET status='cancelled',revision=revision+1,updated_at=? WHERE room_id=? AND status='lobby'").bind(dateUtc(),room.room_id));
 }else{
  await run(env.DB.prepare("DELETE FROM anime_arena_players WHERE room_id=? AND telegram_user_id=?").bind(room.room_id,userId));
 }
 await refreshArenaBoard(room.room_id,env);
 return true;
}
async function handleArenaCallback(q,env) {
 const data=String(q.data||"");
 const match=data.match(/^sw4g_arena:([A-Z0-9]{8}):(\d{1,4}):(attack|special|guard):([A-Za-z0-9_-]{8,16}|-)$/);
 if(!match){await telegramCall(env.TELEGRAM_BOT_TOKEN,"answerCallbackQuery",{callback_query_id:q.id,text:"دکمه معتبر نیست.",show_alert:true});return true;}
 const [,code,roundText,action,targetToken]=match;
 const chatId=String(q.message.chat.id),userId=String(q.from?.id||""),round=Number(roundText);
 let room=await arenaRoomByCode(code,chatId,env);
 if(room?.status==="selecting"&&room.expires_at<=dateUtc()){
  await refreshArenaBoard(room.room_id,env);
  room=await arenaRoomByCode(code,chatId,env);
 }
 if(!room||room.status!=="selecting"||room.expires_at<=dateUtc()||Number(room.round_no)!==round||Number(room.message_id)!==Number(q.message.message_id)){
  await telegramCall(env.TELEGRAM_BOT_TOKEN,"answerCallbackQuery",{callback_query_id:q.id,text:"این نوبت دیگر فعال نیست.",show_alert:true});return true;
 }
 const player=await first(env.DB.prepare("SELECT * FROM anime_arena_players WHERE room_id=? AND telegram_user_id=? AND is_alive=1").bind(room.room_id,userId));
 if(!player){await telegramCall(env.TELEGRAM_BOT_TOKEN,"answerCallbackQuery",{callback_query_id:q.id,text:"این حرکت برای بازیکن تو نیست.",show_alert:true});return true;}
 if(action!=="guard"){
  const target=await first(env.DB.prepare("SELECT telegram_user_id FROM anime_arena_players WHERE room_id=? AND player_token=? AND is_alive=1").bind(room.room_id,targetToken));
  if(!target||target.telegram_user_id===userId){await telegramCall(env.TELEGRAM_BOT_TOKEN,"answerCallbackQuery",{callback_query_id:q.id,text:"هدف معتبر نیست.",show_alert:true});return true;}
 }else if(targetToken!=="-"){await telegramCall(env.TELEGRAM_BOT_TOKEN,"answerCallbackQuery",{callback_query_id:q.id,text:"حرکت دفاعی نامعتبر است.",show_alert:true});return true;}
 const inserted=await run(env.DB.prepare(
  "INSERT OR IGNORE INTO anime_arena_actions(room_id,round_no,telegram_user_id,action_code,target_token,request_id) " +
  "SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM anime_arena_rooms WHERE room_id=? AND status='selecting' AND round_no=? AND expires_at>?)"
 ).bind(room.room_id,round,userId,action,action==="guard"?null:targetToken,String(q.id),room.room_id,round,dateUtc()));
 if(!inserted.meta.changes){await telegramCall(env.TELEGRAM_BOT_TOKEN,"answerCallbackQuery",{callback_query_id:q.id,text:"این نوبت بسته شده یا حرکتت قبلاً ثبت شده است.",show_alert:true});return true;}
 await telegramCall(env.TELEGRAM_BOT_TOKEN,"answerCallbackQuery",{callback_query_id:q.id,text:"حرکت ثبت شد و مخفی می‌ماند."});
 const counts=await first(env.DB.prepare("SELECT (SELECT COUNT(*) FROM anime_arena_players WHERE room_id=? AND is_alive=1) alive,(SELECT COUNT(*) FROM anime_arena_actions WHERE room_id=? AND round_no=?) locked")
  .bind(room.room_id,room.room_id,round));
 if(Number(counts?.locked||0)>=Number(counts?.alive||0)){
  const claim=await run(env.DB.prepare("UPDATE anime_arena_rooms SET status='resolving',revision=revision+1,updated_at=? WHERE room_id=? AND status='selecting' AND round_no=?").bind(dateUtc(),room.room_id,round));
  if(claim.meta.changes){
   await telegramCall(env.TELEGRAM_BOT_TOKEN,"editMessageText",{chat_id:room.chat_id,message_id:Number(room.message_id),text:"⚡ همهٔ انتخاب‌ها قفل شدند.\n✦ ترتیب سرعت محاسبه می‌شود..."}).catch(()=>{});
   await resolveArenaRoom(room.room_id,env);
  }
 }
 await refreshArenaBoard(room.room_id,env);
 return true;
}

async function groupCallback(q,env){
 if(!q?.message||!isGroupChat(q.message.chat))return false;
 const data=String(q.data||"");
 if(data.startsWith("sw4g_arena:")){
  try{return await handleArenaCallback(q,env);}
  catch{await telegramCall(env.TELEGRAM_BOT_TOKEN,"answerCallbackQuery",{callback_query_id:q.id,text:"خطا در ثبت حرکت؛ دوباره وضعیت آرنا را بررسی کن.",show_alert:true}).catch(()=>{});return true;}
 }
 if(!data.startsWith("sw4g_lang:"))return false;
 const chatId=String(q.message.chat.id),userId=String(q.from?.id||""),lang=data.slice(10);
 if(!["fa","en"].includes(lang))return true;
 if(!(await groupOwner(chatId,userId,env))){await telegramCall(env.TELEGRAM_BOT_TOKEN,"answerCallbackQuery",{callback_query_id:q.id,text:"Only the group owner can change language.",show_alert:true});return true;}
 await run(env.DB.prepare("UPDATE telegram_group_settings SET language=?,owner_user_id=?,updated_at=? WHERE chat_id=?").bind(lang,userId,dateUtc(),chatId));
 await telegramCall(env.TELEGRAM_BOT_TOKEN,"answerCallbackQuery",{callback_query_id:q.id,text:"Language updated"});
 await groupReply(chatId,lang==="fa"?"زبان بازی این گروه فارسی شد.":"This group's game language is now English.",env);
 return true;
}
async function groupCommand(msg,command,env){
 if(!isGroupChat(msg.chat))return false;
 const chatId=String(msg.chat.id),user=msg.from||{},userId=String(user.id||"");
 if(!userId)return false;
 const setting=await groupSettings(msg.chat,env),en=setting.language==="en";
 const args=String(msg.text||"").trim().split(/\s+/).slice(1);
 const profile={id:userId,username:user.username||null,firstName:user.first_name||"",lastName:user.last_name||""};
 const ensure=()=>ensureGameProfile(profile,env);
 if(command==="/language"){
  if(!(await groupOwner(chatId,userId,env))){await groupReply(chatId,en?"Only the group owner can change language.":"فقط مالک گروه می‌تواند زبان را تغییر دهد.",env);return true;}
  await groupReply(chatId,"🌐 زبان گروه / Group language",env,{inline_keyboard:[[{text:"🇮🇷 فارسی",callback_data:"sw4g_lang:fa"},{text:"🇬🇧 English",callback_data:"sw4g_lang:en"}]]});return true;
 }
 if(command==="/sw4g"){
  if(!(await groupOwner(chatId,userId,env))){await groupReply(chatId,en?"Only the group owner can activate SW4G.":"فقط مالک گروه می‌تواند بازی را فعال کند.",env);return true;}
  await run(env.DB.prepare("UPDATE telegram_group_settings SET game_enabled=1,owner_user_id=?,updated_at=? WHERE chat_id=?").bind(userId,dateUtc(),chatId));
  await groupReply(chatId,en?"⚔️ SW4G group arena activated! /upgrade /techniques /clan":"⚔️ آرنای گروهی SW4G فعال شد! /upgrade /techniques /clan",env);return true;
 }
 if(Number(setting.game_enabled)!==1){await groupReply(chatId,en?"SW4G is disabled here. Owner: /sw4g":"بازی در این گروه غیرفعال است. مالک گروه: /sw4g",env);return true;}
 if(command==="/daily"){
  await ensure();
  const day=new Date().toISOString().slice(0,10),ref="daily:"+userId+":"+day;
  const grant=await run(env.DB.prepare("INSERT OR IGNORE INTO game_upgrade_ledger(entry_ref,telegram_user_id,delta,reason,source_ref,metadata_json) VALUES(?,?,20,'mission_reward',?,?)").bind(ref,userId,ref,JSON.stringify({mission:"daily_group_checkin"})));
  if(grant.meta.changes) await run(env.DB.prepare("UPDATE game_profiles SET xp=xp+25,updated_at=? WHERE telegram_user_id=?").bind(dateUtc(),userId));
  const wallet=await first(env.DB.prepare("SELECT crystals FROM game_upgrade_wallets WHERE telegram_user_id=?").bind(userId));
  await groupReply(chatId,grant.meta.changes?(en?"🎁 Daily mission complete: +20 crystals, +25 XP. Balance: ":"🎁 مأموریت روزانه انجام شد: ۲۰ کریستال و ۲۵ تجربه گرفتی. موجودی: ")+Number(wallet?.crystals||0):(en?"Daily reward already claimed. Crystals: ":"پاداش امروز قبلاً دریافت شده. کریستال: ")+Number(wallet?.crystals||0),env);return true;
 }
 if(command==="/profile"){
  await ensure();const [p,w,c]=await Promise.all([first(env.DB.prepare("SELECT xp,elo,rank_code FROM game_profiles WHERE telegram_user_id=?").bind(userId)),first(env.DB.prepare("SELECT crystals FROM game_upgrade_wallets WHERE telegram_user_id=?").bind(userId)),first(env.DB.prepare("SELECT COUNT(*) total FROM anime_character_ownership WHERE telegram_user_id=?").bind(userId))]);
  const progress=getPlayerProgress(Number(p?.xp||0));
  await groupReply(chatId,en?"🏆 SW4G PROFILE\\nLevel: "+progress.level+" · XP: "+progress.xp+" / "+progress.total_xp_for_next_level+"\\nELO: "+Number(p?.elo||1000)+" · Rank: "+(p?.rank_code||"rookie")+"\\nCrystals: "+Number(w?.crystals||0)+" · Characters: "+Number(c?.total||0):"🏆 پروفایل SW4G\\nسطح بازیکن: "+progress.level+" · تجربه: "+progress.xp+" / "+progress.total_xp_for_next_level+"\\nامتیاز: "+Number(p?.elo||1000)+" · رتبه: "+(p?.rank_code||"rookie")+"\\nکریستال: "+Number(w?.crystals||0)+" · کاراکترها: "+Number(c?.total||0),env);return true;
 }
 if(command==="/level"){
  await ensure();const p=await first(env.DB.prepare("SELECT xp FROM game_profiles WHERE telegram_user_id=?").bind(userId)),v=getPlayerProgress(Number(p?.xp||0));
  await groupReply(chatId,en?"🎖 PLAYER LEVEL "+v.level+"/100 · XP "+v.xp+" / "+v.total_xp_for_next_level+" · "+v.progress_percent+"%":"🎖 سطح بازیکن "+v.level+" از ۱۰۰ · تجربه "+v.xp+" / "+v.total_xp_for_next_level+" · پیشرفت "+v.progress_percent+"٪",env);return true;
 }
 if(command==="/upgrade"){
  await ensure();
  const ch=await first(env.DB.prepare("SELECT c.character_id,c.character_name_fa,c.character_name_en,COALESCE(p.level,1) level FROM anime_character_ownership o JOIN anime_character_catalog c ON c.character_id=o.character_id LEFT JOIN anime_character_progression p ON p.telegram_user_id=o.telegram_user_id AND p.character_id=o.character_id WHERE o.telegram_user_id=? AND (?=\'\' OR c.character_id=?) ORDER BY o.acquired_at DESC LIMIT 1").bind(userId,String(args[0]||""),String(args[0]||"")));
  if(!ch){await groupReply(chatId,en?"Get a character first: /summon":"اول با /summon یک کاراکتر بگیر.",env);return true;}
  const level=Number(ch.level),cost=15+level*5,w=await first(env.DB.prepare("SELECT crystals FROM game_upgrade_wallets WHERE telegram_user_id=?").bind(userId));
  if(level>=100||Number(w?.crystals||0)<cost){await groupReply(chatId,en?(level>=100?"Maximum character level.":"Need "+cost+" crystals."):(level>=100?"سطح کاراکتر حداکثر است.":"کریستال لازم: "+cost),env);return true;}
  const ref=crypto.randomUUID();
  try{await env.DB.batch([
   env.DB.prepare("INSERT INTO game_upgrade_ledger(entry_ref,telegram_user_id,delta,reason,source_ref,metadata_json) VALUES(?,?,?,'character_upgrade',?,?)").bind("charup:"+ref,userId,-cost,ref,JSON.stringify({character_id:ch.character_id,to_level:level+1})),
   env.DB.prepare("INSERT INTO anime_character_progression(telegram_user_id,character_id,level) VALUES(?,?,1) ON CONFLICT(telegram_user_id,character_id) DO NOTHING").bind(userId,ch.character_id),
   env.DB.prepare("UPDATE anime_character_progression SET level=level+1,power_bonus=power_bonus+25,updated_at=? WHERE telegram_user_id=? AND character_id=? AND level<100").bind(dateUtc(),userId,ch.character_id)
  ]);await groupReply(chatId,en?ch.character_name_en+" upgraded to Lv."+(level+1)+" · Power +25":ch.character_name_fa+" به سطح "+(level+1)+" رسید · قدرت +۲۵",env);}
  catch{await groupReply(chatId,en?"Upgrade failed.":"ارتقا انجام نشد.",env);}return true;
 }
 if(command==="/equip"){
  await ensure();const code=String(args[0]||"").toLowerCase(),slot=Number(args[1]);
  if(!/^[a-z0-9-]{2,60}$/.test(code)||!Number.isInteger(slot)||slot<1||slot>4){await groupReply(chatId,en?"Usage: /equip CODE SLOT(1-4)":"روش: /equip کد تکنیک خانه ۱ تا ۴",env);return true;}
  const owned=await first(env.DB.prepare("SELECT technique_code FROM anime_player_techniques WHERE telegram_user_id=? AND technique_code=?").bind(userId,code));
  if(!owned){await groupReply(chatId,en?"Learn the technique first with /learn.":"اول تکنیک را با /learn یاد بگیر.",env);return true;}
  await env.DB.batch([env.DB.prepare("UPDATE anime_player_techniques SET equipped_slot=NULL,updated_at=? WHERE telegram_user_id=? AND equipped_slot=?").bind(dateUtc(),userId,slot),env.DB.prepare("UPDATE anime_player_techniques SET equipped_slot=?,updated_at=? WHERE telegram_user_id=? AND technique_code=?").bind(slot,dateUtc(),userId,code)]);
  await groupReply(chatId,en?"Technique equipped in slot "+slot+".":"تکنیک در خانهٔ "+slot+" مجهز شد.",env);return true;
 }
 if(command==="/techniques"){
  await ensure();const ts=await rows(env.DB.prepare("SELECT c.technique_code,c.name_fa,c.name_en,c.tier_code,c.crystal_cost,p.level,p.equipped_slot FROM anime_technique_catalog c LEFT JOIN anime_player_techniques p ON p.technique_code=c.technique_code AND p.telegram_user_id=? WHERE c.is_active=1 ORDER BY CASE c.tier_code WHEN 'mythic' THEN 1 WHEN 'legendary' THEN 2 WHEN 'epic' THEN 3 ELSE 4 END").bind(userId));
  await groupReply(chatId,(en?"⚡ TECHNIQUES":"⚡ تکنیک‌ها")+"\n"+ts.map(t=>(t.level?"✓ ":"◇ ")+(en?t.name_en:t.name_fa)+" ["+t.technique_code+"] · "+t.tier_code.toUpperCase()+" · "+(t.level?"Lv."+t.level:"Cost "+t.crystal_cost)+(t.equipped_slot?" · SLOT "+t.equipped_slot:"")).join("\n")+"\n"+(en?"/learn <code> · /techup <code>":"/learn کد · /techup کد"),env);return true;
 }
 if(command==="/learn"||command==="/techup"){
  await ensure();const code=String(args[0]||"").toLowerCase(),buy=command==="/learn";
  const t=await first(env.DB.prepare("SELECT * FROM anime_technique_catalog WHERE technique_code=? AND is_active=1").bind(code));
  const owned=await first(env.DB.prepare("SELECT level FROM anime_player_techniques WHERE telegram_user_id=? AND technique_code=?").bind(userId,code));
  if(!t|| (buy&&owned)||(!buy&&!owned)){await groupReply(chatId,en?"Invalid technique or ownership state. Use /techniques.":"تکنیک یا وضعیت مالکیت معتبر نیست. /techniques",env);return true;}
  const level=Number(owned?.level||0),cost=buy?Number(t.crystal_cost):Math.max(5,Math.ceil(Number(t.crystal_cost)*0.6*level));
  const w=await first(env.DB.prepare("SELECT crystals FROM game_upgrade_wallets WHERE telegram_user_id=?").bind(userId));
  if(Number(w?.crystals||0)<cost||(!buy&&level>=Number(t.max_level))){await groupReply(chatId,en?"Not enough crystals or max level reached.":"کریستال کافی نیست یا تکنیک به حداکثر سطح رسیده.",env);return true;}
  const ref=crypto.randomUUID(),reason=buy?"technique_purchase":"technique_upgrade";
  try{const batch=[env.DB.prepare("INSERT INTO game_upgrade_ledger(entry_ref,telegram_user_id,delta,reason,source_ref,metadata_json) VALUES(?,?,?,?,?,?)").bind("tech:"+ref,userId,-cost,reason,ref,JSON.stringify({technique_code:code,level:buy?1:level+1}))];
   batch.push(buy?env.DB.prepare("INSERT INTO anime_player_techniques(telegram_user_id,technique_code,level) VALUES(?,?,1)").bind(userId,code):env.DB.prepare("UPDATE anime_player_techniques SET level=level+1,updated_at=? WHERE telegram_user_id=? AND technique_code=?").bind(dateUtc(),userId,code));
   await env.DB.batch(batch);await groupReply(chatId,en?(buy?"Unlocked ":"Upgraded ")+t.name_en+" · "+t.tier_code.toUpperCase():"تکنیک "+t.name_fa+" "+(buy?"خریداری شد":"ارتقا یافت")+" · "+t.tier_code.toUpperCase(),env);
  }catch{await groupReply(chatId,en?"Transaction failed.":"تراکنش ناموفق بود.",env);}return true;
 }
 if(command==="/duel")return await createAnimeGroupDuel(msg,chatId,userId,env,en);
 if(command==="/accept")return await acceptAnimeGroupDuel(msg,chatId,userId,args,env,en);
 if(command==="/strike")return await strikeAnimeGroupDuel(msg,chatId,userId,args,env,en);
 if(command==="/battle")return await showAnimeGroupBattle(msg,chatId,userId,args,env,en);
 if(command==="/arena"){if(args[0]){const room=await arenaRoomByCode(String(args[0]).toUpperCase(),chatId,env);if(!room){await groupReply(chatId,en?"Arena code not found in this group.":"کد آرنا در این گروه پیدا نشد.",env);return true;}await refreshArenaBoard(room.room_id,env);return true;}return await createGroupArena(msg,chatId,userId,env,en);}
 if(command==="/join")return await joinGroupArena(msg,chatId,userId,args,env,en);
 if(command==="/startarena")return await startGroupArena(msg,chatId,userId,args,env,en);
 if(command==="/leavearena")return await leaveGroupArena(msg,chatId,userId,args,env,en);
 if(command==="/help"){await groupReply(chatId,en?"SW4G GROUP ARENA\\n/arena · /join CODE · /startarena CODE · /leavearena CODE\\n/level · /daily · /profile · /summon\\n/upgrade · /techniques · /learn CODE · /techup CODE · /equip CODE SLOT\\n/clan create NAME · /clan join CODE · /clanwar CODE\\nFor a duel, reply to a player with /duel, then /accept CODE and /strike CODE.":"راهنمای آرنای گروهی SW4G\\n/arena · /join کد · /startarena کد · /leavearena کد\\n/level · /daily · /profile · /summon\\n/upgrade · /techniques · /learn کد · /techup کد · /equip کد خانه\\n/clan create نام · /clan join کد · /clanwar کد\\nبرای دوئل، روی پیام بازیکن /duel بزن؛ سپس /accept کد و /strike کد.",env);return true;}
 if(command==="/clan"){
  await ensure();const action=String(args[0]||"");
  if(action==="create"){
   const name=args.slice(1).join(" ").trim().slice(0,32);if(name.length<2){await groupReply(chatId,en?"Usage: /clan create <name>":"روش: /clan create نام",env);return true;}
   const prior=await first(env.DB.prepare("SELECT c.clan_id FROM game_clans c JOIN game_clan_members m ON m.clan_id=c.clan_id WHERE c.chat_id=? AND m.telegram_user_id=?").bind(chatId,userId));
   if(prior){await groupReply(chatId,en?"You already have a clan here.":"از قبل عضو یک کلن هستی.",env);return true;}
   const id=crypto.randomUUID(),code=crypto.randomUUID().replace(/-/g,"").slice(0,7).toUpperCase();
   try{await env.DB.batch([env.DB.prepare("INSERT INTO game_clans(clan_id,chat_id,clan_code,clan_name,founder_user_id) VALUES(?,?,?,?,?)").bind(id,chatId,code,name,userId),env.DB.prepare("INSERT INTO game_clan_members(clan_id,telegram_user_id,role) VALUES(?,?,'leader')").bind(id,userId)]);await groupReply(chatId,en?"Clan "+name+" created. Join code: "+code:"کلن "+name+" ساخته شد. کد عضویت: "+code,env);}catch{await groupReply(chatId,en?"Clan name unavailable.":"این نام کلن قابل استفاده نیست.",env);}return true;
  }
  if(action==="join"){
   const c=await first(env.DB.prepare("SELECT clan_id,clan_name FROM game_clans WHERE chat_id=? AND clan_code=?").bind(chatId,String(args[1]||"").toUpperCase()));
   const prior=await first(env.DB.prepare("SELECT c.clan_id FROM game_clans c JOIN game_clan_members m ON m.clan_id=c.clan_id WHERE c.chat_id=? AND m.telegram_user_id=?").bind(chatId,userId));
   if(!c||prior){await groupReply(chatId,en?"Clan not found or you're already in one.":"کلن پیدا نشد یا از قبل عضو کلنی.",env);return true;}
   await run(env.DB.prepare("INSERT INTO game_clan_members(clan_id,telegram_user_id) VALUES(?,?)").bind(c.clan_id,userId));await groupReply(chatId,en?"Joined "+c.clan_name:"به کلن "+c.clan_name+" پیوستی.",env);return true;
  }
  const c=await first(env.DB.prepare("SELECT c.clan_name,c.clan_code,c.clan_level,COUNT(m.telegram_user_id) members FROM game_clans c JOIN game_clan_members m ON m.clan_id=c.clan_id WHERE c.chat_id=? AND m.telegram_user_id=? GROUP BY c.clan_id").bind(chatId,userId));
  await groupReply(chatId,c?(en?"Clan "+c.clan_name+" · Lv."+c.clan_level+" · "+c.members+" members · code "+c.clan_code:"کلن "+c.clan_name+" · سطح "+c.clan_level+" · "+c.members+" عضو · کد "+c.clan_code):(en?"Create: /clan create <name>":"ساخت کلن: /clan create نام"),env);return true;
 }
 if(command==="/clanwar"){
  await run(env.DB.prepare("UPDATE game_clan_wars SET status='completed' WHERE chat_id=? AND status='active' AND ends_at<=?").bind(chatId,dateUtc()));
  const own=await first(env.DB.prepare("SELECT c.clan_id,c.clan_name,m.role FROM game_clans c JOIN game_clan_members m ON m.clan_id=c.clan_id WHERE c.chat_id=? AND m.telegram_user_id=?").bind(chatId,userId));
  if(!args[0]){
   const w=own?await first(env.DB.prepare("SELECT w.score_a,w.score_b,w.ends_at,a.clan_name clan_a_name,b.clan_name clan_b_name FROM game_clan_wars w JOIN game_clans a ON a.clan_id=w.clan_a_id JOIN game_clans b ON b.clan_id=w.clan_b_id WHERE w.chat_id=? AND w.status='active' AND (w.clan_a_id=? OR w.clan_b_id=?) LIMIT 1").bind(chatId,own.clan_id,own.clan_id)):null;
   await groupReply(chatId,w?"⚔️ "+w.clan_a_name+" "+w.score_a+" : "+w.score_b+" "+w.clan_b_name+"\\n"+(en?"Ends: ":"پایان: ")+w.ends_at:(en?"No active war. Leader: /clanwar CODE":"جنگ فعالی نیست. رهبر کلن: /clanwar کد"),env);return true;
  }
  if(!own||!["leader","officer"].includes(own.role)){await groupReply(chatId,en?"Only a clan leader or officer can start a war.":"فقط رهبر یا افسر کلن می‌تواند جنگ را آغاز کند.",env);return true;}
  const rival=await first(env.DB.prepare("SELECT clan_id,clan_name FROM game_clans WHERE chat_id=? AND clan_code=?").bind(chatId,String(args[0]).toUpperCase()));
  const active=await first(env.DB.prepare("SELECT war_id FROM game_clan_wars WHERE chat_id=? AND status='active' AND ends_at>?").bind(chatId,dateUtc()));
  if(!rival||rival.clan_id===own.clan_id||active){await groupReply(chatId,en?"Invalid rival or another war is active.":"کلن حریف معتبر نیست یا جنگ دیگری فعال است.",env);return true;}
  const now=Date.now();await run(env.DB.prepare("INSERT INTO game_clan_wars(war_id,chat_id,clan_a_id,clan_b_id,status,starts_at,ends_at) VALUES(?,?,?,?,'active',?,?)").bind(crypto.randomUUID(),chatId,own.clan_id,rival.clan_id,new Date(now).toISOString(),new Date(now+86400000).toISOString()));
  await groupReply(chatId,en?"⚔️ 24-hour war started: "+own.clan_name+" vs "+rival.clan_name+". Reply to a rival member with /duel to fight.":"⚔️ جنگ ۲۴ ساعته آغاز شد: "+own.clan_name+" مقابل "+rival.clan_name+". برای نبرد، روی پیام عضو کلن حریف ریپلای کن و /duel بزن.",env);return true;
 }
 if(command==="/clanattack"){
  const own=await first(env.DB.prepare("SELECT c.clan_id FROM game_clans c JOIN game_clan_members m ON m.clan_id=c.clan_id WHERE c.chat_id=? AND m.telegram_user_id=?").bind(chatId,userId));
  const w=own?await first(env.DB.prepare("SELECT w.score_a,w.score_b,a.clan_name clan_a_name,b.clan_name clan_b_name FROM game_clan_wars w JOIN game_clans a ON a.clan_id=w.clan_a_id JOIN game_clans b ON b.clan_id=w.clan_b_id WHERE w.chat_id=? AND w.status='active' AND w.ends_at>? AND (w.clan_a_id=? OR w.clan_b_id=?) LIMIT 1").bind(chatId,dateUtc(),own.clan_id,own.clan_id)):null;
  await groupReply(chatId,w?(en?"War score: ":"نتیجه جنگ: ")+w.clan_a_name+" "+w.score_a+" : "+w.score_b+" "+w.clan_b_name+(en?". Win a clan-war /duel to score.":". برای امتیاز، نبرد /duel را در جنگ کلن ببر."):(en?"No active clan war.":"جنگ فعالی برای کلن تو وجود ندارد."),env);return true;
 }
 return false;
}

function secureRandomInt(max) {
  if (!Number.isSafeInteger(max) || max < 1 || max > 0x100000000) throw new RangeError("invalid_random_range");
  const range = 0x100000000;
  const limit = Math.floor(range / max) * max;
  const sample = new Uint32Array(1);
  do { crypto.getRandomValues(sample); } while (sample[0] >= limit);
  return sample[0] % max;
}

async function spinWheel(body, env) {
  try {
    const user = await gameUser(body, env);
    await ensureGameProfile(user, env);
    const today = new Date().toISOString().slice(0,10);
    const existing = await first(env.DB.prepare(
      "SELECT spin_ref,spin_date,reward_code,token_amount,created_at FROM wheel_spins WHERE telegram_user_id=? AND spin_date=? LIMIT 1"
    ).bind(user.id,today));
    if (existing) {
      const wallet = await first(env.DB.prepare("SELECT balance FROM token_wallets WHERE telegram_user_id=?").bind(user.id));
      return json({ already_spun:true, spin:existing, wallet:{balance:Number(wallet?.balance || 0)} });
    }

    const rewards = await rows(env.DB.prepare(
      "SELECT reward_code,token_amount,weight FROM wheel_reward_config WHERE is_active=1 ORDER BY reward_code"
    ));
    if (!rewards.length) return fail("wheel_not_configured",503);
    const totalWeight = rewards.reduce((sum,reward)=>sum+Number(reward.weight),0);
    if (!Number.isSafeInteger(totalWeight) || totalWeight < 1 || totalWeight > 0x100000000) return fail("wheel_configuration_invalid",503);
    let roll = secureRandomInt(totalWeight);
    let selected = rewards[rewards.length-1];
    for (const reward of rewards) {
      roll -= Number(reward.weight);
      if (roll < 0) { selected = reward; break; }
    }

    const spinRef = crypto.randomUUID();
    const tokenAmount = Number(selected.token_amount);
    const ledgerRef = tokenAmount > 0 ? "wheel:" + spinRef : null;
    const statements = [];
    if (tokenAmount > 0) {
      statements.push(env.DB.prepare(
        "INSERT INTO game_token_ledger(entry_ref,telegram_user_id,delta,reason,source_ref,metadata_json) VALUES(?,?,?,'wheel_reward',?,?)"
      ).bind(ledgerRef,user.id,tokenAmount,spinRef,JSON.stringify({reward_code:selected.reward_code})));
    }
    statements.push(env.DB.prepare(
      "INSERT INTO wheel_spins(spin_ref,telegram_user_id,spin_date,reward_code,token_amount,ledger_entry_ref) VALUES(?,?,?,?,?,?)"
    ).bind(spinRef,user.id,today,selected.reward_code,tokenAmount,ledgerRef));

    try {
      await env.DB.batch(statements);
    } catch {
      const raced = await first(env.DB.prepare(
        "SELECT spin_ref,spin_date,reward_code,token_amount,created_at FROM wheel_spins WHERE telegram_user_id=? AND spin_date=? LIMIT 1"
      ).bind(user.id,today)).catch(()=>null);
      if (raced) {
        const wallet = await first(env.DB.prepare("SELECT balance FROM token_wallets WHERE telegram_user_id=?").bind(user.id));
        return json({ already_spun:true, spin:raced, wallet:{balance:Number(wallet?.balance || 0)} });
      }
      return fail("wheel_spin_unavailable",503);
    }

    const spin = await first(env.DB.prepare(
      "SELECT spin_ref,spin_date,reward_code,token_amount,created_at FROM wheel_spins WHERE spin_ref=?"
    ).bind(spinRef));
    const wallet = await first(env.DB.prepare("SELECT balance FROM token_wallets WHERE telegram_user_id=?").bind(user.id));
    return json({ already_spun:false, spin, wallet:{balance:Number(wallet?.balance || 0)} },201);
  } catch (error) {
    if (error.message === "telegram_init_data_required" || error.message === "telegram_bot_token_missing") return telegramError(error,"wheel_spin_unavailable");
    return fail("wheel_spin_unavailable",503);
  }
}

function adminActorEmail(request) {
  try {
    const token = request.headers.get("cf-access-jwt-assertion") || "";
    const parts = token.split(".");
    const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1])));
    return typeof claims.email === "string" && claims.email.includes("@") ? claims.email.slice(0,254) : "cloudflare-access-admin";
  } catch {
    return "cloudflare-access-admin";
  }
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
  if (path === "/api/admin/games" && request.method === "GET") {
    const games = await rows(env.DB.prepare("SELECT game_code,title_fa,category,access_tier,is_active,rules_version,sort_order,created_at,updated_at FROM game_catalog ORDER BY sort_order ASC,title_fa ASC"));
    return json({games});
  }
  if (path === "/api/admin/games" && request.method === "POST") {
    const body = await readJson(request);
    const gameCode = typeof body.game_code === "string" ? body.game_code.trim().toLowerCase() : "";
    const titleFa = typeof body.title_fa === "string" ? body.title_fa.trim() : "";
    const category = body.category;
    const accessTier = body.access_tier === "premium" ? "premium" : "free";
    const isActive = body.is_active === true ? 1 : 0;
    const rulesVersion = Number(body.rules_version || 1);
    const sortOrder = Number.isSafeInteger(Number(body.sort_order)) ? Number(body.sort_order) : 100;
    if (!/^[a-z0-9-]{3,60}$/.test(gameCode) || titleFa.length < 2 || titleFa.length > 100 || !["classic","original","arcade"].includes(category) || !Number.isSafeInteger(rulesVersion) || rulesVersion < 1 || rulesVersion > 1000) return fail("invalid_game_data",400);
    const actor = adminActorEmail(request);
    const requestId = crypto.randomUUID();
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO game_catalog(game_code,title_fa,category,access_tier,is_active,rules_version,sort_order,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(game_code) DO UPDATE SET title_fa=excluded.title_fa,category=excluded.category,access_tier=excluded.access_tier,is_active=excluded.is_active,rules_version=excluded.rules_version,sort_order=excluded.sort_order,updated_at=excluded.updated_at").bind(gameCode,titleFa,category,accessTier,isActive,rulesVersion,sortOrder,dateUtc()),
        env.DB.prepare("INSERT INTO admin_audit_logs(actor_email,action,entity_type,entity_id,metadata_json,request_id) VALUES(?,?,?,?,?,?)").bind(actor,"game_catalog_upsert","game",gameCode,JSON.stringify({title_fa:titleFa,category,access_tier:accessTier,is_active:isActive,rules_version:rulesVersion}),requestId)
      ]);
      return json({saved:true,game:{game_code:gameCode,title_fa:titleFa,category,access_tier:accessTier,is_active:isActive,rules_version:rulesVersion}});
    } catch {
      return fail("game_save_failed",503);
    }
  }
  if (path === "/api/admin/game-offers" && request.method === "GET") {
    const offers = await rows(env.DB.prepare("SELECT o.product_id,o.offer_type,o.token_amount,o.game_code,o.cosmetic_code,p.title_fa,p.price_stars,p.is_active FROM game_product_offers o JOIN products p ON p.id=o.product_id ORDER BY p.created_at DESC LIMIT 200"));
    return json({offers});
  }
  if (path === "/api/admin/game-offers" && request.method === "POST") {
    const body = await readJson(request);
    const productId = Number(body.product_id);
    const offerType = body.offer_type;
    const tokenAmount = offerType === "token_pack" ? Number(body.token_amount) : null;
    const gameCode = offerType === "game_unlock" && typeof body.game_code === "string" ? body.game_code.trim().toLowerCase() : null;
    const cosmeticCode = offerType === "cosmetic" && typeof body.cosmetic_code === "string" ? body.cosmetic_code.trim() : null;
    if (!Number.isSafeInteger(productId) || productId < 1 || !["token_pack","game_unlock","cosmetic"].includes(offerType)) return fail("invalid_game_offer",400);
    if (offerType === "token_pack" && (!Number.isSafeInteger(tokenAmount) || tokenAmount < 1 || tokenAmount > 1000000)) return fail("invalid_token_pack",400);
    if (offerType === "game_unlock" && (!gameCode || !/^[a-z0-9-]{3,60}$/.test(gameCode))) return fail("invalid_game_unlock",400);
    if (offerType === "cosmetic" && (!cosmeticCode || cosmeticCode.length > 80 || !/^[a-z0-9_-]+$/.test(cosmeticCode))) return fail("invalid_cosmetic_offer",400);
    const product = await first(env.DB.prepare("SELECT id,category,is_active FROM products WHERE id=? LIMIT 1").bind(productId));
    if (!product || Number(product.is_active) !== 1 || product.category !== "gaming") return fail("active_gaming_product_required",400);
    if (offerType === "game_unlock") {
      const game = await first(env.DB.prepare("SELECT game_code,access_tier FROM game_catalog WHERE game_code=? LIMIT 1").bind(gameCode));
      if (!game || game.access_tier !== "premium") return fail("premium_game_not_found",404);
    }
    const actor = adminActorEmail(request);
    const requestId = crypto.randomUUID();
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO game_product_offers(product_id,offer_type,token_amount,game_code,cosmetic_code) VALUES(?,?,?,?,?) ON CONFLICT(product_id) DO UPDATE SET offer_type=excluded.offer_type,token_amount=excluded.token_amount,game_code=excluded.game_code,cosmetic_code=excluded.cosmetic_code").bind(productId,offerType,tokenAmount,gameCode,cosmeticCode),
        env.DB.prepare("INSERT INTO admin_audit_logs(actor_email,action,entity_type,entity_id,metadata_json,request_id) VALUES(?,?,?,?,?,?)").bind(actor,"game_offer_upsert","game_offer",String(productId),JSON.stringify({offer_type:offerType,token_amount:tokenAmount,game_code:gameCode,cosmetic_code:cosmeticCode}),requestId)
      ]);
      return json({saved:true,offer:{product_id:productId,offer_type:offerType,token_amount:tokenAmount,game_code:gameCode,cosmetic_code:cosmeticCode}});
    } catch {
      return fail("game_offer_save_failed",503);
    }
  }
  if (path === "/api/admin/wheel/rewards" && request.method === "GET") {
    const rewards = await rows(env.DB.prepare("SELECT reward_code,token_amount,weight,is_active,updated_at FROM wheel_reward_config ORDER BY reward_code"));
    return json({rewards});
  }
  if (path === "/api/admin/wheel/rewards" && request.method === "POST") {
    const body = await readJson(request);
    const rewardCode = typeof body.reward_code === "string" ? body.reward_code.trim().toLowerCase() : "";
    const tokenAmount = Number(body.token_amount);
    const weight = Number(body.weight);
    const isActive = body.is_active === false ? 0 : 1;
    if (!/^[a-z0-9_-]{2,40}$/.test(rewardCode) || !Number.isSafeInteger(tokenAmount) || tokenAmount < 0 || tokenAmount > 100000 || !Number.isSafeInteger(weight) || weight < 1 || weight > 100000) return fail("invalid_wheel_reward",400);
    const actor = adminActorEmail(request);
    const requestId = crypto.randomUUID();
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO wheel_reward_config(reward_code,token_amount,weight,is_active,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(reward_code) DO UPDATE SET token_amount=excluded.token_amount,weight=excluded.weight,is_active=excluded.is_active,updated_at=excluded.updated_at").bind(rewardCode,tokenAmount,weight,isActive,dateUtc()),
        env.DB.prepare("INSERT INTO admin_audit_logs(actor_email,action,entity_type,entity_id,metadata_json,request_id) VALUES(?,?,?,?,?,?)").bind(actor,"wheel_reward_upsert","wheel_reward",rewardCode,JSON.stringify({token_amount:tokenAmount,weight,is_active:isActive}),requestId)
      ]);
      return json({saved:true,reward:{reward_code:rewardCode,token_amount:tokenAmount,weight,is_active:isActive}});
    } catch {
      return fail("wheel_reward_save_failed",503);
    }
  }
  if (path === "/api/admin/telegram-status" && request.method === "GET") return await telegramStatus(request,env);
  if (path === "/api/admin/telegram-webhook" && request.method === "POST") {
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET || !appUrl(env)) return fail("telegram_setup_required",503);
    const url = appUrl(env) + "/api/telegram/webhook";
    try {
      const configured = await telegramCall(env.TELEGRAM_BOT_TOKEN,"setWebhook",{url,secret_token:env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:["message","callback_query","pre_checkout_query"],drop_pending_updates:false});
      await telegramCall(env.TELEGRAM_BOT_TOKEN,"setMyCommands",{commands:[
        {command:"start",description:"شروع و منوی اصلی"},{command:"sw4g",description:"فعال‌سازی آرنای گروه"},{command:"language",description:"تنظیم زبان گروه"},{command:"daily",description:"پاداش روزانه گروه"},{command:"level",description:"سطح بازیکن"},{command:"duel",description:"چالش نبرد با ریپلای"},{command:"accept",description:"پذیرش نبرد"},{command:"strike",description:"حمله در نبرد"},{command:"battle",description:"وضعیت نبرد"},{command:"upgrade",description:"ارتقای کاراکتر"},{command:"techniques",description:"آرشیو تکنیک‌ها"},{command:"learn",description:"یادگیری تکنیک"},{command:"techup",description:"ارتقای تکنیک"},{command:"equip",description:"تجهیز تکنیک"},{command:"clan",description:"مدیریت کلن"},{command:"clanwar",description:"جنگ کلن"},{command:"clanattack",description:"وضعیت جنگ کلن"},{command:"games",description:"ورود به بازی‌ها"},{command:"profile",description:"پروفایل و توکن‌ها"},{command:"anime",description:"ورود به آرنای انیمه"},{command:"summon",description:"احضار رایگان کاراکتر"},{command:"collection",description:"کلکسیون کاراکترها"},{command:"wheel",description:"گردونه روزانه"},{command:"store",description:"فروشگاه دیجیتال"},{command:"help",description:"راهنمای استفاده"},{command:"support",description:"پشتیبانی"},{command:"terms",description:"شرایط استفاده"},{command:"paysupport",description:"پشتیبانی پرداخت"}
      ]});
      await telegramCall(env.TELEGRAM_BOT_TOKEN,"setChatMenuButton",{menu_button:{type:"web_app",text:"SW4G Games",web_app:{url:appUrl(env)+"/arcade.html"}}});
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
  const type = update.callback_query ? "callback_query" : (update.pre_checkout_query ? "pre_checkout_query" : (update.message && update.message.successful_payment ? "successful_payment" : "other"));
  const inserted = await run(env.DB.prepare("INSERT INTO telegram_updates(update_id,update_type) VALUES(?,?) ON CONFLICT(update_id) DO NOTHING").bind(id,type));
  if (!inserted.meta.changes) return json({ok:true,duplicate:true});
  try {
    if(update.callback_query && await groupCallback(update.callback_query,env)) return json({ok:true});
    const msg = update.message;
    if (msg && typeof msg.text === "string" && msg.chat && msg.chat.id) {
      const command = msg.text.trim().split(/\s+/)[0].split("@")[0];
      if(isGroupChat(msg.chat) && await groupCommand(msg,command,env)) return json({ok:true});
      const storeUrl = appUrl(env);
      const gameUrl = storeUrl + "/arcade.html";
      const replies = {
        "/start": {text:"🎮 به دنیای بازی‌های SW4G خوش آمدی!\\n\\nبازی‌های کارتی، آرکید و آرنای انیمه‌ای در دسترس‌اند.\\n\\nبرای احضار کاراکتر رایگان از /summon و برای کلکسیون از /collection استفاده کن.",markup:{inline_keyboard:[[{text:"⚔️ ورود به Anime Arena",web_app:{url:storeUrl+"/anime-arena.html"}}],[{text:"🎴 ورود به SW4G Games",web_app:{url:gameUrl}}],[{text:"🎁 گردونه روزانه",web_app:{url:gameUrl+"?open=wheel"}},{text:"🏆 پروفایل",web_app:{url:gameUrl+"?open=profile"}}],[{text:"🛍 فروشگاه",web_app:{url:storeUrl}}],[{text:"📡 کانال رسمی",url:"https://t.me/Lil_SW4G"}]]}},
        "/games": {text:"🎴 آرکید SW4G آماده ورود است.",markup:{inline_keyboard:[[{text:"باز کردن بازی‌ها",web_app:{url:gameUrl}}]]}},
        "/store": {text:"فروشگاه SW4G برای محصولات دیجیتال در دسترس است.",markup:{inline_keyboard:[[{text:"باز کردن فروشگاه",web_app:{url:storeUrl}}]]}},
        "/support": {text:"برای پشتیبانی، درخواستت را از بخش پشتیبانی SW4G ثبت کن.",markup:{inline_keyboard:[[{text:"باز کردن پشتیبانی",web_app:{url:storeUrl+"/#support"}}]]}}
      };
      if (replies[command]) await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text:replies[command].text,reply_markup:replies[command].markup});
      else if (command === "/anime") {
        const sender=msg.from||{};
        if (!Number.isSafeInteger(Number(sender.id))) throw new Error("telegram_sender_invalid");
        const user={id:String(sender.id),username:typeof sender.username==="string"?sender.username:null,firstName:typeof sender.first_name==="string"?sender.first_name:"",lastName:typeof sender.last_name==="string"?sender.last_name:""};
        await ensureGameProfile(user,env);
        const count=await first(env.DB.prepare("SELECT COUNT(*) AS total FROM anime_character_ownership WHERE telegram_user_id=?").bind(user.id));
        await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text:"⚔️ SW4G ANIME ARENA\n\nکلکسیون انیمه‌ای تو آماده است.\nکاراکترهای جمع‌آوری‌شده: "+Number(count?.total||0)+" / 16\n\n/summon  احضار رایگان امروز\n/collection  نمایش کلکسیون\n/anime  راهنمای آرنا\n\nاحضار روزانه رایگان است و هر کاراکتر فقط یک‌بار به کلکسیون اضافه می‌شود."});
      }
      else if (command === "/summon") {
        const sender=msg.from||{};
        if (!Number.isSafeInteger(Number(sender.id))) throw new Error("telegram_sender_invalid");
        const user={id:String(sender.id),username:typeof sender.username==="string"?sender.username:null,firstName:typeof sender.first_name==="string"?sender.first_name:"",lastName:typeof sender.last_name==="string"?sender.last_name:""};
        const result=await performAnimeSummon(user,env);
        const text=result.collection_complete
          ? "🏆 کلکسیون کامل شد! تمام کاراکترهای فعال را جمع‌آوری کرده‌ای."
          : result.already_summoned
            ? "⏳ احضار رایگان امروزت قبلاً استفاده شده است. فردا دوباره امتحان کن."
            : "✨ کاراکتر جدید به دست آمد!\n\n"+result.character.character_name_fa+" / "+result.character.character_name_en+"\nانیمه: "+result.character.anime_title_fa+"\nرتبه: "+result.character.rarity.toUpperCase()+"\n\nاین کاراکتر به‌صورت یکتا در کلکسیونت ثبت شد.";
        await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text});
      }
      else if (command === "/collection") {
        const sender=msg.from||{};
        if (!Number.isSafeInteger(Number(sender.id))) throw new Error("telegram_sender_invalid");
        const user={id:String(sender.id),username:typeof sender.username==="string"?sender.username:null,firstName:typeof sender.first_name==="string"?sender.first_name:"",lastName:typeof sender.last_name==="string"?sender.last_name:""};
        await ensureGameProfile(user,env);
        const owned=await rows(env.DB.prepare("SELECT c.character_id,c.character_name_fa,c.anime_title_fa,c.rarity FROM anime_character_ownership o JOIN anime_character_catalog c ON c.character_id=o.character_id WHERE o.telegram_user_id=? ORDER BY o.acquired_at DESC LIMIT 25").bind(user.id));
        const lines=owned.length?owned.map((c,i)=>(i+1)+". "+c.character_name_fa+" ["+c.rarity.toUpperCase()+"] · "+c.character_id):["هنوز کاراکتری نداری. با /summon اولین کاراکترت را دریافت کن."];
        await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text:"📚 کلکسیون SW4G\n\n"+lines.join("\n")+"\n\nمجموع: "+owned.length+" / 16"});
      }
      else if (command === "/profile") {
        const sender = msg.from;
        if (!sender || !Number.isSafeInteger(Number(sender.id))) throw new Error("telegram_sender_invalid");
        const user = {id:String(sender.id),username:typeof sender.username==="string"?sender.username:null,firstName:typeof sender.first_name==="string"?sender.first_name:"",lastName:typeof sender.last_name==="string"?sender.last_name:""};
        await ensureGameProfile(user,env);
        const wallet = await first(env.DB.prepare("SELECT balance FROM token_wallets WHERE telegram_user_id=?").bind(user.id));
        await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text:"🏆 پروفایل SW4G\\nموجودی توکن: "+Number(wallet?.balance||0)+"\\nبرای دیدن رتبه و آمار کامل، مینی‌اپ را باز کن.",reply_markup:{inline_keyboard:[[{text:"مشاهده پروفایل",web_app:{url:gameUrl+"?open=profile"}}]]}});
      }
      else if (command === "/wheel") await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text:"🎁 گردونه روزانه SW4G فقط از داخل آرکید قابل استفاده است.",reply_markup:{inline_keyboard:[[{text:"باز کردن گردونه",web_app:{url:gameUrl+"?open=wheel"}}]]}});
      else if (command === "/help") await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text:"راهنمای SW4G\\n\\n/start  منوی اصلی\\n/games  ورود به بازی‌ها\\n/anime  آرنای انیمه\\n/summon  احضار رایگان روزانه\\n/collection  کلکسیون کاراکترها\\n/profile  پروفایل و موجودی توکن\\n/wheel  گردونه روزانه\\n/store  فروشگاه\\n/support  پشتیبانی"});
      else if (command === "/terms") await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text:"شرایط استفاده، بازی‌ها، پرداخت با Telegram Stars و پشتیبانی در مینی‌اپ SW4G نمایش داده می‌شود: "+storeUrl+"/terms.html"});
      else if (command === "/paysupport") await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:msg.chat.id,text:"برای پیگیری پرداخت، شماره سفارش و شرح مشکل را از بخش پشتیبانی مینی‌اپ SW4G ارسال کن.",reply_markup:{inline_keyboard:[[{text:"بازکردن پشتیبانی SW4G",web_app:{url:storeUrl+"/#support"}}]]}});
    }
        if (update.pre_checkout_query) {
      const q = update.pre_checkout_query;
      const orderCheck = await first(env.DB.prepare("SELECT order_ref,product_id FROM orders WHERE invoice_payload=? AND status='pending' AND amount_stars=? AND currency=? AND telegram_user_id=? LIMIT 1").bind(q.invoice_payload,Number(q.total_amount),q.currency,String(q.from && q.from.id || "")));
      let valid = q.currency === "XTR" && !!orderCheck;
      if (valid) {
        const product = await first(env.DB.prepare("SELECT is_active FROM products WHERE id=? LIMIT 1").bind(orderCheck.product_id));
        valid = Number(product?.is_active) === 1;
      }
      if (valid) {
        const offer = await first(env.DB.prepare("SELECT offer_type,game_code FROM game_product_offers WHERE product_id=? LIMIT 1").bind(orderCheck.product_id));
        if (offer?.offer_type === "game_unlock") {
          const owned = await first(env.DB.prepare("SELECT id FROM game_entitlements WHERE telegram_user_id=? AND game_code=? LIMIT 1").bind(String(q.from.id),offer.game_code));
          if (owned) valid = false;
        }
      }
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
      let order = await first(env.DB.prepare(
        "SELECT order_ref,telegram_user_id,product_id FROM orders WHERE invoice_payload=? AND status='pending' AND amount_stars=? AND currency='XTR' AND telegram_user_id=? LIMIT 1"
      ).bind(payment.invoice_payload,Number(payment.total_amount),userId));
      if (order) {
        const paid = await run(env.DB.prepare(
          "UPDATE orders SET status='paid',telegram_payment_charge_id=?,paid_at=? WHERE order_ref=? AND status='pending'"
        ).bind(payment.telegram_payment_charge_id,dateUtc(),order.order_ref));
        if (!paid.meta.changes) order = null;
      }
      if (!order) {
        order = await first(env.DB.prepare(
          "SELECT order_ref,telegram_user_id,product_id FROM orders WHERE invoice_payload=? AND status='paid' AND delivery_status='pending' AND amount_stars=? AND currency='XTR' AND telegram_user_id=? LIMIT 1"
        ).bind(payment.invoice_payload,Number(payment.total_amount),userId));
      }
      if (order) {
        const sender = update.message && update.message.from || {};
        const profileUser = {
          id:String(order.telegram_user_id),
          username:typeof sender.username==="string"?sender.username:null,
          firstName:typeof sender.first_name==="string"?sender.first_name:"",
          lastName:typeof sender.last_name==="string"?sender.last_name:""
        };
        await ensureGameProfile(profileUser,env);
        const offer = await first(env.DB.prepare(
          "SELECT offer_type,token_amount,game_code,cosmetic_code FROM game_product_offers WHERE product_id=? LIMIT 1"
        ).bind(order.product_id));
        let messageText = "";
        let deliveryStatus = "delivered";
        if (offer && offer.offer_type === "token_pack") {
          const amount = Number(offer.token_amount);
          await run(env.DB.prepare(
            "INSERT OR IGNORE INTO game_token_ledger(entry_ref,telegram_user_id,delta,reason,source_ref,metadata_json) VALUES(?,?,?,'token_pack_purchase',?,?)"
          ).bind("purchase:"+order.order_ref,order.telegram_user_id,amount,order.order_ref,JSON.stringify({order_ref:order.order_ref,product_id:order.product_id})));
          const wallet = await first(env.DB.prepare("SELECT balance FROM token_wallets WHERE telegram_user_id=?").bind(order.telegram_user_id));
          messageText = "پرداخت با موفقیت تأیید شد. "+amount+" توکن به حساب SW4G اضافه شد. موجودی فعلی: "+Number(wallet?.balance||0);
        } else if (offer && offer.offer_type === "game_unlock") {
          const game = await first(env.DB.prepare("SELECT title_fa FROM game_catalog WHERE game_code=? LIMIT 1").bind(offer.game_code));
          await run(env.DB.prepare(
            "INSERT OR IGNORE INTO game_entitlements(telegram_user_id,game_code,source_order_ref) VALUES(?,?,?)"
          ).bind(order.telegram_user_id,offer.game_code,order.order_ref));
          messageText = "دسترسی بازی "+String(game?.title_fa||offer.game_code)+" برای حساب SW4G فعال شد.";
        } else if (offer && offer.offer_type === "cosmetic") {
          await run(env.DB.prepare(
            "INSERT OR IGNORE INTO player_cosmetics(telegram_user_id,cosmetic_code,source_order_ref) VALUES(?,?,?)"
          ).bind(order.telegram_user_id,offer.cosmetic_code,order.order_ref));
          messageText = "آیتم ظاهری "+offer.cosmetic_code+" با موفقیت به حساب SW4G اضافه شد.";
        } else {
          const product = await first(env.DB.prepare("SELECT title_fa,delivery_mode,delivery_text FROM products WHERE id=? LIMIT 1").bind(order.product_id));
          const instant = product && product.delivery_mode === "instant" && product.delivery_text;
          messageText = instant
            ? "پرداخت شما با موفقیت تأیید شد.\\n\\n" + product.delivery_text
            : "پرداخت شما با موفقیت تأیید شد.\\nشماره سفارش: " + order.order_ref + "\\nتیم پشتیبانی برای تکمیل سفارش پیگیری می‌کند.";
          deliveryStatus = instant ? "delivered" : "manual_review";
        }
        const payload = JSON.stringify({source:"telegram",charge_id:payment.telegram_payment_charge_id,offer_type:offer?.offer_type||"catalog"});
        await run(env.DB.prepare(
          "INSERT OR IGNORE INTO order_events(order_ref,event_key,event_type,amount_stars,currency,payload_json) VALUES(?,?,'payment_confirmed',?,'XTR',?)"
        ).bind(order.order_ref,"order:"+order.order_ref+":payment_confirmed",Number(payment.total_amount),payload));
        await telegramCall(env.TELEGRAM_BOT_TOKEN,"sendMessage",{chat_id:Number(order.telegram_user_id),text:messageText});
        const deliveryEventType = deliveryStatus === "delivered" ? "delivery_sent" : "delivery_manual_review";
        await run(env.DB.prepare(
          "INSERT OR IGNORE INTO order_events(order_ref,event_key,event_type,amount_stars,currency,payload_json) VALUES(?,?,?,?, 'XTR',?)"
        ).bind(order.order_ref,"order:"+order.order_ref+":"+deliveryEventType,deliveryEventType,Number(payment.total_amount),payload));
        await run(env.DB.prepare("UPDATE orders SET delivery_status=? WHERE order_ref=? AND delivery_status='pending'").bind(deliveryStatus,order.order_ref));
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
      if (path === "/api/game/profile" && request.method === "POST") return await gameProfile(await readJson(request),env);
      if (path === "/api/game/catalog" && request.method === "POST") return await gameCatalog(await readJson(request),env);
      if (path === "/api/game/anime/catalog" && request.method === "POST") return await animeCatalog(await readJson(request),env);
      if (path === "/api/game/anime/collection" && request.method === "POST") return await animeCollection(await readJson(request),env);
      if (path === "/api/game/anime/summon" && request.method === "POST") return await animeSummon(await readJson(request),env);
      if (path === "/api/game/wheel/status" && request.method === "POST") return await wheelStatus(await readJson(request),env);
      if (path === "/api/game/wheel/spin" && request.method === "POST") return await spinWheel(await readJson(request),env);
      if (path === "/api/telegram/health" && request.method === "GET") return await telegramHealth(env);
      if (request.method === "OPTIONS" && path.startsWith("/api/")) return new Response(null,{status:204,headers:{"access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type,x-telegram-bot-api-secret-token"}});
      if ((path === "/api/telegram/webhook" || path === "/telegram/webhook") && request.method === "POST") return await webhook(request,env);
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
  },
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(sweepExpiredArenaRooms(env));
  }
};