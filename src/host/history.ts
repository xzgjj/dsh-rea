/**
 * Durable conversation state for the workbench.
 *
 * The Host owns the transcript: the page reloads it on mount, so a reload,
 * another tab, or the CLI all see the same conversation. Storage is one JSON
 * file replaced atomically (`.tmp` + rename) and every mutation runs through a
 * single queue, matching the persistence pattern of `dsh-media-desk`.
 */

import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import type { ChatHistoryView, StoredTurn } from '../shared/contract.js'

/** Upper bound on retained turns; older turns are dropped first. */
export const MAX_TURNS = 200

/** Root that holds plugin state, honouring `DSH_HOME` like other DSH plugins. */
export function defaultDataDir(env: NodeJS.ProcessEnv = process.env): string {
  const home = env.DSH_HOME ?? join(homedir(), '.dsh')
  return join(home, 'dsh-rea')
}

/** A turn without the fields the store assigns. */
export type TurnInput = Omit<StoredTurn, 'id' | 'at'>

interface StateFile {
  version: number
  updatedAt: number
  turns: StoredTurn[]
}

const STATE_VERSION = 1

/** Single-writer conversation store backed by `<dataDir>/state.json`. */
export class ConversationStore {
  private readonly file: string
  private readonly dir: string
  private turns: StoredTurn[] = []
  private updatedAt = 0
  private loaded = false
  private queue: Promise<unknown> = Promise.resolve()

  /**
   * @param dir - plugin data directory; created on first write.
   */
  constructor(dir: string = defaultDataDir()) {
    this.dir = dir
    this.file = join(dir, 'state.json')
  }

  /** Read the whole conversation. */
  read(): Promise<ChatHistoryView> {
    return this.serialize(async () => {
      await this.load()
      return { turns: [...this.turns], updatedAt: this.updatedAt }
    })
  }

  /**
   * Append turns and return the stored rows.
   *
   * @param inputs - user/assistant turns produced by one model call.
   * @returns stored turns with ids and timestamps.
   */
  append(inputs: TurnInput[]): Promise<StoredTurn[]> {
    return this.serialize(async () => {
      await this.load()
      const at = Date.now()
      const stored = inputs.map(input => ({ ...input, id: `t-${randomUUID()}`, at }))
      this.turns = [...this.turns, ...stored].slice(-MAX_TURNS)
      this.updatedAt = at
      await this.persist()
      return stored
    })
  }

  /** Drop the whole conversation. */
  clear(): Promise<void> {
    return this.serialize(async () => {
      await this.load()
      this.turns = []
      this.updatedAt = Date.now()
      await this.persist()
    })
  }

  private serialize<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private async load(): Promise<void> {
    if (this.loaded) return
    this.loaded = true
    try {
      const raw = await readFile(this.file, 'utf8')
      const parsed = JSON.parse(raw) as Partial<StateFile>
      const turns = Array.isArray(parsed.turns) ? parsed.turns.filter(isTurn) : []
      this.turns = turns.slice(-MAX_TURNS)
      this.updatedAt = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0
    } catch {
      // Missing or unreadable state starts empty; the page shows an empty
      // conversation rather than an error banner.
      this.turns = []
      this.updatedAt = 0
    }
  }

  private async persist(): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    const state: StateFile = { version: STATE_VERSION, updatedAt: this.updatedAt, turns: this.turns }
    const tmp = `${this.file}.${process.pid}.${randomUUID()}.tmp`
    await writeFile(tmp, JSON.stringify(state), 'utf8')
    await rename(tmp, this.file)
  }
}

function isTurn(value: unknown): value is StoredTurn {
  if (typeof value !== 'object' || value === null) return false
  const turn = value as Record<string, unknown>
  return (
    typeof turn.id === 'string' &&
    (turn.role === 'user' || turn.role === 'assistant') &&
    typeof turn.text === 'string' &&
    typeof turn.at === 'number'
  )
}
