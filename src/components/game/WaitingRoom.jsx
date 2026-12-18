export default function WaitingRoom({
  playerCount,
  players,
  me,
  isHost,
  allReady,
  toggleReady,
  startGame
}) {
  const canStart = allReady && playerCount >= 4 && playerCount <= 8;

  return (
    <>
      <p className="philosophy-text" style={{ textAlign: 'center', marginBottom: '1rem' }} lang="de">
        Das Leben ist ungerecht
      </p>
      <div className="waiting-room">
        <h3 style={{ marginBottom: '1rem', textAlign: 'center' }}>대기실 (현재 {playerCount}명)</h3>
        <p style={{ textAlign: 'center', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
          달무티는 4~8인이 즐기기에 가장 적합합니다. (최소 4인 필요)
        </p>
        <div className="player-list">
          {Object.entries(players).map(([name, data]) => (
            <div key={name} className={`player-item ${data.isReady ? 'ready' : ''}`}>
              <span className="player-name">
                {name} {data.isHost ? '👑' : ''}
              </span>
              <span className="player-status">{data.isReady ? 'Ready' : 'Waiting...'}</span>
            </div>
          ))}
        </div>

        <div className="waiting-actions">
          <button
            type="button"
            className={`btn ${me?.isReady ? 'btn-secondary' : ''}`}
            onClick={toggleReady}
          >
            {me?.isReady ? '준비 취소' : '준비 완료'}
          </button>
          {isHost && (
            <button
              type="button"
              className="btn"
              onClick={startGame}
              disabled={!canStart}
              style={{ marginTop: '0.5rem', opacity: canStart ? 1 : 0.5 }}
            >
              게임 시작 (4~8인)
            </button>
          )}
        </div>
      </div>
    </>
  );
}
