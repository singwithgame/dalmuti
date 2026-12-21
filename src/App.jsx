import { useState, useEffect, useCallback } from 'react';
import './index.css';
import { db, ensureAnonymousAuth } from './firebase';
import {
  ref,
  get,
  child,
  remove,
  query,
  orderByChild,
  endAt,
  runTransaction
} from 'firebase/database';
import { sanitizeNickname } from './gameLogic';
import GameBoard from './components/GameBoard';
import HistoryModal from './components/HistoryModal';

const CLEANUP_INTERVAL_MS = 12 * 60 * 60 * 1000;
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function generateRoomCode() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return (100000 + (arr[0] % 900000)).toString();
  }
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function App() {
  const [uid, setUid] = useState(null);
  const [nickname, setNickname] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [isJoined, setIsJoined] = useState(false);
  const [error, setError] = useState('');
  const [isChecking, setIsChecking] = useState(true);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [modalPassword, setModalPassword] = useState('');

  useEffect(() => {
    let active = true;

    const initSession = async () => {
      try {
        const userUid = await ensureAnonymousAuth();
        if (!active) return;
        setUid(userUid);

        // 오래된 방 정리 (브라우저당 12시간에 1회)
        const lastCleanup = Number(localStorage.getItem('dalmuti_last_cleanup') || 0);
        const now = Date.now();
        if (now - lastCleanup >= CLEANUP_INTERVAL_MS) {
          localStorage.setItem('dalmuti_last_cleanup', String(now));
          get(query(ref(db, 'rooms'), orderByChild('createdAt'), endAt(now - ONE_WEEK_MS)))
            .then(snapshot => {
              if (!snapshot.exists()) return;
              const rooms = snapshot.val();
              const cleanupTasks = Object.keys(rooms)
                .filter(roomId => {
                  const createdAt = rooms[roomId]?.createdAt;
                  return createdAt && now - createdAt > ONE_WEEK_MS;
                })
                .map(async roomId => {
                  await remove(ref(db, `rooms/${roomId}`));
                  await Promise.allSettled([
                    remove(ref(db, `roomHands/${roomId}`)),
                    remove(ref(db, `roomTax/${roomId}`))
                  ]);
                });
              return Promise.allSettled(cleanupTasks);
            })
            .catch(e => {
              console.error('Failed to cleanup old rooms', e);
            });
        }

        // 기존 세션 자동 재접속 확인
        const savedNickname = localStorage.getItem('dalmuti_nickname');
        const savedRoom = localStorage.getItem('dalmuti_roomCode');

        if (savedNickname && savedRoom) {
          try {
            const snapshot = await get(child(ref(db), `rooms/${savedRoom}`));
            if (snapshot.exists()) {
              const roomData = snapshot.val();
              const existingPlayer = roomData.players?.[savedNickname];
              const uidMatches = !existingPlayer?.uid || existingPlayer.uid === userUid;
              if (existingPlayer && uidMatches) {
                setNickname(savedNickname);
                setRoomCode(savedRoom);
                setIsJoined(true);
              } else {
                localStorage.removeItem('dalmuti_nickname');
                localStorage.removeItem('dalmuti_roomCode');
              }
            } else {
              localStorage.removeItem('dalmuti_nickname');
              localStorage.removeItem('dalmuti_roomCode');
            }
          } catch (err) {
            console.error('Reconnect failed', err);
          }
        }
      } catch (err) {
        console.error('Anonymous auth failed', err);
        if (active) {
          setError('서버 인증에 실패했습니다. 잠시 후 새로고침해주세요.');
        }
      } finally {
        if (active) setIsChecking(false);
      }
    };

    initSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!showCreateModal) return;
    const handleKeyDown = e => {
      if (e.key === 'Escape') setShowCreateModal(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showCreateModal]);

  const saveToLocal = (name, code) => {
    localStorage.setItem('dalmuti_nickname', name);
    localStorage.setItem('dalmuti_roomCode', code);
  };

  const handleLeave = useCallback(() => {
    localStorage.removeItem('dalmuti_nickname');
    localStorage.removeItem('dalmuti_roomCode');
    setIsJoined(false);
    setNickname('');
    setRoomCode('');
  }, []);

  const handleCreateRoomClick = () => {
    const check = sanitizeNickname(nickname);
    if (!check.valid) {
      setError(check.reason);
      return;
    }
    setNickname(check.value);
    setError('');
    setModalPassword('');
    setShowCreateModal(true);
  };

  const confirmCreateRoom = async () => {
    const requiredPassword = import.meta.env.VITE_ROOM_PASSWORD || 'dalmuti';

    if (modalPassword !== requiredPassword) {
      setError('비밀번호가 일치하지 않습니다.');
      setShowCreateModal(false);
      return;
    }

    const check = sanitizeNickname(nickname);
    if (!check.valid) {
      setError(check.reason);
      setShowCreateModal(false);
      return;
    }

    setShowCreateModal(false);
    const cleanName = check.value;

    try {
      const currentUid = uid || (await ensureAnonymousAuth());
      if (!uid) setUid(currentUid);

      let createdCode = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidateCode = generateRoomCode();
        const roomRef = ref(db, `rooms/${candidateCode}`);
        const txResult = await runTransaction(roomRef, current => {
          if (current !== null) return;
          return {
            status: 'waiting',
            hostUid: currentUid,
            createdAt: Date.now(),
            players: {
              [cleanName]: { uid: currentUid, isHost: true, isReady: true, cardCount: 0 }
            }
          };
        });
        if (txResult.committed) {
          createdCode = candidateCode;
          break;
        }
      }

      if (!createdCode) {
        setError('방 코드 생성에 실패했습니다. 잠시 후 다시 시도해주세요.');
        return;
      }

      setNickname(cleanName);
      setRoomCode(createdCode);
      saveToLocal(cleanName, createdCode);
      setIsJoined(true);
      setError('');
    } catch (err) {
      setError('방 생성에 실패했습니다. Firebase 설정을 확인해주세요.');
      console.error(err);
    }
  };

  const handleHistoryClick = () => {
    setError('');
    setModalPassword('');
    setShowHistoryModal(true);
  };

  const joinRoom = async () => {
    const check = sanitizeNickname(nickname);
    if (!check.valid) {
      setError(check.reason);
      return;
    }
    if (!/^[0-9]{6}$/.test(roomCode)) {
      setError('6자리 숫자 입장 코드를 입력해주세요.');
      return;
    }

    const cleanName = check.value;

    try {
      const currentUid = uid || (await ensureAnonymousAuth());
      if (!uid) setUid(currentUid);

      const roomRef = ref(db, `rooms/${roomCode}`);
      const initialSnap = await get(roomRef);
      if (!initialSnap.exists()) {
        setError('존재하지 않는 방입니다.');
        return;
      }

      let abortReason = '';
      const txResult = await runTransaction(roomRef, current => {
        if (current === null) {
          return current; // 로컬 캐시 미존재 시 서버 최신값으로 재시도
        }

        const players = current.players || {};
        const existingPlayer = players[cleanName];

        if (existingPlayer) {
          if (existingPlayer.uid && existingPlayer.uid !== currentUid) {
            abortReason = '이미 다른 사용자가 사용 중인 닉네임입니다.';
            return;
          }
          return {
            ...current,
            players: {
              ...players,
              [cleanName]: {
                ...existingPlayer,
                uid: existingPlayer.uid || currentUid
              }
            }
          };
        }

        if (Object.keys(players).length >= 8) {
          abortReason = '방 인원이 꽉 찼습니다 (최대 8명).';
          return;
        }

        if (current.status !== 'waiting') {
          abortReason = '이미 게임이 시작된 방이며, 신규 참가가 불가능합니다.';
          return;
        }

        return {
          ...current,
          players: {
            ...players,
            [cleanName]: { uid: currentUid, isHost: false, isReady: false, cardCount: 0 }
          }
        };
      });

      if (!txResult.committed || !txResult.snapshot.exists()) {
        setError(abortReason || '존재하지 않는 방이거나 입장에 실패했습니다.');
        return;
      }

      setNickname(cleanName);
      saveToLocal(cleanName, roomCode);
      setIsJoined(true);
      setError('');
    } catch (err) {
      setError('방 입장에 실패했습니다. Firebase 설정을 확인해주세요.');
      console.error(err);
    }
  };

  if (isChecking) {
    return (
      <main className="lobby-container">
        <h1 className="lobby-title" style={{ fontSize: '2rem' }}>
          Connecting...
        </h1>
      </main>
    );
  }

  if (isJoined && uid) {
    return <GameBoard roomCode={roomCode} nickname={nickname} uid={uid} onLeave={handleLeave} />;
  }

  return (
    <main className="lobby-container">
      <h1 className="lobby-title">DALMUTI</h1>
      <p className="philosophy-text" lang="de">
        Das Leben ist ungerecht
      </p>

      <div className="lobby-card">
        {error && (
          <div
            role="alert"
            style={{
              backgroundColor: 'var(--destructive-tint)',
              color: 'var(--destructive)',
              border: '1px solid var(--destructive)',
              padding: '1rem',
              borderRadius: '0.5rem',
              marginBottom: '1.5rem',
              fontSize: '0.875rem'
            }}
          >
            {error}
          </div>
        )}

        <div className="form-group">
          <label htmlFor="nickname">닉네임</label>
          <input
            type="text"
            id="nickname"
            className="input"
            placeholder="닉네임 입력 (최대 20자)"
            value={nickname}
            maxLength={20}
            autoComplete="nickname"
            onChange={e => setNickname(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label htmlFor="roomcode">입장 코드 (6자리 숫자)</label>
          <input
            type="text"
            id="roomcode"
            inputMode="numeric"
            className="input"
            placeholder="6자리 코드 입력"
            value={roomCode}
            onChange={e => setRoomCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
            onKeyDown={e => e.key === 'Enter' && joinRoom()}
            maxLength={6}
          />
        </div>

        <button type="button" className="btn" onClick={joinRoom}>
          방 입장하기
        </button>

        <div className="divider">또는</div>

        <button type="button" className="btn btn-secondary" onClick={handleCreateRoomClick}>
          새로운 방 만들기
        </button>

        <div style={{ marginTop: '2rem', textAlign: 'center' }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{
              opacity: 0.75,
              backgroundColor: 'transparent',
              border: '1px solid var(--border)',
              fontSize: '0.8rem',
              padding: '0.5rem'
            }}
            onClick={handleHistoryClick}
          >
            📜 전체 과거 기록 조회
          </button>
        </div>
      </div>

      {showCreateModal && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-room-modal-title"
          onClick={() => setShowCreateModal(false)}
        >
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <h2
              id="create-room-modal-title"
              style={{ marginBottom: '1rem', color: 'var(--foreground)', fontSize: '1.25rem' }}
            >
              방 생성 비밀번호
            </h2>
            <label htmlFor="create-room-password" className="visually-hidden">
              방 생성 비밀번호
            </label>
            <input
              id="create-room-password"
              type="password"
              className="input"
              placeholder="비밀번호 입력"
              value={modalPassword}
              onChange={e => setModalPassword(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && confirmCreateRoom()}
              autoFocus
            />
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowCreateModal(false)}
              >
                취소
              </button>
              <button type="button" className="btn" onClick={confirmCreateRoom}>
                확인
              </button>
            </div>
          </div>
        </div>
      )}

      {showHistoryModal && (
        <HistoryModal
          onClose={() => setShowHistoryModal(false)}
          password={modalPassword}
          setPassword={setModalPassword}
        />
      )}
    </main>
  );
}

export default App;
