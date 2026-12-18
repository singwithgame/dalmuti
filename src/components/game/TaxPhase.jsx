import Card from '../Card';
import { CARD_NAMES } from '../../gameLogic';

export default function TaxPhase({
  roomData,
  nickname,
  isHost,
  myHand,
  hasRevolution,
  isDalmuti,
  isNoble,
  isPeasant,
  isLesserPeasant,
  selectedCards,
  groupedUnselected,
  handleCardClick,
  declareRevolution,
  passRevolution,
  giveTax,
  applyRevolutionStart,
  forceSkipRevolution
}) {
  const taxState = roomData.taxState;
  const maxAllowed = isDalmuti ? 2 : isNoble ? 1 : 0;
  const canSelectTaxCards =
    (!taxState?.dalmutiCards && isDalmuti) || (!taxState?.nobleCards && isNoble);

  const pendingRevolutionHolders = Object.entries(roomData.players || {})
    .filter(([, p]) => Array.isArray(p.hand) && p.hand.filter(c => c === 13).length >= 2)
    .map(([name]) => name)
    .filter(name => !taxState?.revolutionPassedBy?.includes(name));

  const taxesSelected = Boolean(taxState?.dalmutiCards && taxState?.nobleCards);

  if (taxState?.revolution) {
    return (
      <div className="waiting-room text-center">
        <div style={{ padding: '3rem 0', animation: 'fadeIn 0.5s ease' }}>
          <h1 style={{ fontSize: '3rem', color: 'var(--destructive)', marginBottom: '1rem' }}>
            {taxState.revolution === 'greater' ? '대혁명 발동!!!' : '혁명 발동!'}
          </h1>
          <h2 style={{ color: 'var(--primary)' }}>
            {taxState.revolutionBy}님이 조커 2장으로 혁명을 일으켰습니다!
          </h2>
          <p style={{ marginTop: '1rem', fontSize: '1.2rem' }}>
            {taxState.revolution === 'greater'
              ? '모든 계급이 완전히 거꾸로 뒤집힙니다! 세금 납부가 무효화됩니다.'
              : '세금 납부가 무효화됩니다.'}
          </p>

          {isHost ? (
            <button
              type="button"
              className="btn"
              style={{ marginTop: '2rem' }}
              onClick={applyRevolutionStart}
            >
              혁명 적용하고 게임 시작하기
            </button>
          ) : (
            <p style={{ marginTop: '2rem', color: 'var(--text-tertiary)' }}>
              방장이 게임을 시작할 때까지 기다려주세요...
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="waiting-room text-center">
      <h2 style={{ marginBottom: '1.5rem', color: 'var(--primary)' }}>⚖️ 세금 징수 ⚖️</h2>

      {hasRevolution && !taxState?.revolutionPassedBy?.includes(nickname) && (
        <div style={{ marginBottom: '2rem', display: 'flex', gap: '1rem', justifyContent: 'center' }}>
          <button
            type="button"
            className="btn"
            style={{ backgroundColor: 'var(--destructive)', borderColor: 'var(--destructive)' }}
            onClick={declareRevolution}
          >
            🔥 조커 2장으로 혁명 일으키기 🔥
          </button>
          <button type="button" className="btn btn-secondary" onClick={passRevolution}>
            혁명 포기 (Pass)
          </button>
        </div>
      )}

      {hasRevolution && taxState?.revolutionPassedBy?.includes(nickname) && (
        <p style={{ marginBottom: '2rem', color: 'var(--text-secondary)' }}>
          혁명을 포기했습니다. 게임 시작을 대기 중입니다...
        </p>
      )}

      {isDalmuti ? (
        taxState?.dalmutiCards ? (
          <p>농노에게 하사할 카드를 전달했습니다. 다른 플레이어를 기다리는 중...</p>
        ) : (
          <div>
            <p style={{ marginBottom: '1rem' }}>
              👑 대달무티이십니다. 농노에게 하사할 아무 카드나 2장 선택해주세요.
            </p>
            <button
              type="button"
              className="btn"
              disabled={selectedCards.length !== 2}
              onClick={giveTax}
            >
              하사하기
            </button>
          </div>
        )
      ) : isNoble ? (
        taxState?.nobleCards ? (
          <p>소농노에게 하사할 카드를 전달했습니다. 다른 플레이어를 기다리는 중...</p>
        ) : (
          <div>
            <p style={{ marginBottom: '1rem' }}>
              💎 소달무티이십니다. 소농노에게 하사할 아무 카드나 1장 선택해주세요.
            </p>
            <button
              type="button"
              className="btn"
              disabled={selectedCards.length !== 1}
              onClick={giveTax}
            >
              하사하기
            </button>
          </div>
        )
      ) : (
        <div style={{ marginBottom: '2rem' }}>
          <p style={{ fontSize: '1.1rem', color: 'var(--text-secondary)' }}>
            👑 세금 교환을 진행 중입니다... (누군가 혁명을 고민하고 있을 수 있습니다)
          </p>
          {isPeasant && (
            <p style={{ marginTop: '1rem', color: 'var(--destructive)' }}>
              당신은 대농노입니다. 가장 좋은 카드 2장이 자동으로 왕에게 바쳐집니다.
            </p>
          )}
          {isLesserPeasant && (
            <p style={{ marginTop: '1rem', color: 'var(--destructive)' }}>
              당신은 소농노입니다. 가장 좋은 카드 1장이 자동으로 귀족에게 바쳐집니다.
            </p>
          )}
        </div>
      )}

      {isHost && taxesSelected && pendingRevolutionHolders.length > 0 && (
        <div style={{ marginTop: '1.5rem', marginBottom: '1rem' }}>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
            혁명 선택 대기 중: {pendingRevolutionHolders.join(', ')}
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: 'auto', fontSize: '0.85rem', padding: '0.5rem 1rem' }}
            onClick={() => forceSkipRevolution(pendingRevolutionHolders)}
          >
            응답 지연 시 강제 진행 (혁명 포기 처리)
          </button>
        </div>
      )}

      <div className="hand-cards-container">
        <div className="hand-cards tax-hand-cards">
          {groupedUnselected.map(group => {
            const { num, indices } = group;
            const idx = indices[0];
            const count = indices.length;
            const isDimmed = !canSelectTaxCards || selectedCards.length >= maxAllowed;
            return (
              <div key={`tax-hand-${num}`} className="hand-card-wrapper">
                <Card
                  number={num}
                  name={CARD_NAMES[num]}
                  isSelected={false}
                  isDimmed={isDimmed}
                  onClick={() => handleCardClick(idx)}
                  isPlayable={canSelectTaxCards}
                  count={count}
                />
              </div>
            );
          })}
        </div>
      </div>

      {selectedCards.length > 0 && (
        <div
          style={{
            marginTop: '2rem',
            padding: '1rem',
            border: '2px dashed var(--border)',
            borderRadius: '12px',
            background: 'rgba(0,0,0,0.2)'
          }}
        >
          <p style={{ marginBottom: '1rem', color: 'var(--text-secondary)' }}>
            선택된 카드 (클릭하여 취소)
          </p>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            {selectedCards.map((idx, i) => {
              const num = myHand[idx];
              const isSameAsPrev = i > 0 && myHand[selectedCards[i - 1]] === num;
              return (
                <div
                  key={`tax-staged-${idx}`}
                  className="hand-card-wrapper"
                  style={{ marginLeft: isSameAsPrev ? '-40px' : '5px' }}
                >
                  <Card
                    number={num}
                    name={CARD_NAMES[num]}
                    isSelected={false}
                    onClick={() => handleCardClick(idx)}
                    isPlayable={true}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
