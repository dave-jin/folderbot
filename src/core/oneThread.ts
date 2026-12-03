import type { Bot, ChatItem, SessionInfo } from './types'

/**
 * 한 줄기 오케스트레이터 (ON · 2026-12-03 Dave «가안 · 한 줄기 + 작업 카드»).
 * 기획 `01_기획/2026-12-02_조사_Duet-Dots-와-한-줄기-오케스트레이터.md` · 목업 `03_디자인/2026-12-02_한-줄기-오케스트레이터-목업`.
 *
 * 사람에게 오케스트레이터는 **대화 하나**다. 세션 줄을 세우지 않고, 폴더 일은 폴더 봇에게 `bot_send` 로 맡긴 뒤
 * 그 자리에 **작업 카드**로 남는다. 카드는 맡긴 세션의 지금 상태를 살아 있는 값으로 읽는다 — 그래서 본 줄기에
 * 떠오르는 것은 «끝났어요» 와 «승인 필요» 둘뿐이고, 봇끼리 오간 말과 루틴은 «작업» 목록에만 있다.
 * 이 파일은 화면과 떨어진 순수 함수만 둔다(카드 상태 · 작업 목록 덩이 · 이전 주제 · 압축 줄).
 */

type Tool = Extract<ChatItem, { kind: 'tool' }>
export const BOT_SEND = new Set(['bot_send', 'mcp__folderbot__bot_send'])
export const isBotSend = (it: ChatItem): boolean => it.kind === 'tool' && BOT_SEND.has(it.name)

/** `bot_send` 의 `bot` 칸(id · 이름 · 표시 이름 · 상대 경로)을 봇으로 푼다. 못 풀면 undefined — 지어내지 않는다 */
export function resolveBot(key: unknown, bots: Bot[]): Bot | undefined {
  if (typeof key !== 'string') return undefined
  const k = key.trim(); if (!k) return undefined
  return bots.find((b) => b.id === k) ?? bots.find((b) => b.rel === k) ?? bots.find((b) => b.name === k) ?? bots.find((b) => b.displayName === k)
    ?? bots.find((b) => b.rel.split('/').pop() === k)
}

/** 맡긴 세션 id — 호스트 결과 글 끝의 `· 세션 s_…`(host/mcp.ts) · 없으면 입력의 `session` */
export function sendSid(it: Tool): string | undefined {
  const m = /세션\s+(s_[a-z0-9]+)/.exec(it.result ?? '')
  if (m) return m[1]
  return typeof it.input?.session === 'string' && it.input.session ? it.input.session : undefined
}

export type TaskPhase = 'sending' | 'queued' | 'sent' | 'run' | 'wait' | 'done' | 'err' | 'gone'
export const PHASE_LABEL: Record<TaskPhase, string> = {
  sending: '보내는 중', queued: '차례 기다림', sent: '맡김', run: '하는 중', wait: '승인 필요', done: '끝났어요', err: '문제 생김', gone: '세션이 없어요',
}

/**
 * 카드 하나의 상태. `later` 는 같은 세션에 이 뒤로 또 맡긴 일이 있는가 — 소통 세션은 봇마다 하나라 여러 카드가 한 세션을
 * 가리킨다. 그 세션이 지금 도는 것은 **가장 마지막 카드**의 일이므로, 앞 카드는 «답이 왔나» 만 본다.
 */
export function taskPhase(it: Tool, sess: SessionInfo | undefined, pendingN: number, later = false): TaskPhase {
  if (it.isError) return 'err'
  if (it.result === undefined) return 'sending'
  if (!sess) return 'gone'
  const replied = !!sess.lastReplyAt && sess.lastReplyAt >= it.t
  if (later) return replied ? 'done' : 'sent'
  if (pendingN > 0 || sess.state === 'awaiting_input') return 'wait'
  if (sess.state === 'running') return 'run'
  if (sess.state === 'error') return 'err'
  if (replied) return 'done'
  if (/큐에 넣었어요/.test(it.result)) return 'queued'
  return sess.queue?.length ? 'queued' : 'sent'
}

