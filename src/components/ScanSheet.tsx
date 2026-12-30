import { Layers, Printer, Redo2, Undo2, X } from 'lucide-react';
import { isAiConfigured } from '../ai/visionAgent';
import { battleTip } from '../engine/battleHand';
import { isFinalRound } from '../engine/roundRules';
import type { turnProgress } from '../engine/turnPath';
import type { GameState } from '../types/game';
import type { BattleActions } from '../useBattleActions';
import { QrVisionScanner } from './QrVisionScanner';
import { RaidDialog } from './RaidDialog';

interface Props {
  game: GameState;
  turn: ReturnType<typeof turnProgress>;
  counter: number;
  lanternReady: boolean;
  actions: Pick<BattleActions, 'canUndo' | 'canRedo' | 'handleUndo' | 'handleRedo' | 'aiBusy' | 'aiConfig'
    | 'scanStatus' | 'setScanStatus' | 'handleReaderScan' | 'handleCaptureForAi' | 'setAiSettingsOpen'>;
  onClose: () => void;
  onDeck: () => void;
  onPrint: () => void;
}

export function ScanSheet({ game, turn, counter, lanternReady, actions, onClose, onDeck, onPrint }: Props) {
  const {
    canUndo, canRedo, handleUndo, handleRedo, aiBusy, aiConfig, scanStatus, setScanStatus,
    handleReaderScan, handleCaptureForAi, setAiSettingsOpen,
  } = actions;
  const scanHint = `보스 HP ${game.boss.hp} · 남은 카드 ${turn.remaining}장 · 반격 ${counter}`;
  return (
    <RaidDialog label="카드 스캔" className="sheet-backdrop" onClose={onClose}>
      <div
        className="sheet-panel sheet-panel-tall"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <h3>카드 스캔</h3>
          <div className="reader-history">
            <button type="button" className="sheet-close" aria-label="되돌리기" title="되돌리기"
              disabled={aiBusy || !canUndo} onClick={handleUndo}><Undo2 size={17} /></button>
            <button type="button" className="sheet-close" aria-label="다시 실행" title="다시 실행"
              disabled={aiBusy || !canRedo} onClick={handleRedo}><Redo2 size={17} /></button>
          </div>
          <button
            type="button"
            className="sheet-close"
            onClick={onClose}
            aria-label="닫기"
          >
            <X size={18} />
          </button>
        </div>
        <div className="scanner-sheet-body">
          <QrVisionScanner
            game={game}
            battleHint={scanHint}
            scanTip={!turn.remaining ? '남은 카드가 없어 충전된 랜턴만 쓸 수 있어요.'
              : game.difficulty === 'abyss' || isFinalRound(game) ? battleTip(game, turn) : undefined}
            onScan={(code, handsFree, color) => {
              const error = handleReaderScan(code, color);
              if (!handsFree && !error) onClose();
              return error;
            }}
            onCaptureForAi={(img, handsFree) => {
              if (!handsFree) onClose();
              void handleCaptureForAi(img);
            }}
            onRequireAiConfig={() => {
              onClose();
              setScanStatus({
                text: '자동 인식을 사용하려면 먼저 AI 에이전트를 설정하세요.',
                isError: true,
              });
              setAiSettingsOpen(true);
            }}
            aiConfigured={isAiConfigured(aiConfig)}
            aiBusy={aiBusy}
            disabled={!!game.pendingColorChoice || (!turn.remaining && !lanternReady)}
            lastScanStatus={scanStatus}
          />
        </div>
        <div className="sheet-foot-row">
          <button
            type="button"
            className="quick-action"
            onClick={onDeck}
          >
            <Layers size={16} />
            카드 덱
          </button>
          <button type="button" className="quick-action" onClick={onPrint}>
            <Printer size={15} /> QR 카드 인쇄
          </button>
        </div>
      </div>
    </RaidDialog>
  );
}
