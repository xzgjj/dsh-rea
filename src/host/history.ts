/**
 * Durable conversation state for the workbench.
 *
 * The Host owns the transcripts: the page reloads them on mount, so a reload,
 * another tab, or the CLI all see the same conversations. Conversations are
 * grouped by workspace folder for the collapsible rail, which mirrors how
 * DeepSeek Harness files sessions under workspaces.
 *
 * Storage is one JSON file replaced atomically (`.tmp` + rename) and every
 * mutation runs through a single queue, matching `dsh-media-desk`.
 */

import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

import type {
  ChatHistoryView,
  ConversationSummary,
  StoredTurn,
} from '../shared/contract.js'

/** Upper bound on turns retained per conversation; older turns drop first. */
export const MAX_TURNS = 200

/** Upper bound on conversations kept in the rail. */
export const MAX_CONVERSATIONS = 50

/** Folder used when a conversation has no workspace yet. */
export const UNGROUPED = '未分组'

/** Root that holds plugin state, honouring `DSH_HOME` like other DSH plugins. */
export function defaultDataDir(env: NodeJS.ProcessEnv = process.env): string {
  const home = env.DSH_HOME ?? join(homedir(), '.dsh')
  return join(home, 'dsh-rea')
}

/** A turn without the fields the store assigns. */
export type TurnInput = Omit<StoredTurn, 'id' | 'at'>

interface ConversationRecord {
  id: string
  title: string
  workspace: string
  createdAt: number
  updatedAt: number
  turns: StoredTurn[]
}

interface StateFileV2 {
  version: 2
  activeId: string
  conversations: ConversationRecord[]
}

/** Result of appending one model turn. */
export interface AppendResult {
  conversationId: string
  turns: StoredTurn[]
  conversation: ConversationSummary
}

const STATE_VERSION = 2

/** Single-writer conversation store backed by `<dataDir>/state.json`. */
export class ConversationStore {
  private readonly file: string
  private readonly dir: string
  private conversations: ConversationRecord[] = []
  private activeId = ''
  private loaded = false
  private queue: Promise<unknown> = Promise.resolve()

  /**
   * @param dir - plugin data directory; created on first write.
   */
  constructor(dir: string = defaultDataDir()) {
    this.dir = dir
    this.file = join(dir, 'state.json')
  }

  /** Read the active (or requested) conversation plus the rail summaries. */
  read(conversationId?: string): Promise<ChatHistoryView> {
    return this.serialize(async () => {
      await this.load()
      const record = this.pick(conversationId)
      return this.view(record)
    })
  }

  /** Create a conversation and make it active. */
  create(workspace: string = UNGROUPED): Promise<ChatHistoryView> {
    return this.serialize(async () => {
      await this.load()
      const now = Date.now()
      const record: ConversationRecord = {
        id: `c-${randomUUID()}`,
        title: '新对话',
        workspace: workspace.trim() === '' ? UNGROUPED : workspace.trim().slice(0, 260),
        createdAt: now,
        updatedAt: now,
        turns: [],
      }
      this.conversations.push(record)
      this.activeId = record.id
      this.prune()
      await this.persist()
      return this.view(record)
    })
  }

  /**
   * Append turns and return the stored rows.
   *
   * @param inputs - user/assistant turns produced by one model call.
   * @param conversationId - target conversation; defaults to the active one.
   */
  append(inputs: TurnInput[], conversationId?: string): Promise<AppendResult> {
    return this.serialize(async () => {
      await this.load()
      const record = this.pick(conversationId)
      const at = Date.now()
      const stored = inputs.map(input => ({ ...input, id: `t-${randomUUID()}`, at }))
      record.turns = [...record.turns, ...stored].slice(-MAX_TURNS)
      record.updatedAt = at
      record.title = this.titleFor(record)
      if (record.workspace === UNGROUPED) {
        const workspace = workspaceOf(inputs)
        if (workspace !== undefined) record.workspace = workspace
      }
      this.activeId = record.id
      this.prune()
      await this.persist()
      return { conversationId: record.id, turns: stored, conversation: summarize(record) }
    })
  }

  /** Drop the turns of one conversation (active by default). */
  clear(conversationId?: string): Promise<ChatHistoryView> {
    return this.serialize(async () => {
      await this.load()
      const record = this.pick(conversationId)
      record.turns = []
      record.title = '新对话'
      record.updatedAt = Date.now()
      this.activeId = record.id
      await this.persist()
      return this.view(record)
    })
  }

