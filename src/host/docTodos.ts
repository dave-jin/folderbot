import { readFileSync, statSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { docItems } from '../core/docTodo'
import type { Bot, TodoItem } from '../core/types'
import { buildTable } from './nameIndex'
import { PAST_FILE } from '../core/todo'

/**
 * 문서 속 할 일 색인 (UN · 2026-12-26) — 봇 폴더의 md 를 훑어 번호가 붙은 할 일 줄을 기억한다.
 *
 * - 처음 한 번 다 읽고, 그 뒤로는 고친 때와 크기가 달라진 파일만 다시 읽는다. 폴더 감시가 «바뀌었다» 고 하면 그 폴더만 본다.
 * - 🔴 Dropbox 가 아직 안 받은 파일(크기는 있는데 자리를 안 차지함)은 열지 않는다 — 여는 순간 내려받기가 시작된다.
 * - 못 읽은 것은 «없다» 가 아니다. 파일이 없어진 지 `GONE_MS` 가 지나야 없어진 것으로 친다(캘린더 칸을 지우는 근거가 된다).
 */
export const GONE_MS = 5 * 60_000
const REST_MS = 1500
export interface DocRow { rel: string; items: TodoItem[] }
interface Rec { m: number; s: number; items: TodoItem[] }
export class DocTodos {
  private by = new Map<string, Map<string, Rec>>()
  private walked = new Set<string>()
  private missing = new Map<string, number>()
  private timers = new Map<string, NodeJS.Timeout>()
  private busy = new Map<string, Promise<void>>()
  constructor(private d: { bots: () => Bot[]; changed: (botId: string) => void; now?: () => number; log?: (m: string) => void }) {}
  private bot(id: string): Bot | undefined { return this.d.bots().find((b) => b.id === id && !b.orchestrator) }
  /** 할 일이 있는 문서들 — 경로 차례 */
  rows(botId: string): DocRow[] { return [...(this.by.get(botId) ?? [])].filter(([, r]) => r.items.length).map(([rel, r]) => ({ rel, items: r.items })).sort((a, b) => a.rel.localeCompare(b.rel)) }
  has(botId: string, rel: string): boolean { return !!this.by.get(botId)?.has(rel) }
  /** 읽은 문서인가 · 사라진 것이 확실한 문서인가 — `key` 는 `봇|경로` */
  known(key: string): boolean {
    const c = key.indexOf('|'); if (c < 0) return false; const id = key.slice(0, c)
    if (this.by.get(id)?.has(key.slice(c + 1))) { this.missing.delete(key); return true }
    if (!this.walked.has(id)) return false
    const now = this.d.now?.() ?? Date.now(), at = this.missing.get(key); if (at === undefined) { this.missing.set(key, now); return false }
    return now - at >= GONE_MS
  }
  /** 방금 쓴 문서 — 감시를 기다리지 않고 바로 */
  touch(botId: string, rel: string): void {
    const b = this.bot(botId); if (!b || !rel.toLowerCase().endsWith('.md') || skip(rel)) return
    try { const p = join(b.abs, rel), st = statSync(p), items = docItems(readFileSync(p, 'utf8')); this.put(botId, rel, { m: st.mtimeMs, s: st.size, items }) } catch { /* 다음 훑기가 본다 */ }
  }
  private put(botId: string, rel: string, r: Rec): void {
    const m = this.by.get(botId) ?? new Map<string, Rec>(); this.by.set(botId, m)
    const was = m.get(rel); m.set(rel, r); if (JSON.stringify(was?.items ?? []) !== JSON.stringify(r.items)) this.d.changed(botId)
  }
  /** 폴더가 바뀌었다 — 잠깐 모았다가 그 폴더만 다시 본다 */
  kick(botId: string): void {
    if (this.timers.has(botId) || !this.bot(botId)) return
    this.timers.set(botId, setTimeout(() => { this.timers.delete(botId); void this.walk(botId) }, REST_MS).unref())
  }
  /** 모든 봇 폴더를 차례로 — 켤 때와 봇 목록이 바뀔 때 */
  async all(): Promise<void> { const ids = this.d.bots().filter((b) => !b.orchestrator).map((b) => b.id); for (const id of [...this.by.keys()]) if (!ids.includes(id)) { this.by.delete(id); this.walked.delete(id) } for (const id of ids) if (!this.walked.has(id)) await this.walk(id) }
  async walk(botId: string): Promise<void> {
    const on = this.busy.get(botId); if (on) { await on; return }
    const p = this.look(botId).catch((e) => this.d.log?.(`문서 속 할 일을 못 읽었어요: ${(e as Error).message}`)).finally(() => this.busy.delete(botId)); this.busy.set(botId, p); await p
  }
  private async look(botId: string): Promise<void> {
    const b = this.bot(botId); if (!b) return
    // 폴더 안에 다른 봇의 폴더가 있으면 그쪽 것이다
    const inner = this.d.bots().filter((x) => x.id !== b.id && x.abs.startsWith(b.abs + sep)).map((x) => x.abs + sep)
    const files = (await buildTable(b.abs)).md.filter((f) => !inner.some((i) => f.startsWith(i)))
    if (!files.length) return   // 폴더가 잠깐 비어 보이는 것을 «다 지웠다» 로 읽지 않는다
    const m = this.by.get(botId) ?? new Map<string, Rec>(); const next = new Map<string, Rec>(); let diff = false
    for (let i = 0; i < files.length; i += 24) await Promise.all(files.slice(i, i + 24).map(async (f) => {
      const rel = relative(b.abs, f); if (skip(rel)) return; const old = m.get(rel)
      try {
        const st = await stat(f); if (old && old.m === st.mtimeMs && old.s === st.size) { next.set(rel, old); return }
        if (st.size && !st.blocks) { if (old) next.set(rel, old); return }
        const items = docItems(await readFile(f, 'utf8')); next.set(rel, { m: st.mtimeMs, s: st.size, items })
        if (JSON.stringify(old?.items ?? []) !== JSON.stringify(items)) diff = true
      } catch { if (old) next.set(rel, old) }
    }))
    // 훑는 사이 `touch` 로 들어온 더 새 것은 지킨다
    const cur = this.by.get(botId); if (cur) for (const [rel, r] of cur) { const n = next.get(rel); if (n && r.m > n.m) next.set(rel, r) }
    for (const [rel, r] of m) if (r.items.length && !next.has(rel)) diff = true
    this.by.set(botId, next); this.walked.add(botId); if (diff) this.d.changed(botId)
  }
}
/** 이 파일들의 할 일은 다른 길로 읽는다 */
const skip = (rel: string): boolean => /^todo\.md$/i.test(rel) || rel === PAST_FILE || /^todo\.assets[\\/]/.test(rel)
