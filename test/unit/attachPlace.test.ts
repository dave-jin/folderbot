import { describe, it, expect } from 'vitest'
import { attachTail, dropChip, freeName, mendDraft, pasteName, picNos, putChips } from '../../src/core/attachPlace'
import { splitAttach } from '../../src/core/attach'
import { findChips } from '../../src/core/chipFind'

/** AP2 · 첨부가 섞이지 않고 제자리에 선다 (2027-01-01 Dave) */
describe('attachPlace (AP2)', () => {
  it('이름이 겹치면 다음 번호', () => {
    expect(freeName('a.png', [])).toBe('a.png'); expect(freeName('a.png', ['a.png', 'a_2.png'])).toBe('a_3.png'); expect(freeName('메모', ['메모'])).toBe('메모_2')
  })
  it('커서 자리에 세우고 띄어쓰기를 맞춘다 · 고른 글은 갈아 끼운다', () => {
    expect(putChips('앞뒤', ['a.png'], { s: 1, e: 1 })).toEqual({ text: '앞 @a.png 뒤', caret: 9 })
    expect(putChips('앞 뒤', ['a.png'], { s: 1, e: 1 })).toEqual({ text: '앞 @a.png 뒤', caret: 9 })
    expect(putChips('앞 ㅁㅁ 뒤', ['a.png'], { s: 2, e: 4 }).text).toBe('앞 @a.png 뒤')
    expect(putChips('', ['a.png', 'b.png'], { s: 0, e: 0 })).toEqual({ text: '@a.png @b.png ', caret: 14 })
    expect(putChips('첫\n둘', ['a.png'], { s: 1, e: 1 }).text).toBe('첫 @a.png \n둘')
    expect(putChips('x', ['a.png'], { s: 9, e: 9 }).text).toBe('x @a.png ')
  })
  it('이름표만 빼고 비슷한 이름은 남긴다', () => expect(dropChip('ㄱ @a.png ㄴ @a_2.png ㄷ', ['a.png', 'a_2.png'], 'a.png')).toBe('ㄱ ㄴ @a_2.png ㄷ'))
  const list = [{ rel: '첨부/a.png', abs: '/v/첨부/a.png' }, { rel: '메모.md', abs: '/v/메모.md' }, { rel: '첨부/a_7.png', abs: '/v/첨부/a_7.png', name: 'a_2.png' }, { rel: '자료', abs: '/v/자료', dir: true }]
  it('번호는 그림만 센다', () => expect([...picNos(list).values()]).toEqual([1, 2]))
  it('꼬리를 쓰고 되읽는다 — 번호 · 폴더 · 이름표', () => {
    const t = attachTail('@a.png 를 @a_2.png 처럼 @메모.md @자료', list)
    expect(t).toContain('- /v/첨부/a_7.png (이미지 #2 · 글 속 @a_2.png)'); expect(t).toContain('- /v/메모.md\n'); expect(t).toContain('- /v/자료/ (폴더 — 안의 파일들)')
    const r = splitAttach(t); expect(r.files).toEqual([{ abs: '/v/첨부/a.png', dir: false, name: 'a.png', no: 1 }, { abs: '/v/메모.md', dir: false, name: '메모.md' }, { abs: '/v/첨부/a_7.png', dir: false, name: 'a_2.png', no: 2 }, { abs: '/v/자료', dir: true, name: '자료' }])
    expect(findChips(r.body, r.files.map((f) => f.name)).length).toBe(4)
  })
  it('괄호가 든 파일 이름을 꼬리표로 읽지 않는다', () => expect(splitAttach('ㄱ\n\n첨부 파일 (읽어서 참고해):\n- /v/메모 (최종)\n- /v/b (1).png (이미지 #1)').files.map((f) => f.abs)).toEqual(['/v/메모 (최종)', '/v/b (1).png']))
  it('올리다 만 첨부 — 결과가 있으면 잇고, 모르면 글에서도 뺀다', () => {
    const up = { rel: 'pending:1', abs: '', name: 'a.png', uploading: true }, ok = { rel: '첨부/a.png', abs: '/v/첨부/a.png', name: 'a.png' }
    expect(mendDraft('ㄱ @a.png ㄴ', [up], () => undefined)).toEqual({ text: 'ㄱ ㄴ', attach: [] })
    expect(mendDraft('ㄱ @a.png ㄴ', [up], () => ok as typeof up)).toEqual({ text: 'ㄱ @a.png ㄴ', attach: [ok] })
    expect(mendDraft('ㄱ @a.png ㄴ', [up], () => 'going').attach).toEqual([up])
  })
  it('붙여넣은 그림의 이름', () => {
    const d = new Date(2027, 0, 1, 9, 5, 7); expect(pasteName('image.png', 'image/png', d)).toBe('스크린샷_090507.png'); expect(pasteName('', 'image/jpeg', d)).toBe('스크린샷_090507.jpg'); expect(pasteName('해돋이.png', 'image/png', d)).toBe('해돋이.png')
  })
})
