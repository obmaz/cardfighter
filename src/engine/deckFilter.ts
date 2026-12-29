import { CARDS, getAllowedColors } from '../data/cards';
import { readStoredJson, writeStoredJson } from '../storage';
import type { BaseColor, CardDef, DiscoveredAiCard, SeekerId } from '../types/game';
import { COLOR_NAMES } from './battleHand';
import { RUNES } from './runes';

const PIN_KEY = 'aetheria_favorites_v1';
const known = new Set([...CARDS, ...RUNES].map(card => card.id));

export function loadFavorites(): string[] {
  const saved = readStoredJson(PIN_KEY);
  if (!Array.isArray(saved)) return [];
  return [...new Set(saved.filter((id): id is string => typeof id === 'string' && known.has(id)))];
}

export function toggleFavorite(ids: string[], id: string) {
  if (!known.has(id)) return ids;
  const next = ids.includes(id) ? ids.filter(key => key !== id) : [id, ...ids];
  writeStoredJson(PIN_KEY, next);
  return next;
}

export function favoriteCards(ids: string[], party: SeekerId[], found: CardDef[]) {
  const available = [...CARDS, ...found].filter(card => card.seeker === 'shared' || party.includes(card.seeker));
  return ids.flatMap(id => available.filter(card => card.id === id));
}

export function filterDeck<T extends CardDef | DiscoveredAiCard>(
  cards: T[], query: string, color: BaseColor | null,
) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!color && !terms.length) return cards;
  return cards.filter(card => {
    const colors = getAllowedColors(card.color);
    if (color && !colors.includes(color)) return false;
    const fields = 'skillTitle' in card
      ? [card.cardName, card.skillTitle, card.specialNote, card.guard && '보호 방어', card.disruptChallenge && '해제']
      : [card.name, card.description, ...card.keywords, card.protection && '보호 방어',
         card.diceCount && '주사위', card.keywords.includes('disrupt') && '해제'];
    const words = [card.id, ...colors.map(c => COLOR_NAMES[c]), card.color === 'lantern' && '랜턴', ...fields]
      .filter(Boolean).join(' ').toLowerCase();
    return terms.every(term => words.includes(term));
  });
}
