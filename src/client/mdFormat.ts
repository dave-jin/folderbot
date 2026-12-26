import { syntaxTree } from '@codemirror/language'
import { atQuery } from '../core/cite'
import { autocompletion, closeCompletion, completionStatus, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { EditorSelection, Facet, Prec, type Extension } from '@codemirror/state'
import { EditorView, ViewPlugin, keymap, type ViewUpdate } from '@codemirror/view'

/**
 * 서식 — 마크다운을 **글자로 외우지 않아도 되게** (2026-09-13 Dave: «# 같은 마크다운 단축어, 선택시 상단 메뉴»).
 *
 * 🔴 **문서는 끝까지 마크다운이다.** 여기서 하는 일은 사람이 칠 글자를 대신 넣어 주는 것뿐이고,
 *    파일에는 `**굵게**` 가 그대로 들어간다 — churn 0 계약이 그대로 산다(MdEditor 머리말).
 * ⚠ 서식 단추가 하는 일과 사람이 손으로 치는 일이 **같은 결과**여야 한다. 그래서 전부 «글자 넣기» 로 구현한다.
 */

/** 선택을 `**…**` 로 감싸거나 이미 감싸져 있으면 푼다. 선택이 없으면 표시만 넣고 그 사이에 커서를 둔다 */
export function toggleWrap(view: EditorView, mark: string): boolean {
  const changes = view.state.changeByRange((r) => {
    const doc = view.state.doc
    const before = doc.sliceString(Math.max(0, r.from - mark.length), r.from)
    const after = doc.sliceString(r.to, Math.min(doc.length, r.to + mark.length))
    if (before === mark && after === mark) {
      // 이미 감싸져 있다 — 푼다
      return {
        changes: [{ from: r.from - mark.length, to: r.from }, { from: r.to, to: r.to + mark.length }],
        range: EditorSelection.range(r.from - mark.length, r.to - mark.length)
      }
    }
    const text = doc.sliceString(r.from, r.to)
    return {
      changes: { from: r.from, to: r.to, insert: `${mark}${text}${mark}` },
      range: text
        ? EditorSelection.range(r.from + mark.length, r.to + mark.length)
        : EditorSelection.cursor(r.from + mark.length)
    }
  })
  view.dispatch(changes, { scrollIntoView: true, userEvent: 'input.format' })
  return true
}

/** 줄 앞에 `> ` · `- [ ] ` 같은 표시를 넣거나 뺀다 (여러 줄을 골랐으면 전부) */
export function setBlockPrefix(view: EditorView, prefix: string): boolean {
  const { state } = view
  const lines = new Set<number>()
  for (const r of state.selection.ranges) {
    for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) lines.add(n)
  }
  const all = [...lines].map((n) => state.doc.line(n))
  const has = all.every((l) => l.text.startsWith(prefix))
  view.dispatch({
    changes: all.map((l) => (has
      ? { from: l.from, to: l.from + prefix.length, insert: '' }
      : { from: l.from, to: l.from, insert: prefix })),
    userEvent: 'input.format'
  })
  return true
}

/**
 * 목록 ↔ 체크 칸 (NT · 폰 글 도구) — 줄마다 앞의 목록 표시를 읽어 그 꼴로 바꾸고, 이미 그 꼴이면 걷는다.
 * `setBlockPrefix` 는 글자 그대로만 견줘서 체크 칸 줄에 «목록» 을 누르면 `[ ]` 가 글로 남는다.
 */
const LIST_RE = /^(\s*)(?:[-*+] (\[[ xX]\] )?|\d+\. )?/
export function setListKind(view: EditorView, kind: 'list' | 'check'): boolean {
  const { state } = view; const lines = new Set<number>()
  for (const r of state.selection.ranges) for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) lines.add(n)
  const all = [...lines].map((n) => { const l = state.doc.line(n), m = LIST_RE.exec(l.text)!; return { l, len: m[0].length, pad: m[1], now: m[2] ? 'check' : m[0].length > m[1].length ? 'list' : '' } })
  const off = all.every((x) => x.now === kind), mark = off ? '' : kind === 'check' ? '- [ ] ' : '- '
  view.dispatch({ changes: all.map(({ l, len, pad }) => ({ from: l.from, to: l.from + len, insert: pad + mark })), selection: undefined, scrollIntoView: true, userEvent: 'input.format' })
  return true
}

