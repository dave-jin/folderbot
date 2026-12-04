import { describe, it, expect, vi, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseBridges, shouldWake, wakeMail, WAKE_ON_DEFAULT, type WakePayload } from '../../src/core/bridges'
import { BridgeHub } from '../../src/host/bridge'
import { AskDesk } from '../../src/host/ask'
import { mergeWakes, WakeBatcher, type HeldWake } from '../../src/host/wake'

/**
 * 🔴 EB · 깨우기 조건·경로 넓히기 (2026-12-04 Dave 승인 · 할일이 편지 20261204-090111-halili-a521).
 * 12월 편지 93통 중 급함 0 · 사람 결정 30 이라 «급함일 때만» 깨우기가 한 번도 안 울렸다.
 * 급함은 늘 · `wake_on`(기본 needs_human · 종류) · 그 자리에서 받은 답(live)은 안 깨움 · 메일과 웹훅을 함께 · 버리지 않고 묶는다.
 */

describe('연결 설정 — wake 둘 다 · wake_on', () => {
  it('메일과 웹훅을 함께 적으면 둘 다 남는다(종전에는 env 가 있으면 메일을 버렸다)', () => {
    const c = parseBridges('bridges:\n  - id: halili\n    mailbox: m\n    wake: { env: /x/h.env, mail: a@b.co, from: c@d.co }\n')
    expect(c.errors).toEqual([])
    expect(c.peers[0].wake).toEqual({ env: '/x/h.env', mail: 'a@b.co', from: 'c@d.co' })
  })
  it('wake_on 이 없으면 [needs_human] · 있으면 그 목록(urgent 는 빼도 늘 깨운다) · 모르는 값은 오류', () => {
    const c = parseBridges('bridges:\n  - id: a\n    mailbox: m\n  - id: b\n    mailbox: m\n    wake_on: [urgent, needs_human, done, reply, done]\n  - id: c\n    mailbox: m\n    wake_on: [done, 아무거나]\n  - id: d\n    mailbox: m\n    wake_on: []\n')
    expect(c.peers[0].wakeOn).toEqual([...WAKE_ON_DEFAULT])
    expect(c.peers[1].wakeOn).toEqual(['needs_human', 'done', 'reply'])
    expect(c.peers[2].wakeOn).toEqual(['done'])
    expect(c.errors.join('\n')).toMatch(/wake_on 에 «아무거나»/)
    expect(c.peers[3].wakeOn).toEqual([])   // 빈 목록 = 급함만
  })
})

describe('shouldWake — 무엇에 깨우나', () => {
  const p = (wakeOn: string[]) => ({ wake: { mail: 'a@b.co', from: 'c@d.co' }, wakeOn })
  it('급함은 늘 · 깨우기 설정이 없으면 아무것도', () => {
    expect(shouldWake(p([]), 'report', { urgent: true })).toBe(true)
    expect(shouldWake({ wakeOn: ['needs_human'] }, 'report', { urgent: true, needsHuman: true })).toBe(false)
  })
  it('기본(needs_human) — 사람 결정 필요는 깨우고 보통 보고·완료·답은 안 깨운다', () => {
    const d = p([...WAKE_ON_DEFAULT])
    expect(shouldWake(d, 'report', { needsHuman: true })).toBe(true)
    expect(shouldWake(d, 'report', {})).toBe(false)
    expect(shouldWake(d, 'done', {})).toBe(false)
    expect(shouldWake(d, 'reply', {})).toBe(false)
  })
  it('wake_on 의 종류(done · reply)에 깨운다', () => {
    const d = p(['needs_human', 'done', 'reply'])
    expect(shouldWake(d, 'done', {})).toBe(true)
    expect(shouldWake(d, 'reply', {})).toBe(true)
    expect(shouldWake(d, 'report', {})).toBe(false)
  })
  it('🔴 그 자리에서 받은 ask 답(live)은 급해도 안 깨운다 — 이미 받았다', () => {
    expect(shouldWake(p(['reply']), 'reply', { live: true, urgent: true, needsHuman: true })).toBe(false)
  })
})

