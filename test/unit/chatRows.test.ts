import { describe, it, expect } from 'vitest'
import { answerAt, buildRows, cardable, docGist, gistLine, isReport, markAt, procHead, rowId, stepTools, type ProcRow } from '../../src/core/chatRows'
import type { ChatItem } from '../../src/core/types'
import { COMPACT_TEXT, isCompactLine } from '../../src/core/oneThread'

const u = (id: string, text = '해 줘'): ChatItem => ({ id, t: 1, kind: 'user', text })
const a = (id: string, text = '했어요', streaming?: boolean): ChatItem => ({ id, t: 2, kind: 'assistant', text, ...(streaming ? { streaming: true } : {}) } as ChatItem)
const tool = (id: string): ChatItem => ({ id, t: 2, kind: 'tool', name: 'Write', summary: 'x', input: {} } as ChatItem)
const f = (id: string, paths: string[]): ChatItem => ({ id, t: 2, kind: 'files', paths } as ChatItem)
const tools = (r: ProcRow) => r.steps.flatMap(stepTools).length
const kinds = (rows: ReturnType<typeof buildRows>) => rows.map((r) => (r.k === 'item' ? r.it.kind : r.k))

describe('buildRows — 손댄 파일 칩은 답 아래로', () => {
  it('답보다 먼저 온 칩 줄이 답 뒤로 내려간다', () => {
    const rows = buildRows([u('u1'), tool('t1'), f('f1', ['a.md']), a('a1')], null)
    expect(kinds(rows)).toEqual(['user', 'proc', 'assistant', 'files'])
  })
  it('같은 파일은 한 번만', () => {
    const rows = buildRows([u('u1'), f('f1', ['a.md', 'b.md']), f('f2', ['a.md']), a('a1')], null)
    const files = rows.find((r) => r.k === 'item' && r.it.kind === 'files')
    expect(files && files.k === 'item' && files.it.kind === 'files' && files.it.paths).toEqual(['a.md', 'b.md'])
  })
  it('답 없이 끝난 턴이면 맨 끝에 — 쓴 파일이 아예 안 보이면 안 된다', () => {
    expect(kinds(buildRows([u('u1'), tool('t1'), f('f1', ['a.md'])], null))).toEqual(['user', 'proc', 'files'])
  })
  it('아직 흐르는 답 뒤에는 안 붙인다 (다 온 뒤에)', () => {
    expect(kinds(buildRows([u('u1'), f('f1', ['a.md']), a('a1', '쓰는 중', true)], null))).toEqual(['user', 'assistant', 'files'])
  })
  it('턴이 둘이면 각 답 아래로 나뉜다', () => {
    expect(kinds(buildRows([u('u1'), f('f1', ['a.md']), a('a1'), u('u2'), f('f2', ['b.md']), a('a2')], null)))
      .toEqual(['user', 'assistant', 'files', 'user', 'assistant', 'files'])
  })
})

describe('CL-1 B · 되감기로 빠진 턴은 «이전 시도» 한 줄로 접힌다', () => {
  it('멈춘 사람 말부터 되감기 표시 줄 앞까지 · 고친 파일은 모아 둔다 · 새 말은 그 뒤에', () => {
    const rw: ChatItem = { id: 'rw', t: 3, kind: 'rewind', from: 'u2' }
    const rows = buildRows([u('u1'), a('a1'), u('u2', '멈춘 말'), tool('t1'), f('f1', ['/v/x.md']), a('a2', '반쯤'), rw, u('u3', '고친 말'), a('a3')], null)
    expect(kinds(rows)).toEqual(['user', 'assistant', 'prior', 'user', 'assistant'])
    const p = rows[2] as Extract<typeof rows[number], { k: 'prior' }>
    expect(p.items.map((x) => x.id)).toEqual(['u2', 't1', 'f1', 'a2'])
    expect(p.files).toEqual(['/v/x.md'])
  })
  it('표시 줄이 가리키는 말이 없으면 그냥 지나간다(표시 줄은 안 그린다)', () => {
    const rows = buildRows([u('u1'), a('a1'), { id: 'rw', t: 3, kind: 'rewind', from: 'zz' } as ChatItem, u('u3')], null)
    expect(kinds(rows)).toEqual(['user', 'assistant', 'user'])
  })
})


