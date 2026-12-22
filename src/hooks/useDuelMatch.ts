// src/hooks/useDuelMatch.ts
'use client'

import { useCallback, useEffect, useReducer } from 'react'
import { useTapTempo, type TapTempo } from '@/hooks/useTapTempo'
import { randomTarget, initialPlayer, resolveRound } from '@/lib/duel/scoring'
import {
  DEFAULT_GUESS,
  LISTENS_PER_TURN,
  REQUIRED_TAPS,
  type DuelMode,
  type DuelState,
} from '@/lib/duel/types'

type Action =
  | { type: 'START_MATCH'; mode: DuelMode; target: number }
  | { type: 'SET_GUESS'; guess: number }
  | { type: 'LISTEN' }
  | { type: 'SUBMIT'; answer: number }
  | { type: 'NEXT_ROUND'; target: number }
  | { type: 'REMATCH'; target: number }
  | { type: 'RESET_TO_SETUP' }

const FRESH_TURN = { guess: DEFAULT_GUESS, listensLeft: LISTENS_PER_TURN } as const

function freshMatch(mode: DuelMode, target: number): DuelState {
  return {
    phase: 'p1-turn',
    mode,
    target,
    players: [initialPlayer(), initialPlayer()],
    p1Answer: null,
    p2Answer: null,
    lastResult: null,
    roundNumber: 1,
    ...FRESH_TURN,
  }
}

const SETUP_STATE: DuelState = {
  phase: 'setup',
  mode: 'tap',
  target: 0,
  players: [initialPlayer(), initialPlayer()],
  p1Answer: null,
  p2Answer: null,
  lastResult: null,
  roundNumber: 0,
  ...FRESH_TURN,
}

export function duelReducer(state: DuelState, action: Action): DuelState {
  switch (action.type) {
    case 'START_MATCH':
      return freshMatch(action.mode, action.target)

    case 'SET_GUESS':
      return { ...state, guess: action.guess }

    case 'LISTEN':
      return { ...state, listensLeft: state.listensLeft - 1 }

    case 'SUBMIT': {
      if (state.phase === 'p1-turn') {
        return { ...state, ...FRESH_TURN, phase: 'p2-turn', p1Answer: action.answer }
      }
      if (state.phase === 'p2-turn' && state.p1Answer !== null) {
        const { players, result } = resolveRound({
          target: state.target,
          p1Answer: state.p1Answer,
          p2Answer: action.answer,
          players: state.players,
        })
        return {
          ...state,
          phase: result.defeated ? 'victory' : 'reveal',
          p2Answer: action.answer,
          players,
          lastResult: result,
        }
      }
      return state
    }

    case 'NEXT_ROUND':
      return {
        ...state,
        phase: 'p1-turn',
        target: action.target,
        p1Answer: null,
        p2Answer: null,
        lastResult: null,
        roundNumber: state.roundNumber + 1,
        ...FRESH_TURN,
      }

    case 'REMATCH':
      return freshMatch(state.mode, action.target)

    case 'RESET_TO_SETUP':
      return SETUP_STATE

    default:
      return state
  }
}

export interface DuelMatch {
  readonly state: DuelState
  readonly startMatch: (mode: DuelMode) => void
  /** Taps of the turn in progress; the last one submits. */
  readonly tapTempo: TapTempo
  readonly setGuess: (guess: number) => void
  /** Use up one listen of the turn in progress. */
  readonly spendListen: () => void
  readonly submit: (answer: number) => void
  readonly nextRound: () => void
  readonly rematch: () => void
  readonly resetToSetup: () => void
}

/**
 * The whole match, including how far the turn in progress has got. Call it above the Duel tab:
 * the tab unmounts when it is left, and a turn must not get its listens or taps back that way.
 */
export function useDuelMatch(rng: () => number = Math.random): DuelMatch {
  const [state, dispatch] = useReducer(duelReducer, SETUP_STATE)

  const startMatch = useCallback(
    (mode: DuelMode) => dispatch({ type: 'START_MATCH', mode, target: randomTarget(rng) }),
    [rng],
  )
  const submit = useCallback((answer: number) => dispatch({ type: 'SUBMIT', answer }), [])
  const setGuess = useCallback((guess: number) => dispatch({ type: 'SET_GUESS', guess }), [])
  const spendListen = useCallback(() => dispatch({ type: 'LISTEN' }), [])
  const nextRound = useCallback(
    () => dispatch({ type: 'NEXT_ROUND', target: randomTarget(rng) }),
    [rng],
  )
  const rematch = useCallback(() => dispatch({ type: 'REMATCH', target: randomTarget(rng) }), [rng])
  const resetToSetup = useCallback(() => dispatch({ type: 'RESET_TO_SETUP' }), [])

  const tapTempo = useTapTempo({ requiredTaps: REQUIRED_TAPS, onComplete: submit })
  const resetTaps = tapTempo.reset
  // Every turn starts with no taps.
  useEffect(() => resetTaps(), [state.phase, state.roundNumber, resetTaps])

  return {
    state,
    startMatch,
    tapTempo,
    setGuess,
    spendListen,
    submit,
    nextRound,
    rematch,
    resetToSetup,
  }
}
