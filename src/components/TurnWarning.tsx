import { useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import { findRescue } from '../engine/battleHand';
import { isFinalRound } from '../engine/roundRules';
import type { GameState } from '../types/game';
import type { BattleActions } from '../useBattleActions';
import { RaidDialog } from './RaidDialog';

interface Props {
  game: GameState;
  counter: number;
  actions: Pick<BattleActions, 'advance' | 'canUndo' | 'handleUndo' | 'setDangerOpen' | 'handleScanCode' | 'handleTriggerSynergy'>;
}

export function TurnWarning({ game, counter, actions }: Props) {
  const { advance, canUndo, handleUndo, setDangerOpen, handleScanCode, handleTriggerSynergy } = actions;
  const lastRound = isFinalRound(game);
  const rescue = useMemo(() => findRescue(game), [game]);
  return (
    <RaidDialog label={lastRound ? '마지막 라운드' : '치명적인 반격'}
      className="modal-backdrop" onClose={() => setDangerOpen(false)}>
      <div className="choice-modal raid-warning">
        <h3>지금 턴을 끝내면 패배합니다</h3>
        <p>{lastRound ? `마지막 라운드 · 보스 체력 ${game.boss.hp}`
          : `남은 체력 ${game.teamHp} · 예상 반격 ${counter}`}</p>
        {rescue ? (
          <button type="button" className="rescue-play" onClick={() => {
            setDangerOpen(false);
            if (rescue.id === 'SYNERGY_ULTIMATE') handleTriggerSynergy();
            else handleScanCode(rescue.id);
          }}>
            <Sparkles size={20} />
            <span><strong>{rescue.name} 사용</strong>
              <small>{rescue.lethal ? '이번 공격으로 확정 처치' : `바로 턴을 끝내도 체력 최소 ${rescue.minHp} 남음`}</small>
            </span>
          </button>
        ) : <p>다른 카드를 스캔하거나 직전 행동을 되돌려 공격 순서를 바꿔 보세요.</p>}
        <div className="result-actions">
          <button type="button" data-initial-focus className="btn-phase-next" onClick={() => setDangerOpen(false)}>다시 선택</button>
          {!rescue && canUndo && <button type="button" className="btn-ghost"
            onClick={() => { setDangerOpen(false); handleUndo(); }}>되돌리기</button>}
          <button type="button" className="btn-ghost" onClick={() => advance(true)}>턴 종료</button>
        </div>
      </div>
    </RaidDialog>
  );
}
