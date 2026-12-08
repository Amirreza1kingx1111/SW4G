"use client";

import { useMemo, useState } from "react";
import ArenaStage from "./ArenaStage";
import { resolveEnemyResponse, resolvePlayerAction, type BattleAction, type CombatState, type CombatUnit } from "../game/combat";

const initialUnits: CombatUnit[] = [
  { id: "astra", name: "آسترا", team: "allies", hp: 170, maxHp: 170, power: 38, armor: 16, energy: 70, maxEnergy: 100, shield: 0, alive: true },
  { id: "kael", name: "کائل", team: "allies", hp: 145, maxHp: 145, power: 46, armor: 10, energy: 65, maxEnergy: 100, shield: 0, alive: true },
  { id: "nira", name: "نیرا", team: "allies", hp: 132, maxHp: 132, power: 29, armor: 13, energy: 90, maxEnergy: 100, shield: 0, alive: true },
  { id: "warden", name: "نگهبان خاکستر", team: "foes", hp: 210, maxHp: 210, power: 24, armor: 15, energy: 0, maxEnergy: 0, shield: 0, alive: true },
  { id: "scribe", name: "کاتب شکاف", team: "foes", hp: 155, maxHp: 155, power: 31, armor: 8, energy: 0, maxEnergy: 0, shield: 0, alive: true },
  { id: "beast", name: "جانور شکاف", team: "foes", hp: 190, maxHp: 190, power: 28, armor: 12, energy: 0, maxEnergy: 0, shield: 0, alive: true }
];

function createBattle(): CombatState {
  return { units: initialUnits.map((unit) => ({ ...unit })), round: 1, activeAllyId: "astra", log: ["سیگنال شکاف دریافت شد. گروه آمادهٔ نبرد است."], finished: false };
}

function meter(value: number, max: number) {
  return Math.max(0, Math.min(100, (value / max) * 100));
}

