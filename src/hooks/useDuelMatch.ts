// src/hooks/useDuelMatch.ts
'use client'

import { useCallback, useEffect, useReducer } from 'react'
import { randomTarget, initialPlayer, resolveRound } from '@/lib/duel/scoring'
import { DEFAULT_GUESS, LISTENS_PER_TURN, type DuelMode, type DuelState } from '@/lib/duel/types'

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

// The match so far, for as long as the page stays loaded: following a link to a guide unmounts the
// app, and Back mounts it again. Only an effect writes it, so never the server: its HTML and a
// fresh load both start from setup.
let keptState = SETUP_STATE

export interface DuelMatch {
  readonly state: DuelState
  readonly startMatch: (mode: DuelMode) => void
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
 * the tab unmounts when it is left, and a turn must not get its listens back that way.
 * It also survives leaving the page by a Next link, but not a reload. The links in a guide's text
 * are plain ones, which load the page again: that keeps the ad script off the tuner.
 * Taps are not kept: time spent away would count as a gap between two of them.
 */
export function useDuelMatch(rng: () => number = Math.random): DuelMatch {
  const [state, dispatch] = useReducer(duelReducer, keptState)

  useEffect(() => {
    keptState = state
  }, [state])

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

  return {
    state,
    startMatch,
    setGuess,
    spendListen,
    submit,
    nextRound,
    rematch,
    resetToSetup,
  }
}
