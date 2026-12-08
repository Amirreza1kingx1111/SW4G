export async function onRequestGet({ env }) {
  try {
    const { results } = await env.ARENA_DB
      .prepare("SELECT character_id, name_fa, name_en, role, element, rarity, base_hp, base_power, base_armor, base_speed, art_key FROM arena_characters WHERE is_active = 1 ORDER BY CASE rarity WHEN 'legendary' THEN 1 WHEN 'epic' THEN 2 WHEN 'rare' THEN 3 ELSE 4 END, name_en")
      .all();
    return Response.json({ ok: true, characters: results }, {
      headers: { "Cache-Control": "public, max-age=60, s-maxage=300" }
    });
  } catch {
    return Response.json({ ok: false, error: "arena_catalog_unavailable" }, { status: 503 });
  }
}
