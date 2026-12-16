import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { state, storeStartBoard, storeGame, parseGameLog } = vi.hoisted(() => ({
  state: vi.fn(), storeStartBoard: vi.fn(), storeGame: vi.fn(), parseGameLog: vi.fn(),
}))
vi.mock('../bga-client', () => ({ BGAClient: class {} }))
vi.mock('../game-parser', () => ({ GameLogParser: { parseGameLog } }))
vi.mock('../game-storage', () => ({ gameCollectionState: state, storeStartBoard, storeGame }))

import { GameCollector, MAX_REPLAY_FAILURES, RateLimitError } from '../game-collector'
import type { BGAClient } from '../bga-client'

const LOADED = { log: {}, board: { some: 'board' } }

/** Runs one page of games; `loads[i]` says whether game i+1's replay page loads. */
async function run(loads: boolean[], maxBoardFetches?: number) {
  const getGameReplay = vi.fn(async (id: string) => {
    if (!loads[Number(id) - 1]) throw new Error(`Game data did not load on the archive page for table ${id}`)
    return LOADED
  })
  const client = {
    getGameReplay,
    getGameLog: vi.fn(async () => ({ data: {} })),
    getTableInfo: vi.fn(async () => ({})),
    getPlayerFinishedGames: vi.fn(async (_p: number, _g: number, page: number) => ({
      data: { tables: page === 1 ? loads.map((_, i) => ({ table_id: String(i + 1) })) : [] },
    })),
  }
  const collector = new GameCollector(client as unknown as BGAClient, { onProgress: () => {}, maxBoardFetches })
  const settled = collector.collectPlayerGames(1).catch((e: unknown) => e)
  await vi.runAllTimersAsync()
  return { result: await settled, getGameReplay }
}

describe('replay page failures', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetAllMocks()
    state.mockResolvedValue('board')
    parseGameLog.mockReturnValue({})
  })
  afterEach(() => { vi.useRealTimers() })

  it.each(['board', 'missing'])('stops after too many in a row without marking any game (%s)', async (s) => {
    state.mockResolvedValue(s)
    const { result, getGameReplay } = await run(Array(MAX_REPLAY_FAILURES + 3).fill(false))
    expect(result).toBeInstanceOf(RateLimitError)
    expect((result as RateLimitError).stats.rateLimited).toBe(true)
    expect(getGameReplay).toHaveBeenCalledTimes(MAX_REPLAY_FAILURES)
    expect(storeStartBoard).not.toHaveBeenCalled()
    for (const [, log] of parseGameLog.mock.calls) expect(log).not.toHaveProperty('gamedatas')
  })

  it('marks a failed game once a later one loads', async () => {
    const { result } = await run([false, true])
    expect(result).toMatchObject({ reachedLastPage: true, boardsFetched: 1 })
    expect(storeStartBoard.mock.calls).toEqual([[1, null], [2, LOADED.board]])
  })

  it('counts only consecutive failures', async () => {
    const some = Array(MAX_REPLAY_FAILURES - 1).fill(false)
    const { result } = await run([...some, true, ...some])
    expect(result).not.toBeInstanceOf(Error)
  })
})

describe('board fetch budget', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetAllMocks()
    parseGameLog.mockReturnValue({})
  })
  afterEach(() => { vi.useRealTimers() })

  it('skips stored games once the budget is used, but still fetches new games', async () => {
    // games 1-3 stored without a board, 4 new, 5 stored without a board
    state.mockImplementation(async (id: number) => (id === 4 ? 'missing' : 'board'))
    const { result, getGameReplay } = await run([true, true, true, true, true], 2)
    expect(getGameReplay.mock.calls.map(([id]) => id)).toEqual(['1', '2', '4'])
    expect(result).toMatchObject({ boardAttempts: 2, boardsFetched: 2, boardsDeferred: 2, newGames: 1 })
  })

  it('counts failed board fetches against the budget', async () => {
    state.mockResolvedValue('board')
    const { result, getGameReplay } = await run([false, true, true], 1)
    expect(getGameReplay).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ boardAttempts: 1, boardsDeferred: 2 })
  })

  it('a budget of 0 fetches no boards', async () => {
    state.mockResolvedValue('board')
    const { getGameReplay } = await run([true, true], 0)
    expect(getGameReplay).not.toHaveBeenCalled()
  })
})
