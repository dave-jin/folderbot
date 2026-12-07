/**
 * DL · 문서 칸에 띄운 html 안의 상대 링크를 문서 칸에서 바로 연다 (2026-12-08 Dave «바로 열리게 해줘»).
 *
 * 왜 — 문서 칸은 html 을 격리 틀(`sandbox="allow-scripts allow-popups"`)에 원본 주소 `…/raw?rel=…` 로 띄운다.
 *   주소가 쿼리 꼴이라 틀 안의 상대 링크(`state.md` · `../../index.html`)가 `…/api/bots/<id>/state.md` 같은 없는 주소로 풀려,
 *   볼트 `folder-board` 대시보드의 파일 링크와 «← 볼트 홈» 이 모두 죽어 있었다.
 * 어떻게 — 호스트가 문서 칸용 응답(`nav=1`)에만 작은 스크립트 하나(`DOC_LINK_SCRIPT`)를 끼운다. 그 스크립트는 상대 링크
 *   클릭을 가로채 `parent.postMessage({ fb: 'open', href })` 만 한다. 바깥 앱이 `docLinkRel` 로 봇 기준 경로를 풀어
 *   문서 칸 탭으로 연다. 틀의 격리(`allow-same-origin` 없음)는 그대로다 — 틀이 할 수 있는 일은 «이 경로를 열어 달라» 는 말뿐이고,
 *   여는 쪽이 볼트 밖·절대 주소·이상한 글자를 거른다(읽기 범위는 호스트 `guard` 가 한 번 더 막는다).
 */

/** 문서 칸 틀에 끼우는 스크립트 — 상대 링크만 가로챈다(`#…` · `http:` · `mailto:` · `//…` · `/…` 는 그대로 둔다) */
export const DOC_LINK_SCRIPT = `<script>(function(){window.addEventListener('click',function(e){if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;var t=e.target,a=t&&t.closest?t.closest('a[href]'):null;if(!a)return;var h=a.getAttribute('href')||'';if(!h||h.charAt(0)==='#'||h.charAt(0)==='/'||/^[a-z][a-z0-9+.-]*:/i.test(h))return;e.preventDefault();try{parent.postMessage({fb:'open',href:h},'*')}catch(_){}},true)})();</script>`

/** html 머리에 스크립트를 끼운다 — `<head>` 바로 뒤, 없으면 `<html>` 뒤, 그것도 없으면 맨 앞 */
export function withDocLinkScript(html: string): string {
  const m = /<head\b[^>]*>/i.exec(html) ?? /<html\b[^>]*>/i.exec(html)
  if (!m) return DOC_LINK_SCRIPT + html
  const at = m.index + m[0].length
  return html.slice(0, at) + DOC_LINK_SCRIPT + html.slice(at)
}

const segs = (p: string): string[] => p.normalize('NFC').split('/').filter((s) => s && s !== '.')

/**
 * 틀이 보낸 링크(`href`)를 «지금 연 문서(`fromRel`, 봇 기준)» 자리에서 풀어 봇 기준 경로로 돌려준다.
 * 볼트 밖으로 나가거나, 절대 주소·스킴이거나, 글자가 깨졌으면 `null`. 끝이 `/` 면 그 폴더의 `index.html` 이다.
 * 봇 폴더 안이면 `state.md` 처럼, 밖이면 `../../index.html` 처럼 — 문서 칸이 이미 쓰는 꼴(«폴더 외» 는 읽기만)이다.
 */
export function docLinkRel(botRel: string, fromRel: string, href: string): string | null {
  if (typeof href !== 'string' || !href || href.length > 2000) return null
  if (href.startsWith('/') || href.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(href)) return null
  let p = href.split('#')[0].split('?')[0]
  if (!p) return null
  if (p.endsWith('/')) p += 'index.html'
  const parts: string[] = []
  for (const raw of p.split('/')) {
    let s: string
    try { s = decodeURIComponent(raw) } catch { return null }
    if (/[\\/\0]/.test(s)) return null
    parts.push(s)
  }
  const stack: string[] = []
  const walk = (list: string[]): boolean => { for (const s of list) { if (!s || s === '.') continue; if (s === '..') { if (!stack.length) return false; stack.pop() } else stack.push(s) } return true }
  const from = segs(fromRel); from.pop()   // 지금 문서가 든 폴더
  if (!walk(segs(botRel)) || !walk(from) || !walk(parts.map((s) => s.normalize('NFC')))) return null
  if (!stack.length) return null
  const bot = segs(botRel)
  let i = 0; while (i < bot.length && i < stack.length - 1 && bot[i] === stack[i]) i++
  return [...Array<string>(bot.length - i).fill('..'), ...stack.slice(i)].join('/')
}