/** 제목 — 누를 때마다 H1 → H2 → H3 → 없음 */
export function cycleHeading(view: EditorView): boolean {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  const m = /^(#{1,6})\s/.exec(line.text)
  const next = !m ? '# ' : m[1].length >= 3 ? '' : `${'#'.repeat(m[1].length + 1)} `
  view.dispatch({ changes: { from: line.from, to: line.from + (m ? m[0].length : 0), insert: next }, userEvent: 'input.format' })
  return true
}

/** `[고른 글](주소)` — 주소 자리에 커서를 둔다 */
export function insertLink(view: EditorView): boolean {
  const r = view.state.selection.main
  const text = view.state.doc.sliceString(r.from, r.to)
  view.dispatch({
    changes: { from: r.from, to: r.to, insert: `[${text}]()` },
    selection: { anchor: r.from + text.length + 3 },
    userEvent: 'input.format'
  })
  return true
}

const TABLE = ['| 열 1 | 열 2 | 열 3 |', '| --- | --- | --- |', '|  |  |  |', '|  |  |  |', ''].join('\n')

interface Slash { label: string; detail: string; keys: string; insert: string; back?: number }
const SLASH: Slash[] = [
  { label: '제목 1', detail: '# 큰 제목', keys: 'h1 heading 제목', insert: '# ' },
  { label: '제목 2', detail: '## 중간 제목', keys: 'h2 heading 제목', insert: '## ' },
  { label: '제목 3', detail: '### 작은 제목', keys: 'h3 heading 제목', insert: '### ' },
  { label: '할 일', detail: '- [ ] 체크박스', keys: 'todo check task 체크박스 할일', insert: '- [ ] ' },
  { label: '불릿 목록', detail: '- 항목', keys: 'bullet list ul 목록', insert: '- ' },
  { label: '번호 목록', detail: '1. 항목', keys: 'number ordered ol 번호', insert: '1. ' },
  { label: '표', detail: '3×3 — 칸을 눌러 고쳐요', keys: 'table 표 테이블', insert: TABLE },
  { label: '인용', detail: '> 인용문', keys: 'quote 인용', insert: '> ' },
  { label: '콜아웃', detail: '> [!note] 강조 상자', keys: 'callout note 콜아웃', insert: '> [!note] ' },
  { label: '코드 블록', detail: '``` 코드 ```', keys: 'code fence 코드', insert: '```\n\n```', back: 4 },
  { label: '구분선', detail: '---', keys: 'divider hr rule 구분선', insert: '---\n' }
]

/** `/` 로 시작하는 줄에서만 뜬다 — 글 가운데의 «and/or» 같은 슬래시에 끼어들지 않게 */
const SLASH_OK = /^\s*(?:(?:[-*+] (?:\[[ xX]\] )?|\d+\. |> )\s*)*$/

function slashSource(ctx: CompletionContext): CompletionResult | null {
  const line = ctx.state.doc.lineAt(ctx.pos)
  const head = line.text.slice(0, ctx.pos - line.from)
  const m = /\/([^/\s]*)$/.exec(head)
  if (!m) return null
  if (!SLASH_OK.test(head.slice(0, m.index))) return null
  /**
   * ⚠ **`from` 은 슬래시 «다음» 이다.** 슬래시부터로 주면 CodeMirror 가 걸러 낼 글자에 `/` 가 들어가서
   *    라벨과 하나도 안 맞고 **목록이 통째로 비어 버린다**(그래서 메뉴가 안 뜬다 — 실제로 그랬다).
   *    넣을 때는 슬래시까지 지워야 하므로 `apply` 안에서 `slashAt` 을 따로 쓴다.
   */
  const slashAt = line.from + m.index
  const from = slashAt + 1
  const options: Completion[] = SLASH.map((s) => ({
    label: `${s.label} ${s.keys}`,
    detail: s.detail,
    // ⚠ 후보를 찾는 글자는 한국어·영어 둘 다 — 사람이 `/todo` 로도 `/할일` 로도 친다
    apply: (v: EditorView) => {
      v.dispatch({ changes: { from: slashAt, to: ctx.pos, insert: s.insert }, selection: { anchor: slashAt + s.insert.length - (s.back ?? 0) }, userEvent: 'input.format' })
    },
    boost: 0,
    section: undefined,
    type: 'keyword',
    // UN · CodeMirror 는 `label` 로만 거른다 — 찾을 말은 라벨에 싣고 보이는 이름은 따로 준다(예전의 `filterText` 는 없는 칸이라 `/todo` 가 안 먹었다)
    displayLabel: s.label
  } as unknown as Completion))
  return { from, options, validFor: /^[^/\s]*$/ }
}

/* ── `[[` 위키링크 자동완성 (Rondo 이식 B5) ─────────────────────────────────
   🔴 **목록은 편집기가 모른다** — 어느 폴더의 문서인지는 문서 열(Doc)이 안다. 그래서 여기는
      «불러다 주는 함수» 한 개만 들고 있는다(`mdEnv.files`).
   ⚠ 목록은 **한 번만 받아 캐시한다** — 글자를 칠 때마다 트리를 다시 훑으면 두 글자째부터 버벅인다.
      문서 탭이 바뀌면 Doc 이 새 함수를 넣어 주므로 캐시도 함께 버려진다. */
/**
 * TD · 편집기 하나가 쥔 것들 — 전에는 모듈 전역이라 편집기가 둘이면(오늘 노트와 할 일 상세) 나중에 그린 쪽 것을 둘 다 썼다.
 * 편집기마다 자기 것을 갖고, React 가 그릴 때마다 속만 갈아 끼운다.
 */
export interface MdEnv { onOpen?: (t: string) => void; look?: (el: HTMLElement) => void; rawUrl?: (rel: string) => string; cite?: CiteApi; files?: () => Promise<string[]>; cache?: { of: unknown; list: Promise<string[]> }; paste?: (f: File) => Promise<string | null>; /** 붙여넣거나 놓은 파일을 글에 넣지 않고 넘긴다 */ grab?: (f: File[]) => void }
export const mdEnv = Facet.define<MdEnv, MdEnv>({ combine: (v) => v[0] ?? {} })

/** `[[…` 안에서 문서 이름을 고른다. ⚠ `from` 은 **여는 괄호 다음** (슬래시 메뉴와 같은 이유) */
function wikiSource(ctx: CompletionContext): Promise<CompletionResult | null> | null {
  const line = ctx.state.doc.lineAt(ctx.pos)
  const head = line.text.slice(0, ctx.pos - line.from)
  const m = /\[\[([^\]|[]*)$/.exec(head)
  const env = ctx.state.facet(mdEnv); if (!m || !env.files) return null
  const from = line.from + m.index + 2
  if (env.cache?.of !== env.files) env.cache = { of: env.files, list: env.files().catch(() => []) }
  return env.cache!.list.then((all): CompletionResult | null => {
    if (!all.length) return null
    const options: Completion[] = all.slice(0, 400).map((rel) => {
      const name = (rel.split('/').pop() ?? rel).replace(/\.md$/i, '')
      const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
      return {
        label: name,
        detail: dir,
        // ⚠ 닫는 `]]` 는 **이미 있으면 또 넣지 않는다** — 자동 짝맞춤과 겹쳐 `]]]]` 가 된다
        apply: (v: EditorView, _c: Completion, a: number, b: number) => {
          const after = v.state.doc.sliceString(b, b + 2)
          const insert = after === ']]' ? name : `${name}]]`
          v.dispatch({ changes: { from: a, to: b, insert }, selection: { anchor: a + insert.length + (after === ']]' ? 2 : 0) }, userEvent: 'input.format' })
        },
        filterText: `${name} ${rel}`
      } as unknown as Completion
    })
    return { from, options, validFor: /^[^\]|[]*$/ }
  })
}

/* ── UN · `@` 로 다른 문서 인용 (docs/PRD.md §4.9) ─────────────────────────
   볼트 전체라 목록을 통째로 받지 않고 **칠 때마다 메인에 묻는다**(차례와 거르기는 `core/cite`). 그래서 CodeMirror 의 거르기는 끈다 —
   켜면 조합 중인 한글(«사저» → «사전»)이 여기서 다시 걸러져 사라진다. */
export interface CiteItem { name: string; dir: string; tier: 0 | 1 | 2; /** `[[ ]]` 안에 적을 글 */ write: string; /** 볼트에서 본 경로 */ vrel?: string }
export interface CiteApi { find: (q: string) => Promise<CiteItem[]>; /** 없는 이름 — 새 문서를 만들고 적을 글을 돌려준다 */ make: (name: string) => Promise<string | null> }
const CITE_SEC = [{ name: '이 폴더', rank: 0 }, { name: '볼트', rank: 1 }, { name: '보관', rank: 2 }], CITE_NEW = { name: '새로 만들기', rank: 3 }
async function citeSource(ctx: CompletionContext): Promise<CompletionResult | null> {
  const { cite } = ctx.state.facet(mdEnv); if (!cite) return null
  const line = ctx.state.doc.lineAt(ctx.pos); const hit = atQuery(line.text.slice(0, ctx.pos - line.from)); if (!hit) return null
  const at = line.from + hit.at
  for (let n: { name: string; parent: unknown } | null = syntaxTree(ctx.state).resolveInner(ctx.pos, -1); n; n = n.parent as typeof n) if (/Code/.test(n.name)) return null   // 코드 안의 @ 는 글자다
  const api = cite; const items = await api.find(hit.q).catch(() => []); if (ctx.aborted) return null
  const put = (v: EditorView, write: string, to: number) => { const insert = `[[${write}]]`; v.dispatch({ changes: { from: at, to, insert }, selection: { anchor: at + insert.length }, userEvent: 'input.format' }) }
  const options: Completion[] = items.map((c, i) => ({ label: c.name, detail: c.tier || c.dir ? c.dir.split('/').slice(-2).join(' / ') : '', type: c.tier ? 'folder' : 'doc', section: CITE_SEC[c.tier], boost: 99 - i, apply: (v, _c, _a, b) => put(v, c.write, b) }))
  // 이름이 똑같은 것이 이 폴더에 없을 때만 «새 문서» — 띄어 쓴 말에는 안 낸다(글을 쓰다 ⏎ 를 누르면 문서가 생기지 않게)
  const same = items.some((c) => c.tier === 0 && c.name.normalize('NFC').toLowerCase() === hit.q.normalize('NFC').toLowerCase())
  if (hit.q && !same && (!/\s/.test(hit.q) || items.length)) options.push({ label: `「${hit.q}」 새 문서`, type: 'new', section: CITE_NEW, boost: -99, apply: (v, _c, _a, b) => { void api.make(hit.q).then((w) => { if (w && v.dom.isConnected && v.state.doc.sliceString(at, b) === `@${hit.q}`) put(v, w, b) }) } })
  return options.length ? { from: at + 1, options, filter: false } : null
}

export function slashMenu(): Extension {
  // 글을 친 직후에는 목록이 안 떴어도 «찾는 중» 이라 ⎋ 를 먹는다 — 보이는 목록이 없으면 그 ⎋ 는 창을 닫는 데 쓴다 (TD · 2026-12-26)
  const esc = Prec.highest(keymap.of([{ key: 'Escape', run: (v) => { if (completionStatus(v.state) === 'pending') closeCompletion(v); return false } }]))
  return [esc, autocompletion({ override: [slashSource, wikiSource, citeSource], optionClass: (c) => (c.type && c.type !== 'keyword' ? `cite-${c.type}` : ''), icons: false, defaultKeymap: true, activateOnTyping: true })]
}

export const formatKeymap = keymap.of([
  { key: 'Mod-b', run: (v) => toggleWrap(v, '**') },
  { key: 'Mod-i', run: (v) => toggleWrap(v, '*') },
  { key: 'Mod-k', run: insertLink },
  { key: 'Mod-Shift-x', run: (v) => toggleWrap(v, '~~') },
  { key: 'Mod-Shift-7', run: (v) => setBlockPrefix(v, '- [ ] ') },
  { key: 'Mod-Shift-.', run: (v) => setBlockPrefix(v, '> ') }
])

const BTNS: { t: string; title: string; run: (v: EditorView) => boolean; cls?: string }[] = [
  { t: 'H', title: '제목 — 누를 때마다 H1 → H2 → H3 → 없음', run: cycleHeading },
  { t: 'B', title: '굵게 ⌘B', cls: 'b', run: (v) => toggleWrap(v, '**') },
  { t: 'I', title: '기울임 ⌘I', cls: 'i', run: (v) => toggleWrap(v, '*') },
  { t: 'S', title: '취소선', cls: 's', run: (v) => toggleWrap(v, '~~') },
  { t: '<>', title: '코드', run: (v) => toggleWrap(v, '`') },
  { t: '링크', title: '링크 ⌘K', run: insertLink },
  { t: '❝', title: '인용', run: (v) => setBlockPrefix(v, '> ') },
  { t: '☐', title: '할 일', run: (v) => setBlockPrefix(v, '- [ ] ') }
]

/**
 * 고른 글 위에 뜨는 서식 막대.
 * 🔴 **고른 것이 있을 때만 뜬다** — 늘 떠 있으면 «조용한 문서» 가 아니게 된다.
 * ⚠ 위치는 선택의 **시작 줄 위**. 화면 위로 넘치면 아래로 내린다.
 * ⛔ 막대를 누를 때 선택이 풀리면 안 된다 — `mousedown` 을 막는다.
 */
export function selectionBar(): Extension {
  return ViewPlugin.fromClass(class {
    bar: HTMLDivElement
    constructor(readonly view: EditorView) {
      this.bar = document.createElement('div')
      this.bar.className = 'mdbar'
      this.bar.onmousedown = (e) => e.preventDefault()
      for (const b of BTNS) {
        const el = document.createElement('button')
        el.textContent = b.t; el.title = b.title; el.type = 'button'
        if (b.cls) el.className = b.cls
        el.onclick = () => { b.run(view); view.focus() }
        this.bar.appendChild(el)
      }
      view.dom.appendChild(this.bar)
      this.schedule()
    }
    /**
     * ⛔ **`update()` 안에서 화면 치수를 읽지 않는다.** `coordsAtPos` 는 레이아웃을 읽는 호출이라
     *    갱신 도중에 부르면 CodeMirror 가 «Reading the editor layout isn't allowed during an update» 로
     *    **플러그인을 통째로 내린다** — 그러면 막대가 조용히 사라진다(실제로 그렇게 사라졌다).
     *    재는 것은 `requestMeasure` 의 `read`, 고치는 것은 `write` — 그게 이 프레임워크의 계약이다.
     */
    update(u: ViewUpdate) { if (u.selectionSet || u.docChanged || u.geometryChanged) this.schedule() }
    schedule() {
      this.view.requestMeasure({
        read: () => {
          const r = this.view.state.selection.main
          if (r.empty || this.view.state.readOnly) return null
          const c = this.view.coordsAtPos(r.from)
          if (!c) return null
          const box = this.view.dom.getBoundingClientRect()
          return { left: Math.max(8, c.left - box.left), top: Math.max(4, c.top - box.top + this.view.scrollDOM.scrollTop - 38) }
        },
        write: (m: { left: number; top: number } | null) => {
          if (!m) { this.bar.classList.remove('on'); return }
          this.bar.classList.add('on')
          this.bar.style.left = `${m.left}px`
          this.bar.style.top = `${m.top}px`
        }
      })
    }
    destroy() { this.bar.remove() }
  })
}
