import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
  Texture,
} from 'pixi.js';
import type {
  BaseColor,
  BossId,
  BossState,
  CombatEffectEvent,
  DiceRollSummary,
  TemporalStance,
} from '../types/game';
import { DIALOG_CHANGE, isBattleCovered } from './RaidDialog';
import { sfx } from '../audio/sfx';

interface BossViewportPixiProps {
  boss: BossState;
  effectQueue: CombatEffectEvent[];
  lastDiceRoll: DiceRollSummary | null;
}

interface Particle {
  gfx: Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  scaleDecay: number;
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

const COLOR_HEX: Record<BaseColor | 'lantern' | 'void', number> = {
  red: 0xff4d4f,
  green: 0x36d399,
  blue: 0x38bdf8,
  lantern: 0xfbbf24,
  void: 0xc084fc,
};

const DICE_COLOR_BADGE: Record<string, { label: string; cls: string }> = {
  red: { label: '힘', cls: 'die-red' },
  green: { label: '기교', cls: 'die-green' },
  blue: { label: '지혜', cls: 'die-blue' },
  wild: { label: '별빛', cls: 'die-wild' },
  blank: { label: '공백', cls: 'die-blank' },
};

function getReactionHues(ev: CombatEffectEvent): [number, number] {
  if (ev.label.includes('융해')) return [COLOR_HEX.red, COLOR_HEX.blue];
  if (ev.label.includes('균열')) return [COLOR_HEX.blue, COLOR_HEX.green];
  if (ev.label.includes('파쇄')) return [COLOR_HEX.red, COLOR_HEX.green];
  return [COLOR_HEX[ev.color] ?? 0xffffff, COLOR_HEX.lantern];
}

export const BossViewportPixi = memo(function BossViewportPixi({
  boss,
  effectQueue,
  lastDiceRoll,
}: BossViewportPixiProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const bossRef = useRef<BossState>(boss);
  const wake = useRef<(() => void) | null>(null);

  const previousQueue = useRef<CombatEffectEvent[]>([]);
  const [rendererFailed, setRendererFailed] = useState(false);
  const pendingEventsRef = useRef<CombatEffectEvent[]>([]);
  const clearImpact = useRef(false);
  const prevStanceRef = useRef<{ bossId: BossId; stance: TemporalStance | null }>({
    bossId: boss.id,
    stance: boss.temporalStance,
  });

  useLayoutEffect(() => {
    bossRef.current = boss;
    wake.current?.();
  }, [boss, effectQueue]);

  useLayoutEffect(() => {
    const previous = previousQueue.current;
    previousQueue.current = effectQueue;
    const last = effectQueue.at(-1);
    if (!last || (previous.includes(last) && last !== previous.at(-1))) {
      // Undo restored a snapshot. Its effects have already played.
      pendingEventsRef.current = [];
      clearImpact.current = true;
      return;
    }
    const cursor = previous.at(-1);
    const index = cursor ? effectQueue.indexOf(cursor) : -1;
    if (index < 0) pendingEventsRef.current = [];
    const fresh = effectQueue.slice(index + 1);
    // Several scans can arrive while the camera covers the arena.
    if (!rendererFailed && fresh.length) pendingEventsRef.current = fresh;
    fresh.forEach(ev => sfx.playEffect(ev));
  }, [effectQueue, rendererFailed]);

  useEffect(() => {
    const prev = prevStanceRef.current;
    if (
      prev.bossId === boss.id &&
      boss.id === 'chronos_wyrm' &&
      boss.temporalStance &&
      prev.stance !== boss.temporalStance
    ) {
      sfx.playTemporalShift(boss.temporalStance);
    }
    prevStanceRef.current = { bossId: boss.id, stance: boss.temporalStance };
  }, [boss.id, boss.temporalStance]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let destroyed = false;
    let initialized = false;
    const app = new Application();
    const listeners = new AbortController();
    const textures: Texture[] = [];

    const particles: Particle[] = [];
    const slashes: SlashFx[] = [];
    const floaters: FloatingLabel[] = [];

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let shakeTimer = 0;
    let shakeStrength = 0;
    let flashTimer = 0;
    let bossRecoil = 0;
    let elapsed = 0;

    const initPixi = async () => {
      await app.init({
        autoStart: false,
        backgroundAlpha: 0,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
        resizeTo: host,
      });

      initialized = true;
      if (destroyed) {
        app.destroy(true, { children: true });
        return;
      }

      host.innerHTML = '';
      host.appendChild(app.canvas);
      app.canvas.style.width = '100%';
      app.canvas.style.height = '100%';
      app.canvas.style.display = 'block';

      const world = new Container();
      const backdropLayer = new Container();
      const bgLayer = new Graphics();
      const bossLayer = new Container();
      const phase2Aura = new Graphics().circle(0, 0, 96).stroke({ width: 3, color: 0xffffff });
      const phase2Glow = new Graphics().circle(0, 0, 86).fill({ color: 0xffffff, alpha: 0.1 });
      const gearOuter = new Graphics();
      const gearInner = new Graphics();
      const orbs = Array.from({ length: 3 }, () => new Graphics());
      const bossBody = new Graphics();
      const corePulse = new Graphics();
      const bossArtHolder = new Container();
      const bossFlashOverlay = new Graphics();
      bossFlashOverlay.circle(0, 0, 108).fill({ color: 0xffffff, alpha: 0.68 });
      bossFlashOverlay.visible = false;
      const barrierGfx = new Graphics();
      const staggerRingGfx = new Graphics().ellipse(0, -56, 36, 10)
        .stroke({ width: 2.5, color: 0xfbbf24, alpha: 0.9 });
      const stars = Array.from({ length: 3 }, () => new Graphics()
        .circle(0, 0, 4).fill({ color: 0xfef08a, alpha: 0.98 }));
      const fxLayer = new Container();
      const labelLayer = new Container();

      bossLayer.addChild(
        phase2Aura,
        phase2Glow,
        gearOuter,
        gearInner,
        ...orbs,
        bossBody,
        corePulse,
        bossArtHolder,
        bossFlashOverlay,
        barrierGfx,
        staggerRingGfx,
        ...stars,
      );
      world.addChild(backdropLayer, bgLayer, bossLayer, fxLayer, labelLayer);
      app.stage.addChild(world);

      let arenaBgSprite: Sprite | null = null;
      const bossTextures: Partial<Record<BossId, Texture>> = {};
      let activeSpriteBossId: BossId | null = null;
      let activeBossSprite: Sprite | null = null;

      let lastBoss: BossState | null = null;
      let lastFlash = false;
      let lastWidth = 0;
      let lastHeight = 0;
      const requested = new Set<BossId>();

      // Use the browser's image cache shared with CSS. Only this viewport owns
      // the resulting Pixi textures, so they can be released on unmount.
      const loadArt = async (url: string, apply: (texture: Texture) => void) => {
        const image = new Image();
        image.src = url;
        try {
          await image.decode();
        } catch {
          return; // Keep the vector fallback.
        }
        if (destroyed) return;
        const texture = Texture.from(image, true);
        textures.push(texture);
        apply(texture);
        lastBoss = null;
        wake.current?.();
      };

      void loadArt('./assets/arena_bg.jpg', texture => {
        arenaBgSprite = new Sprite(texture);
        arenaBgSprite.anchor.set(0.5);
        arenaBgSprite.alpha = 0.9;
        backdropLayer.addChild(arenaBgSprite);
      });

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
            scaleDecay: 0.96,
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
        if (txt.width > app.screen.width * .85) txt.scale.set(app.screen.width * .85 / txt.width);
        txt.y = cy;
        labelLayer.addChild(txt);
        floaters.push({
          text: txt,
          vy: reducedMotion.matches ? 0 : -32,
          life: 1.25,
          maxLife: 1.25,
        });
      };

      const animateBoss = (cx: number, cy: number, b: BossState) => {
        const isPhase2 = b.phase === 2;
        const time = elapsed * (isPhase2 ? 1.85 : 1);
        bossLayer.x = bossRecoil && !reducedMotion.matches ? cx + (Math.random() - 0.5) * bossRecoil * 12 : cx;
        bossLayer.y = cy + (b.staggered ? 6 : Math.sin(elapsed * (isPhase2 ? 3.8 : 2.4)) * 5);
        if (b.id === 'vainglory_core') {
          gearOuter.rotation = time * (b.isOverheated ? 1.1 : 0.4);
          gearInner.rotation = -time * 0.65;
        } else if (b.id === 'chronos_wyrm') {
          const direction = b.temporalStance === 'rewind' ? -1 : 1;
          gearOuter.rotation = time * 0.55 * direction;
          gearInner.rotation = -time * 0.9 * direction;
        } else {
          gearOuter.rotation = gearInner.rotation = 0;
          barrierGfx.rotation = time * 0.25;
          for (let i = 0; i < orbs.length; i++) {
            const a = time * 0.9 + (i * Math.PI * 2) / orbs.length;
            orbs[i].position.set(Math.cos(a) * 114, Math.sin(a) * 86);
          }
        }
        if (b.staggered) {
          for (let i = 0; i < stars.length; i++) {
            const a = elapsed * 3.8 + (i * Math.PI * 2) / stars.length;
            stars[i].position.set(Math.cos(a) * 36, -56 + Math.sin(a) * 10);
          }
        }
        if (isPhase2) {
          const pulse = Math.sin(elapsed * 6);
          phase2Aura.scale.set(1 + pulse * 6 / 96);
          phase2Glow.scale.set(1 + pulse * 6 / 86);
          phase2Aura.alpha = 0.55 + pulse * 0.2;
        }
        if (activeBossSprite) {
          activeBossSprite.alpha = flashTimer > 0 ? 0.65 + 0.35 * Math.abs(Math.sin(flashTimer * 50)) : 1;
        } else if (b.id !== 'kalos_prime') {
          corePulse.scale.set(b.id === 'vainglory_core' ? 1 + Math.sin(elapsed * 5) / 8 : 1 + Math.sin(elapsed * 4) / 6);
        }
        bossFlashOverlay.visible = flashTimer > 0 && !activeBossSprite;
      };

      // Keep geometry until a boss snapshot, display size or texture changes.
      const drawBoss = (w: number, h: number, b: BossState) => {
        const flash = !activeBossSprite && flashTimer > 0;
        if (lastBoss === b && w === lastWidth && h === lastHeight && flash === lastFlash) return;
        lastBoss = b;
        lastWidth = w;
        lastHeight = h;
        lastFlash = flash;

        const cx = w * 0.5;
        const cy = h * (w > h ? 0.424 : 0.40);
        const bossScale = Math.min(w / 202, h / (h < 540 ? 480 : 430));
        const isPhase2 = b.phase === 2;
        staggerRingGfx.visible = b.staggered;
        for (const star of stars) star.visible = b.staggered;
        phase2Aura.visible = phase2Glow.visible = isPhase2;
        if (isPhase2) {
          phase2Aura.tint = phase2Glow.tint =
            b.id === 'kalos_prime' ? 0xc084fc : b.id === 'chronos_wyrm' ? 0x38bdf8 : 0xff4d4f;
        }

        if (arenaBgSprite) {
          const texW = arenaBgSprite.texture.width || 1;
          const texH = arenaBgSprite.texture.height || 1;
          const scale = Math.max(w / texW, h / texH);
          arenaBgSprite.x = w * 0.5;
          arenaBgSprite.y = h * 0.5 + Math.max(0, texH * scale - h) * 0.14;
          arenaBgSprite.scale.set(scale);
          arenaBgSprite.tint = isPhase2
            ? b.id === 'kalos_prime'
              ? 0xf3e8ff
              : b.id === 'chronos_wyrm'
                ? 0xe0f2fe
                : 0xffe4e6
            : 0xffffff;
        }

        const tex = bossTextures[b.id];
        if (tex && activeSpriteBossId !== b.id) {
          bossArtHolder.removeChildren().forEach((c) => c.destroy());
          const spr = new Sprite(tex);
          spr.anchor.set(0.5);
          const scale = 268 / Math.max(tex.width || 268, tex.height || 268);
          spr.scale.set(scale);
          bossArtHolder.addChild(spr);
          activeBossSprite = spr;
          activeSpriteBossId = b.id;
        } else if (!tex && activeBossSprite && activeSpriteBossId !== b.id) {
          bossArtHolder.removeChildren().forEach((c) => c.destroy());
          activeBossSprite = null;
          activeSpriteBossId = null;
        }

        bossLayer.scale.set(bossScale);

        const hasSprite = Boolean(activeBossSprite);
        if (activeBossSprite) {
          activeBossSprite.tint = isPhase2
            ? b.id === 'kalos_prime'
              ? 0xe9d5ff
              : b.id === 'chronos_wyrm'
                ? 0xbae6fd
                : 0xffd1c1
            : 0xffffff;
        }

        bgLayer.clear();
        const auraHex = isPhase2
          ? b.id === 'kalos_prime'
            ? 0xa855f7
            : b.id === 'chronos_wyrm'
              ? 0x0ea5e9
              : 0xef4444
          : b.id === 'kalos_prime'
            ? 0x7e22ce
            : b.id === 'chronos_wyrm'
              ? b.temporalStance === 'rewind'
                ? 0x38bdf8
                : 0xf59e0b
              : b.isOverheated
                ? 0xef4444
                : b.isUnstable
                  ? 0x38bdf8
                  : 0xd97706;

        bgLayer.ellipse(cx, cy + 88, 178, 38).fill({
          color: auraHex,
          alpha: isPhase2 ? 0.28 : 0.16,
        });
        bgLayer.ellipse(cx, cy + 88, 126, 26).stroke({
          width: isPhase2 ? 2.5 : 1.5,
          color: auraHex,
          alpha: isPhase2 ? 0.72 : 0.45,
        });
        bgLayer.ellipse(cx, cy + 88, 150, 31).stroke({
          width: 1,
          color: 0xfde68a,
          alpha: isPhase2 ? 0.36 : 0.22,
        });

        gearOuter.clear();
        gearInner.clear();
        bossBody.clear();
        corePulse.clear();
        barrierGfx.clear();
        for (const orb of orbs) orb.visible = b.id === 'kalos_prime';

        if (b.id === 'vainglory_core') {
          const teeth = 12;
          for (let i = 0; i < teeth; i++) {
            const a = (i / teeth) * Math.PI * 2;
            const x1 = Math.cos(a) * 116;
            const y1 = Math.sin(a) * 116;
            const x2 = Math.cos(a) * 128;
            const y2 = Math.sin(a) * 128;
            gearOuter.moveTo(x1, y1).lineTo(x2, y2).stroke({
              width: 6,
              color: b.isOverheated || isPhase2 ? 0xf97316 : 0xd97706,
              alpha: 0.45,
            });
          }
          gearOuter.circle(0, 0, 116).stroke({
            width: 3,
            color: isPhase2 ? 0xff4d4f : 0xf59e0b,
            alpha: 0.42,
          });

          gearInner.circle(0, 0, 102).stroke({
            width: 2,
            color: b.isUnstable ? 0x38bdf8 : isPhase2 ? 0xfca5a5 : 0xfde68a,
            alpha: 0.35,
          });
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            gearInner
              .circle(Math.cos(a) * 102, Math.sin(a) * 102, 3.5)
              .fill({ color: 0xfef3c7, alpha: 0.6 });
          }

          if (!hasSprite) {
            const coreColor =
              flashTimer > 0
                ? 0xffffff
                : b.isOverheated || isPhase2
                  ? 0xff4d4f
                  : b.isUnstable
                    ? 0x38bdf8
                    : 0xf59e0b;

            bossBody
              .moveTo(0, -40)
              .lineTo(32, -10)
              .lineTo(24, 34)
              .lineTo(-24, 34)
              .lineTo(-32, -10)
              .closePath()
              .fill({ color: 0x1e293b, alpha: 0.96 })
              .stroke({ width: 3, color: coreColor });

            corePulse
              .circle(0, 0, 16)
              .fill({ color: coreColor, alpha: 0.9 });
            corePulse.circle(0, 0, 7).fill({ color: 0xffffff, alpha: 0.95 });
          }
        } else if (b.id === 'chronos_wyrm') {
          // Chronos Wyrm: Concentric golden-cyan time rings + hourglass core
          const primaryRing = b.temporalStance === 'rewind' ? 0x38bdf8 : 0xfbbf24;
          const secondaryRing = b.temporalStance === 'rewind' ? 0xfbbf24 : 0x38bdf8;

          gearOuter.circle(0, 0, 118).stroke({
            width: 2.5,
            color: primaryRing,
            alpha: 0.45,
          });
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            const inner = i % 3 === 0 ? 108 : 113;
            gearOuter
              .moveTo(Math.cos(a) * inner, Math.sin(a) * inner)
              .lineTo(Math.cos(a) * 122, Math.sin(a) * 122)
              .stroke({ width: i % 3 === 0 ? 2.5 : 1.2, color: primaryRing, alpha: 0.5 });
          }

          gearInner.circle(0, 0, 102).stroke({
            width: 2,
            color: secondaryRing,
            alpha: 0.4,
          });
          for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2;
            gearInner
              .circle(Math.cos(a) * 102, Math.sin(a) * 102, 4)
              .fill({ color: secondaryRing, alpha: 0.65 });
          }

          if (!hasSprite) {
            const coreHue = flashTimer > 0 ? 0xffffff : primaryRing;
            // Hourglass silhouette
            bossBody
              .moveTo(-26, -34)
              .lineTo(26, -34)
              .lineTo(6, 0)
              .lineTo(26, 34)
              .lineTo(-26, 34)
              .lineTo(-6, 0)
              .closePath()
              .fill({ color: 0x0f172a, alpha: 0.96 })
              .stroke({ width: 3, color: coreHue });
            corePulse.circle(0, 0, 9).fill({
              color: secondaryRing,
              alpha: 0.95,
            });
          }
        } else {
          // Kalos Prime: Void Alchemist
          gearOuter.circle(0, 0, 114).stroke({
            width: 2,
            color: isPhase2 ? 0xe879f9 : 0x8b5cf6,
            alpha: 0.38,
          });
          for (const [i, orb] of orbs.entries()) {
            orb.clear()
              .circle(0, 0, 8)
              .fill({ color: i < b.voidGauge ? 0xe879f9 : 0x1e1b4b, alpha: 0.88 })
              .stroke({ width: 2, color: 0x38bdf8, alpha: 0.85 });
          }

          if (!hasSprite) {
            const bodyGlow = flashTimer > 0 ? 0xffffff : isPhase2 ? 0xe879f9 : 0xa855f7;
            bossBody
              .moveTo(0, -46)
              .lineTo(36, 26)
              .lineTo(0, 42)
              .lineTo(-36, 26)
              .closePath()
              .fill({ color: 0x17153b, alpha: 0.96 })
              .stroke({ width: 3, color: bodyGlow });

            bossBody
              .circle(-10, -8, 4.5)
              .fill({ color: 0x38bdf8 })
              .circle(10, -8, 4.5)
              .fill({ color: 0x38bdf8 });
          }

          if (b.invulnerable) {
            for (let i = 0; i < 6; i++) {
              const a1 = (i / 6) * Math.PI * 2;
              const a2 = ((i + 1) / 6) * Math.PI * 2;
              barrierGfx
                .moveTo(Math.cos(a1) * 96, Math.sin(a1) * 96)
                .lineTo(Math.cos(a2) * 96, Math.sin(a2) * 96)
                .stroke({ width: 2.5, color: 0xc084fc, alpha: 0.65 });
            }
            barrierGfx.circle(0, 0, 96).fill({ color: 0xa855f7, alpha: 0.08 });
          }
        }
      };

