import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { delegMark, delegNeedle, pickRe, resultBatch, resultNeedle, turnAnswer, turnLetters } from '../../src/core/delegate'
import { DelegationDesk, KEEP_MS } from '../../src/host/delegate'
import { answerAfter } from '../../src/host/ask'

/**
 * 🔴 EC · 위임 결과 자동 회수 (2026-12-04 Dave 승인 · 할일이 편지 20261204-090111-halili-a521).
 * 채널이 bot_send 로 넘긴 일의 최종 결과가 원 편지 id 와 함께 채널로 돌아오고, 채널이 답을 안 쓰면 호스트가 done 편지를 쓴다.
 */
const L1 = '20261204-090111-halili-a521', L2 = '20261204-091028-halili-3954'
const batch = (...ids: string[]) => ({ kind: 'user', text: `[편지 ← 할일이 · ${ids.length}통]\n\n${ids.map((id) => `<letter id="${id}" from="halili" kind="report" path="p">\n본문\n</letter>`).join('\n\n')}` })

describe('이 턴의 편지 — turnLetters · pickRe', () => {
  it('마지막 사람 줄의 그 상대 편지만 · 다른 상대·앞 턴은 안 센다', () => {
    const items = [batch(L2), { kind: 'assistant', text: '답' }, { kind: 'user', text: `${batch(L1).text}\n<letter id="20261204-000000-grok2-0000" from="grok2" kind="report">` }]
    expect(turnLetters(items, 'halili')).toEqual([L1])
  })
  it('하나면 그것 · 여럿이면 re 없이는 안 건다 · re 를 주면 그것 · 편지 id 꼴이 아니면 거절 · 편지 없는 턴은 none', () => {
    expect(pickRe([batch(L1)], 'halili')).toEqual({ re: L1 })
    expect(pickRe([batch(L1, L2)], 'halili')).toEqual({ many: [L1, L2] })
    expect(pickRe([batch(L1, L2)], 'halili', L2)).toEqual({ re: L2 })
    expect(pickRe([batch(L1)], 'halili', '아무거나')).toEqual({ bad: '아무거나' })
    expect(pickRe([{ kind: 'user', text: '사람 말' }], 'halili')).toEqual({ none: true })
  })
  it('위임 결과가 든 턴에서 다시 넘기면 같은 원 편지로 건다', () => {
    const r = resultBatch('dg-aaaaaa', { id: 'halili', name: '할일이' }, L1, [{ bot: 'b', botName: '제품', sid: 's1', ok: true, text: '했어요' }])
    expect(pickRe([batch(L2), { kind: 'user', text: r }], 'halili')).toEqual({ re: L1 })
  })
})

describe('turnAnswer — 표지가 든 턴의 마지막 봇 말', () => {
  it('큐에 있으면 null · 다음 사람 줄의 말은 안 집는다 · 봇 말이 없으면 빈 글 · ask 의 answerAfter 와 같은 판정', () => {
    const needle = delegNeedle('dg-111111')
    expect(turnAnswer([{ kind: 'user', text: 'x' }], needle)).toBeNull()
    const items = [{ kind: 'user', text: `일 ${delegMark('dg-111111', '할일이', L1)}` }, { kind: 'assistant', text: '중간' }, { kind: 'assistant', text: '끝 보고' }, { kind: 'user', text: '다음 일' }, { kind: 'assistant', text: '다음 답' }]
    expect(turnAnswer(items, needle)).toBe('끝 보고')
    expect(turnAnswer([{ kind: 'user', text: needle }], needle)).toBe('')
    expect(answerAfter([batch(L1), { kind: 'assistant', text: '답' }], L1)).toBe('답')
  })
})

