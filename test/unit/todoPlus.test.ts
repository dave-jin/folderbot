import { describe, expect, it } from 'vitest'
import { parseTodo, toggleLine, setMetaLine, toggleAndMove } from '../../src/core/todo'
import { formatNote, parseNote, emptyNote, newNoteId, validNoteId, imageName, splitDesc, isEmptyNote } from '../../src/core/todoNote'
import { cleanTodoPrompt, fallbackTodoPrompt, todoPromptAsk, TODO_PROMPT_TAG } from '../../src/core/todoPrompt'

/** TP-3 · 할 일 세부 파일 · 끝낸 날 · 봇 줄 120자 · Haiku 프롬프트 다듬기 (2026-12-08) */
describe('todo 줄 표식 — note · 끝낸 날', () => {
  it('note 표식과 ✅ 날짜를 읽고 순서대로 다시 쓴다', () => {
    const md = '# 할 일\n- [x] 보고서: 초안 📅 2026-12-01 ✅ 2026-12-05 <!-- note:mabc12-xy --> <!-- bot -->\n'
    const [t] = parseTodo(md)
    expect(t.note).toBe('mabc12-xy'); expect(t.doneAt).toBe('2026-12-05'); expect(t.due).toBe('2026-12-01'); expect(t.desc).toBe('초안')
    const again = setMetaLine(md, t.line, { note: 'mabc12-xy' })
    expect(again).toBe(md)   // 바뀐 것이 없으면 바이트 그대로
  })
  it('끝내면 날짜를 달고, 풀면 뗀다', () => {
    const md = '- [ ] 일 하나: 설명 <!-- note:abc -->\n'
    const done = toggleLine(md, 0, true, '2026-12-08')
    expect(done).toBe('- [x] 일 하나: 설명 ✅ 2026-12-08 <!-- note:abc -->\n')
    expect(toggleLine(done, 0, false)).toBe(md)
  })
  it('날짜 없이 끝내면 예전처럼 표시만 바꾼다', () => {
    expect(toggleLine('- [ ] a\n', 0, true)).toBe('- [x] a\n')
  })
  it('toggleAndMove 도 날짜를 넘긴다', () => {
    const md = '## 할 일\n- [ ] a\n\n## 완료\n'
    expect(toggleAndMove(md, 1, true, '2026-12-08')).toContain('- [x] a ✅ 2026-12-08')
  })
  it('note 가 아닌 주석은 표식으로 먹지 않는다', () => {
    const [t] = parseTodo('- [ ] a: b <!-- note:한글 -->\n')
    expect(t.note).toBeUndefined()
  })
})

describe('세부 파일 todo.assets/notes/<id>.md', () => {
  it('프롬프트 · 사진 · 지난 경위를 오가며 모르는 절은 지킨다', () => {
    const n = { ...emptyNote('보고서'), prompt: '초안을 써 줘', images: ['a1-1.png', 'a1-2.jpg'], history: '11/30 시작', rest: '## 내 메모\n손으로 쓴 것\n' }
    const md = formatNote(n)
    expect(md).toContain('## 프롬프트'); expect(md).toContain('![](../a1-1.png)')
    const back = parseNote(md)
    expect(back.title).toBe('보고서'); expect(back.prompt).toBe('초안을 써 줘'); expect(back.images).toEqual(['a1-1.png', 'a1-2.jpg']); expect(back.history).toBe('11/30 시작')
    expect(back.rest).toContain('손으로 쓴 것')
    expect(formatNote(back)).toBe(md)
  })
  it('빈 세부는 비었다고 본다', () => { expect(isEmptyNote(emptyNote('x'))).toBe(true) })
  it('id 는 짧고 안전하다', () => {
    const id = newNoteId(1765152000000, () => 0.5)
    expect(validNoteId(id)).toBe(true); expect(id.length).toBeLessThan(12)
    expect(validNoteId('../x')).toBe(false)
  })
  it('사진 이름은 <id>-n.ext 로 겹치지 않게', () => {
    expect(imageName('ab1', '화면 캡처.PNG', [])).toBe('ab1-1.png')
    expect(imageName('ab1', 'x.jpg', ['ab1-1.png'])).toBe('ab1-2.jpg')
    expect(imageName('ab1', 'x.pdf', [])).toBeNull()
  })
})