      app.ticker.add((ticker) => {
        if (destroyed) return;
        const dt = ticker.deltaMS / 1000;
        if (!reducedMotion.matches) elapsed += dt;
        else shakeTimer = 0;

        const w = app.screen.width;
        const h = app.screen.height;
        const cx = w * 0.5;
        const cy = h * (w > h ? 0.424 : 0.40);

        if (clearImpact.current) {
          clearImpact.current = false;
          shakeTimer = flashTimer = bossRecoil = 0;
          floaters.splice(0).forEach(f => f.text.destroy());
          slashes.splice(0).forEach(s => s.gfx.destroy());
          particles.splice(0).forEach(p => p.gfx.destroy());
        }

        // Keep one readable impact per input even when a hit breaks multiple
        // shields, triggers a reaction and starts phase two simultaneously.
        const pending = pendingEventsRef.current;
        if (pending.length) {
          floaters.splice(0).forEach(f => f.text.destroy());
          const newest = [...pending].reverse();
          const hit = newest.find(ev => ['card_hit', 'boost_chain', 'lantern_beam', 'synergy_ultimate', 'boss_counter'].includes(ev.kind));
          const accent = newest.find(ev => (!hit || ev.id >= hit.id) && ['phase_two', 'boss_stagger', 'chain_finisher', 'elemental_reaction', 'shield_break', 'blocked', 'exhaustion'].includes(ev.kind));
          const numberSize = Math.round(Math.min(62, Math.max(28, h * .065)));
          if (hit) {
            const counter = hit.kind === 'boss_counter';
            const label = hit.amount ? `${counter ? '반격 ' : ''}−${hit.amount}` : counter ? '방어 성공' : '무적';
            const tint = !counter ? 0xffedb5 : hit.amount ? 0xff8776 : 0x91f4ff;
            spawnFloater(cx, cy - 12, label, tint, numberSize);
          }
          if (accent) {
            const title = accent.kind === 'phase_two' ? '2페이즈 각성!' : accent.kind === 'boss_stagger' ? '그로기!'
              : accent.kind === 'chain_finisher' ? '트리플 체인!' : accent.kind === 'elemental_reaction'
                ? accent.label.split(']')[0].split('[').pop()! : accent.label;
            spawnFloater(cx, cy - numberSize, title, 0xffe091, Math.max(16, numberSize * .55));
          }
        }
        if (reducedMotion.matches) pending.length = 0;
        for (const ev of pending) {
          const hex = COLOR_HEX[ev.color] ?? 0xffffff;
          if (ev.kind === 'card_hit' || ev.kind === 'boost_chain') {
            shakeTimer = 0.2;
            shakeStrength = ev.kind === 'boost_chain' ? 9 : 6;
            flashTimer = 0.08;
            bossRecoil = 1.0;
            spawnSlash(cx, cy, hex, ev.kind);
            spawnParticles(cx, cy, hex, ev.kind === 'boost_chain' ? 36 : 24, 280);
          } else if (ev.kind === 'elemental_reaction') {
            const [hue1, hue2] = getReactionHues(ev);
            shakeTimer = 0.34;
            shakeStrength = 12;
            flashTimer = 0.12;
            bossRecoil = 1.3;
            spawnSlash(cx, cy, hue1, 'elemental_reaction', hue2);
            spawnParticles(cx, cy, hue1, 28, 340);
            spawnParticles(cx, cy, hue2, 28, 340);
          } else if (ev.kind === 'synergy_ultimate') {
            shakeTimer = 0.5;
            shakeStrength = 16;
            flashTimer = 0.18;
            bossRecoil = 1.8;
            spawnSlash(cx, cy, 0xfbbf24, 'synergy_ultimate');
            spawnParticles(cx, cy, 0xfbbf24, 34, 420);
            spawnParticles(cx, cy, 0x38bdf8, 24, 380);
            spawnParticles(cx, cy, 0xf472b6, 20, 360);
          } else if (ev.kind === 'phase_two') {
            const p2Hex =
              bossRef.current.id === 'kalos_prime'
                ? 0xc084fc
                : bossRef.current.id === 'chronos_wyrm'
                  ? 0x38bdf8
                  : 0xff4d4f;
            shakeTimer = 0.55;
            shakeStrength = 15;
            flashTimer = 0.16;
            bossRecoil = 1.4;
            spawnSlash(cx, cy, p2Hex, 'phase_two');
            spawnParticles(cx, cy, p2Hex, 44, 360);
            spawnParticles(cx, cy, 0xfbbf24, 18, 280);
          } else if (ev.kind === 'lantern_beam') {
            shakeTimer = 0.4;
            shakeStrength = 14;
            flashTimer = 0.14;
            bossRecoil = 1.5;
            spawnSlash(cx, cy, 0xfbbf24, 'lantern_beam');
            spawnParticles(cx, cy, 0xfbbf24, 56, 360);
          } else if (ev.kind === 'shield_break') {
            shakeTimer = 0.25;
            shakeStrength = 8;
            spawnSlash(cx, cy, hex, 'shield_break');
            spawnParticles(cx, cy, hex, 32, 310);
          } else if (ev.kind === 'chain_finisher') {
            shakeTimer = 0.36;
            shakeStrength = 12;
            flashTimer = 0.14;
            bossRecoil = 1.45;
            spawnSlash(cx, cy, hex, 'chain_finisher');
            spawnParticles(cx, cy, hex, 28, 350);
            spawnParticles(cx, cy, 0xfbbf24, 16, 320);
          } else if (ev.kind === 'boss_stagger') {
            shakeTimer = 0.45;
            shakeStrength = 14;
            flashTimer = 0.16;
            bossRecoil = 1.6;
            spawnSlash(cx, cy, 0xfbbf24, 'boss_stagger');
            spawnParticles(cx, cy, 0xfbbf24, 40, 360);
            spawnParticles(cx, cy, 0xffffff, 18, 280);
          } else if (ev.kind === 'boss_counter' && !ev.amount) {
            shakeTimer = 0;
            spawnSlash(cx, cy, 0x53deff, 'boss_counter');
            spawnParticles(cx, cy, 0xaaf6ff, 18, 170);
          } else if (ev.kind === 'boss_counter') {
            shakeTimer = 0.35;
            shakeStrength = 11;
            spawnSlash(cx, cy, hex, 'boss_counter');
            spawnParticles(cx, cy, hex, 30, 260);
          } else {
            spawnParticles(cx, cy, hex, 16, 180);
          }
        }

        pending.length = 0;

        if (shakeTimer > 0 && !reducedMotion.matches) {
          shakeTimer = Math.max(0, shakeTimer - dt);
          world.x = (Math.random() - 0.5) * shakeStrength * 2;
          world.y = (Math.random() - 0.5) * shakeStrength * 2;
        } else {
          world.x = 0;
          world.y = 0;
        }

        flashTimer = Math.max(0, flashTimer - dt);
        bossRecoil = Math.max(0, bossRecoil - dt * 5);

        drawBoss(w, h, bossRef.current);
        animateBoss(cx, cy, bossRef.current);

        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.life -= dt;
          p.gfx.x += p.vx * dt;
          p.gfx.y += p.vy * dt;
          p.vx *= 0.94;
          p.vy *= 0.94;
          p.gfx.alpha = Math.max(0, p.life / p.maxLife);
          p.gfx.scale.set(p.gfx.scale.x * p.scaleDecay);
          if (p.life <= 0) {
            p.gfx.destroy();
            particles.splice(i, 1);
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
        if (reducedMotion.matches && !floaters.length && !particles.length && !slashes.length) {
          app.stop();
        }
      });

      const sync = () => {
        if (document.hidden || isBattleCovered()) {
          app.stop();
          clearImpact.current = true;
          return;
        }
        const { id } = bossRef.current;
        if (!requested.has(id)) {
          requested.add(id);
          void loadArt(`./assets/${id}.png`, texture => { bossTextures[id] = texture; });
        }
        app.start();
      };
      wake.current = sync;
      const options = { signal: listeners.signal };
      document.addEventListener(DIALOG_CHANGE, sync, options);
      document.addEventListener('visibilitychange', sync, options);
      reducedMotion.addEventListener('change', sync, options);
      app.renderer.on('resize', sync);
      sync();
    };

