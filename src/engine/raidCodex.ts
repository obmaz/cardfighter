import { isRecord, isIntegerInRange, readStoredJson, writeStoredJson } from '../storage';
import { RELIC_CATALOG } from '../data/relics';
import { BOSS_TEMPLATES, DIFFICULTY_META } from '../data/bosses';
import type {
  BossClearRecord,
  BossId,
  DifficultyTier,
  GameState,
  RaidRank,
} from '../types/game';

const CODEX_STORAGE_KEY = 'aetheria_raid_codex_v1';

const RANK_ORDER: Record<RaidRank, number> = {
  S: 4,
  A: 3,
  B: 2,
  C: 1,
};

const DIFFICULTY_ORDER: Record<DifficultyTier, number> = {
  abyss: 3,
  heroic: 2,
  normal: 1,
};

export function computeRaidGrade(state: GameState): {
  rank: RaidRank;
  score: number;
  label: string;
} {
  if (state.phase !== 'victory') {
    const score = Math.min(
      45,
      state.stats.reactionsTriggered * 5 + state.boss.staggerCount * 8,
    );
    return { rank: 'C', score, label: '토벌 실패' };
  }

  const exhaustCount =
    state.players[0].exhaustionCount + state.players[1].exhaustionCount;
  const difficultyBonus =
    DIFFICULTY_META[state.difficulty ?? 'normal'].scoreBonus;
  const score = Math.max(
    0,
    50 +
      (state.maxRounds - state.round) * 8 +
      state.teamHp * 3 +
      state.stats.reactionsTriggered * 5 +
      state.boss.staggerCount * 10 +
      difficultyBonus -
      exhaustCount * 6,
  );

  if (score >= 145) {
    return { rank: 'S', score, label: '완벽한 공명' };
  }
  if (score >= 120) {
    return { rank: 'A', score, label: '탁월한 토벌' };
  }
  if (score >= 95) {
    return { rank: 'B', score, label: '치열한 승리' };
  }
  return { rank: 'C', score, label: '아슬아슬한 결착' };
}

export function loadRaidCodex(): Partial<Record<BossId, BossClearRecord>> {
  const parsed = readStoredJson(CODEX_STORAGE_KEY);
  const codex: Partial<Record<BossId, BossClearRecord>> = {};
  if (!isRecord(parsed)) return codex;
  for (const bossId of Object.keys(BOSS_TEMPLATES) as BossId[]) {
    const rec = parsed[bossId];
    if (isRecord(rec) && rec.bossId === bossId
      && typeof rec.bestRank === 'string' && Object.hasOwn(RANK_ORDER, rec.bestRank)
      && isIntegerInRange(rec.clears, 1) && isIntegerInRange(rec.bestRounds, 1)
      && isIntegerInRange(rec.bestScore, 0) && typeof rec.updatedAt === 'string'
      && typeof rec.lastRelicId === 'string' && Object.hasOwn(RELIC_CATALOG, rec.lastRelicId)
      && (rec.bestDifficulty === undefined || (typeof rec.bestDifficulty === 'string'
        && Object.hasOwn(DIFFICULTY_META, rec.bestDifficulty)))) {
      codex[bossId] = rec as unknown as BossClearRecord;
    }
  }
  return codex;
}

export function victoryMilestone(previous: BossClearRecord | undefined, score: number, rounds: number) {
  if (!previous) return '첫 토벌';
  if (score > previous.bestScore) return `최고 점수 갱신 +${score - previous.bestScore}점`;
  if (rounds < previous.bestRounds) return `최단 기록 갱신 · ${rounds}라운드`;
  if (score === previous.bestScore) return '최고 점수 동점';
  return `최고 기록까지 ${previous.bestScore - score}점`;
}

export function recordVictoryToCodex(
  state: GameState,
): Partial<Record<BossId, BossClearRecord>> {
  const codex = loadRaidCodex();
  if (state.phase !== 'victory') {
    return codex;
  }

  const grade = computeRaidGrade(state);
  const bossId = state.boss.id;
  const prev = codex[bossId];

  const bestRank =
    prev && RANK_ORDER[prev.bestRank] > RANK_ORDER[grade.rank]
      ? prev.bestRank
      : grade.rank;
  const bestRounds = prev
    ? Math.min(prev.bestRounds, state.round)
    : state.round;
  const bestScore = prev
    ? Math.max(prev.bestScore, grade.score)
    : grade.score;

  const currentDifficulty: DifficultyTier = state.difficulty ?? 'normal';
  const prevDifficulty: DifficultyTier = prev?.bestDifficulty ?? 'normal';
  const bestDifficulty =
    DIFFICULTY_ORDER[prevDifficulty] > DIFFICULTY_ORDER[currentDifficulty]
      ? prevDifficulty
      : currentDifficulty;

  const updated: Partial<Record<BossId, BossClearRecord>> = {
    ...codex,
    [bossId]: {
      bossId,
      clears: (prev?.clears ?? 0) + 1,
      bestRank,
      bestRounds,
      bestScore,
      bestDifficulty,
      lastRelicId: state.relicId,
      updatedAt: new Date().toISOString(),
    },
  };

  writeStoredJson(CODEX_STORAGE_KEY, updated);
  return updated;
}