export default function ArenaClient() {
  const [quality, setQuality] = useState<"low" | "balanced" | "high">("balanced");
  const [battle, setBattle] = useState<CombatState>(createBattle);
  const [targetId, setTargetId] = useState("warden");
  const [busy, setBusy] = useState(false);
  const active = battle.units.find((unit) => unit.id === battle.activeAllyId);
  const allies = battle.units.filter((unit) => unit.team === "allies");
  const foes = battle.units.filter((unit) => unit.team === "foes");
  const aliveFoes = foes.filter((unit) => unit.alive);
  const activeTarget = foes.find((unit) => unit.id === targetId && unit.alive) ?? aliveFoes[0];
  const timeline = useMemo(() => [...allies, ...foes].filter((unit) => unit.alive).sort((a, b) => b.power - a.power), [battle.units]);

  function act(action: BattleAction) {
    if (!active || !activeTarget || busy || battle.finished) return;
    setBusy(true);
    try {
      const result = resolvePlayerAction(battle, action, activeTarget.id);
      const next = resolveEnemyResponse(result.state);
      setBattle(next);
      const nextTarget = next.units.find((unit) => unit.team === "foes" && unit.alive);
      if (nextTarget) setTargetId(nextTarget.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown_error";
      setBattle((current) => ({ ...current, log: [...current.log, `فرمان اجرا نشد: ${message}`] }));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setBattle(createBattle());
    setTargetId("warden");
  }

  return (
    <main className="arena-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="SW4G Anime Arena">
          <span className="brand-mark">S</span>
          <span>SW4G <b>ANIME ARENA</b></span>
        </a>
        <div className="topbar-meta"><span className="live-dot" /> نسخهٔ آزمایشی نبرد تاکتیکی</div>
        <button className="quiet-button" onClick={reset}>شروع دوباره</button>
      </header>

      <section className="hero-row">
        <div>
          <div className="eyebrow">TACTICAL RPG / CHAPTER 01</div>
          <h1>شکاف <span>بی‌نهایت</span></h1>
          <p>تیم بساز، نوبت‌ها را مدیریت کن و با تصمیم‌های دقیق میدان نبرد را تغییر بده.</p>
        </div>
        <div className="chapter-chip"><span>01</span><small>THE FIRST RIFT</small></div>
      </section>

      <section className="battle-panel">
        <div className="battle-head">
          <div><span className="eyebrow">BATTLE FIELD</span><h2>میدان نبرد</h2></div>
          <div className="battle-stats"><span>مرحله ۰۱</span><b>دور {battle.round}</b><span>{aliveFoes.length} دشمن باقی‌مانده</span></div>
        </div>
        <ArenaStage quality={quality} />
        <div className="battle-lanes">
          <div className="lane-group">
            <div className="lane-title">گروه SW4G <span>ALLY SQUAD</span></div>
            {allies.map((unit, index) => (
              <div className={`unit-card ally-card ${active?.id === unit.id ? "is-active" : ""} ${!unit.alive ? "is-down" : ""}`} key={unit.id}>
                <div className={`unit-avatar ally-avatar avatar-${index}`}>{["A", "K", "N"][index]}</div>
                <div className="unit-copy"><b>{unit.name}</b><small>{["نگهبان", "مهاجم", "پشتیبان"][index]}</small>
                  <div className="meter hp-meter"><i style={{ width: `${meter(unit.hp, unit.maxHp)}%` }} /></div>
                  <small>{unit.hp}/{unit.maxHp} HP {unit.shield > 0 ? ` · سپر ${unit.shield}` : ""}</small>
                  <div className="meter energy-meter"><i style={{ width: `${meter(unit.energy, unit.maxEnergy)}%` }} /></div>
                </div>
                <span className="unit-speed">{unit.power}</span>
              </div>
            ))}
          </div>
          <div className="versus-mark">VS</div>
          <div className="lane-group">
            <div className="lane-title">نیروهای شکاف <span>RIFT HOSTILES</span></div>
            {foes.map((unit, index) => (
              <button type="button" className={`unit-card foe-card ${activeTarget?.id === unit.id ? "is-target" : ""} ${!unit.alive ? "is-down" : ""}`} key={unit.id} onClick={() => unit.alive && setTargetId(unit.id)} disabled={!unit.alive}>
                <div className={`unit-avatar foe-avatar avatar-${index}`}>{["W", "V", "R"][index]}</div>
                <div className="unit-copy"><b>{unit.name}</b><small>{["تانک", "کنترل‌گر", "تهاجمی"][index]}</small>
                  <div className="meter hp-meter"><i style={{ width: `${meter(unit.hp, unit.maxHp)}%` }} /></div>
                  <small>{unit.hp}/{unit.maxHp} HP</small>
                </div>
                <span className="target-indicator">{activeTarget?.id === unit.id ? "هدف" : "انتخاب"}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="command-grid">
        <div className="command-panel">
          <div className="panel-heading"><div><span className="eyebrow">COMMAND DECK</span><h2>فرمان نوبت</h2></div><span className="round-tag">نوبت تو</span></div>
          <div className="active-unit">
            <div className="active-symbol">{active ? active.name.slice(0, 1) : "✓"}</div>
            <div><b>{active?.name ?? "گروه"}</b><small>{active ? `انرژی ${active.energy} از ${active.maxEnergy}` : "نبرد پایان یافته"}</small></div>
            <div className="active-energy">{active ? active.energy : 0}<small>ENERGY</small></div>
          </div>
          <div className="action-buttons">
            <button className="action-card strike" onClick={() => act("strike")} disabled={!active || !activeTarget || busy || battle.finished}><span>✦</span><b>حملهٔ پایه</b><small>بدون هزینه · +۱۲ انرژی</small></button>
            <button className="action-card technique" onClick={() => act("technique")} disabled={!active || !activeTarget || busy || battle.finished || (active?.energy ?? 0) < 35}><span>◈</span><b>تکنیک ویژه</b><small>۳۵ انرژی · قدرت ۱٫۷۵×</small></button>
            <button className="action-card guard" onClick={() => act("guard")} disabled={!active || busy || battle.finished}><span>⬡</span><b>حالت دفاعی</b><small>سپر +۳۴ · انرژی +۱۸</small></button>
          </div>
          {battle.finished && <div className="battle-result">{aliveFoes.length === 0 ? "پیروزی! شکاف مهار شد." : "گروه نیاز به بازسازی دارد."}<button onClick={reset}>نبرد تازه</button></div>}
          <div className="quality-row"><span>کیفیت گرافیکی</span><div className="quality-options">
            {(["low", "balanced", "high"] as const).map((value) => <button key={value} className={quality === value ? "selected" : ""} onClick={() => setQuality(value)}>{value === "low" ? "سبک" : value === "balanced" ? "متعادل" : "بالا"}</button>)}
          </div></div>
        </div>

        <aside className="intel-panel">
          <div className="panel-heading"><div><span className="eyebrow">TURN INTELLIGENCE</span><h2>ترتیب و گزارش</h2></div></div>
          <div className="turn-list">{timeline.map((unit, index) => <div className={`turn-item ${unit.id === active?.id ? "current" : ""}`} key={unit.id}><span>{String(index + 1).padStart(2, "0")}</span><b>{unit.name}</b><small>{unit.team === "allies" ? "متحد" : "دشمن"}</small></div>)}</div>
          <div className="combat-log"><b>گزارش میدان</b>{battle.log.slice(-5).reverse().map((line, index) => <p key={`${battle.log.length - index}-${line}`}>{line}</p>)}</div>
        </aside>
      </section>
      <footer className="footer-note"><span>SW4G / ORIGINAL UNIVERSE</span><span>این نسخه یک نمونهٔ آزمایشی محلی است؛ نتیجه و پاداش آنلاین هنوز ثبت نمی‌شود.</span></footer>
    </main>
  );
}
