// child(exec, uri): the child mrepo a boot action names; shared by the
// actions (not documented: a helper). Async: a position's meaning comes
// from the structure of the nodes above it (their variants).
//   uri       the request's, its segments: ['main', '<position>'], any
//             position below main, a target needed
//   at        its position as written at main: <name>, a/b/<name>
//             (the node above it there already: above() throws when not)
//   name      its own name: the last of its position
//   dir       its folder: by its unique URI, side by side with the others
//             under the work folder's mrepos/: <work>/mrepos/<unique URI>
//   folder    the same, relative to this mrepo's own folder
//   keep      the empty hidden file that keeps its folder in main (its
//             position, a folder: base-docs-package, mrepo/main):
//             main/<at>/.keep
//   mount     its mount point, main/<at>: what its link is identified by
//             in the links layer's index, where what is local to this
//             machine about it is (where it is, the position that links
//             to it, how it came about, the package it was deployed from,
//             the packages placed, its layers, its runtime's process);
//             main replicates, the index does not; one link a mount
//   mrepo     its unique URI, a path: from the nearest namespace node
//             above it down to it, a namespace by its kind, the type its
//             variant names (a swarm's, a howtos node's). A swarm names its namespace by its own
//             name (swarms/swarm-1 a swarm: swarms/swarm-1/peer-1 is
//             swarm-1/peer-1); a howtos node is the root of one, the path
//             below it the URI (howtos a howtos node:
//             howtos/haiccing/base-package-crud/howto/query/boot is
//             haiccing/base-package-crud/howto/query/boot). In the
//             namespace this mrepo is in itself, when that is not local
//             (a how-to's host deploying a swarm: its swarm's peers in
//             its namespace). None above it: in its parent's namespace
//             (local/host). Two segments at least, the first never local
//   recorded  its shortcut ({ mrepo }) and its link in the index at its
//             mount, as one record; null: not deployed (no link there).
//             The happy path: a link's structure there without its link
//             in the index counts as deployed (its mrepo alone)
//   exists    whether a node is there already without being this link:
//             data in main at that position. The boot protocol cannot
//             target that: refuse() throws then
//   free      the rule, at deploy: a unique URI is never a prefix of
//             another's, no mrepo's folder inside another's; free()
//             throws when one is: an mrepo's folder above it, or mrepos'
//             folders below it already (the folders under mrepos/ are
//             the install's registry; a plain folder in its place: in the
//             way, said by the deploy)
// A target is needed: main itself, or the root, is the mrepo, which one
// cannot deploy or tear down. A position below a link is another mrepo's:
// refused. What is at the position is read through exec.xpath, logically,
// as every action reads (base-docs-xpath, "XPath everywhere, logically"):
// a link above it (the walk stopped there), a link at it (its reference
// with its shortcut), data there (a reference without one), or nothing;
// each position above it, nearest first, the same way, its reference's
// variant its kind, until a namespace.
import { existsSync, readdirSync, statSync } from 'bare-fs'
import { join, dirname, relative } from 'bare-path'
import { segmented, joined, within, ROOT } from 'mycelium-uri'
import { MREPOS, latestOf } from 'mrepo-base-request'
import { mountedAt, uriOf, namespaceOf, LINKS, LOCAL, MAIN } from 'mrepo-base-xpath'

// The empty hidden file that keeps a position's folder in git.
const KEEP = '.keep'
// The kinds that make a node a namespace, the root of unique URIs, by the
// type its variant names (base-docs-haicc, "kind"; each declared when its
// package is brought over): by whether its own name is the namespace's
// first segment (a swarm's) or the path below it is the URI on its own
// (a how-to's unique key).
const SWARM = 'haiccing/base-package-swarm/swarm'
const HOWTOS = 'haiccing/base-package-howto/howtos'
const NAMESPACES = { [SWARM]: true, [HOWTOS]: false }
const NAME = /^[a-z][a-z0-9-]*$/

