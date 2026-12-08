/**
 * 🔴 **TP-5 · 할 일 → 봇에게 맡길 프롬프트** (2026-12-08 Dave: «채팅창에서 빠르게 할일을 불러오고 싶어 … 프롬프트가 없다면
 *    불러올때 haiku 모델 등으로 프롬프트 생성이 자동으로 되면 좋겠어»).
 *    채팅 입력칸에서 할 일을 고르면 세부 파일의 «프롬프트» 가 입력칸에 들어간다. 비어 있으면 Haiku 가 한 번 짓고,
 *    지은 글은 세부 파일에 남겨 다음엔 다시 짓지 않는다(호스트 `todoPromptLLM.ts`).
 * ⚠ 첫 줄 머리 `[[folderbot:todo-prompt]]` 는 스텁 CLI 가 이 호출을 알아보는 표지다(다른 단발 호출과 가른다).
 */
export const TODO_PROMPT_TAG = '[[folderbot:todo-prompt]]'

export function todoPromptAsk(t: { title: string; desc: string; due?: string; folder?: string; history?: string; images?: number }): string {
  const cut = (s: string, n: number) => { const x = (s ?? '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n) + '…' : x }
  return [
    TODO_PROMPT_TAG,
    '아래 할 일을 이 폴더의 AI 에이전트에게 맡길 때 채팅창에 보낼 지시문을 한국어로 써 줘.',
    '- 두세 문장. 무엇을 읽고(자료·파일), 무엇을 하고, 끝나면 무엇을 보여 줄지 순서대로.',
    '- 할 일에 없는 사실(파일 이름·날짜·숫자)은 지어내지 마. 모르면 «관련 파일을 먼저 찾아» 처럼 쓴다.',
    '- 반말 지시형(«…해 줘»). 머리말·따옴표·목록 기호 없이 지시문만 답해.',
    '',
    `[폴더] ${cut(t.folder ?? '', 80)}`,
    `[할 일] ${cut(t.title, 80)}`,
    t.desc ? `[설명] ${cut(t.desc, 600)}` : '',
    t.due ? `[마감] ${t.due}` : '',
    t.history ? `[지난 경위] ${cut(t.history, 800)}` : '',
    t.images ? `[사진] ${t.images}장 첨부됨 — 지시문에 «첨부한 사진을 보고» 를 넣어` : ''
  ].filter(Boolean).join('\n')
}

/** 모델 답 → 지시문. 꾸밈·머리말을 걷고 600자에서 자른다. 쓸 수 없는 답이면 '' */
export function cleanTodoPrompt(raw: string, max = 600): string {
  let t = (raw ?? '').replace(/\r/g, '').trim()
  t = t.replace(/^```[a-z]*\n?|\n?```$/g, '').replace(/^(지시문|프롬프트|prompt)\s*[:：]\s*/i, '').replace(/^["'“”「『«]+|["'“”」』»]+$/g, '').trim()
  if (!t || /^(error|오류)/i.test(t)) return ''
  return t.length > max ? t.slice(0, max).trim() + '…' : t
}

/** 모델이 안 될 때 — 할 일 글로 만드는 기본 지시문(지어내는 것 없이) */
export function fallbackTodoPrompt(t: { title: string; desc: string; images?: number }): string {
  return `할 일 «${t.title}»${t.desc ? `(${t.desc})` : ''}을 해 줘.${t.images ? ' 첨부한 사진을 먼저 봐 줘.' : ''} 관련 파일을 먼저 찾아 읽고, 무엇을 할지 짧게 말한 뒤 진행해 줘.`
}