describe('BridgeHub — 보낼 때 깨우기 판정과 re', () => {
  const made: string[] = []
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }) })
  function fx(extra = '') {
    const root = mkdtempSync(join(tmpdir(), 'fb-wk-')), data = mkdtempSync(join(tmpdir(), 'fb-wkd-')); made.push(root, data)
    mkdirSync(join(root, '.claude'), { recursive: true })
    writeFileSync(join(root, '.claude/bridges.yml'), `bridges:\n  - id: halili\n    name: 할일이\n    mailbox: 싱크\n    wake: { mail: a@b.co, from: c@d.co }\n${extra}`)
    const wakes: WakePayload[] = [], sent: { id: string; kind: string; re?: string }[] = []
    const desk = new AskDesk()
    const hub = new BridgeHub({ root, dataDir: data, hostNames: () => ['h'], log: () => {}, deliver: () => 's_chan', askState: (pp, re) => desk.state(pp, re), askAnswered: (pp, re, a) => desk.answered(pp, re, a), wake: (_p, w) => wakes.push(w), sent: (_p, l) => sent.push(l) })
    hub.reload()
    return { hub, wakes, sent, desk, close: () => hub.closeAll() }
  }
  it('🔴 기본 설정에서 사람 결정 필요 편지는 급하지 않아도 깨운다 — 옛 코드는 안 깨웠다', () => {
    const f = fx()
    try {
      const s = f.hub.send('halili', 'orch', { kind: 'report', text: '정해 주세요', needsHuman: true, title: '결정' })
      expect(f.wakes).toEqual([{ id: s.id, kind: 'report', path: s.rel, urgent: false, needs_human: true, title: '결정' }])
      f.hub.send('halili', 'orch', { kind: 'report', text: '보통' })
      expect(f.wakes).toHaveLength(1)
    } finally { f.close() }
  })
  it('wake_on: [done] 이면 done 편지에 깨우고, 원 편지(re)를 싣는다 · 본문은 안 싣는다', () => {
    const f = fx('    wake_on: [needs_human, done]\n')
    try {
      const s = f.hub.send('halili', 'orch', { kind: 'done', re: '20261204-090111-halili-a521', text: '끝났어요 — 비밀 본문', title: '위임 결과' })
      expect(f.wakes).toEqual([{ id: s.id, kind: 'done', path: s.rel, urgent: false, needs_human: false, title: '위임 결과', re: '20261204-090111-halili-a521' }])
      expect(JSON.stringify(f.wakes)).not.toContain('비밀 본문')
      expect(f.sent).toEqual([{ id: s.id, kind: 'done', re: '20261204-090111-halili-a521', fromBot: 'orch' }])
    } finally { f.close() }
  })
  it('🔴 기다리던 쪽이 그 자리에서 받은 ask 답(delivered: live)은 사람 결정이 붙어도 안 깨운다', async () => {
    const f = fx('    wake_on: [needs_human, reply]\n')
    try {
      const q = f.hub.askNow('halili', { text: '물어요', to: 'orch' })
      f.desk.track(q.id, { peerId: 'halili', botId: 'orch', sid: 's_chan' })
      const w = f.desk.wait(q.id, 5000)
      f.hub.send('halili', 'orch', { kind: 'reply', re: q.id, text: '바로 답', needsHuman: true }); await w
      expect(f.wakes).toHaveLength(0)
      // 아무도 안 기다리면 같은 답이 깨운다
      const q2 = f.hub.askNow('halili', { text: '물어요 2', to: 'orch' })
      f.desk.track(q2.id, { peerId: 'halili', botId: 'orch', sid: 's_chan' })
      const r2 = f.hub.send('halili', 'orch', { kind: 'reply', re: q2.id, text: '늦은 답' })
      expect(f.wakes).toEqual([expect.objectContaining({ id: r2.id, kind: 'reply', re: q2.id })])
    } finally { f.close() }
  })
})