describe('답한 질문은 묶음 밖 제 줄로 (2026-11-12)', () => {
  const ask = (id: string, result?: string, isError?: boolean): ChatItem => ({ id, t: 5, kind: 'tool', name: 'AskUserQuestion', summary: '', input: { questions: [{ question: '무엇으로 할까요?', header: '하나', options: [{ label: '가 안' }, { label: '나 안' }] }] }, result, isError })
  const read = (id: string): ChatItem => ({ id, t: 4, kind: 'tool', name: 'Read', summary: 'a.md', result: 'ok' })
  it('답이 읽히면 도구 묶음을 끊고 제 줄이 된다 — 앞뒤 도구는 따로 묶인다', () => {
    const rows = buildRows([read('r1'), ask('q1', 'Your questions have been answered: "무엇으로 할까요?"="가 안". You can now continue with these answers in mind.'), read('r2')], null)
    expect(rows.map((r) => (r.k === 'proc' ? `g${tools(r)}` : r.k === 'item' ? r.it.id : r.k))).toEqual(['g1', 'q1', 'g1'])
  })
  it('아직 답 전 · 취소 · 못 읽는 답은 종전대로 묶음 안', () => {
    for (const q of [ask('q1'), ask('q1', '사용자가 질문을 취소했습니다.', true), ask('q1', '{"무엇":"가 안"}')]) {
      const rows = buildRows([read('r1'), q, read('r2')], null)
      expect(rows.map((r) => (r.k === 'proc' ? `g${tools(r)}` : r.k))).toEqual(['g3'])
    }
  })
  it('요약이 선 질문의 되읊는 사람 줄은 감춘다 — 다른 말 · 고친 글이 붙은 줄은 그대로', () => {
    const ans = 'Your questions have been answered: "무엇으로 할까요?"="가 안". You can now continue with these answers in mind.'
    const usr = (id: string, text: string): ChatItem => ({ id, t: 6, kind: 'user', text })
    const ids = (items: ChatItem[]) => buildRows(items, null).map((r) => (r.k === 'item' ? r.it.id : r.k))
    expect(ids([ask('q1', ans), usr('e1', '가 안'), usr('u2', '가 안')])).toEqual(['q1', 'u2'])   // 바로 뒤 한 줄만
    expect(ids([ask('q1', ans), usr('e1', '가 안\n\n고친 글:\n전문')])).toEqual(['q1', 'e1'])
    expect(ids([ask('q1', ans), usr('u1', '다른 말'), usr('u2', '가 안')])).toEqual(['q1', 'u1', 'u2'])
    expect(ids([usr('u0', '가 안')])).toEqual(['u0'])
  })
  it('읽는 순서 그대로 — 질문 앞의 답 글 · 내가 답한 것 · 그 뒤의 답 글', () => {
    // 실 CLI 는 글 블록을 닫고 질문을 내고, 답을 받은 뒤 새 글을 낸다. 요약이 제 자리(질문이 있던 곳)에 서야 «무엇을 답했고 그래서 어떻게 됐나» 가 위에서 아래로 읽힌다
    const ans = 'Your questions have been answered: "무엇으로 할까요?"="가 안". You can now continue with these answers in mind.'
    const rows = buildRows([u('u1'), a('a1', '먼저 여쭙겠습니다'), ask('q1', ans), { id: 'e1', t: 6, kind: 'user', text: '가 안' } as ChatItem, a('a2', '가 안으로 진행합니다')], null)
    expect(rows.map((r) => (r.k === 'item' ? r.it.id : r.k))).toEqual(['u1', 'a1', 'q1', 'a2'])
  })
})

