/**
 * 🔴 **TP-5 · 할 일 → 봇에게 맡길 프롬프트** (2026-12-08 Dave: «채팅창에서 빠르게 할일을 불러오고 싶어 … 프롬프트가 없다면
 *    불러올때 haiku 모델 등으로 프롬프트 생성이 자동으로 되면 좋겠어»).
 *    채팅 입력칸에서 할 일을 고르면 세부 파일의 «프롬프트» 가 입력칸에 들어간다. 비어 있으면 Haiku 가 한 번 짓고,
 *    지은 글은 세부 파일에 남겨 다음엔 다시 짓지 않는다(호스트 `todoPromptLLM.ts`).
 * ⚠ 첫 줄 머리 `[[folderbot:todo-prompt]]` 는 스텁 CLI 가 이 호출을 알아보는 표지다(다른 단발 호출과 가른다).
 */
export const TODO_PROMPT_TAG = '[[folderbot:todo-prompt]]'

export interface TodoAsk { title: string; desc: string; due?: string; folder?: string; history?: string; images?: number; /** 적어 둔 첫 행동 */ first?: string; links?: { url: string; title: string }[]; /** 사진 말고 붙은 파일 이름 */ files?: string[]; /** SD · 폴더 없는 일을 오케스트레이터에게 맡긴다 */ orch?: boolean }
/**
 * GD(2026-12-27 Dave «좀 더 일반적인 문장으로 … 이전처럼 프롬프트가 만들어지면») — 첫 행동 · 마감 · 링크 · 첨부를 지시문의 문장에 녹인다. 입력칸에 «할 일: …» 같은 표를 따로 붙이지 않는다.
 * ⚠ 실제 Haiku 는 «지시문만 씁니다. 할 일의 …는 …라는 뜻이므로» 같은 군말을 앞에 섞는다(12/27 실측 셋 중 둘). 그래서 태그 안에 쓰게 하고 태그 안만 꺼낸다.
 */
export function todoPromptAsk(t: TodoAsk): string {
  const cut = (s: string, n: number) => { const x = (s ?? '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n) + '…' : x }
  // «약 90분» 은 어림이지 기한이 아니다 — 그대로 주면 «90분 안에 끝내 줘» 라고 쓴다(12/27 실측)
  const desc = (t.desc ?? '').replace(/\s*[—–-]?\s*약\s*(?:\d+(?:\.\d+)?\s*(?:분|시간|일)|반나절|하루)(?=\s*(?:[·,]|$))/gm, '')
  return [
    TODO_PROMPT_TAG,
    t.orch ? '아래 할 일을 AI 비서에게 바로 맡기려고 해. 프로젝트 폴더가 따로 없는 단순한 일이니 «이 폴더에서» 라고 쓰지 마. 사람이 채팅창에 직접 쓴 것처럼 자연스러운 한국어 지시문을 써 줘.' : '아래 할 일을 이 폴더에서 일하는 AI 에이전트에게 맡기려고 해. 사람이 채팅창에 직접 쓴 것처럼 자연스러운 한국어 지시문을 써 줘.',
    '- 세 문장에서 다섯 문장. 먼저 무엇을 읽거나 확인할지, 무엇을 할지, 끝나면 무엇을 보여 줄지 순서대로.',
    '- [설명]의 목적과 조건을 빠뜨리지 말고 풀어서 써. [첫 행동]이 있으면 거기서 시작하고, [마감]이 있으면 언제까지인지 말하고, [링크]는 주소를 그대로 넣어.',
    '- «정한다 · 고른다» 처럼 사람이 정할 일이면 대신 정하지 말고, 선택지와 추천을 정리해 물어봐 달라고 써.',
    '- 할 일에 없는 사실(파일 이름·날짜·숫자)은 지어내지 마. 모르면 «관련 파일을 먼저 찾아» 처럼 쓴다. 제목의 뜻을 풀이하거나 추측하지 마.',
    '- 반말 지시형(«…해 줘»). 소요 시간, 목록 기호, 머리말, 네 설명은 쓰지 마.',
    '- 답은 <지시문> 과 </지시문> 사이에만 써.',
    '',
    t.orch ? '' : `[폴더] ${cut(t.folder ?? '', 80)}`,
    `[할 일] ${cut(t.title, 120)}`,
    desc.trim() ? `[설명] ${cut(desc, 2000)}` : '',
    t.first ? `[첫 행동] ${cut(t.first, 200)}` : '',
    t.due ? `[마감] ${t.due}` : '',
    t.links?.length ? `[링크] ${t.links.slice(0, 5).map((l) => cut(`${l.title} ${l.url}`, 400)).join(' / ')}` : '',
    t.files?.length ? `[첨부 파일] ${cut(t.files.join(' / '), 400)}` : '',
    t.history ? `[지난 경위] ${cut(t.history, 800)}` : '',
    t.images ? `[사진] ${t.images}장 첨부됨 — 지시문에 «첨부한 사진을 보고» 를 넣어` : ''
  ].filter(Boolean).join('\n')
}

/** 모델 답 → 지시문. 태그 안만 꺼내고(없으면 꾸밈·머리말을 걷고) 1,200자에서 자른다. 쓸 수 없는 답이면 '' */
export function cleanTodoPrompt(raw: string, max = 1200): string {
  let t = (raw ?? '').replace(/\r/g, '').trim()
  const at = t.lastIndexOf('<지시문>'); if (at >= 0) t = t.slice(at + 5)
  t = t.replace(/<\/지시문>[\s\S]*$/, '').trim()
  t = t.replace(/^```[a-z]*\n?|\n?```$/g, '').replace(/^(지시문|프롬프트|prompt)\s*[:：]\s*/i, '').trim()
  // 통째로 감싼 따옴표만 벗긴다 — «제목» 으로 시작하는 문장의 여는 쪽만 잘려 나갔다
  const q = /^(?:"([^"]*)"|'([^']*)'|“([^”]*)”|「([^」]*)」|『([^』]*)』|«([^»]*)»)$/.exec(t); if (q) t = q.slice(1).find((x) => x !== undefined)!.trim()
  if (!t || /^(error|오류)/i.test(t)) return ''
  return t.length > max ? t.slice(0, max).trim() + '…' : t
}

/** 모델이 안 될 때 — 할 일 글로 만드는 기본 지시문(지어내는 것 없이) */
export function fallbackTodoPrompt(t: { title: string; desc: string; images?: number }): string {
  return `할 일 «${t.title}»${t.desc ? `(${t.desc})` : ''}을 해 줘.${t.images ? ' 첨부한 사진을 먼저 봐 줘.' : ''} 관련 파일을 먼저 찾아 읽고, 무엇을 할지 짧게 말한 뒤 진행해 줘.`
}
