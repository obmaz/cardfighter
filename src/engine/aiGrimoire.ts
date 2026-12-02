import { isRecord, isIntegerInRange, readStoredJson, writeStoredJson } from '../storage';
import type { AiCardAction, DiscoveredAiCard } from '../types/game';

const GRIMOIRE_STORAGE_KEY = 'aetheria_ai_grimoire_v1';
const MAX_GRIMOIRE_CARDS = 24;

function makeCardId(action: AiCardAction): string {
  return `${action.color}:${action.cardName.trim().toLowerCase()}`;
}

export function loadAiGrimoire(): DiscoveredAiCard[] {
  const parsed = readStoredJson(GRIMOIRE_STORAGE_KEY);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((card): card is DiscoveredAiCard =>
    isRecord(card) && typeof card.id === 'string'
    && typeof card.cardName === 'string' && Boolean(card.cardName.trim())
    && typeof card.color === 'string' && ['red', 'blue', 'green', 'lantern'].includes(card.color)
    && typeof card.skillTitle === 'string'
    && isIntegerInRange(card.damage, 1, 15) && isIntegerInRange(card.guard, 0, 5)
    && typeof card.disruptChallenge === 'boolean' && typeof card.battleCry === 'string'
    && typeof card.specialNote === 'string' && typeof card.lastSeenAt === 'string'
    && isIntegerInRange(card.timesUsed, 0)
  ).slice(0, MAX_GRIMOIRE_CARDS);
}

export function recordAiCardToGrimoire(
  action: AiCardAction, used = true,
): DiscoveredAiCard[] {
  const existing = loadAiGrimoire();
  const id = makeCardId(action);
  const now = new Date().toISOString();
  const prev = existing.find((item) => item.id === id);

  const entry: DiscoveredAiCard = {
    id,
    cardName: action.cardName.trim() || '미확인 카드',
    color: action.color,
    skillTitle: action.skillTitle,
    damage: action.damage,
    guard: action.guard,
    disruptChallenge: action.disruptChallenge,
    specialNote: action.specialNote,
    battleCry: action.battleCry,
    timesUsed: (prev?.timesUsed ?? 0) + (used ? 1 : 0),
    lastSeenAt: now,
  };

  const updated = [entry, ...existing.filter((item) => item.id !== id)]
    .slice(0, MAX_GRIMOIRE_CARDS);

  writeStoredJson(GRIMOIRE_STORAGE_KEY, updated);
  return updated;
}

export function clearAiGrimoire(): void {
  writeStoredJson(GRIMOIRE_STORAGE_KEY, null);
}