/** 대화 안 `bot_send` 카드마다 «같은 세션에 뒤에 또 맡겼나» */
export function laterSends(items: ChatItem[]): Set<string> {
  const seen = new Set<string>(); const later = new Set<string>()
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]
    if (it.kind !== 'tool' || !BOT_SEND.has(it.name)) continue
    const sid = sendSid(it); if (!sid) continue
    if (seen.has(sid)) later.add(it.id); else seen.add(sid)
  }
  return later
}

export type TaskRow = { s: SessionInfo; kind: 'wait' | 'run' | 'done'; why: 'mine' | 'routine' | 'any' }
/**
 * 오른쪽 «작업» 목록(폰은 칩 → 시트) — 세 덩이.
 * - 내 답을 기다림: 볼트 전체에서 사람의 답을 기다리는 세션(오케스트레이터는 볼트 전체를 본다 · 상황판과 같은 원천)
 * - 지금 도는 일: 오케스트레이터가 맡긴 세션 · 루틴 세션 가운데 도는 것
 * - 오늘 끝남: 같은 범위에서 오늘 답이 온 것(최근 먼저)
 */
export function orchTaskRows(all: SessionInfo[], orchId: string, now: number): { wait: TaskRow[]; run: TaskRow[]; done: TaskRow[] } {
  const day0 = new Date(now); day0.setHours(0, 0, 0, 0)
  const mine = (x: SessionInfo) => x.botId !== orchId && (x.delegatedFrom === orchId || (!x.delegatedFrom && (!!x.comm || !!x.delegated)))
  const why = (x: SessionInfo): TaskRow['why'] => (mine(x) ? 'mine' : x.routine ? 'routine' : 'any')
  const waiting = (x: SessionInfo) => x.state === 'awaiting_input' || (x.pending?.length ?? 0) > 0
  const wait = all.filter(waiting).sort((a, b) => b.lastActivity - a.lastActivity).map((s) => ({ s, kind: 'wait' as const, why: why(s) }))
  const scope = all.filter((x) => (mine(x) || !!x.routine) && !waiting(x))
  const run = scope.filter((x) => x.state === 'running').sort((a, b) => (b.turnStartedAt ?? b.lastActivity) - (a.turnStartedAt ?? a.lastActivity)).map((s) => ({ s, kind: 'run' as const, why: why(s) }))
  const done = scope.filter((x) => x.state !== 'running' && (x.lastReplyAt ?? 0) >= day0.getTime()).sort((a, b) => (b.lastReplyAt ?? 0) - (a.lastReplyAt ?? 0)).map((s) => ({ s, kind: 'done' as const, why: why(s) }))
  return { wait, run, done }
}

/** 이전 주제 — 같은 봇의 채팅 세션 가운데 `cur` 바로 앞에 만든 것. 오케스트레이터 줄기 맨 위의 «‹ 이전 주제» 가 가리킨다 */
export function prevTopic(chat: SessionInfo[], curId: string | undefined): SessionInfo | undefined {
  const cur = chat.find((x) => x.id === curId); if (!cur) return undefined
  return chat.filter((x) => x.id !== cur.id && x.createdAt < cur.createdAt).sort((a, b) => b.createdAt - a.createdAt)[0]
}

/** 압축 줄 — 호스트가 남긴 시스템 줄 가운데 «여기서 앞 대화를 요약했다» 는 줄. 화면은 이 줄을 구분선으로 그린다 */
export const COMPACT_TEXT = '대화가 길어져 앞부분을 요약했어요'
export const isCompactLine = (it: ChatItem): boolean => it.kind === 'system' && (it.text === COMPACT_TEXT || it.text.startsWith('자동 압축 — '))

