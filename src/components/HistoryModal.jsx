import { useState, useEffect } from 'react';
import { db, ensureAnonymousAuth } from '../firebase';
import { ref, get, query, orderByChild, limitToLast } from 'firebase/database';
import { formatCardLabel, getRankTitle } from '../gameLogic';

const PAGE_SIZE = 10;

export default function HistoryModal({ onClose, password, setPassword }) {
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchLimit, setFetchLimit] = useState(PAGE_SIZE);
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {
    const handleKeyDown = e => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const loadHistoryPage = async limitCount => {
    setIsLoading(true);
    try {
      await ensureAnonymousAuth();
      const historyQuery = query(
        ref(db, 'history'),
        orderByChild('timestamp'),
        limitToLast(limitCount + 1)
      );
      const snapshot = await get(historyQuery);
      if (snapshot.exists()) {
        const data = snapshot.val();
        const entries = Object.entries(data)
          .map(([id, record]) => ({ id, ...record }))
          .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

        setHasMore(entries.length > limitCount);
        setHistory(entries.slice(0, limitCount));
      } else {
        setHistory([]);
        setHasMore(false);
      }
      setIsAuthenticated(true);
      setError('');
    } catch (err) {
      console.error('Failed to fetch history', err);
      setError('기록을 불러오는데 실패했습니다.');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchHistory = async () => {
    const requiredPassword = import.meta.env.VITE_ROOM_PASSWORD || 'dalmuti';
    if (password !== requiredPassword) {
      setError('비밀번호가 일치하지 않습니다.');
      return;
    }
    await loadHistoryPage(fetchLimit);
  };

  const handleLoadMore = async () => {
    const nextLimit = fetchLimit + PAGE_SIZE;
    setFetchLimit(nextLimit);
    await loadHistoryPage(nextLimit);
  };

  const handleCopyText = record => {
    const initialRanks = Array.isArray(record.initialRanks) ? record.initialRanks : [];
    const finalRanks = Array.isArray(record.finalRanks) ? record.finalRanks : [];

    let text = `[방 코드: ${record.roomCode}] ${new Date(record.timestamp).toLocaleString()}\n`;
    text += `시작 계급: ${initialRanks
      .map((name, idx) => `${getRankTitle(idx, initialRanks.length)} ${name}`)
      .join(', ')}\n`;

    if (record.revolution) {
      text += `🔥 ${record.revolutionBy}님이 조커 2장으로 ${
        record.revolution === 'greater' ? '대혁명' : '혁명'
      } 발동!\n`;
    } else if (record.taxes) {
      if (record.taxes.dalmutiCards) {
        text += `👑 왕이 하사한 카드: ${record.taxes.dalmutiCards.map(formatCardLabel).join(', ')}\n`;
      }
      if (record.taxes.pBest) {
        text += `⛏️ 대농노가 바친 카드: ${record.taxes.pBest.map(formatCardLabel).join(', ')}\n`;
      }
      if (record.taxes.nobleCards) {
        text += `💎 귀족이 하사한 카드: ${record.taxes.nobleCards.map(formatCardLabel).join(', ')}\n`;
      }
      if (record.taxes.lpBest) {
        text += `🌾 소농노가 바친 카드: ${record.taxes.lpBest.map(formatCardLabel).join(', ')}\n`;
      }
    }

    text += `최종 결과:\n`;
    finalRanks.forEach((name, idx) => {
      text += `${idx + 1}등: ${name} (${getRankTitle(idx, finalRanks.length)})\n`;
    });

    navigator.clipboard
      .writeText(text)
      .then(() => {
        alert('기록이 복사되었습니다.');
      })
      .catch(() => {
        alert('복사에 실패했습니다.');
      });
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-modal-title"
      onClick={onClose}
    >
      <div
        className="modal-content"
        onClick={e => e.stopPropagation()}
        style={{ maxWidth: '600px', width: '90%', maxHeight: '80vh', overflowY: 'auto' }}
      >
        <h2
          id="history-modal-title"
          style={{ marginBottom: '1.5rem', color: 'var(--primary)', textAlign: 'center' }}
        >
          📜 전체 게임 기록
        </h2>

        {!isAuthenticated ? (
          <div style={{ textAlign: 'center' }}>
            <p style={{ marginBottom: '1rem', color: 'var(--text-secondary)' }}>
              기록을 열람하려면 관리자 비밀번호가 필요합니다.
            </p>
            {error && (
              <p role="alert" style={{ color: 'var(--destructive)', marginBottom: '1rem' }}>
                {error}
              </p>
            )}
            <label htmlFor="history-password" className="visually-hidden">
              관리자 비밀번호
            </label>
            <input
              id="history-password"
              type="password"
              className="input"
              placeholder="비밀번호 입력"
              value={password}
              onChange={e => setPassword(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && fetchHistory()}
              autoFocus
            />
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem', justifyContent: 'center' }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                닫기
              </button>
              <button type="button" className="btn" disabled={isLoading} onClick={fetchHistory}>
                {isLoading ? '불러오는 중...' : '확인'}
              </button>
            </div>
          </div>
        ) : (
          <div>
            {error && (
              <p role="alert" style={{ color: 'var(--destructive)', marginBottom: '1rem', textAlign: 'center' }}>
                {error}
              </p>
            )}
            {history.length === 0 ? (
              <p style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
                아직 저장된 게임 기록이 없습니다.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                {history.map(record => {
                  const initialRanks = Array.isArray(record.initialRanks) ? record.initialRanks : [];
                  const finalRanks = Array.isArray(record.finalRanks) ? record.finalRanks : [];

                  return (
                    <div
                      key={record.id}
                      style={{
                        background: 'var(--card)',
                        padding: '1rem',
                        borderRadius: '8px',
                        border: '1px solid var(--border)'
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          marginBottom: '1rem',
                          borderBottom: '1px solid var(--border)',
                          paddingBottom: '0.5rem'
                        }}
                      >
                        <span style={{ fontWeight: 'bold' }}>방 코드: {record.roomCode}</span>
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                          <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                            {record.timestamp ? new Date(record.timestamp).toLocaleString() : '-'}
                          </span>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ width: 'auto', padding: '2px 8px', fontSize: '0.75rem', opacity: 0.85 }}
                            onClick={() => handleCopyText(record)}
                          >
                            복사
                          </button>
                        </div>
                      </div>

                      <div style={{ marginBottom: '1rem' }}>
                        <h3 style={{ color: 'var(--text-secondary)', marginBottom: '0.5rem', fontSize: '0.95rem' }}>
                          시작 계급
                        </h3>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                          {initialRanks.map((name, idx) => (
                            <span
                              key={`${name}-${idx}`}
                              style={{
                                background: 'rgba(255,255,255,0.1)',
                                padding: '2px 8px',
                                borderRadius: '4px',
                                fontSize: '0.85rem'
                              }}
                            >
                              {getRankTitle(idx, initialRanks.length)}: {name}
                            </span>
                          ))}
                        </div>
                      </div>

                      {(record.taxes || record.revolution) && (
                        <div
                          style={{
                            marginBottom: '1rem',
                            padding: '0.5rem',
                            background: 'rgba(0,0,0,0.2)',
                            borderRadius: '4px'
                          }}
                        >
                          <h3 style={{ color: 'var(--text-secondary)', marginBottom: '0.5rem', fontSize: '0.95rem' }}>
                            세금 납부 및 혁명
                          </h3>
                          {record.revolution ? (
                            <p style={{ color: 'var(--destructive)', fontWeight: 'bold' }}>
                              🔥 {record.revolutionBy}님이 조커 2장으로{' '}
                              {record.revolution === 'greater' ? '대혁명' : '혁명'}을 일으켰습니다! (세금 무효화)
                            </p>
                          ) : (
                            <div style={{ fontSize: '0.9rem' }}>
                              {record.taxes?.dalmutiCards && (
                                <p>
                                  👑 왕이 하사한 카드:{' '}
                                  {record.taxes.dalmutiCards.map(formatCardLabel).join(', ')}
                                </p>
                              )}
                              {record.taxes?.pBest && (
                                <p>
                                  ⛏️ 대농노가 바친 카드:{' '}
                                  {record.taxes.pBest.map(formatCardLabel).join(', ')}
                                </p>
                              )}
                              {record.taxes?.nobleCards && (
                                <p>
                                  💎 귀족이 하사한 카드:{' '}
                                  {record.taxes.nobleCards.map(formatCardLabel).join(', ')}
                                </p>
                              )}
                              {record.taxes?.lpBest && (
                                <p>
                                  🌾 소농노가 바친 카드:{' '}
                                  {record.taxes.lpBest.map(formatCardLabel).join(', ')}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      <div>
                        <h3 style={{ color: 'var(--text-secondary)', marginBottom: '0.5rem', fontSize: '0.95rem' }}>
                          최종 결과
                        </h3>
                        <ol style={{ margin: 0, paddingLeft: '1.5rem', fontSize: '0.95rem' }}>
                          {finalRanks.map((name, idx) => (
                            <li key={`${name}-${idx}`} style={{ margin: '4px 0' }}>
                              <strong>{name}</strong> ({getRankTitle(idx, finalRanks.length)})
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {hasMore && (
              <div style={{ textAlign: 'center', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isLoading}
                  onClick={handleLoadMore}
                >
                  {isLoading ? '불러오는 중...' : `${PAGE_SIZE}개 더보기`}
                </button>
              </div>
            )}
            <div style={{ marginTop: '1.5rem', textAlign: 'center' }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                닫기
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