/* DZ · 한 턴은 «질문 → 과정 → 답» (2026-12-21 Dave «어디서부터 진짜 답변이 시작되는지 알기 어려워») */
describe('DZ · 진행 글은 과정으로, 마지막 글은 답으로', () => {
  const T = (id: string, name: string, input: Record<string, unknown> = {}, more: Partial<Extract<ChatItem, { kind: 'tool' }>> = {}): ChatItem => ({ id, t: 5, kind: 'tool', name, summary: '', input, result: 'ok', ...more })
  const shape = (rows: ReturnType<typeof buildRows>) => rows.map((r) => (r.k === 'proc' ? `[${r.steps.map((s) => `${s.text || '·'}${stepTools(s).length}`).join('|')}]${r.live ? '…' : ''}` : r.k === 'item' ? r.it.id : r.k))
  const done: ChatItem = { id: 'r1', t: 90, kind: 'result', ok: true, durationMs: 1 }

  it('도구가 뒤따른 짧은 글은 단계가 되고, 마지막 글만 밝게 남는다', () => {
    const rows = buildRows([u('u1'), a('a1', '자료를 봅니다.'), tool('t1'), tool('t2'), a('a2', '원문을 확인합니다.'), tool('t3'), a('a3', '답입니다.'), done], null)
    expect(shape(rows)).toEqual(['u1', '[자료를 봅니다.2|원문을 확인합니다.1]', 'a3'])
    expect(rows[1]).toMatchObject({ id: 'p_a1', live: false })
  })
  it('도구부터 쓴 턴 — 글 없는 첫 단계는 줄이 되지 않고 도구 수에만 든다', () => {
    const rows = buildRows([u('u1'), tool('t1'), a('a1', '이어서 봅니다.'), tool('t2'), a('a2', '답')], null)
    expect(shape(rows)).toEqual(['u1', '[·1|이어서 봅니다.1]', 'a2'])
    expect(procHead(rows[1] as ProcRow)).toMatch(/^작업 1단계 · 도구 2회/)
  })
  it('문단 · 목록 · 표 · 코드가 있는 중간 글은 제자리에 남는다', () => {
    for (const t of ['첫 문단\n\n둘째 문단', '정리하면\n- 하나\n- 둘', '1. 하나\n2. 둘', '| 가 | 나 |\n|---|---|', '```\ncode\n```', '# 제목\n글']) {
      expect(isReport(t)).toBe(true)
      expect(shape(buildRows([u('u1'), a('a1', '봅니다.'), tool('t1'), a('a2', t), tool('t2'), a('a3', '끝')], null))).toEqual(['u1', '[봅니다.1]', 'a2', '[·1]', 'a3'])
    }
    for (const t of ['한 문장입니다.', '두 줄\n글입니다', '10/16 개찰로 확인됩니다. 3. 5% 입니다']) expect(isReport(t)).toBe(false)
  })
  it('도는 중 — 써지는 글은 답 자리에, 도구가 이어지면 단계로 올라간다', () => {
    const base = [u('u1'), a('a1', '봅니다.'), tool('t1')]
    expect(shape(buildRows([...base, a('a2', '이제 고칩', true)], null, true))).toEqual(['u1', '[봅니다.1]', 'a2'])
    expect(shape(buildRows([...base, a('a2', '이제 고칩니다.'), tool('t2')], null, true))).toEqual(['u1', '[봅니다.1|이제 고칩니다.1]…'])
  })
  it('마지막 글 뒤에 도구를 쓰고 끝나면 그 글이 답이다 — 뒤의 도구는 답 아래 한 줄', () => {
    const its = [u('u1'), a('a1', '봅니다.'), tool('t1'), a('a2', '다 고쳤습니다.'), tool('t2'), done]
    expect(shape(buildRows(its, null))).toEqual(['u1', '[봅니다.1]', 'a2', '[·1]'])
    // 읽을 글이 이미 나온 턴이면 뒤의 짧은 글은 그대로 단계다
    expect(shape(buildRows([u('u1'), tool('t1'), a('a1', '끝났습니다.\n\n- 하나'), a('a2', '기록을 남깁니다.'), tool('t2'), done], null))).toEqual(['u1', '[·1]', 'a1', '[기록을 남깁니다.1]'])
  })
  it('글은 하나도 사라지지 않는다 — 어떤 순서로 와도 모든 글이 단계이거나 줄이다', () => {
    const pool = (i: number, k: number): ChatItem => { const id = `x${i}`; switch (k) { case 0: return a(id, `글${i}`); case 1: return tool(id); case 2: return a(id, `글${i}\n\n- 목록`); case 3: return { id, t: 3, kind: 'thinking', text: '생각' }; case 4: return { id, t: 3, kind: 'system', text: '거부' }; case 5: return u(id, `말${i}`); case 6: return { ...(u(id, `끼움${i}`) as Extract<ChatItem, { kind: 'user' }>), steer: true }; case 7: return { id, t: 3, kind: 'subagent', name: 's', prompt: '', tools: 0, last: '', status: 'done' }; default: return { ...(done as object), id } as ChatItem } }
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    for (let round = 0; round < 600; round++) {
      const its = Array.from({ length: 1 + Math.floor(rnd() * 12) }, (_, i) => pool(i, Math.floor(rnd() * 9)))
      for (const live of [false, true]) {
        const rows = buildRows(its, null, live)
        const got = rows.flatMap((r) => (r.k === 'proc' ? r.steps.flatMap((s) => [s.id.replace(/_t$/, ''), ...s.items.map((x) => x.id)]) : [rowId(r)]))
        for (const it of its) if (it.kind !== 'result') expect(got, JSON.stringify(its.map((x) => x.id + x.kind))).toContain(it.id)
        const ids = rows.map(rowId); expect(new Set(ids).size).toBe(ids.length)   // 줄 이름표가 겹치면 화면이 줄을 섞는다
      }
    }
  })
  it('질문 바로 앞의 글은 답을 기다리는 동안에도 밝다 · 손댄 파일은 질문 앞에', () => {
    const q = T('q1', 'AskUserQuestion', { questions: [] }, { result: undefined })
    expect(shape(buildRows([u('u1'), tool('t1'), a('a1', '다 됐습니다. 배포할까요?'), q], null, true))).toEqual(['u1', '[·1]', 'a1', '[·1]…'])
  })
  it('서브에이전트 · 할 일 · 안내 줄은 과정 아래에 그대로 선다', () => {
    const sub: ChatItem = { id: 's1', t: 3, kind: 'subagent', name: '찾기', prompt: '', tools: 2, last: '', status: 'run' }
    expect(shape(buildRows([u('u1'), a('a1', '맡깁니다.'), sub, tool('t1'), { id: 'y1', t: 4, kind: 'system', text: '거부' }, a('a2', '답')], null))).toEqual(['u1', '[맡깁니다.1]', 's1', 'y1', 'a2'])
    expect(shape(buildRows([u('u1'), { id: 'h1', t: 2, kind: 'thinking', text: '음' }, a('a1', '답')], null))).toEqual(['u1', 'h1', 'a1'])   // 생각뿐이면 접을 과정이 없다
  })
  it('봇이 읽은 그림 · PDF · html — 붙인 것 · 새로 쓴 것 · 답이 이미 보여 주는 것은 뺀다', () => {
    const q = u('u1', '봐 줘 @a.png\n\n첨부 파일 (읽어서 참고해):\n- /v/첨부/a.png')
    const rows = buildRows([q, T('t1', 'Read', { file_path: '/v/첨부/a.png' }), T('t2', 'Read', { file_path: '/v/b.pdf' }), T('t3', 'Read', { file_path: '/v/b.pdf' }), T('t4', 'Read', { file_path: '/v/c.md' }), T('t5', 'Read', { file_path: '/v/d.png' }), T('t6', 'Read', { file_path: '/v/e.png' }, { isError: true }), T('t7', 'Write', { file_path: '/v/f.html' }), T('t8', 'Read', { file_path: '/v/f.html' }), a('a1', '`d.png` 를 고쳤습니다')], null)
    expect((rows[1] as ProcRow).seen).toEqual(['/v/b.pdf'])
  })
  it('새로 쓴 파일만 카드 — 지침 · 상태 파일과 코드는 칩 · 도는 중에는 칩', () => {
    const its = [u('u1'), T('t1', 'Write', { file_path: '/v/보고.md' }), T('t2', 'Write', { file_path: '/v/state.md' }), T('t3', 'Edit', { file_path: '/v/옛글.md' }), T('t4', 'Write', { file_path: '/v/x.ts' }), f('f1', ['/v/보고.md', '/v/state.md', '/v/옛글.md', '/v/x.ts']), a('a1', '됐어요')]
    const files = (live: boolean) => { const r = buildRows(its, null, live).at(-1)!; return r.k === 'item' && r.it.kind === 'files' ? r.it : null }
    expect(files(false)).toMatchObject({ cards: ['/v/보고.md'] }); expect(files(false)!.paths.length).toBe(4)
    expect(files(true)!.cards).toBeUndefined()
    expect(['/v/CLAUDE.md', '/v/README.md', '/v/a.json'].map(cardable)).toEqual([false, false, false])
  })
  it('«여기부터 새 답» 은 과정이 아니라 답 위 — 정한 줄이 그새 접혔으면 그 뒤의 답으로', () => {
    const rows = buildRows([u('u1'), a('a1', '봅니다.'), tool('t1'), a('a2', '답')], null)
    expect(answerAt(rows, 1)).toBe(2); expect(markAt(rows, 'a1')).toBe(2); expect(markAt(rows, 'a2')).toBe(2); expect(markAt(rows, 'zz')).toBe(-1)
    const live = buildRows([u('u1'), a('a1', '봅니다.'), tool('t1')], null, true)
    expect(answerAt(live, 1)).toBe(1)   // 답이 아직 없으면 과정 위
  })
  it('글귀 — 머리 줄 · 진행 글 · 파일 앞머리', () => {
    const p = (steps: ProcRow['steps'], more: Partial<ProcRow> = {}): ProcRow => ({ k: 'proc', id: 'p', steps, live: false, seen: [], ...more })
    const s = (text: string, k: number, at = 0) => ({ id: `s${text}`, t: at, text, items: Array.from({ length: k }, (_, i) => T(`t${text}${i}`, 'Read', { file_path: `/v/${i}` })) })
    expect(procHead(p([s('가', 5), s('나', 20)], { endT: 85_000 }))).toBe('작업 2단계 · 도구 25회 · 1분 25초')
    expect(procHead(p([s('가', 5), s('나', 1)], { live: true, endT: 85_000 }))).toBe('작업 2단계째 · 도구 6회')
    expect(procHead(p([s('', 7)], { endT: 12_400 }))).toBe('도구 7회 · 파일 7개 · 12초')
    expect(procHead(p([s('', 1)], { endT: 90 }))).toBe('도구 1회 · 파일 1개')   // «0초» 는 잡음이다
    expect(gistLine('**핵심** 은 `a.md` 와 [문서](x.md)\n입니다')).toBe('핵심 은 a.md 와 문서 입니다')
    expect(docGist('---\nt: 1\n---\n<!-- x -->\n# 제목 **굵게**\n\n> 요지 한 줄\n\n---\n## 절\n- [ ] 할 일\n| 가 | 나 |\n|---|---|')).toEqual({ title: '제목 굵게', body: '요지 한 줄 할 일 가 · 나' })
    expect(docGist('제목 없는 글')).toEqual({ title: '', body: '제목 없는 글' })
  })
})