/**
 * 작업 카드 밑 답 요약 (OS · 2026-12-03 Dave 카드 «답 요약을 카드 밑에» → «나 · Haiku 요약»).
 * 목업 `03_디자인/2026-12-03_작업카드-답-요약-목업/작업카드-답-요약.html`.
 * 오케스트레이터가 맡긴 턴이 끝나면 호스트가 답의 앞 세 줄을 먼저 세우고(`wait`), Haiku 가 «한 것 · 남은 것 · 날짜» 두세 줄로
 * 줄이면 바꾼다(`llm`). Haiku 가 실패하면 앞 세 줄 그대로(`head`). 답이 짧으면 Haiku 를 부르지 않는다.
 */
export type { ReplySum } from './types'
export const SUM_MARK = '[[folderbot:task-sum]]'
export const SUM_FULL_MAX = 2000

/** 이 턴의 요청(마지막 사람/봇 말)과 답(그 뒤 봇 글 전부) */
export function turnReply(items: ChatItem[]): { request: string; answer: string } {
  let i = items.length - 1
  while (i >= 0 && items[i].kind !== 'user') i--
  const u = items[i] as Extract<ChatItem, { kind: 'user' }> | undefined
  const answer = items.slice(i + 1).flatMap((x) => (x.kind === 'assistant' && x.text?.trim() ? [x.text.trim()] : [])).join('\n\n')
  return { request: u?.text ?? '', answer }
}

const plain = (l: string) => l.replace(/^#{1,6}\s+/, '').replace(/^\s*(?:[-*•·]|\d+[.)])\s+/, '').replace(/\*\*|__|`/g, '').replace(/^>\s?/, '').trim()

/** 답 앞부분 — 코드 블록·표·빈 줄을 걷고 앞 세 줄(한 줄 120자) */
export function headSum(answer: string, n = 3): string[] {
  const t = (answer ?? '').replace(/```[\s\S]*?```/g, ' ')
  const out: string[] = []
  for (const raw of t.split('\n')) {
    if (/^\s*\|/.test(raw) || /^\s*[-=]{3,}\s*$/.test(raw)) continue
    const l = plain(raw); if (!l) continue
    out.push(l.length > 120 ? l.slice(0, 120).trim() + '…' : l)
    if (out.length >= n) break
  }
  return out
}

/** 짧은 답은 요약할 것 없이 그대로 — 세 줄 안이고 200자 안 */
export const shortAnswer = (answer: string): boolean => { const h = headSum(answer, 4); return h.length <= 3 && answer.replace(/\s+/g, ' ').trim().length <= 200 }

export function taskSumPrompt(request: string, answer: string): string {
  const cut = (t: string, n: number) => { const x = (t ?? '').replace(/```[\s\S]*?```/g, ' ').trim(); return x.length > n ? x.slice(0, n) + '…' : x }
  return [
    SUM_MARK,
    '폴더 봇이 맡은 일의 답을 두세 줄로 줄여 줘. 받는 사람은 일을 맡긴 사람이다.',
    '- 한 것 · 남은 것(사람이 할 일이 있으면 그것) · 날짜나 파일 이름 순서로.',
    '- 한 줄에 40자 안쪽, 한국어, 머리기호 «- » 로 시작. 줄은 셋까지.',
    '- 답에 없는 사실은 쓰지 않는다. 인사·머리말 없이 줄만.',
    '',
    `[맡긴 일] ${cut(request, 800)}`,
    `[답] ${cut(answer, 4000)}`,
  ].join('\n')
}

/** 모델 답 → 요약 줄(셋까지 · 한 줄 80자). 줄이 없거나 오류 글이면 [] */
export function cleanTaskSum(raw: string): string[] {
  const lines = (raw ?? '').split('\n').map(plain).filter((l) => l && !/^(요약|summary)\s*[:：]?$/i.test(l))
  if (!lines.length || /^(error|오류)/i.test(lines[0])) return []
  return lines.slice(0, 3).map((l) => (l.length > 80 ? l.slice(0, 80).trim() + '…' : l))
}