export async function child (exec, segments) {
  if (segments === undefined || segmented(segments).at(-1) === ROOT) throw new Error('missing argument: target')
  const uri = joined(segments)
  if (uri === 'main') throw new Error('missing argument: target')
  const at = within('main', uri)
  if (at === null) throw new Error(`not a position in main: ${uri} (main/<name>)`)
  const names = at.split('/')
  if (!names.every(n => NAME.test(n))) throw new Error(`not a position for an mrepo: ${at} (names of lowercase letters, digits, hyphens)`)
  // what is at the position: through exec.xpath; a link above it, refused
  const selected = await exec.xpath([MAIN, at])
  const [there = null] = await selected.all()
  const [through] = selected.stopped()
  if (through) throw new Error(`${through.at} is a shortcut: a URI does not run through it (haicc ${through.at} ...)`)
  // the positions above it, nearest first, through exec.xpath: the parent
  // there (a position: its folder), the nearest namespace by its variant
  let nsAt = null
  let kind = null
  let parentThere = names.length === 1
  for (let i = names.length - 1; i >= 1 && nsAt === null; i--) {
    const above = names.slice(0, i).join('/')
    const [ref = null] = await (await exec.xpath([MAIN, above])).all()
    if (i === names.length - 1) parentThere = ref !== null
    if (ref && Object.hasOwn(NAMESPACES, ref.variant)) { nsAt = above; kind = ref.variant }
  }
  const name = names.at(-1)
  const parent = names.length > 1 ? names.slice(0, -1).join('/') : null
  const dir = exec.runtime.dir
  if (!dir) throw new Error('no directory in the context')
  let mrepo
  if (nsAt === null) mrepo = uriOf(exec.runtime.uri, name)
  else {
    // the path from the namespace node down: a swarm's own name first
    const path = [...(NAMESPACES[kind] ? [nsAt.split('/').pop()] : []), ...names.slice(nsAt.split('/').length)]
    // (local: the namespace of what is in none)
    if (path[0] === LOCAL) throw new Error(kind === SWARM ? `not a swarm: ${LOCAL} (the mrepos in no swarm; ${nsAt})` : `not a unique URI: ${path.join('/')} (${LOCAL}: the mrepos in no namespace)`)
    // in this mrepo's own namespace, when it is in one
    const mine = namespaceOf(exec.runtime.uri)
    mrepo = [...(mine === LOCAL ? [] : [mine]), ...path].join('/')
    if (!mrepo.includes('/')) throw new Error(`not a unique URI: ${mrepo} (a namespace and a name at least: ${kind.split('/').pop()} ${nsAt}, then a/b)`)
  }
  // placed by its unique URI, side by side with the others under the work
  // folder's mrepos/ (beside its parent, where there is no work folder)
  const base = exec.runtime.work ? join(exec.runtime.work, MREPOS) : dirname(dir)
  const placed = join(base, ...mrepo.split('/'))
  const parts = mrepo.split('/')
  // what is above it in its unique URI: a/b/c's a and a/b
  const prefixes = parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'))
  // the rule: no unique URI a prefix of another's
  const free = async () => {
    const prefix = (a, b) => new Error(`a unique URI is never a prefix of another's: ${a} is ${b}'s (no mrepo's folder inside another's)`)
    for (const p of prefixes) if (existsSync(join(base, ...p.split('/'), '.git'))) throw prefix(p, mrepo)
    // an mrepo's folder below its place: the first found, its unique URI
    const below = at => {
      if (!existsSync(at) || !statSync(at).isDirectory()) return null
      for (const n of readdirSync(at).sort()) {
        const d = join(at, n)
        if (!statSync(d).isDirectory()) continue
        if (existsSync(join(d, '.git'))) return relative(base, d)
        const deeper = below(d)
        if (deeper) return deeper
      }
      return null
    }
    const other = existsSync(join(placed, '.git')) ? null : below(placed)
    if (other) throw prefix(mrepo, other)
    // (a folder in its place that holds no mrepo: in the way, said by the deploy)
  }
  const mount = `${MAIN}/${at}`
  // (a link there: its reference's shortcut; data there: none)
  const shortcut = there?.shortcut ?? null
  const exists = async () => there !== null && !shortcut
  exec.log('debug', 'child', `The child at ${at}: ${mrepo}, its folder ${placed}.`)
  return {
    name,
    at,
    // the position above it is there (made first: crud/create)
    above: async () => { if (!parentThere) throw new Error(`no node there: ${parent} (crud/create ${parent})`) },
    dir: placed,
    // (as its link's record says it: relative to this mrepo's own folder)
    folder: relative(dir, placed),
    keep: `main/${at}/${KEEP}`,
    mount,
    mrepo,
    recorded: async () => (shortcut ? { mrepo: shortcut.mrepo, ...(mountedAt(await latestOf(exec, LINKS), mount) ?? {}) } : null),
    exists,
    free,
    refuse: async () => { if (await exists()) throw new Error(`${at} exists locally: the boot protocol cannot target it`) }
  }
}
