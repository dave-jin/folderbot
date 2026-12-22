import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { basename, join, relative, sep } from 'node:path'
import { findWords, matchDoc, pickNeedle, type FindHit, type FindResult } from '../core/find'
import { noteDayOf } from '../core/note'
import type { Bot } from '../core/types'
import { SKIP_DIRS } from './files'
import { secretAt } from './outside'

/**
 * 글 내용 찾기 (NT · 2026-12-21) — 볼트 md 본문을 그때그때 훑는다.
 *
 * 🔴 색인을 두지 않는다. 볼트는 Dropbox · 봇 · 다른 맥이 늘 바꿔서 색인은 만드는 순간부터 낡고, 낡은 색인은 «없어요» 라고 거짓말한다.
 *    맥미니 실측(2026-12-21): 글 1.6만 개를 네 갈래로 나눠 훑으면 1~2초 — 기다릴 만하다.
 * · 한글 본문은 두 꼴(NFC · NFD)로 저장돼 있어 둘 다 찾는다. `LC_ALL=C` 라 로캘 해석 없이 빠르다.
 * · 가장 긴 낱말로 파일을 고르고, 나머지 낱말은 읽으면서 확인한다. 최근에 고친 글부터 본다.
 * · 새로 치면 화면이 앞 요청을 끊고, 끊기면 훑기도 멈춘다(`signal`).
 */
export const LANES = 4
export const FIND_MS = 8_000
const READ_MAX = 400, FILE_MAX = 2_000_000
export interface FindOpts { root: string; q: string; arch: boolean; archive: string[]; bots: Bot[]; orchId: string; noteDir: string; limit?: number; signal?: AbortSignal; ms?: number
  /** 이름에 이 말이 든 md 들 — 이름 색인(`host/nameIndex`)이 준다 */
  names?: (word: string) => Promise<string[]> }

/** 훑을 자리 — 두 층까지 펼쳐 갈래마다 고르게 나눈다 */
function targets(root: string, skip: Set<string>): { dirs: string[]; files: string[] } {
  const dirs: string[] = [], files: string[] = []
  const ls = (d: string) => { try { return readdirSync(d, { withFileTypes: true }) } catch { return [] } }
  const ok = (n: string) => !n.startsWith('.') && !SKIP_DIRS.has(n)
  for (const e of ls(root)) {
    if (!ok(e.name) || skip.has(e.name.normalize('NFC'))) continue
    if (!e.isDirectory()) { if (e.isFile() && e.name.endsWith('.md')) files.push(join(root, e.name)); continue }
    for (const x of ls(join(root, e.name))) { if (!ok(x.name)) continue; const p = join(root, e.name, x.name); if (x.isDirectory()) dirs.push(p); else if (x.isFile() && x.name.endsWith('.md')) files.push(p) }
  }
  return { dirs, files }
}
/**
 * 훑는 손 — 맥에 늘 있는 perl 한 줄. `grep -i` 는 맥에서 대소문자를 무시하는 순간 6배 느려진다
 * (맥미니 실측 2026-12-21 · 보관함까지 글 1.6만 개: `grep -rliF` 21초 → 1.4초).
 * 한글 두 꼴은 한 식(`가|나`)으로 묶지 않고 따로 본다 — 묶으면 글자 찾기 지름길을 못 타 네 배 느리다.
 */
