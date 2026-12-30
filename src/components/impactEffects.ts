import { Graphics, Text, TextStyle, type Container } from 'pixi.js';
import type { CombatEffectEvent } from '../types/game';
import { particleStep } from './particleMotion';

interface Particle {
  gfx: Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

interface SlashFx {
  gfx: Graphics;
  life: number;
  maxLife: number;
  expandSpeed: number;
}

interface FloatingLabel {
  text: Text;
  vy: number;
  life: number;
  maxLife: number;
}

export function createImpactEffects(
  fxLayer: Container, labelLayer: Container, screen: { width: number }, reducedMotion: MediaQueryList,
) {
  const particles: Particle[] = [];
  const slashes: SlashFx[] = [];
  const floaters: FloatingLabel[] = [];

  const spawnParticles = (
    cx: number,
    cy: number,
    hex: number,
    count: number,
    speed = 260,
  ) => {
    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      const r = 2.5 + Math.random() * 4.5;
      g.circle(0, 0, r).fill({ color: hex, alpha: 0.95 });
      g.x = cx + (Math.random() - 0.5) * 24;
      g.y = cy + (Math.random() - 0.5) * 24;
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      fxLayer.addChild(g);
      particles.push({
        gfx: g,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
      });
    }
  };

  const spawnSlash = (
    cx: number,
    cy: number,
    hex: number,
    kind: CombatEffectEvent['kind'],
    secondaryHex?: number,
  ) => {
    const g = new Graphics();
    g.x = cx;
    g.y = cy;

    if (kind === 'lantern_beam') {
      g.rect(-24, -220, 48, 440).fill({ color: 0xfef08a, alpha: 0.9 });
      g.rect(-56, -220, 112, 440).fill({ color: hex, alpha: 0.35 });
      g.circle(0, 0, 68).stroke({ width: 5, color: 0xffffff, alpha: 0.95 });
    } else if (kind === 'elemental_reaction') {
      const hue2 = secondaryHex ?? 0xfbbf24;
      g.circle(0, 0, 46).stroke({ width: 6, color: hex, alpha: 0.95 });
      g.circle(0, 0, 64).stroke({ width: 5, color: hue2, alpha: 0.9 });
      g.circle(0, 0, 26).fill({ color: 0xffffff, alpha: 0.35 });
    } else if (kind === 'synergy_ultimate') {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const rayColor = i % 3 === 0 ? 0xfbbf24 : i % 3 === 1 ? 0x38bdf8 : 0xf472b6;
        g.moveTo(0, 0)
          .lineTo(Math.cos(a) * 140, Math.sin(a) * 140)
          .stroke({ width: 5, color: rayColor, alpha: 0.9 });
      }
      g.circle(0, 0, 56).stroke({ width: 6, color: 0xfef08a, alpha: 0.95 });
      g.circle(0, 0, 82).stroke({ width: 4, color: 0x38bdf8, alpha: 0.85 });
    } else if (kind === 'chain_finisher') {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const rayColor = i % 2 === 0 ? hex : 0xfbbf24;
        g.moveTo(0, 0)
          .lineTo(Math.cos(a) * 118, Math.sin(a) * 118)
          .stroke({ width: 5, color: rayColor, alpha: 0.92 });
      }
      g.circle(0, 0, 52).stroke({ width: 6, color: hex, alpha: 0.95 });
      g.circle(0, 0, 74).stroke({ width: 4, color: 0xfef08a, alpha: 0.88 });
    } else if (kind === 'phase_two' || kind === 'boss_stagger') {
      g.circle(0, 0, 58).fill({ color: hex, alpha: 0.28 });
      g.circle(0, 0, 70).stroke({ width: 7, color: hex, alpha: 0.95 });
      g.circle(0, 0, 92).stroke({ width: 4, color: 0xfef08a, alpha: 0.8 });
    } else if (kind === 'shield_break' || kind === 'boss_unstable') {
      g.circle(0, 0, 52).stroke({ width: 6, color: hex, alpha: 0.95 });
      g.circle(0, 0, 32).stroke({ width: 3, color: 0xffffff, alpha: 0.85 });
    } else if (kind === 'boss_counter') {
      g.circle(0, 0, 74).fill({ color: hex, alpha: 0.25 });
      g.circle(0, 0, 74).stroke({ width: 6, color: hex, alpha: 0.95 });
    } else {
      const rot = (Math.random() - 0.5) * 1.4;
      g.rotation = rot;
      g.moveTo(-95, -24)
        .quadraticCurveTo(0, 18, 95, -24)
        .quadraticCurveTo(0, -4, -95, -24)
        .fill({ color: 0xffffff, alpha: 0.95 });
      g.moveTo(-110, -30)
        .quadraticCurveTo(0, 26, 110, -30)
        .stroke({ width: 5, color: hex, alpha: 0.95 });
    }

    const life =
      kind === 'lantern_beam' || kind === 'synergy_ultimate'
        ? 0.62
        : kind === 'elemental_reaction' ||
            kind === 'phase_two' ||
            kind === 'boss_stagger' ||
            kind === 'chain_finisher'
          ? 0.48
          : 0.32;
    const expandSpeed =
      kind === 'synergy_ultimate'
        ? 2.8
        : kind === 'elemental_reaction' ||
            kind === 'phase_two' ||
            kind === 'boss_stagger' ||
            kind === 'chain_finisher' ||
            kind === 'shield_break'
          ? 3.2
          : 1.4;

    fxLayer.addChild(g);
    slashes.push({
      gfx: g,
      life,
      maxLife: life,
      expandSpeed,
    });
  };

  const spawnFloater = (
    cx: number,
    cy: number,
    textStr: string,
    hex: number,
    fontSize = 18,
  ) => {
    const style = new TextStyle({
      fontFamily: 'Pretendard, Inter, system-ui, sans-serif',
      fontSize,
      fontWeight: '800',
      fill: hex,
      stroke: { color: 0x090d16, width: 4 },
      dropShadow: {
        color: 0x000000,
        blur: 4,
        distance: 2,
        alpha: 0.8,
      },
    });
    const txt = new Text({ text: textStr, style });
    txt.anchor.set(0.5);
    txt.x = cx;
    if (txt.width > screen.width * .85) txt.scale.set(screen.width * .85 / txt.width);
    txt.y = cy;
    labelLayer.addChild(txt);
    floaters.push({
      text: txt,
      vy: reducedMotion.matches ? 0 : -32,
      life: 1.25,
      maxLife: 1.25,
    });
  };

  function clearLabels() {
    for (const f of floaters) f.text.destroy();
    floaters.length = 0;
  }

  function clear() {
    clearLabels();
    for (const s of slashes) s.gfx.destroy();
    for (const p of particles) p.gfx.destroy();
    slashes.length = particles.length = 0;
  }

  function update(dt: number) {
    if (particles.length) {
      const step = particleStep(dt);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        p.gfx.x += p.vx * step.travel;
        p.gfx.y += p.vy * step.travel;
        p.vx *= step.velocity;
        p.vy *= step.velocity;
        p.gfx.alpha = Math.max(0, p.life / p.maxLife);
        p.gfx.scale.set(p.gfx.scale.x * step.scale);
        if (p.life <= 0) {
          p.gfx.destroy();
          particles.splice(i, 1);
        }
      }
    }

    for (let i = slashes.length - 1; i >= 0; i--) {
      const s = slashes[i];
      s.life -= dt;
      const progress = 1 - s.life / s.maxLife;
      s.gfx.scale.set(1 + progress * s.expandSpeed * 0.45);
      s.gfx.alpha = Math.max(0, s.life / s.maxLife);
      if (s.life <= 0) {
        s.gfx.destroy();
        slashes.splice(i, 1);
      }
    }

    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.life -= dt;
      f.text.y += f.vy * dt;
      f.text.alpha = Math.min(1, (f.life / f.maxLife) * 1.4);
      if (f.life <= 0) {
        f.text.destroy();
        floaters.splice(i, 1);
      }
    }
    return Boolean(floaters.length || particles.length || slashes.length);
  }

  return { spawnParticles, spawnSlash, spawnFloater, update, clearLabels, clear };
}