  private pick(conversationId?: string): ConversationRecord {
    const wanted = conversationId?.trim()
    if (wanted !== undefined && wanted !== '') {
      const found = this.conversations.find(record => record.id === wanted)
      if (found !== undefined) {
        this.activeId = found.id
        return found
      }
    }
    const active = this.conversations.find(record => record.id === this.activeId)
    if (active !== undefined) return active
    const now = Date.now()
    const record: ConversationRecord = {
      id: `c-${randomUUID()}`,
      title: '新对话',
      workspace: UNGROUPED,
      createdAt: now,
      updatedAt: now,
      turns: [],
    }
    this.conversations.push(record)
    this.activeId = record.id
    return record
  }

  private view(record: ConversationRecord): ChatHistoryView {
    return {
      conversationId: record.id,
      title: record.title,
      workspace: record.workspace,
      turns: [...record.turns],
      updatedAt: record.updatedAt,
      conversations: this.summaries(),
    }
  }

  private summaries(): ConversationSummary[] {
    return [...this.conversations]
      .sort((left, right) => right.updatedAt - left.updatedAt)
      .map(summarize)
  }

  private titleFor(record: ConversationRecord): string {
    if (record.title !== '新对话') return record.title
    const first = record.turns.find(turn => turn.role === 'user')
    if (first === undefined) return record.title
    const title = first.text.replace(/\s+/g, ' ').trim().slice(0, 40)
    return title === '' ? record.title : title
  }

  private prune(): void {
    if (this.conversations.length <= MAX_CONVERSATIONS) return
    const keep = new Set(
      [...this.conversations]
        .sort((left, right) => right.updatedAt - left.updatedAt)
        .slice(0, MAX_CONVERSATIONS)
        .map(record => record.id),
    )
    keep.add(this.activeId)
    this.conversations = this.conversations.filter(record => keep.has(record.id))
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
      const parsed = JSON.parse(raw) as Partial<StateFileV2> & { turns?: unknown; updatedAt?: unknown }
      if (Array.isArray(parsed.conversations)) {
        this.conversations = parsed.conversations
          .filter(isConversation)
          .map(record => ({
            ...record,
            workspace: record.workspace.trim().slice(0, 260) || UNGROUPED,
            turns: record.turns.filter(isTurn).slice(-MAX_TURNS),
          }))
          .slice(-MAX_CONVERSATIONS)
        this.activeId = typeof parsed.activeId === 'string' ? parsed.activeId : ''
      } else if (Array.isArray(parsed.turns)) {
        // v1: one implicit transcript becomes the first conversation.
        const turns = parsed.turns.filter(isTurn).slice(-MAX_TURNS)
        const record: ConversationRecord = {
          id: `c-${randomUUID()}`,
          title: '历史对话',
          workspace: UNGROUPED,
          createdAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
          updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
          turns,
        }
        this.conversations = [record]
        this.activeId = record.id
      }
    } catch {
      // Missing or unreadable state starts empty; the page shows an empty
      // conversation rather than an error banner.
      this.conversations = []
      this.activeId = ''
    }
    if (this.conversations.length === 0) this.pick()
  }

  private async persist(): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    const state: StateFileV2 = {
      version: STATE_VERSION,
      activeId: this.activeId,
      conversations: this.conversations,
    }
    const tmp = `${this.file}.${process.pid}.${randomUUID()}.tmp`
    await writeFile(tmp, JSON.stringify(state), 'utf8')
    await rename(tmp, this.file)
  }
}

function summarize(record: ConversationRecord): ConversationSummary {
  return {
    id: record.id,
    title: record.title,
    workspace: record.workspace,
    updatedAt: record.updatedAt,
    turnCount: record.turns.length,
  }
}

/** Folder of the first `target` mentioned by a model plan. */
function workspaceOf(inputs: TurnInput[]): string | undefined {
  for (const input of inputs) {
    for (const op of input.ops ?? []) {
      const target = op.target?.replace(/\//g, '\\').trim()
      if (target === undefined || target === '') continue
      const folder = dirname(target)
      if (folder !== '' && folder !== target) return folder
    }
  }
  return undefined
}

function isConversation(value: unknown): value is ConversationRecord {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.title === 'string' &&
    typeof record.workspace === 'string' &&
    typeof record.createdAt === 'number' &&
    typeof record.updatedAt === 'number' &&
    Array.isArray(record.turns)
  )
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
