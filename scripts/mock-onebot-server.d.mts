import type { Server } from 'node:http'
import type { WebSocketServer } from 'ws'

export interface MockLogEntry {
  time: string
  kind: 'incoming' | 'outgoing' | 'system' | 'error'
  text: string
  chatId?: string
  name?: string
  detail?: string
  senderId?: number
  messageId?: number
  action?: string
  /** Present with `'poke'` on incoming poke notice entries. */
  event?: 'poke'
  /** Quoted message id from an incoming request or an outgoing `reply` segment. */
  replyTo?: string
  /** Deduplicated QQ numbers mentioned by an incoming request or outgoing `at` segments. */
  mentions?: number[]
  /** Poked QQ number on incoming poke notice entries. */
  targetId?: number
}

export interface MockState {
  clients: number
  log: MockLogEntry[]
  selfId: number
  tokenRequired: boolean
}

/** Body accepted by `POST /api/send`. */
export interface MockSendRequest {
  chatId: string
  text: string
  name?: string
  senderId?: number | string
  /** Quoted message id (string or finite number), normalized to a string of at most 64 characters. */
  replyTo?: string | number
  /** `u-<positive QQ>` tokens; only accepted for group chats, deduplicated in order, at most 20. */
  mentions?: string[]
}

/** Success response from `POST /api/send`. */
export interface MockSendResult {
  ok: true
  delivered: number
  messageId: number
}

/** Body accepted by `POST /api/poke`. */
export interface MockPokeRequest {
  chatId: string
  /** Target QQ; defaults to the mock server's self id. */
  targetId?: number | string
  /** Poker QQ; defaults to the group sender for groups and must equal the chat partner for private chats. */
  senderId?: number | string
}

/** Success response from `POST /api/poke`. */
export interface MockPokeResult {
  ok: true
  delivered: number
  chatId: string
  senderId: number
  targetId: number
  pokedSelf: boolean
}

export interface MockOneBotOptions {
  host?: string
  port?: number
  token?: string
  selfId?: number
  quiet?: boolean
}

export interface MockOneBotServer {
  server: Server
  wss: WebSocketServer
  readonly address: { host: string; port: number }
  readonly wsUrl: string
  state(): MockState
  listen(): Promise<{ host: string; port: number }>
  close(): Promise<void>
}

export function createMockOneBotServer(options?: MockOneBotOptions): MockOneBotServer
