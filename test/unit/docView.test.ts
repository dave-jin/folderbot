import { beforeEach, describe, expect, it, vi } from 'vitest'

const mem = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) })
type M = typeof import('../../src/client/docView')
let m: M
const doc = (rel: string) => ({ key: m.viewKey('b', rel), botId: 'b', rel, abs: `/v/b/${rel}`, name: rel })
const at = (o: Partial<import('../../src/client/docView').CiteAt> = {}) => ({ botId: 'b', sid: 's1', near: false, attached: [], ...o })
const K = () => m.viewKey('b', 'a.md')
beforeEach(async () => { mem.clear(); vi.resetModules(); m = await import('../../src/client/docView') })

describe('보고 있는 문서 (VD)', () => {
  it('연 문서가 자리와 함께 선다 · 다른 봇의 채팅에는 안 선다', () => {
    m.showView(doc('a.md')); m.seeLines(K(), { sec: '가', from: 1, to: 9 })
    expect(m.citeOf(at())).toEqual({ kind: 'doc', abs: '/v/b/a.md', name: 'a.md', sec: '가', from: 1, to: 9 })
    expect(m.citeOf(at({ botId: 'c' }))).toBeNull()
  })
  it('저절로 선 안내문은 만지기 전까지 안 붙는다 — 새로 고침 뒤에도', async () => {
    m.markAuto(K()); m.showView(doc('a.md')); expect(m.citeOf(at())).toBeNull()
    vi.resetModules(); m = await import('../../src/client/docView'); m.showView(doc('a.md')); expect(m.citeOf(at())).toBeNull()
    m.touchDoc(K()); expect(m.citeOf(at())?.name).toBe('a.md')
  })
  it('문서 칸을 닫으면 사라진다 · 폰은 10분 안에 본 것만 · 탭을 닫으면 폰에서도', () => {
    m.showView(doc('a.md')); m.leaveView(K())
    expect(m.citeOf(at())).toBeNull(); expect(m.citeOf(at({ near: true }))?.name).toBe('a.md')
    expect(m.citeOf(at({ near: true }), Date.now() + m.NEAR_MS + 1)).toBeNull()
    m.keepViews('b', ['z.md']); expect(m.citeOf(at({ near: true }))).toBeNull()
  })
  it('고른 글이 문서를 대신하고, 보내면 풀린다 · 같은 글을 다시 고르면 다시 선다', () => {
    m.showView(doc('a.md')); m.pickText(K(), { text: '이 줄', from: 3, to: 3 }); expect(m.citeOf(at())).toMatchObject({ kind: 'sel', text: '이 줄', from: 3 })
    m.sentCite(); expect(m.citeOf(at())?.kind).toBe('doc')
    m.pickText(K(), { text: '이 줄', from: 3, to: 3 }); expect(m.citeOf(at())?.kind).toBe('doc')   // 선택이 그대로다 — 스스로 되살아나지 않는다
    m.pickText(K(), null); m.pickText(K(), { text: '이 줄', from: 3, to: 3 }); expect(m.citeOf(at())?.kind).toBe('sel')
  })
  it('빈칸만 고른 것은 고른 글이 아니다', () => { m.showView(doc('a.md')); m.pickText(K(), { text: ' \n ' }); expect(m.citeOf(at())?.kind).toBe('doc') })
  it('✕ 는 그 대화에서만 뗀다 · 글을 고르면 다시 선다 · 첫 말이 세션을 만들어도 떼어진 채다', () => {
    m.showView(doc('a.md')); m.dropCite(at({ sid: m.newSid('b') })); expect(m.citeOf(at({ sid: m.newSid('b') }))).toBeNull()
    m.moveOff(m.newSid('b'), 's9'); expect(m.citeOf(at({ sid: 's9' }))).toBeNull(); expect(m.citeOf(at({ sid: m.newSid('b') }))?.name).toBe('a.md'); expect(m.citeOf(at())?.name).toBe('a.md')
    m.pickText(K(), { text: '글' }); expect(m.citeOf(at({ sid: 's9' }))?.kind).toBe('sel')
    m.dropCite(at({ sid: 's9' })); expect(m.citeOf(at({ sid: 's9' }))).toBeNull()   // 고른 글을 떼면 떼어 둔 문서도 안 선다
  })
  it('이미 첨부한 파일이면 이름은 빼고, 고른 글은 붙는다', () => {
    m.showView(doc('a.md')); const a = at({ attached: ['/v/b/a.md'] }); expect(m.citeOf(a)).toBeNull()
    m.pickText(K(), { text: '글' }); expect(m.citeOf(a)?.kind).toBe('sel')
  })
  it('«이 문서로 말하기» — 떼어 둔 문서도 다시 서고, 한 번만 «이 문서 이야기» 다', () => {
    m.showView(doc('a.md')); m.dropCite(at()); m.talkAbout(K()); expect(m.citeOf(at())?.about).toBe(true)
    m.sentCite(); expect(m.citeOf(at())).not.toBeNull(); expect(m.citeOf(at())?.about).toBeUndefined()
  })
  it('다른 문서로 가면 고른 글은 따라가지 않는다', () => { m.showView(doc('a.md')); m.pickText(K(), { text: '글' }); m.leaveView(K()); m.showView(doc('z.md')); expect(m.citeOf(at())).toEqual({ kind: 'doc', abs: '/v/b/z.md', name: 'z.md' }) })
})
