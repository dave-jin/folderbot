import { describe, expect, it } from 'vitest'
import { GUESS_MIN, GUESS_SYSTEM, guessPrompt, guessStats, placeDesc, readGuess, type GuessLog } from '../../src/core/placeGuess'

/** OT 3단계 · 어느 프로젝트의 일인가 (2027-01-02) */
const P = [{ id: 'a', name: '이사_새집', desc: '이사 준비' }, { id: 'b', name: '강의', desc: '' }]
describe('placeGuess', () => {
  it('폴더 목록과 첫마디를 넣고 기기 표시는 뺀다', () => {
    const t = guessPrompt(P, '<folderbot-client origin="remote" device="iPhone"/>\n이사 업체 비교'); expect(t).toBe('[폴더 목록]\n1. 이사_새집 — 이사 준비\n2. 강의\n\n[첫마디]\n이사 업체 비교')
    expect(guessPrompt(P, 'ㄱ'.repeat(3000)).length).toBeLessThan(1600)
  })
  it('🔴 확신이 모자라거나 · 없는 번호거나 · 깨진 답이면 묻지 않는다', () => {
    expect(readGuess(`답: {"n": 1, "c": ${GUESS_MIN}, "why": "이사  업체를\\n비교해요"}`, P)).toEqual({ to: 'a', c: 85, why: '이사 업체를 비교해요' })
    for (const x of ['{"n":1,"c":84}', '{"n":0,"c":99}', '{"n":3,"c":99}', '{"n":1.5,"c":99}', '{"n":1,"c":900}', '{"n":1', '모르겠어요', '']) expect(readGuess(x, P)).toBeNull()
  })
  it('이름과 번호가 어긋나면 이름을 믿는다 · 이름이 목록에 없으면 번호로', () => {
    expect(readGuess('{"why":"강의 자료예요","name":"강의","n":1,"c":90}', P)?.to).toBe('b')
    expect(readGuess(`{"why":"","name":"${'강의'.normalize('NFD')}","n":1,"c":90}`, P)?.to).toBe('b'); expect(readGuess('{"why":"","name":"없는 곳","n":2,"c":90}', P)?.to).toBe('b'); expect(GUESS_SYSTEM.indexOf('"why"')).toBeLessThan(GUESS_SYSTEM.indexOf('"n"'))
  })
  it('설명은 지침의 목적 · 없으면 안내문의 첫 문장', () => {
    expect(placeDesc('# 이름\n\n## 목적\n\n**새집으로** 이사를 마친다. 1월 안에.\n', '# 안내\n\n다른 글이 여기 있어요 길게')).toBe('새집으로 이사를 마친다. 1월 안에.')
    expect(placeDesc('', '# 안내\n\n> 인용\n이사 준비를 모아 둔 곳이에요\n')).toBe('이사 준비를 모아 둔 곳이에요'); expect(placeDesc('', '')).toBe('')
  })
  it('누른 비율 — 대화마다 마지막 결과만 센다', () => {
    const l: GuessLog[] = [{ t: 1, sid: 'x', to: 'a', c: 90 }, { t: 2, sid: 'x', to: 'a', c: 90, did: 'put' }, { t: 3, sid: 'x', to: 'a', c: 90, did: 'undone' }, { t: 4, sid: 'y', to: 'a', c: 90, did: 'put' }, { t: 5, sid: 'z', to: 'a', c: 90 }]
    expect(guessStats(l)).toEqual({ shown: 3, put: 1, other: 0, left: 0, undone: 1, open: 1 }); expect(guessStats(l, 4)).toMatchObject({ shown: 2, put: 1 })
  })
})