/* RC · 2026-12-26 Dave «여기까지 요약했어요 줄이 답 앞에 몰리는 원인까지 고치고» — 87분짜리 턴에서 다섯 번 요약했는데 다섯 줄이 모두 답 바로 앞에 섰다 */
describe('요약 줄은 요약이 일어난 자리에 선다', () => {
  const c = (id: string, t = 2): ChatItem => ({ id, t, kind: 'system', text: COMPACT_TEXT })
  const ids = (rows: ReturnType<typeof buildRows>) => rows.map((r) => (r.k === 'proc' ? `과정(${r.steps.map((s) => [s.text && '글', ...s.items.map((x) => x.id)].filter(Boolean).join(' ')).join(' | ')})` : r.k === 'item' ? r.it.id : r.k))
  it('도구 사이의 요약 줄은 과정 안 제자리에 — 답 앞에 쌓이지 않는다', () => {
    const rows = buildRows([u('u1'), a('m1', '먼저 볼게요'), tool('t1'), c('c1'), tool('t2'), c('c2'), a('m2', '이제 고칩니다'), tool('t3'), c('c3'), tool('t4'), a('a1')], null)
    expect(ids(rows)).toEqual(['u1', '과정(글 t1 c1 t2 c2 | 글 t3 c3 t4)', 'a1'])
  })
  it('도는 중에도 과정 아래로 밀리지 않는다', () => {
    expect(ids(buildRows([u('u1'), tool('t1'), c('c1'), tool('t2'), c('c2'), tool('t3')], null, true))).toEqual(['u1', '과정(t1 c1 t2 c2 t3)'])
  })
  it('진행 글 바로 뒤의 요약도 그 단계 안에 남는다', () => {
    expect(ids(buildRows([u('u1'), a('m1', '볼게요'), c('c1'), tool('t1'), a('a1')], null))).toEqual(['u1', '과정(글 c1 t1)', 'a1'])
  })
  it('턴이 끝난 뒤의 요약 줄은 두 턴 사이에 그대로 보인다', () => {
    const done = (id: string): ChatItem => ({ id, t: 3, kind: 'result', ok: true } as ChatItem)
    expect(ids(buildRows([u('u1'), tool('t1'), a('a1'), done('r1'), c('c1'), u('u2'), a('a2')], null))).toEqual(['u1', '과정(t1)', 'a1', 'c1', 'u2', 'a2'])
  })
  it('사람 말 없이 이어진 턴도 — 앞 턴 뒤의 요약이 다음 과정에 숨거나 걸린 시간을 늘리지 않는다', () => {
    const done = (id: string, t: number): ChatItem => ({ id, t, kind: 'result', ok: true } as ChatItem)
    const at = (it: ChatItem, t: number): ChatItem => ({ ...it, t })
    const rows = buildRows([u('u1'), a('a1'), done('r1', 1000), c('c1', 2000), at(tool('t1'), 7_202_000), at(a('a2'), 7_207_000)], null)
    expect(ids(rows)).toEqual(['u1', 'a1', 'c1', '과정(t1)', 'a2'])
    expect(procHead(rows.find((r) => r.k === 'proc') as ProcRow)).toBe('도구 1회 · 5초')
  })
  it('손으로 요약한 턴(도구 없음)은 줄이 그대로 보인다', () => {
    const rows = buildRows([u('u1', '/compact'), c('c1')], null)
    expect(ids(rows)).toEqual(['u1', 'c1']); expect(rows.some((r) => r.k === 'item' && isCompactLine(r.it))).toBe(true)
  })
})