describe('봇 줄 설명 120자', () => {
  it('짧으면 그대로', () => { expect(splitDesc('짧은 설명')).toEqual({ head: '짧은 설명', rest: '' }) })
  it('길면 문장 경계에서 자르고 시간·첫 행동 꼬리는 지킨다', () => {
    const body = '오케스트레이터가 10/27 요청했다. 볼트 폴더 안 뼈대가 확정됐다. 첨부가 늘 첨부 폴더로 간다. 폴더 지도가 있으면 받은자료 칸으로 보낸다. 칸 이름은 앱에 박지 않는다. 이름 중복 접두 건과 묶는다.'
    const d = `${body} — 약 90분 · 첫 행동: gateway.ts 업로드 경로 보기`
    const r = splitDesc(d)
    expect(r.head.length).toBeLessThanOrEqual(125)
    expect(r.head.endsWith('— 약 90분 · 첫 행동: gateway.ts 업로드 경로 보기')).toBe(true)
    expect(r.head).toContain('…')
    expect(r.rest.length).toBeGreaterThan(10)
    // 잃은 글자가 없다 — 머리(… 앞) + 나머지 = 원문 본문
    const kept = r.head.split('…')[0] + ' ' + r.rest
    expect(kept.replace(/\s+/g, '')).toBe(body.replace(/\s+/g, ''))
  })
})

describe('Haiku 프롬프트', () => {
  it('묻는 글에 표지와 제목이 들어간다', () => {
    const o = todoPromptAsk({ title: '공유기 비밀번호 바꾸기', desc: '', folder: 'PARA', orch: true }); expect(o).toContain('프로젝트 폴더가 따로 없는'); expect(o).not.toContain('[폴더]')   // SD · 인박스에서 바로 맡긴 일
    const q = todoPromptAsk({ title: '견적서 보내기', desc: '모레까지', folder: '사업' })
    expect(q).toContain(TODO_PROMPT_TAG); expect(q).toContain('견적서 보내기')
  })
  it('GD · 첫 행동 · 마감 · 링크 · 첨부를 재료로 주고, 어림 시간은 뺀다', () => {
    const q = todoPromptAsk({ title: '저장처', desc: '받은자료 칸에 저장한다 — 약 90분 · 첫 행동: 경로 보기', first: '경로 보기', due: '2026-12-30', links: [{ url: 'https://a.kr/x', title: '참고' }], files: ['표.xlsx'] })
    expect(q).not.toContain('90분'); for (const x of ['받은자료 칸에 저장한다', '[첫 행동] 경로 보기', '[마감] 2026-12-30', '참고 https://a.kr/x', '표.xlsx']) expect(q).toContain(x)
    expect(todoPromptAsk({ title: 'x', desc: '약 30분 거리의 회의실 찾기' })).toContain('약 30분 거리의')
  })
  it('GD · 태그 밖의 군말은 버린다 — 실제 Haiku 가 이렇게 답했다', () => {
    expect(cleanTodoPrompt('지시문만 씁니다. 할 일의 뜻은 …이므로 그대로 살립니다.\n\n<지시문>\n자료를 먼저 읽어 줘.\n</지시문>\n끝.')).toBe('자료를 먼저 읽어 줘.')
    expect(cleanTodoPrompt('<지시문>자료를 읽어 줘.')).toBe('자료를 읽어 줘.'); expect(cleanTodoPrompt('<지시문></지시문>')).toBe('')
    expect(cleanTodoPrompt('«강의안»을 읽어 줘. 끝나면 «표»')).toBe('«강의안»을 읽어 줘. 끝나면 «표»'); expect(cleanTodoPrompt('“읽어 줘.”')).toBe('읽어 줘.')
  })
  it('머리말·따옴표·코드블록을 걷는다', () => {
    expect(cleanTodoPrompt('지시문: 견적서를 써 줘.')).toBe('견적서를 써 줘.')
    expect(cleanTodoPrompt('```\n프롬프트:\n「견적서를 써 줘」\n```')).toBe('견적서를 써 줘')
    expect(cleanTodoPrompt('')).toBe('')
  })
  it('기본 문장에 제목이 든다', () => { expect(fallbackTodoPrompt({ title: '견적서', desc: '' })).toContain('견적서') })
})