describe('wakeMail — 까닭이 제목 머리 · re · 묶인 편지', () => {
  const peer = { id: 'halili', name: '할일이' }
  it('급함 > 결정 필요 > 완료 > 답 > 편지 · 옛 부르는 쪽(urgent 없음)은 [긴급]', () => {
    const b = { id: 'L', kind: 'report', path: 'p', title: 't' }
    expect(wakeMail(peer, b).subject).toBe('[긴급] t')
    expect(wakeMail(peer, { ...b, urgent: true, needs_human: true }).subject).toBe('[긴급] t')
    expect(wakeMail(peer, { ...b, urgent: false, needs_human: true }).subject).toBe('[결정 필요] t')
    expect(wakeMail(peer, { ...b, urgent: false, kind: 'done' }).subject).toBe('[완료] t')
    expect(wakeMail(peer, { ...b, urgent: false, kind: 'reply' }).subject).toBe('[답] t')
    expect(wakeMail(peer, { ...b, urgent: false }).subject).toBe('[편지] t')
  })
  it('본문에 원 편지 · 함께 온 편지 id 만 — 편지 내용은 없다', () => {
    const m = wakeMail(peer, { id: 'L3', kind: 'done', path: 'x/L3.md', title: '위임 결과', urgent: false, re: 'R0', more: [{ id: 'L1', kind: 'report' }, { id: 'L2', kind: 'reply', re: 'R9' }] })
    expect(m.subject).toBe('[완료] 편지 3통 · 위임 결과')
    expect(m.body).toContain('원 편지: R0')
    expect(m.body).toContain('함께 온 편지: L1(report), L2(reply · re R9)')
  })
})

describe('🔴 WakeBatcher — 창 안의 깨우기는 버리지 않고 창 끝에 한 번', () => {
  afterEach(() => { vi.useRealTimers() })
  const w = (id: string, o: Partial<HeldWake> = {}): HeldWake => ({ id, kind: 'report', path: `${id}.md`, urgent: false, needs_human: false, ...o })
  it('첫 것은 바로 · 창 안의 둘은 모았다가 창 끝에 마지막을 머리로 · 급함·결정은 하나라도 있으면', () => {
    vi.useFakeTimers(); vi.setSystemTime(0)
    const fired: { key: string; p: HeldWake }[] = []
    const b = new WakeBatcher((key, p) => fired.push({ key, p }))
    expect(b.push('halili:mail', 600_000, w('A'))).toBe('sent')
    expect(b.push('halili:mail', 600_000, w('B', { needs_human: true }))).toBe('held')
    vi.advanceTimersByTime(100_000)
    expect(b.push('halili:mail', 600_000, w('C', { re: 'R' }))).toBe('held')
    expect(b.push('halili:hook', 30_000, w('C'))).toBe('sent')   // 길이 다르면 창도 따로
    expect(fired.map((f) => f.p.id)).toEqual(['A', 'C'])
    vi.advanceTimersByTime(499_999); expect(fired).toHaveLength(2)   // 첫 깨움(0) + 10분 창 = 600_000 에
    vi.advanceTimersByTime(1)
    expect(fired).toHaveLength(3)
    expect(fired[2]).toEqual({ key: 'halili:mail', p: { id: 'C', kind: 'report', path: 'C.md', urgent: false, needs_human: true, re: 'R', more: [{ id: 'B', kind: 'report' }] } })
    // 창 끝에 보냈으니 새 창 — 바로 뒤 것은 다시 모은다
    expect(b.push('halili:mail', 600_000, w('D'))).toBe('held')
    expect(b.heldOf('halili:mail')).toBe(1)
    b.close()
  })
  it('mergeWakes — 앞서 묶였던 것(more)도 잃지 않는다', () => {
    expect(mergeWakes([w('A', { more: [{ id: 'Z', kind: 'done' }] }), w('B', { urgent: true })])).toEqual({ id: 'B', kind: 'report', path: 'B.md', urgent: true, needs_human: false, more: [{ id: 'Z', kind: 'done' }, { id: 'A', kind: 'report' }] })
  })
})