describe('🔴 DelegationDesk — 위임 표', () => {
  const dirs: string[] = []
  afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })
  const base = { peerId: 'halili', re: L1, fromBot: 'orch', fromSid: 's_chan' }
  const doneItems = (did: string, ans: string) => [{ kind: 'user', text: `일\n\n${delegMark(did, '할일이', L1)}` }, { kind: 'assistant', text: ans }]

  it('한 편지에 둘을 넘기면 둘 다 끝나야 한 묶음 · 표에서 빠진다 · 오류는 ok false', () => {
    const d = new DelegationDesk()
    d.add({ ...base, id: 'dg-a', toBot: 'b1', toBotName: '제품', toSid: 's1' })
    d.add({ ...base, id: 'dg-b', toBot: 'b2', toBotName: 'CFO', toSid: 's2' })
    expect(d.ended('s1', [{ kind: 'user', text: '다른 일' }])).toEqual([])          // 표지가 아직 안 들어갔다(큐)
    expect(d.ended('s1', doneItems('dg-a', '제품 끝'))).toEqual([])                  // 하나 남았다
    const g = d.ended('s2', doneItems('dg-b', ''), 'boom\n마지막 줄')
    expect(g).toHaveLength(1)
    expect(g[0]).toMatchObject({ peerId: 'halili', re: L1, fromBot: 'orch', fromSid: 's_chan' })
    expect(g[0].results).toEqual([{ bot: 'b1', botName: '제품', sid: 's1', ok: true, text: '제품 끝' }, { bot: 'b2', botName: 'CFO', sid: 's2', ok: false, text: '(턴이 오류로 끝났다 — 마지막 줄)' }])
    expect(d.open()).toEqual([])
  })
  it('🔴 호스트가 다시 떠도 표가 남는다(파일)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fb-dg-')); dirs.push(dir); const f = join(dir, 'delegations.json')
    new DelegationDesk(f).add({ ...base, id: 'dg-a', toBot: 'b1', toBotName: '제품', toSid: 's1' })
    expect(existsSync(f)).toBe(true)
    const again = new DelegationDesk(f)
    expect(again.open().map((x) => x.id)).toEqual(['dg-a'])
    expect(again.ended('s1', doneItems('dg-a', '끝'))[0].results[0].text).toBe('끝')
    expect(new DelegationDesk(f).open()).toEqual([])
  })
  it('결과를 넣은 뒤 원 편지에 답을 썼으면 대신 안 쓴다 · 안 썼으면 그 턴의 답(없으면 넘긴 봇 결과)을 돌려준다 · 채널이 갈아탔어도 찾는다', () => {
    const d = new DelegationDesk()
    d.add({ ...base, id: 'dg-a', toBot: 'b1', toBotName: '제품', toSid: 's1' })
    const [g] = d.ended('s1', doneItems('dg-a', '제품 끝'))
    d.returned(g, 's_chan')
    const chan = [{ kind: 'user', text: resultBatch(g.gid, { id: 'halili', name: '할일이' }, L1, g.results) }, { kind: 'assistant', text: '할일이에게 정리' }]
    expect(d.retEnded('halili', [{ kind: 'user', text: '다른 편지' }])).toEqual([])   // 결과 턴이 아직 아니다
    d.sent('halili', L2, 'x')                                                       // 다른 편지의 답은 안 센다
    const out = d.retEnded('halili', chan)                                          // 세션 id 가 아니라 대화로 찾는다(갈아탄 새 채널)
    expect(out.map((x) => [x.ret.re, x.answer, x.ret.fallback])).toEqual([[L1, '할일이에게 정리', '제품: 제품 끝']])
    expect(d.waiting()).toEqual([])
    // 답을 쓴 경우
    d.add({ ...base, id: 'dg-b', toBot: 'b1', toBotName: '제품', toSid: 's1' })
    const [g2] = d.ended('s1', doneItems('dg-b', '둘째'))
    d.returned(g2, 's_chan'); d.sent('halili', L1, 'reply-id')
    expect(d.retEnded('halili', [{ kind: 'user', text: `x ${resultNeedle(g2.gid)}` }, { kind: 'assistant', text: 'y' }])).toEqual([])
    expect(d.waiting()).toEqual([])
  })
  it(`${KEEP_MS / 3600_000}시간 넘은 것은 버린다`, () => {
    let t = 0
    const d = new DelegationDesk(undefined, () => t)
    d.add({ ...base, id: 'dg-old', toBot: 'b1', toBotName: '제품', toSid: 's1' })
    t = KEEP_MS + 1
    d.add({ ...base, id: 'dg-new', toBot: 'b1', toBotName: '제품', toSid: 's1' })
    expect(d.open().map((x) => x.id)).toEqual(['dg-new'])
  })
})

describe('resultBatch — 채널에 넣는 결과 묶음', () => {
  it('원 편지 · 상대 · done 으로 돌려주라는 규칙 · 긴 결과는 앞만', () => {
    const t = resultBatch('dg-x', { id: 'halili', name: '할일이' }, L1, [{ bot: 'b', botName: '제품', sid: 's1', ok: true, text: 'a'.repeat(5000) }])
    expect(t.startsWith(`<delegation-result re="${L1}" peer="halili" key="dg-x">`)).toBe(true)
    expect(t).toContain(`bridge_send(peer: halili, kind: done, re: ${L1})`)
    expect(t).toContain('뒤는 세션 s1 에 있다')
    expect(t).not.toMatch(/승인|질문/)   // 스텁 CLI 의 반응 낱말 — 스모크가 엉뚱한 길로 가지 않게
  })
})
