"use client";

import { useEffect, useRef } from "react";

type Props = { quality: "low" | "balanced" | "high" };

export default function ArenaStage({ quality }: Props) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let game: { destroy: (removeCanvas: boolean) => void } | undefined;
    let cancelled = false;

    void import("phaser").then(({ default: Phaser }) => {
      if (cancelled || !host.current) return;

      class RiftScene extends Phaser.Scene {
        constructor() { super("rift-arena"); }

        create() {
          const { width, height } = this.scale;
          const g = this.add.graphics();
          g.fillGradientStyle(0x151b2b, 0x151b2b, 0x090b12, 0x090b12, 1);
          g.fillRect(0, 0, width, height);

          for (let i = 0; i < 38; i += 1) {
            const x = Phaser.Math.Between(0, width);
            const y = Phaser.Math.Between(0, height * 0.72);
            const dot = this.add.circle(x, y, Phaser.Math.Between(1, 2), 0xb6c7e8, Phaser.Math.FloatBetween(0.12, 0.5));
            if (quality !== "low") {
              this.tweens.add({ targets: dot, alpha: 0.08, duration: Phaser.Math.Between(900, 2300), yoyo: true, repeat: -1 });
            }
          }

          const horizon = height * 0.63;
          const floor = this.add.graphics();
          floor.fillStyle(0x101725, 1);
          floor.fillPoints([
            new Phaser.Math.Vector2(width * 0.08, horizon),
            new Phaser.Math.Vector2(width * 0.92, horizon),
            new Phaser.Math.Vector2(width * 1.12, height),
            new Phaser.Math.Vector2(-width * 0.12, height)
          ], true);
          floor.lineStyle(1, 0x6f7e9f, 0.28);
          for (let i = 0; i < 7; i += 1) {
            const y = horizon + i * (height - horizon) / 7;
            floor.lineBetween(width * 0.08 - i * 12, y, width * 0.92 + i * 12, y);
          }
          for (let i = 0; i < 9; i += 1) {
            const x = width * 0.08 + i * width * 0.84 / 8;
            floor.lineBetween(width / 2, horizon, x, height);
          }

          const sigil = this.add.circle(width * 0.5, height * 0.56, Math.min(width, height) * 0.16, 0xff7a35, 0.035);
          sigil.setStrokeStyle(2, 0xff8b4a, 0.55);
          this.tweens.add({ targets: sigil, scale: 1.12, alpha: 0.35, duration: 2600, yoyo: true, repeat: -1 });

          this.add.text(width * 0.5, 24, "R I F T   /   S E C T O R  0 1", {
            fontFamily: "Arial, sans-serif", fontSize: "10px", color: "#9aa9c4", letterSpacing: 4
          }).setOrigin(0.5, 0);

          const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          if (quality === "high" && !reduced) {
            const glow = this.add.circle(width * 0.5, height * 0.35, 110, 0xff6f2e, 0.035);
            this.tweens.add({ targets: glow, alpha: 0.09, scale: 1.3, duration: 3200, yoyo: true, repeat: -1 });
          }

          this.scale.on("resize", (size: { width: number; height: number }) => {
            this.scene.restart({ width: size.width, height: size.height });
          });
        }
      }

      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: host.current,
        width: 960,
        height: 420,
        backgroundColor: "#090b12",
        scene: [RiftScene],
        scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.CENTER_BOTH },
        render: {
          antialias: quality !== "low",
          pixelArt: false,
          powerPreference: "low-power",
          clearBeforeRender: true
        },
        fps: { target: quality === "high" ? 60 : 30, forceSetTimeOut: true }
      });
    });

    return () => {
      cancelled = true;
      game?.destroy(true);
    };
  }, [quality]);

  return <div className="arena-stage" ref={host} aria-label="صحنهٔ گرافیکی نبرد" />;
}