const SCAN = `my $n=shift; my @re=map{/[A-Za-z]/?qr/\\Q$_\\E/i:qr/\\Q$_\\E/}splice(@ARGV,0,$n); my %skip=map{$_=>1}split /,/,shift; $/=undef;
sub look{ open(my $h,'<:raw',$_[0]) or return; my $s=<$h>; defined $s or return; for my $r (@re){ if($s=~$r){ print "$_[0]\\0"; return } } }
my @st=@ARGV; while(defined(my $d=pop @st)){ if(-f $d){look($d);next} opendir(my $h,$d) or next;
for my $e (readdir $h){ next if $e=~/^\\./||$skip{$e}; my $p="$d/$e"; if($e=~/\\.md$/){look($p) if -f $p} elsif(!-l $p && -d _){push @st,$p} } }`
function run(cmd: string, args: string[], signal: AbortSignal): Promise<string[] | null> {
  return new Promise((res) => {
    const c = spawn(cmd, args, { env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'], signal })
    const out: Buffer[] = []; c.stdout.on('data', (b: Buffer) => out.push(b))
    c.on('error', (e) => { if ((e as NodeJS.ErrnoException).code === 'ENOENT') res(null) })   // 그 명령이 없는 컴퓨터
    c.on('close', () => res(Buffer.concat(out).toString('utf8').split('\0').slice(0, -1)))   // 끊기면 마지막 이름은 잘렸을 수 있다 — 버린다
  })
}
async function scan(pats: string[], paths: string[], signal: AbortSignal): Promise<string[]> {
  if (!paths.length) return []
  return await run('perl', ['-e', SCAN, String(pats.length), ...pats, [...SKIP_DIRS].join(','), ...paths], signal)
    ?? await run('grep', ['-rlFi', '--null', '--include=*.md', '--exclude-dir=.?*', ...[...SKIP_DIRS].filter((d) => !d.startsWith('.')).map((d) => `--exclude-dir=${d}`), ...pats.flatMap((p) => ['-e', p]), '--', ...paths], signal) ?? []
}

export async function findText(o: FindOpts): Promise<FindResult> {
  const words = findWords(o.q); if (pickNeedle(words).length < 2) return { hits: [], more: false }
  const limit = o.limit ?? 30, ac = new AbortController(); let partial = false
  const t = setTimeout(() => { partial = true; ac.abort() }, o.ms ?? FIND_MS)
  const cut = () => ac.abort(); o.signal?.addEventListener('abort', cut)
  try {
    const arch = o.archive.map((a) => a.normalize('NFC')), nd = pickNeedle(words)
    const { dirs, files } = targets(o.root, new Set(o.arch ? [] : arch))
    const lanes: string[][] = Array.from({ length: LANES }, () => []); [...dirs, ...files].forEach((p, i) => lanes[i % LANES].push(p))
    const pats = [...new Set([nd.normalize('NFC'), nd.normalize('NFD')])]
    const got = new Set((await Promise.all(lanes.map((l) => scan(pats, l, ac.signal)))).flat())
    // 이름에만 있는 말도 찾는다 — 제목이 곧 파일 이름인 글이 많다
    const inArch = (vr: string) => arch.some((a) => vr === a || vr.startsWith(`${a}/`)), vrOf = (p: string) => relative(o.root, p).normalize('NFC')
    if (o.names && !ac.signal.aborted) for (const p of await o.names(nd).catch(() => [])) if (o.arch || !inArch(vrOf(p))) got.add(p)
    const st = (await Promise.all([...got].map(async (p) => { try { const s = await stat(p); return s.size <= FILE_MAX ? { p, m: s.mtimeMs } : null } catch { return null } }))).filter((x): x is { p: string; m: number } => !!x).sort((a, b) => b.m - a.m)
    const byLen = o.bots.filter((b) => !b.orchestrator).map((b) => ({ b, at: b.abs.normalize('NFC') + sep })).sort((a, b) => b.at.length - a.at.length)
    const hits: FindHit[] = []; let more = false, read = 0
    for (const { p, m } of st) {
      if (o.signal?.aborted) break
      if (read++ >= READ_MAX) { more = true; break }
      if (secretAt(p)) continue
      let text = ''; try { text = await readFile(p, 'utf8') } catch { continue }
      const r = matchDoc(text, basename(p), words); if (!r) continue
      if (hits.length >= limit) { more = true; break }
      const vr = vrOf(p), top = vr.split('/')[0]
      const own = byLen.find((x) => p.normalize('NFC').startsWith(x.at))?.b
      const day = noteDayOf(o.noteDir, vr)
      hits.push({ botId: own?.id ?? o.orchId, rel: own ? relative(own.abs.normalize('NFC'), p.normalize('NFC')) : vr, name: basename(p).normalize('NFC'), folder: own ? own.displayName || own.name : vr.split('/').length > 2 ? vr.split('/')[1] : top, ...r, mtime: m, ...(inArch(vr) ? { arch: true } : {}), ...(day ? { day } : {}) })
    }
    return { hits, more, ...(partial ? { partial } : {}) }
  } finally { clearTimeout(t); o.signal?.removeEventListener('abort', cut) }
}
