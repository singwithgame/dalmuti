import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Card from './Card';
import WaitingRoom from './game/WaitingRoom';
import TaxPhase from './game/TaxPhase';
import TaxResult from './game/TaxResult';
import RoundOver from './game/RoundOver';
import { db } from '../firebase';
import { ref, onValue, update, set, get, push, remove } from 'firebase/database';
import {
  generateDeck,
  shuffleDeck,
  shuffleArray,
  distributeCards,
  validatePlay,
  getNextPlayer,
  getRankTitle,
  CARD_NAMES
} from '../gameLogic';

const EMPTY_ARRAY = [];
const EMPTY_OBJECT = {};

export default function GameBoard({ roomCode, nickname, uid, onLeave }) {
  const [roomData, setRoomData] = useState(null);
  const [myPrivateHand, setMyPrivateHand] = useState(EMPTY_ARRAY);
  const [myTaxReceipt, setMyTaxReceipt] = useState(null);
  const [pendingRevolutionHolders, setPendingRevolutionHolders] = useState(EMPTY_ARRAY);

  const isSubmittingRef = useRef(false);
  const isResolvingTaxRef = useRef(false);
  const savedHistoryRoundRef = useRef(null);

  const selectionScopeKey = `${roomData?.status ?? ''}-${roomData?.round ?? 0}`;
  const [selectionState, setSelectionState] = useState({
    scopeKey: '',
    indices: EMPTY_ARRAY
  });
  const selectedCards =
    selectionState.scopeKey === selectionScopeKey ? selectionState.indices : EMPTY_ARRAY;

  const setSelectedCards = useCallback(
    nextIndices => {
      setSelectionState({ scopeKey: selectionScopeKey, indices: nextIndices });
    },
    [selectionScopeKey]
  );

  const trickResetKey = `${roomData?.round ?? 0}-${roomData?.trickId ?? 'init'}`;
  const [autoPassKey, setAutoPassKey] = useState(null);
  const autoPassTrick = autoPassKey === trickResetKey;

  // 1. 공개 방 상태 구독
  useEffect(() => {
    const roomRef = ref(db, `rooms/${roomCode}`);
    const unsubscribe = onValue(roomRef, snapshot => {
      if (snapshot.exists()) {
        setRoomData(snapshot.val());
      } else {
        onLeave();
      }
    });
    return () => unsubscribe();
  }, [roomCode, onLeave]);

  // 2. 내 비공개 손패 구독 (Firebase 보안 규칙으로 타인 열람 차단)
  useEffect(() => {
    if (!uid) return;
    const handRef = ref(db, `roomHands/${roomCode}/${uid}`);
    const unsubscribe = onValue(handRef, snapshot => {
      if (snapshot.exists()) {
        const val = snapshot.val();
        setMyPrivateHand(Array.isArray(val) ? val : EMPTY_ARRAY);
      } else {
        setMyPrivateHand(EMPTY_ARRAY);
      }
    });
    return () => unsubscribe();
  }, [roomCode, uid]);

  // 3. 내 비공개 세금 교환 영수증 구독 (당사자에게만 전송)
  useEffect(() => {
    if (!uid) return;
    const receiptRef = ref(db, `roomTax/${roomCode}/receipts/${uid}`);
    const unsubscribe = onValue(receiptRef, snapshot => {
      setMyTaxReceipt(snapshot.exists() ? snapshot.val() : null);
    });
    return () => unsubscribe();
  }, [roomCode, uid]);

  const players = roomData?.players || EMPTY_OBJECT;
  const me = players[nickname];
  const isHost = Boolean(me?.isHost || roomData?.hostUid === uid);
  const myHand = myPrivateHand;
  const centerCards = roomData?.centerCards || null;
  const finishedPlayers = roomData?.finishedPlayers || EMPTY_ARRAY;
  const passedPlayers = roomData?.passedPlayers || EMPTY_ARRAY;

  // 4. 세금 교환 및 혁명 처리 (방장 전용: 비공개 손패 & 세금 선택 읽어서 교환 후 당사자 영수증 발급)
  useEffect(() => {
    if (roomData?.status !== 'taxing' || !isHost) {
      return;
    }

    const taxState = roomData.taxState;
    const ranks = roomData.ranks;

    if (taxState?.completed || taxState?.revolution) return;

    if (!ranks || ranks.length < 4) {
      update(ref(db, `rooms/${roomCode}`), {
        status: 'playing',
        currentTurn: ranks ? ranks[0] : Object.keys(players)[0],
        taxState: null
      });
      return;
    }

    let cancelled = false;

    const processTaxPhase = async () => {
      try {
        const handsSnap = await get(ref(db, `roomHands/${roomCode}`));
        if (cancelled) return;
        const allHands = handsSnap.exists() ? handsSnap.val() : {};

        const jesterHolders = Object.entries(players)
          .filter(([, p]) => {
            const h = p?.uid ? allHands[p.uid] : null;
            return Array.isArray(h) && h.filter(c => c === 13).length >= 2;
          })
          .map(([name]) => name);

        const pending = jesterHolders.filter(name => !taxState?.revolutionPassedBy?.includes(name));
        setPendingRevolutionHolders(pending);

        const dalmutiReady = Boolean(taxState?.dalmutiReady);
        const nobleReady = Boolean(taxState?.nobleReady);

        if (!dalmutiReady || !nobleReady || pending.length > 0 || isResolvingTaxRef.current) {
          return;
        }

        isResolvingTaxRef.current = true;
        try {
          const selectionsSnap = await get(ref(db, `roomTax/${roomCode}/selections`));
          if (cancelled) return;
          const selections = selectionsSnap.exists() ? selectionsSnap.val() : {};

          const dalmutiName = ranks[0];
          const nobleName = ranks[1];
          const lesserPeasantName = ranks[ranks.length - 2];
          const peasantName = ranks[ranks.length - 1];

          const dalmutiUid = players[dalmutiName]?.uid;
          const nobleUid = players[nobleName]?.uid;
          const lesserPeasantUid = players[lesserPeasantName]?.uid;
          const peasantUid = players[peasantName]?.uid;

          const dalmutiCards = dalmutiUid ? selections[dalmutiUid] : null;
          const nobleCards = nobleUid ? selections[nobleUid] : null;

          const dalmutiHandRaw = dalmutiUid ? allHands[dalmutiUid] : null;
          const nobleHandRaw = nobleUid ? allHands[nobleUid] : null;
          const lesserPeasantHandRaw = lesserPeasantUid ? allHands[lesserPeasantUid] : null;
          const peasantHandRaw = peasantUid ? allHands[peasantUid] : null;

          if (
            !Array.isArray(dalmutiCards) ||
            !Array.isArray(nobleCards) ||
            !Array.isArray(dalmutiHandRaw) ||
            !Array.isArray(nobleHandRaw) ||
            !Array.isArray(lesserPeasantHandRaw) ||
            !Array.isArray(peasantHandRaw)
          ) {
            const firstActive = ranks.find(name => players[name]) || Object.keys(players)[0];
            await update(ref(db, `rooms/${roomCode}`), {
              status: 'playing',
              currentTurn: firstActive,
              taxState: null
            });
            return;
          }

          const dalmutiHand = [...dalmutiHandRaw];
          const nobleHand = [...nobleHandRaw];
          const lesserPeasantHand = [...lesserPeasantHandRaw];
          const peasantHand = [...peasantHandRaw];

          dalmutiCards.forEach(c => {
            const idx = dalmutiHand.indexOf(c);
            if (idx > -1) dalmutiHand.splice(idx, 1);
          });
          nobleCards.forEach(c => {
            const idx = nobleHand.indexOf(c);
            if (idx > -1) nobleHand.splice(idx, 1);
          });

          peasantHand.sort((a, b) => a - b);
          const pBest = peasantHand.splice(0, 2);

          lesserPeasantHand.sort((a, b) => a - b);
          const lpBest = lesserPeasantHand.splice(0, 1);

          dalmutiHand.push(...pBest);
          dalmutiHand.sort((a, b) => a - b);

          nobleHand.push(...lpBest);
          nobleHand.sort((a, b) => a - b);

          peasantHand.push(...dalmutiCards);
          peasantHand.sort((a, b) => a - b);

          lesserPeasantHand.push(...nobleCards);
          lesserPeasantHand.sort((a, b) => a - b);

          await update(ref(db, `roomHands/${roomCode}`), {
            [dalmutiUid]: dalmutiHand,
            [nobleUid]: nobleHand,
            [lesserPeasantUid]: lesserPeasantHand,
            [peasantUid]: peasantHand
          });

          const kingReceipt = { role: 'king_peasant', dalmutiCards, pBest };
          const nobleReceipt = { role: 'noble_lesser', nobleCards, lpBest };

          await update(ref(db, `roomTax/${roomCode}`), {
            [`receipts/${dalmutiUid}`]: kingReceipt,
            [`receipts/${peasantUid}`]: kingReceipt,
            [`receipts/${nobleUid}`]: nobleReceipt,
            [`receipts/${lesserPeasantUid}`]: nobleReceipt,
            roundTaxes: {
              dalmutiCards,
              nobleCards,
              pBest,
              lpBest
            }
          });

          await update(ref(db, `rooms/${roomCode}`), {
            status: 'tax_result',
            currentTurn: ranks[0],
            'taxState/completed': true,
            'taxState/result': {
              dalmutiName,
              nobleName,
              peasantName,
              lesserPeasantName,
              hasNobleTax: nobleCards.length > 0
            },
            [`players/${dalmutiName}/cardCount`]: dalmutiHand.length,
            [`players/${nobleName}/cardCount`]: nobleHand.length,
            [`players/${lesserPeasantName}/cardCount`]: lesserPeasantHand.length,
            [`players/${peasantName}/cardCount`]: peasantHand.length
          });
        } finally {
          isResolvingTaxRef.current = false;
        }
      } catch (err) {
        console.error('Failed to process tax phase', err);
      }
    };

    processTaxPhase();
    return () => {
      cancelled = true;
    };
  }, [roomData?.status, roomData?.taxState, roomData?.ranks, players, isHost, roomCode]);

  // 5. 라운드 종료 시 방장이 비공개 세금 로그를 합쳐 history에 1회 저장
  useEffect(() => {
    if (
      roomData?.status !== 'round_over' ||
      !isHost ||
      roomData?.historySaved !== false ||
      !roomData?.currentRoundLog
    ) {
      return;
    }

    const roundKey = `${roomCode}-${roomData.round || 1}`;
    if (savedHistoryRoundRef.current === roundKey) return;
    savedHistoryRoundRef.current = roundKey;

    const persistHistory = async () => {
      try {
        const taxSnap = await get(ref(db, `roomTax/${roomCode}/roundTaxes`));
        const taxes = taxSnap.exists() ? taxSnap.val() : null;
        const log = {
          ...roomData.currentRoundLog,
          ...(taxes ? { taxes } : {}),
          finalRanks: roomData.ranks || EMPTY_ARRAY,
          timestamp: Date.now()
        };
        await push(ref(db, 'history'), log);
        await update(ref(db, `rooms/${roomCode}`), { historySaved: true });
      } catch (err) {
        savedHistoryRoundRef.current = null;
        console.error('Failed to persist round history', err);
      }
    };

    persistHistory();
  }, [
    roomData?.status,
    roomData?.historySaved,
    roomData?.currentRoundLog,
    roomData?.ranks,
    roomData?.round,
    isHost,
    roomCode
  ]);

  // 앞사람이 카드를 내고 통과했더라도 트릭이 치워지기 전까지는 중앙 카드 규칙 유지
  const isNewTrick = !centerCards || roomData?.lastPlayedBy === nickname;
  const effectiveCenterCards = isNewTrick ? null : centerCards;

  const selectedValuesForValidation = useMemo(
    () => selectedCards.map(idx => myHand[idx]),
    [selectedCards, myHand]
  );
  const currentValidation = useMemo(
    () => validatePlay(selectedValuesForValidation, effectiveCenterCards),
    [selectedValuesForValidation, effectiveCenterCards]
  );

  const unselectedIndices = useMemo(
    () => myHand.map((_, i) => i).filter(i => !selectedCards.includes(i)),
    [myHand, selectedCards]
  );

  const groupedUnselected = useMemo(() => {
    const groups = [];
    unselectedIndices.forEach(idx => {
      const num = myHand[idx];
      const existing = groups.find(g => g.num === num);
      if (existing) {
        existing.indices.push(idx);
      } else {
        groups.push({ num, indices: [idx] });
      }
    });
    return groups;
  }, [unselectedIndices, myHand]);

  const currentTurnPlayer = roomData?.currentTurn;
  const isMyTurn = currentTurnPlayer === nickname;
  const isFinished = finishedPlayers.includes(nickname);

  const orderedPlayers = useMemo(() => {
    const baseOrder = roomData?.ranks || roomData?.initialOrder || Object.keys(players);
    return baseOrder.filter(name => Boolean(players[name]));
  }, [roomData?.ranks, roomData?.initialOrder, players]);

  const passTurn = useCallback(
    async (isAuto = false) => {
      if (!isMyTurn || !centerCards || isSubmittingRef.current) return;
      if (passedPlayers.includes(nickname)) return;
      if (!isAuto && !window.confirm('정말 패스하시겠습니까?')) return;

      isSubmittingRef.current = true;
      try {
        const activeCount = orderedPlayers.filter(p => !finishedPlayers.includes(p)).length;
        const newPassed = [...passedPlayers, nickname];
        const nextUpdates = { passedPlayers: newPassed };

        const lastPlayer = roomData?.lastPlayedBy;
        const lastPlayerActive = Boolean(
          lastPlayer && players[lastPlayer] && !finishedPlayers.includes(lastPlayer)
        );
        const requiredPasses = lastPlayerActive ? activeCount - 1 : activeCount;

        if (newPassed.length >= requiredPasses) {
          let nextLead = lastPlayer;
          if (!lastPlayerActive) {
            nextLead = getNextPlayer(lastPlayer, orderedPlayers, EMPTY_ARRAY, finishedPlayers);
          }
          nextUpdates.passedPlayers = [];
          nextUpdates.currentTurn = nextLead;
          nextUpdates.centerCards = null;
          nextUpdates.lastPlayedBy = null;
          nextUpdates.trickId = Date.now();
        } else {
          const nextPlayer = getNextPlayer(nickname, orderedPlayers, newPassed, finishedPlayers);
          if (nextPlayer) {
            nextUpdates.currentTurn = nextPlayer;
          } else {
            nextUpdates.passedPlayers = [];
            nextUpdates.currentTurn = getNextPlayer(
              lastPlayer || nickname,
              orderedPlayers,
              EMPTY_ARRAY,
              finishedPlayers
            );
            nextUpdates.centerCards = null;
            nextUpdates.lastPlayedBy = null;
            nextUpdates.trickId = Date.now();
          }
        }

        await update(ref(db, `rooms/${roomCode}`), nextUpdates);
        setSelectedCards(EMPTY_ARRAY);
      } finally {
        isSubmittingRef.current = false;
      }
    },
    [
      isMyTurn,
      centerCards,
      passedPlayers,
      nickname,
      orderedPlayers,
      finishedPlayers,
      roomData?.lastPlayedBy,
      players,
      roomCode,
      setSelectedCards
    ]
  );

  useEffect(() => {
    if (
      roomData?.status === 'playing' &&
      isMyTurn &&
      autoPassTrick &&
      centerCards &&
      !isFinished
    ) {
      passTurn(true);
    }
  }, [roomData?.status, isMyTurn, autoPassTrick, centerCards, isFinished, passTurn]);

  if (!roomData) {
    return (
      <main className="lobby-container">
        <p style={{ color: 'var(--text-secondary)' }}>Loading...</p>
      </main>
    );
  }

  const playerCount = Object.keys(players).length;
  const allReady = Object.values(players).every(p => p.isReady);

  const handleLeaveRoom = async () => {
    if (
      !window.confirm(
        '정말 방을 나가시겠습니까? 게임 진행 중일 경우 다른 플레이어들에게 방해가 될 수 있습니다.'
      )
    ) {
      return;
    }

    const remainingPlayers = Object.keys(players).filter(p => p !== nickname);

    if (remainingPlayers.length === 0) {
      await remove(ref(db, `rooms/${roomCode}/players/${nickname}`));
      await Promise.allSettled([
        remove(ref(db, `rooms/${roomCode}`)),
        remove(ref(db, `roomHands/${roomCode}`)),
        remove(ref(db, `roomTax/${roomCode}`))
      ]);
      onLeave();
      return;
    }

    const leaveUpdates = {
      [`players/${nickname}`]: null
    };

    if (isHost) {
      const nextHostName = remainingPlayers[0];
      leaveUpdates[`players/${nextHostName}/isHost`] = true;
      if (players[nextHostName]?.uid) {
        leaveUpdates.hostUid = players[nextHostName].uid;
      }
    }

    if (roomData.status === 'playing') {
      const nextFinished = finishedPlayers.includes(nickname)
        ? finishedPlayers
        : [...finishedPlayers, nickname];
      const remainingActive = orderedPlayers.filter(
        p => p !== nickname && !nextFinished.includes(p)
      );

      if (remainingActive.length <= 1) {
        const finalRanks = [...nextFinished.filter(p => p !== nickname), ...remainingActive];
        leaveUpdates.status = 'round_over';
        leaveUpdates.ranks = finalRanks;
        leaveUpdates.historySaved = false;
      } else if (currentTurnPlayer === nickname) {
        const nextTurn = getNextPlayer(nickname, orderedPlayers, passedPlayers, nextFinished);
        if (nextTurn) {
          leaveUpdates.currentTurn = nextTurn;
        } else {
          leaveUpdates.passedPlayers = [];
          leaveUpdates.centerCards = null;
          leaveUpdates.lastPlayedBy = null;
          leaveUpdates.trickId = Date.now();
          leaveUpdates.currentTurn = getNextPlayer(nickname, orderedPlayers, EMPTY_ARRAY, nextFinished);
        }
      }
    }

    await remove(ref(db, `roomHands/${roomCode}/${uid}`)).catch(() => {});
    await update(ref(db, `rooms/${roomCode}`), leaveUpdates);
    onLeave();
  };

  const toggleReady = () => {
    update(ref(db, `rooms/${roomCode}/players/${nickname}`), {
      isReady: !me?.isReady
    });
  };

  const startGame = async () => {
    const deck = shuffleDeck(generateDeck());
    const presentNames = Object.keys(players);
    const isFirstGame = !roomData.ranks;

    let playerNames;
    if (isFirstGame) {
      playerNames = shuffleArray(presentNames);
    } else {
      const survivingRanks = roomData.ranks.filter(name => presentNames.includes(name));
      const newJoiners = presentNames.filter(name => !survivingRanks.includes(name));
      playerNames = [...survivingRanks, ...newJoiners];
    }

    const hands = distributeCards(deck, playerNames);
    const startPlayer = isFirstGame ? playerNames[0] : null;
    const canTax = !isFirstGame && playerNames.length >= 4;

    const privateHandsMap = {};
    playerNames.forEach(name => {
      const targetUid = players[name]?.uid;
      if (targetUid) {
        privateHandsMap[targetUid] = hands[name];
      }
    });

    await set(ref(db, `roomHands/${roomCode}`), privateHandsMap);
    await remove(ref(db, `roomTax/${roomCode}`));

    const updates = {
      status: canTax ? 'taxing' : 'playing',
      centerCards: null,
      lastPlayedBy: null,
      passedPlayers: [],
      finishedPlayers: [],
      trickId: Date.now(),
      historySaved: null
    };

    if (isFirstGame) {
      updates.currentTurn = startPlayer;
      updates.initialOrder = playerNames;
      updates.round = 1;
      updates.currentRoundLog = {
        roomCode,
        initialRanks: playerNames
      };
    } else if (!canTax) {
      updates.ranks = playerNames;
      updates.currentTurn = playerNames[0];
      updates.round = (roomData.round || 1) + 1;
      updates.taxState = null;
      updates.currentRoundLog = {
        roomCode,
        initialRanks: playerNames,
        revolution: null
      };
    } else {
      updates.ranks = playerNames;
      updates.round = (roomData.round || 1) + 1;
      updates.taxState = {
        dalmutiReady: false,
        nobleReady: false,
        revolution: false,
        revolutionBy: null
      };
      updates.currentRoundLog = {
        roomCode,
        initialRanks: playerNames,
        revolution: null
      };
    }

    playerNames.forEach(name => {
      updates[`players/${name}/cardCount`] = hands[name].length;
    });

    setPendingRevolutionHolders(EMPTY_ARRAY);
    await update(ref(db, `rooms/${roomCode}`), updates);
  };

  const hasRevolution = myHand.filter(c => c === 13).length >= 2;
  const myRankIndex = roomData.ranks ? roomData.ranks.indexOf(nickname) : -1;
  const isDalmuti = myRankIndex === 0;
  const isNoble = myRankIndex === 1;
  const isPeasant = Boolean(roomData.ranks && myRankIndex === roomData.ranks.length - 1);
  const isLesserPeasant = Boolean(roomData.ranks && myRankIndex === roomData.ranks.length - 2);

  const handleCardClick = idx => {
    if (selectedCards.includes(idx)) {
      setSelectedCards(selectedCards.filter(i => i !== idx));
      return;
    }

    const clickedCardValue = myHand[idx];
    const currentSelectedValues = selectedCards.map(i => myHand[i]);
    const currentNormalCards = currentSelectedValues.filter(c => c !== 13);

    if (
      roomData.status !== 'taxing' &&
      currentNormalCards.length > 0 &&
      clickedCardValue !== 13 &&
      clickedCardValue !== currentNormalCards[0]
    ) {
      return;
    }

    if (
      roomData.status === 'playing' &&
      effectiveCenterCards &&
      effectiveCenterCards.count > 0 &&
      clickedCardValue !== 13 &&
      currentNormalCards.length === 0
    ) {
      const requiredCount = effectiveCenterCards.count;
      const allIndicesOfThisCard = myHand
        .map((val, i) => (val === clickedCardValue ? i : -1))
        .filter(i => i !== -1 && !selectedCards.includes(i) && i !== idx);

      if (allIndicesOfThisCard.length + 1 >= requiredCount) {
        const needed = requiredCount - 1;
        const autoSelectIndices = allIndicesOfThisCard.slice(0, needed);
        setSelectedCards([...selectedCards, idx, ...autoSelectIndices]);
        return;
      }
    }

    setSelectedCards([...selectedCards, idx]);
  };

  const playCards = async () => {
    if (!isMyTurn || isFinished || isSubmittingRef.current) return;

    const selectedValues = selectedCards.map(idx => myHand[idx]);
    const validation = validatePlay(selectedValues, effectiveCenterCards);
    if (!validation.valid) {
      alert(validation.reason);
      return;
    }

    if (!window.confirm('정말 이 카드를 내시겠습니까?')) return;

    isSubmittingRef.current = true;
    try {
      const newHand = myHand.filter((_, idx) => !selectedCards.includes(idx));
      const nextFinished = [...finishedPlayers];
      if (newHand.length === 0) {
        nextFinished.push(nickname);
      }

      const activePlayers = orderedPlayers.filter(p => !nextFinished.includes(p));

      const nextUpdates = {
        centerCards: {
          cards: selectedValues,
          rank: validation.rank,
          count: validation.count
        },
        lastPlayedBy: nickname,
        passedPlayers: [],
        [`players/${nickname}/cardCount`]: newHand.length,
        finishedPlayers: nextFinished
      };

      if (activePlayers.length <= 1) {
        if (activePlayers.length === 1) nextFinished.push(activePlayers[0]);
        nextUpdates.status = 'round_over';
        nextUpdates.ranks = nextFinished;
        nextUpdates.historySaved = false;
      } else {
        nextUpdates.currentTurn = getNextPlayer(nickname, orderedPlayers, EMPTY_ARRAY, nextFinished);
      }

      await set(ref(db, `roomHands/${roomCode}/${uid}`), newHand.length > 0 ? newHand : null);
      await update(ref(db, `rooms/${roomCode}`), nextUpdates);
      setSelectedCards(EMPTY_ARRAY);
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const passRevolution = () => {
    const currentPassed = roomData.taxState?.revolutionPassedBy || [];
    if (!currentPassed.includes(nickname)) {
      update(ref(db, `rooms/${roomCode}`), {
        'taxState/revolutionPassedBy': [...currentPassed, nickname]
      });
    }
  };

  const forceSkipRevolution = pendingNames => {
    if (!isHost || !pendingNames.length) return;
    if (
      !window.confirm(`${pendingNames.join(', ')}님의 혁명 선택을 포기 처리하고 강제 진행할까요?`)
    ) {
      return;
    }
    const currentPassed = roomData.taxState?.revolutionPassedBy || [];
    const merged = Array.from(new Set([...currentPassed, ...pendingNames]));
    update(ref(db, `rooms/${roomCode}`), {
      'taxState/revolutionPassedBy': merged
    });
  };

  const declareRevolution = () => {
    if (
      !window.confirm(
        '정말 조커 2장으로 혁명을 일으키시겠습니까? 세금 징수가 전면 무효화됩니다!'
      )
    ) {
      return;
    }

    update(ref(db, `rooms/${roomCode}`), {
      'taxState/revolution': isPeasant ? 'greater' : true,
      'taxState/revolutionBy': nickname
    });
  };

  const applyRevolutionStart = async () => {
    const newRanks = [...(roomData.ranks || [])];
    if (roomData.taxState?.revolution === 'greater') {
      newRanks.reverse();
    }
    await remove(ref(db, `roomTax/${roomCode}`));
    await update(ref(db, `rooms/${roomCode}`), {
      status: 'playing',
      currentTurn: newRanks[0],
      ranks: newRanks,
      taxState: null,
      'currentRoundLog/revolution': roomData.taxState?.revolution || null,
      'currentRoundLog/revolutionBy': roomData.taxState?.revolutionBy || null
    });
  };

  const startAfterTaxResult = async () => {
    await Promise.allSettled([
      remove(ref(db, `roomTax/${roomCode}/receipts`)),
      remove(ref(db, `roomTax/${roomCode}/selections`))
    ]);
    await update(ref(db, `rooms/${roomCode}`), { status: 'playing', taxState: null });
  };

  const giveTax = async () => {
    if (isDalmuti && selectedCards.length !== 2) {
      alert('농노에게 줄 카드 2장을 선택해주세요.');
      return;
    }
    if (isNoble && selectedCards.length !== 1) {
      alert('소농노에게 줄 카드 1장을 선택해주세요.');
      return;
    }

    if (!window.confirm('선택한 카드를 하사하시겠습니까?')) return;

    const selectedValues = selectedCards.map(idx => myHand[idx]);
    const readyKey = isDalmuti ? 'dalmutiReady' : 'nobleReady';

    await set(ref(db, `roomTax/${roomCode}/selections/${uid}`), selectedValues);
    await update(ref(db, `rooms/${roomCode}`), { [`taxState/${readyKey}`]: true });
    setSelectedCards(EMPTY_ARRAY);
  };

  const isSelectionValid = currentValidation.valid && selectedValuesForValidation.length > 0;
  const hasSelectedNormalCard = selectedValuesForValidation.some(num => num !== 13);

  const validationMessage =
    selectedValuesForValidation.length === 0
      ? '제출할 카드를 선택해주세요'
      : isSelectionValid
        ? `선택된 조합: ${currentValidation.rank}계급 ${currentValidation.count}장`
        : `불가: ${currentValidation.reason}`;

  const getIsCardDimmed = num => {
    if (isFinished) return false;
    if (roomData.status === 'taxing') return false;
    if (roomData.status !== 'playing') return false;
    if (!isMyTurn) return true;

    const currentSelectedValues = selectedCards.map(i => myHand[i]);
    const currentNormalCards = currentSelectedValues.filter(c => c !== 13);
    if (currentNormalCards.length > 0 && num !== 13 && num !== currentNormalCards[0]) {
      return true;
    }

    if (!effectiveCenterCards) return false;
    if (num === 13) return false;
    return num >= effectiveCenterCards.rank;
  };

  const isCardJesterGlow = num =>
    num === 13 && hasSelectedNormalCard && roomData.status === 'playing';

  const getRankEmoji = playerName => {
    if (!roomData.ranks) return '-';
    const idx = roomData.ranks.indexOf(playerName);
    return getRankTitle(idx, roomData.ranks.length);
  };

  const renderOpponent = oppName => {
    const isMe = oppName === nickname;
    const isOppTurn = oppName === currentTurnPlayer;
    const isOppFinished = finishedPlayers.includes(oppName);
    const oppHandCount = isMe ? myHand.length : players[oppName]?.cardCount ?? 0;

    return (
      <div
        key={oppName}
        className={`opponent-avatar ${isMe ? 'is-me' : ''} ${
          isOppTurn && !isOppFinished ? 'current-turn' : ''
        } ${isOppFinished ? 'finished' : ''}`}
        style={isMe ? { borderColor: 'var(--primary)', borderWidth: '2px' } : undefined}
      >
        <div className="opponent-rank">{getRankEmoji(oppName)}</div>
        <div className="opponent-name">{isMe ? `[나] ${oppName}` : oppName}</div>
        <div className="opponent-cards">{isOppFinished ? '🎉 통과' : `🃏 ${oppHandCount}장`}</div>
      </div>
    );
  };

  return (
    <div className="game-board">
      <header className="game-header">
        <h2 className="room-code-display">Room: {roomCode}</h2>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ width: 'auto', padding: '0.5rem 1rem' }}
          onClick={handleLeaveRoom}
        >
          나가기
        </button>
      </header>

      <main style={{ display: 'flex', flexDirection: 'column', flexGrow: 1 }}>
        {roomData.status === 'waiting' && (
          <WaitingRoom
            playerCount={playerCount}
            players={players}
            me={me}
            isHost={isHost}
            allReady={allReady}
            toggleReady={toggleReady}
            startGame={startGame}
          />
        )}

        {roomData.status === 'taxing' && (
          <TaxPhase
            roomData={roomData}
            nickname={nickname}
            isHost={isHost}
            myHand={myHand}
            hasRevolution={hasRevolution}
            isDalmuti={isDalmuti}
            isNoble={isNoble}
            isPeasant={isPeasant}
            isLesserPeasant={isLesserPeasant}
            selectedCards={selectedCards}
            groupedUnselected={groupedUnselected}
            pendingRevolutionHolders={pendingRevolutionHolders}
            handleCardClick={handleCardClick}
            declareRevolution={declareRevolution}
            passRevolution={passRevolution}
            giveTax={giveTax}
            applyRevolutionStart={applyRevolutionStart}
            forceSkipRevolution={forceSkipRevolution}
          />
        )}

        {roomData.status === 'tax_result' && roomData.taxState?.result && (
          <TaxResult
            roomData={roomData}
            myTaxReceipt={myTaxReceipt}
            isHost={isHost}
            startGame={startAfterTaxResult}
          />
        )}

        {roomData.status === 'playing' && (
          <div className="play-area">
            <div className="table-container">
              <div className="opponents-row">{orderedPlayers.map(renderOpponent)}</div>

              <div className="center-table">
                <div className="center-cards">
                  {centerCards ? (
                    centerCards.cards.map((num, idx) => (
                      <Card key={idx} number={num} name={CARD_NAMES[num]} isPlayable={false} />
                    ))
                  ) : (
                    <p style={{ color: 'var(--text-secondary)', textAlign: 'center' }}>
                      테이블이 비어있습니다.
                    </p>
                  )}
                </div>
                {centerCards && (
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: 0 }}>
                    마지막으로 낸 사람: {roomData.lastPlayedBy}
                  </p>
                )}
              </div>
            </div>

            <div className="my-hand-container">
              <div
                className={`turn-indicator ${isMyTurn && !isFinished ? 'my-turn' : 'others-turn'}`}
                role="status"
                aria-live="polite"
              >
                {isFinished
                  ? `🎉 구경 중... (현재 👉 ${currentTurnPlayer} 턴)`
                  : isMyTurn
                    ? '👉 내 턴입니다!'
                    : `⏳ ${currentTurnPlayer}의 턴 대기 중...`}
              </div>

              <div
                className="validation-message"
                style={{ color: isSelectionValid ? 'var(--primary)' : 'var(--destructive)' }}
              >
                {isMyTurn && !isFinished ? validationMessage : ''}
              </div>

              {!isFinished && (
                <div
                  className="staging-area"
                  style={{
                    minHeight: '100px',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    marginBottom: '0.5rem',
                    border: '2px dashed var(--border)',
                    borderRadius: '12px',
                    padding: '0.5rem',
                    background: 'rgba(0,0,0,0.2)'
                  }}
                >
                  {selectedCards.length === 0 ? (
                    <p style={{ color: 'var(--text-secondary)' }}>제출할 카드를 터치해서 올리세요</p>
                  ) : (
                    <div style={{ display: 'flex' }}>
                      {selectedCards.map((idx, i) => {
                        const num = myHand[idx];
                        const isSameAsPrev = i > 0 && myHand[selectedCards[i - 1]] === num;
                        return (
                          <div
                            key={`staged-${idx}`}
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
                  )}
                </div>
              )}

              {!isFinished && (
                <>
                  <div className="hand-actions" style={{ opacity: isMyTurn ? 1 : 0.5 }}>
                    <button
                      type="button"
                      className="btn"
                      disabled={!isMyTurn || !isSelectionValid || isFinished}
                      onClick={playCards}
                    >
                      카드 내기
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={!isMyTurn || !centerCards || isFinished}
                      onClick={() => passTurn(false)}
                    >
                      패스 (Pass)
                    </button>
                  </div>

                  <div style={{ marginTop: '1rem', textAlign: 'center' }}>
                    <label className="auto-pass-toggle">
                      <input
                        type="checkbox"
                        role="switch"
                        aria-checked={autoPassTrick}
                        checked={autoPassTrick}
                        onChange={() =>
                          setAutoPassKey(prev => (prev === trickResetKey ? null : trickResetKey))
                        }
                        className="auto-pass-input"
                      />
                      <span
                        className={`toggle-switch ${autoPassTrick ? 'active' : ''}`}
                        aria-hidden="true"
                      >
                        <span className="toggle-knob" />
                      </span>
                      <span>이번 트릭 계속 패스 (자동)</span>
                    </label>
                  </div>
                </>
              )}

              <div className="hand-cards-container">
                <div className="hand-cards playing-hand-cards">
                  {groupedUnselected.map(group => {
                    const { num, indices } = group;
                    const idx = indices[0];
                    const count = indices.length;
                    const isDimmed = getIsCardDimmed(num);
                    return (
                      <div key={`grouped-hand-${num}`} className="hand-card-wrapper">
                        <Card
                          number={num}
                          name={CARD_NAMES[num]}
                          isSelected={false}
                          isDimmed={isDimmed}
                          isJesterGlow={isCardJesterGlow(num)}
                          onClick={() => handleCardClick(idx)}
                          isPlayable={!isFinished}
                          count={count}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {roomData.status === 'round_over' && (
          <RoundOver
            roomData={roomData}
            nickname={nickname}
            isHost={isHost}
            startGame={startGame}
          />
        )}
      </main>
    </div>
  );
}
