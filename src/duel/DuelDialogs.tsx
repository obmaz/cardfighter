import type { MouseEventHandler } from 'react';
import { ArrowRight, Flame, RotateCcw, X } from 'lucide-react';
import { RaidDialog } from '../components/RaidDialog';
import { AWAKEN_AT, findTurningPoint, LANTERN, type Duel } from './rules';

export function DuelHelp({ solo, onClose }: { solo: boolean; onClose: () => void }) {
  return (
    <RaidDialog label="결투 방법" className="modal-backdrop" onClose={onClose}>
      <div className="choice-modal duel-sheet">
        <div className="duel-sheet-top">
          <h3>30초 태엽 결투</h3>
          <button type="button" className="sheet-close" aria-label="닫기" onClick={onClose}><X size={18} /></button>
        </div>
        <p>{solo ? '보스나 아래 버튼을 두 번 눌러요. 같은 곳을 두 번 쳐도 돼요.'
          : '한 화면에서 왼쪽 1P와 오른쪽 2P가 한 대씩 쳐요. 매번 먼저 치는 사람이 바뀌어요.'}</p>
        <dl>
          <dt>가슴 두 번</dt><dd>피해 6 · 반격을 그대로 받음</dd>
          <dt>하나씩</dt><dd>피해 3 · 반격 2 감소</dd>
          <dt>주먹 두 번</dt><dd>예고된 힘을 반사 · 반격 무효</dd>
        </dl>
        <p>위의 세 숫자는 다가올 반격의 세기예요. 보스 체력이 처음 {AWAKEN_AT} 이하가 되는 순간에만 반격이 2 강해져요.</p>
        <p>세 번 버티면 랜턴이 마지막 피해 {LANTERN}을 줘요. 그때까지 코어를 쓰러뜨리세요. 시간 제한은 없어요.</p>
        <small>가슴 / 주먹　{solo ? '1 / 2' : '1P　A / S　 ·　2P　K / L'}</small>
        <button type="button" className="btn-phase-next" data-initial-focus onClick={onClose}>계속하기</button>
      </div>
    </RaidDialog>
  );
}

export function DuelResult({ game, retry, next, onExit }: {
  game: Duel; retry: () => void; next: () => void; onExit: MouseEventHandler<HTMLButtonElement>;
}) {
  const { team, boss, history, pattern } = game;
  const won = game.phase === 'victory';
  const flip = findTurningPoint(game);
  const lamp = !!team && history.at(-1)!.boss > 0;
  const reason = !team ? `반격 ${history.at(-1)!.hurt}에 쓰러졌어요. 랜턴 미발동`
    : lamp ? `랜턴 피해 ${LANTERN} · 남은 체력 ${team}` : `반격 전 처치 · 남은 체력 ${team}`;
  return (
    <RaidDialog label="결투 결과" className="modal-backdrop" dismissOnBackdrop={false}>
      <div className="choice-modal duel-sheet duel-outcome">
        <small>태엽 결투　·　{game.mode === 'coop' ? '2인 협동' : '혼자 도전'}</small>
        <h3>{won ? '코어 격파!' : `보스 체력 ${boss} 남음`}</h3>
        <p>{reason}</p>
        <div className="duel-recap">
          {history.map((clash, i) => (
            <div key={i}>
              <small>{i + 1}차 · 위력 {pattern[i]}</small>
              <strong>{[clash.first, clash.second].map((t, j) =>
                <span key={j} data-turning={2*i+j === flip}>{t === 'core' ? '가슴' : '주먹'}</span>)}</strong>
              <small>{clash.awakening && '각성 · '}반격 {clash.hurt}</small>
            </div>
          ))}
        </div>
        {flip !== null ? <p className="duel-hint">{Math.floor(flip/2) + 1}차 {flip % 2 ? '둘째' : '첫'} 타만 바꿔도 이길 수 있어요.</p>
          : !won && <p className="duel-hint">{team ? '세 번째 반격까지 보스 체력을 6 이하로 깎아 보세요.'
            : '주먹을 두 번 치면 각성 반격도 막을 수 있어요.'}</p>}
        <button type="button" className="btn-phase-next" data-initial-focus onClick={won ? next : retry}>
          {won ? <><Flame size={18} />다음 패턴<ArrowRight size={18} /></> : <><RotateCcw size={18} />같은 판 다시 도전</>}
        </button>
        <div className="duel-sheet-links">
          {won && <button type="button" onClick={retry}>같은 판 다시 도전</button>}
          <button type="button" onClick={onExit}>모드 선택</button>
        </div>
      </div>
    </RaidDialog>
  );
}
