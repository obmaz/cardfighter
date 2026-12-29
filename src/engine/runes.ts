import { readStoredJson, writeStoredJson } from '../storage';
import type { BaseColor, CardDef, CardKeyword } from '../types/game';

const RUNE_STORAGE_KEY = 'aetheria_runes_v1';
const COLORS: BaseColor[] = ['red', 'green', 'blue'];

// Each style is available in all three colors. Order defines the permanent collection IDs.
interface RuneStyle {
  names: [string, string, string];
  power: number;
  boost: number;
  guard: number;
  dice: number;
  keywords: CardKeyword[];
  description: string;
}

const STYLES: RuneStyle[] = [
  {
    names: ['일식의 송곳니', '가시왕의 창', '빙하 절단'],
    power: 6, boost: 2, guard: 0, dice: 0, keywords: ['strike'],
    description: '주사위 없이 강한 일격을 가합니다.',
  },
  {
    names: ['유성 낙하', '질풍의 화살', '심해의 파동'],
    power: 4, boost: 3, guard: 0, dice: 1, keywords: ['strike', 'dice'],
    description: '주사위로 위력이 최대 2 오릅니다.',
  },
  {
    names: ['잿불의 춤', '갈퀴바람', '쌍둥이 혜성'],
    power: 3, boost: 2, guard: 0, dice: 2, keywords: ['dice'],
    description: '주사위 두 개로 최대 4의 추가 위력을 얻습니다.',
  },
  {
    names: ['불사조의 날개', '수호목의 뿌리', '달빛 가호'],
    power: 3, boost: 2, guard: 2, dice: 1, keywords: ['guard', 'dice'],
    description: '치고 물러나며 반격 피해를 줄입니다.',
  },
  {
    names: ['홍련의 성벽', '고목의 요새', '만년설 방패'],
    power: 2, boost: 2, guard: 4, dice: 0, keywords: ['guard'],
    description: '팀 보호를 4 쌓아 큰 반격에 대비합니다.',
  },
  {
    names: ['사슬 소각', '덩굴 올가미', '봉인의 서리'],
    power: 4, boost: 3, guard: 0, dice: 0, keywords: ['disrupt'],
    description: '색과 관계없이 방해 카드 한 장을 제거합니다.',
  },
  {
    names: ['난롯불의 숨결', '봄비의 축복', '달의 샘물'],
    power: 3, boost: 2, guard: 1, dice: 0, keywords: ['heal', 'guard'],
    description: '팀 체력을 1 회복하고 보호를 1 얻습니다.',
  },
  {
    names: ['태양의 메아리', '숲의 합창', '별무리 공명'],
    power: 3, boost: 4, guard: 0, dice: 1, keywords: ['dice'],
    description: '같은 색에 이어 쓰면 부스트 위력이 4입니다.',
  },
];

export const RUNES = STYLES.flatMap((style, index) =>
  COLORS.map((color, offset) => ({
    id: `RUNE_${String(index * COLORS.length + offset + 1).padStart(2, '0')}`,
    name: style.names[offset],
    seeker: 'shared' as const,
    color,
    power: style.power,
    boostValue: style.boost,
    protection: style.guard,
    diceCount: style.dice,
    keywords: style.keywords,
    description: style.description,
  })),
);

export function runeForCode(raw: string): CardDef {
  const text = raw.trim();
  let seed = 2166136261;
  for (let i = 0; i < text.length; i++) {
    seed = Math.imul(seed ^ text.charCodeAt(i), 16777619);
  }
  const index = (seed ^ (seed >>> 16)) >>> 0;
  return RUNES[index % RUNES.length];
}

export function getRuneById(id: string): CardDef | undefined {
  return RUNES.find(card => card.id === id);
}

export function loadRunes(): CardDef[] {
  const data = readStoredJson(RUNE_STORAGE_KEY);
  if (!Array.isArray(data)) return [];
  const found = new Set(data);
  return RUNES.filter(card => found.has(card.id));
}

export function rememberRune(id: string): boolean {
  if (!getRuneById(id)) return false;
  const ids = loadRunes().map(card => card.id);
  if (ids.includes(id)) return false;
  writeStoredJson(RUNE_STORAGE_KEY, [...ids, id]);
  return true;
}
