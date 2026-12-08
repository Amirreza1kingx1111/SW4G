export async function onRequestGet({ env }) {
  try {
    const result = await env.ARENA_DB
      .prepare("SELECT COUNT(*) AS table_count FROM sqlite_master WHERE type = 'table' AND name LIKE 'arena_%'")
      .first();
    return Response.json({
      ok: true,
      service: "sw4g-anime-arena-api",
      schema: result?.table_count ?? 0
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false, error: "arena_database_unavailable" }, { status: 503 });
  }
}