    queueMicrotask(() => {
      if (destroyed) return;
      void initPixi().catch(() => {
        if (!destroyed) {
          pendingEventsRef.current = [];
          setRendererFailed(true);
        }
      });
    });

    return () => {
      destroyed = true;
      listeners.abort();
      if (wake.current) app.renderer.off('resize', wake.current);
      wake.current = null;
      if (initialized) app.destroy(true, { children: true });
      textures.forEach(texture => texture.destroy(true));
    };
  }, []);

  return (
    <div className={`boss-viewport ${boss.phase === 2 ? 'viewport-phase2' : ''}`}>
      <div ref={hostRef} className="boss-pixi-canvas" />
      {rendererFailed && <img className="boss-fallback-art" src={`./assets/${boss.id}.png`} alt={boss.name} />}

      {lastDiceRoll && (
        <div key={`dice-${lastDiceRoll.id}`} className="dice-tray-overlay">
          <span className="dice-tray-title">주사위 +{lastDiceRoll.totalBonus}</span>
          <div className="dice-list">
            {lastDiceRoll.results.map((die, dieIdx) => {
              const info = DICE_COLOR_BADGE[die.face] ?? DICE_COLOR_BADGE.blank;
              return (
                <span key={`${lastDiceRoll.id}-${dieIdx}`} className={`die-chip ${info.cls}`}>
                  {info.label} +{die.bonusPower}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});
