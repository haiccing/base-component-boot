// The boot, as the component runs it: bare run.js --work=<folder> (test/boot/run.js
// its entry). The boot mrepo built, its packages put in place, its runtime
// started (from its own packages/); a program: no request of its own,
// nothing followed. Its boot hook deploys the schema registry, a fixture;
// nothing else is deployed by it: a child is deployed by a
// command, and from there on everything is a request dropped into the boot
// mrepo's inbox, as the haicc command drops one.
// The sources: SOURCES, else ../../sources beside the packages (their
// bundles in it); what needs them skipped without.
// Everything from the package's own modules/.
import test from '../../modules/node_modules/brittle/index.js'
import process from '../../modules/node_modules/bare-process/index.js'
import { spawnSync } from '../../modules/node_modules/bare-subprocess/index.js'
import fs, { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, statSync } from '../../modules/node_modules/bare-fs/index.js'
import Bundle from '../../modules/node_modules/bare-bundle/index.js'
import { join, dirname, resolve } from '../../modules/node_modules/bare-path/index.js'
import os, { tmpdir } from '../../modules/node_modules/bare-os/index.js'
import { fileURLToPath } from '../../modules/node_modules/bare-url/index.js'
import { openRepo, p2pgitBackend } from '../../modules/pear-full-square/mycelium-git/index.js'
import { asked, drop, layer, OUTBOX_LAYER, IDENTITY, SERVICE_STATE, MANIFEST, HOOKS } from '../../modules/pear-full-square/mrepo-base-request/index.js'
import { nameOf, latest } from '../../modules/pear-full-square/mycelium-topic-folder/index.js'
import { ask, gitdirOf, viewOf } from '../../modules/pear-full-square/mrepo-base-runtime/index.js'

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const alive = pid => spawnSync('kill', ['-0', String(pid)], { stdio: 'ignore' }).status === 0
const SOURCES = resolve(process.env.SOURCES || join(pkg, '..', '..', 'sources'))
// its list, as its packages layer has it
const LIST = JSON.parse(readFileSync(join(pkg, 'mrepo', 'packages', '.layer.json'), 'utf8')).packages
const REGISTRY = 'haiccing/base-component-avro-registry'
const have = [...LIST, REGISTRY, 'haiccing/base-package-service'].every(p => existsSync(join(SOURCES, `${p}.bundle`)))

// A run of the boot, on the Bare running this test: its exit code, the
// lines it printed (what a step took taken off), what it said on stderr.
function boot (work, extra) {
  const r = spawnSync(os.execPath(), [join(pkg, 'run.js'), `--work=${work}`, ...extra], { stdio: ['ignore', 'pipe', 'pipe'] })
  return { code: r.status, lines: r.stdout.toString().split('\n').filter(Boolean).map(l => l.replace(/ \(\d+ ms\)$/, '')), err: r.stderr.toString() }
}

test('the sources missing: the boot says the step it failed at and why, exit 1', async (t) => {
  const work = mkdtempSync(join(tmpdir(), 'boot-pre-'))
  try {
    const r = boot(work, ['--sources=folder:/nowhere/at/all'])
    t.is(r.code, 1, 'exit 1')
    t.alike(r.lines, [`The work folder: ${work}, its mrepos/ and scripts/ there.`], 'the step before it done, said')
    t.ok(/^Failed at built: /.test(r.err), `the step it failed at, and why, on stderr: ${r.err.trim()}`)
    t.is(await ask({ repo: viewOf(work, 'boot'), op: 'status' }), null, 'no runtime started')
  } finally { rmSync(work, { recursive: true, force: true }) }
})

test('a source that is no local folder: the boot fails at the step that reads it, saying the source, exit 1; nothing started', async (t) => {
  const work = mkdtempSync(join(tmpdir(), 'boot-github-'))
  try {
    const r = boot(work, ['--sources=github:haiccing'])
    t.is(r.code, 1, 'exit 1')
    t.alike(r.lines, [`The work folder: ${work}, its mrepos/ and scripts/ there.`], 'the step before it done, said')
    t.is(r.err.trim(), 'Failed at built: not a source: github:haiccing (folder:<path> only)', 'the step, the source, on stderr')
    t.absent(existsSync(join(work, 'packages')) || existsSync(join(work, 'mrepos', 'boot')), 'nothing placed: no store, no boot mrepo')
    t.is(await ask({ repo: viewOf(work, 'boot'), op: 'status' }), null, 'no runtime started')
  } finally { rmSync(work, { recursive: true, force: true }) }
})

test('a type file in the sources that is no contract: the registry\'s load fails, the boot mrepo\'s hook with it; its runtime bails out, the boot fails, said', { timeout: 240000, skip: !have }, async (t) => {
  const work = mkdtempSync(join(tmpdir(), 'boot-strict-'))
  const extra = mkdtempSync(join(tmpdir(), 'boot-sources-'))
  const dir = viewOf(work, 'boot')
  try {
    // a package in a second sources folder, never placed, its type no contract (not documented)
    const b = new Bundle()
    b.write('/types/bare.avsc', Buffer.from(JSON.stringify({ type: 'record', name: 'haiccing.testLoose.bare', fields: [] })))
    mkdirSync(join(extra, 'haiccing'), { recursive: true })
    writeFileSync(join(extra, 'haiccing', 'test-loose.bundle'), b.toBuffer())
    writeFileSync(join(extra, 'haiccing', 'manifest.json'), JSON.stringify({ packages: { 'haiccing/test-loose': { file: 'haiccing/test-loose.bundle' } } }))
    const r = boot(work, [`--sources=folder:${SOURCES}`, `--sources=folder:${extra}`])
    t.is(r.code, 1, 'the boot: exit 1')
    t.ok(/^Failed at its boot hook: line \d+: boot\/deploy avro-registry haiccing\/base-component-avro-registry: /.test(r.err), `the step it failed at and the line of its hook, on stderr: ${r.err.split('\n')[0].slice(0, 120)}`)
    t.ok(r.err.includes('not loaded: 1 type file is no contract') && r.err.includes('haiccing/test-loose/bare: not documented throughout'), 'and why, to the type file: the registry\'s load, strict')
    t.absent(r.lines.some(l => l.startsWith('Booted:')), 'not booted')
    t.is(await ask({ repo: dir, op: 'status' }), null, 'its runtime stopped: nothing taken in')
    t.is(await ask({ repo: viewOf(work, 'local/avro-registry'), op: 'status' }), null, 'the registry\'s neither: nothing of its deploy left')
    t.absent(existsSync(viewOf(work, 'local/avro-registry')), 'its folder gone')
  } finally {
    for (const d of [viewOf(work, 'local/avro-registry'), dir]) { const s = await ask({ repo: d, op: 'status' }).catch(() => null); if (s?.pid) { try { os.kill(s.pid, 'SIGTERM') } catch {} } }
    for (const f of [work, extra]) rmSync(f, { recursive: true, force: true })
  }
})

test('the boot: put in place, its runtime started, its hook run (the schema registry first); a child deployed, its tests run in it, redeployed, torn down, by requests; run again', { timeout: 240000, skip: !have }, async (t) => {
  const work = mkdtempSync(join(tmpdir(), 'boot-'))
  const dir = viewOf(work, 'boot')
  try {
    const r = boot(work, [`--sources=folder:${SOURCES}`])
    t.is(r.code, 0, `done ${r.err}`)
    const s = await ask({ repo: dir, op: 'status' })
    const bundle = join(dir, 'packages', 'haiccing', 'base-package-runtime.bundle')
    t.alike(r.lines, [
      `The work folder: ${work}, its mrepos/ and scripts/ there.`,
      `Built local/boot at ${dir}, from haiccing/base-component-boot: 13 layers.`,
      `Placed its ${LIST.length} packages, linked from the store at ${join(work, 'packages')}; 0 scripts of theirs in scripts/:`,
      ...LIST.slice(0, -1).map(p => `  ${p}`),
      `  ${LIST.at(-1)}`,
      `Its runtime is running, pid ${s.pid}, started ${s.started}: ${os.execPath()} ${bundle} ${dir}`,
      'Its boot hook is done: its fixtures deployed, its protocols active.',
      `Booted: local/boot is running, pid ${s.pid}, at ${work}.`
    ], 'a line a step as it completes, what would be acted on in it; the outcome last')
    t.is(r.err, '', 'nothing on stderr')
    t.alike(s.repository, { name: 'boot', uri: 'local/boot', storage: 'filesystem', id: null, key: null }, 'running the boot mrepo, its unique URI local/boot, on the Bare that ran the boot')
    t.absent(existsSync(join(work, 'bare')), 'no Bare put in place: the one running it is used')

    // the packages: in the store once, hard linked into the boot mrepo
    const store = join(work, 'packages', 'haiccing', 'base-package-runtime.bundle')
    t.is(statSync(store).ino, statSync(bundle).ino, 'the runtime\'s bundle: in the store, hard linked into the boot mrepo: one file')
    const repo = openRepo(p2pgitBackend(gitdirOf(work, 'boot'), { fs }))
    t.alike((await latest(repo, MANIFEST)).value.packages.map(p => p.name), LIST, 'its packages manifest\'s latest: the list, in order, the component last; only what is brought to the request')
    t.absent((await repo.select('/packages/haiccing')).length, 'not the bytes')
    // its avro layer, laid in as it was built: no types (nothing preloaded), the runtime's variants
    const POSITIONS = ['haicc/inbox', 'haicc/outbox', 'request/done', 'runtime/identity', 'runtime/service-state', 'runtime/hooks', 'protocols', 'packages/manifest', 'links', 'avro/types', 'avro/registry/link', 'request/pending/default', 'request/execute']
    const avroOf = async r => [Object.keys((await latest(r, '/avro/types'))?.value?.types ?? {}).length, ...await Promise.all(POSITIONS.map(p => r.read(`/avro/variants/${p}.json`).then(b => JSON.parse(b.toString()).type, () => null)))]
    const RT = 'haiccing/base-package-runtime'
    const LAID = [0, `${RT}/request/stream/record`, `${RT}/request/stream/record`, `${RT}/request/stream/record`, `${RT}/identity/record`, 'haiccing/base-package-service/service-state/record', `${RT}/hooks/record`, 'haiccing/base-package-protocol/active-protocols/record', 'haiccing/base-package-boot/package-manifest/record', `${RT}/link-index/record`, 'haiccing/base-component-avro-registry/held-types/record', `${RT}/link/record`, null, null]
    t.alike(await avroOf(repo), LAID, 'its avro layer: no types laid in, the runtime\'s variants at their positions (none for pending nor execute), there before its runtime\'s first record')
    // its identity: its identity topic's first record, at the boot's fixed build time
    const identity = await latest(repo, IDENTITY)
    t.alike([identity?.value, identity?.offset, identity?.timestamp, identity?.headers], [{ uri: 'local/boot' }, 1762732800000, '2025-11-10T00:00:00.000Z', { valueType: `${RT}/identity` }], 'its identity: the first record of /runtime/identity, its offset and timestamp the fixed build time')
    t.is(await latest(repo, SERVICE_STATE), null, 'no service state: the boot mrepo has no service')
    // its laid records: by the clock from the fixed build time, the same every build
    const hooks = await latest(repo, HOOKS)
    t.alike([Object.keys(hooks.value.hooks), hooks.offset >= 1762732800000 && hooks.offset < 1762732800100], [['boot'], true], 'its hooks: one record, its boot hook, its offset from the fixed build time')
    t.alike((await latest(repo, '/avro/registry/link')).value, { uri: 'local/avro-registry' }, 'its registry link: a laid record of its setup')

    // A request as the haicc command drops one: its line as typed, from the
    // terminal, its answer back; read from the outbox under its offset.
    const typed = async (line, tries = 600) => {
      const offset = drop(dir, asked(line, { from: 'terminal', to: 'local/boot', reply: '/haicc/terminal' }))
      let v = null
      for (let i = 0; i < tries && !v; i++) { v = await layer({ repo }, OUTBOX_LAYER).read(nameOf(offset)).then(x => x.value, () => null); if (!v) await wait(100) }
      return v ? { offset, ...v } : null
    }
    // the first one waits behind the boot hook: nothing is taken in before it is done
    const all = await typed('haicc/mrepos')
    t.alike([all?.returned.status, all?.returned.message], ['done', `2 mrepos in the install's registry.\nlocal/avro-registry at avro-registry, from ${REGISTRY}, running.\nlocal/boot at ., from haiccing/base-component-boot, running.`], 'the install\'s registry: the boot mrepo and the schema registry, the fixture its boot hook deployed')
    // its boot hook, the mrepo's own requests, each done before that: the schema registry first
    const own = []
    for (const n of await layer({ repo }, 'request/done').list()) { const v = (await layer({ repo }, 'request/done').read(n)).value; if (v.reply === null) own.push([v.command, v.returned.status, v.returned.message]) }
    t.alike(own.map(o => o.slice(0, 2)), [['protocol/activate . protocol', 'done'], [`boot/deploy avro-registry ${REGISTRY}`, 'done'], ['protocol/activate . boot', 'done'], ['protocol/activate . haicc', 'done'], ['protocol/activate . haici', 'done'], ['protocol/activate . help', 'done'], ['protocol/activate . info', 'done'], ['protocol/activate . runtime', 'done'], ['protocol/activate . warm-boot', 'done'], ['info/extract', 'done']], 'the runtime\'s own, then its hook\'s lines in order, each a request of its own, done: the schema registry before anything else')
    // the schema registry: deployed at its fixed position, its type data loaded by its commission
    const registry = viewOf(work, 'local/avro-registry')
    const rs = await ask({ repo: registry, op: 'status' })
    t.alike([own[1][2].split('\n').slice(0, 2), existsSync(join(registry, '.git')), existsSync(join(registry, 'avro')), rs?.repository.uri], [[`Deployed avro-registry as local/avro-registry, from ${REGISTRY}.`, '6 packages placed.'], true, false, 'local/avro-registry'], 'the registry: its repository built at its position, no folder of types there, its runtime running')
    const rrepo = openRepo(p2pgitBackend(join(registry, '.git'), { fs }))
    const loaded = []
    for (const n of await layer({ repo: rrepo }, 'request/done').list()) { const v = (await layer({ repo: rrepo }, 'request/done').read(n)).value; if (v.command === 'avro-registry/load') loaded.push([v.returned.status, v.returned.message]) }
    const m = /^Loaded: the schema registry holds the (\d+) types of the (\d+) packages in the sources, each a contract\.\nIn its main: (\d+) added, 0 written again/.exec(loaded[0]?.[1] ?? '')
    t.ok(loaded.length === 1 && loaded[0][0] === 'done' && m && m[1] === m[3] && Number(m[2]) > LIST.length, `its commission: every type of the packages in the sources (not only those placed) checked as a contract, strictly, into its main: ${loaded[0]?.[1].split('\n')[0]}`)
    const inMain = Object.keys((await latest(rrepo, '/main')).value.types)
    t.ok(inMain.length === Number(m?.[1]) && ['attachment', 'record', 'request'].every(n => inMain.includes(`haiccing/base-package-runtime/${n}`)), 'its type data: in its main, one topic, the types held by URI, the runtime\'s three among them')
    t.alike(Object.keys((await latest(repo, '/protocols')).value.protocols).sort(), ['boot', 'haicc', 'haici', 'help', 'info', 'protocol', 'runtime', 'warm-boot'], 'its protocols active: the active protocols\' latest record')

    // a child deployed by a command at the root: the runtime package, on its own
    const host = viewOf(work, 'local/host')
    const first = await typed('boot/deploy host haiccing/base-package-runtime')
    const h = await ask({ repo: host, op: 'status' })
    t.alike([first?.returned.status, first?.returned.message, first?.form.uri], ['done', `Deployed host as local/host, from haiccing/base-package-runtime.\n6 packages placed.\nIts runtime is running, pid ${h?.pid}.\nIts commission is done.\nIts service is started.`, ['main', 'host']], 'boot/deploy host: what it says; its URI the layer, then what was written')
    t.alike(first.processing.changed.map(c => c.target).sort(), ['links', 'main'], 'what it changed here: its link, its node')
    t.alike([h?.repository.name, h?.repository.uri], ['host', 'local/host'], 'placed by its unique URI beside the boot mrepo, its runtime running, knowing its own unique URI')
    t.alike(await avroOf(openRepo(p2pgitBackend(join(host, '.git'), { fs }))), LAID, 'the child\'s avro layer: the same, laid in by its deploy')
    const shortcut = JSON.parse((await repo.read('/avro/shortcuts/main/host.json')).toString())
    const link = (await latest(repo, '/links')).value.links.find(l => l.mount === 'main/host')
    t.alike([shortcut, link.uri, link.at, link.how, link.package, link.runtime?.pid, link.commission, link.service, await repo.find('/main/host/.shortcuts.json'), (await repo.find('/main/host/.keep'))?.length, await repo.find('/main/host/.node.json')], [{ mrepo: 'local/host' }, 'local/host', 'host', 'deployed', 'haiccing/base-package-runtime', h.pid, 'done', 'started', null, 0, null], 'its shortcut in the avro layer, its link in the links layer\'s index at its mount point: what is local about it; in main its folder alone, kept by an empty .keep')
    t.alike(JSON.parse((await repo.read('/avro/variants/main/host.json')).toString()), { type: `${RT}/link` }, 'the variant at its mount point: link')

    // a command at its position: sent on at its shortcut, a request of its own there
    const ran = await typed('haicc host runtime/run . packages/haiccing/base-package-runtime/test/validate-in-situ')
    t.alike([ran?.returned.status, ran?.returned.message.split('\n')[0]], ['done', 'Passed: /test/validate-in-situ of haiccing/base-package-runtime, 3 units.'], `its validation tests, run in it: passed: ${ran?.returned.message.split('\n').slice(1).join(' / ')}`)
    t.alike([ran.sent.at, ran.sent.mrepo, ran.sent.folder, ran.processing.waiting, ran.processing.log], ['host', 'local/host', link.folder, null, []], 'sent on: where its subrequest went (its mrepo, its folder, its confirmation there); what happened to it there not copied')
    const there = (await layer({ repo: openRepo(p2pgitBackend(join(host, '.git'), { fs })) }, 'request/done').read(nameOf(ran.sent.offset))).value
    t.alike([there.command, there.from, there.to, there.reply, there.parent, there.returned], ['runtime/run . packages/haiccing/base-package-runtime/test/validate-in-situ', 'local/boot', 'local/host', '/local/host/haicc/outbox', { mrepo: 'local/boot', number: ran.number }, ran.returned], 'found there by the link: a subrequest of its own, asked by the boot mrepo for this one, its parent this one, its answer in its own outbox; what it returned this one\'s answer, back through the boot mrepo\'s inbox')
    const back = []
    for (const n of await layer({ repo }, 'request/done').list()) { const v = (await layer({ repo }, 'request/done').read(n)).value; if (v.parent?.number === ran.number && v.parent.mrepo === 'local/boot') back.push(v.returned) }
    t.alike(back, [ran.returned], 'its continuation: pushed on the boot mrepo\'s inbox once, kept in its request/done')
    const info = await typed('haicc host info/get')
    t.alike([info?.returned.status, info?.returned.message.split('\n')[0]], ['done', '.: The mrepo runtime: the engine every mrepo runs on.'], 'its info, extracted by its commission: the page asked for, said')
    const dry = await typed('runtime/run . packages/haiccing/base-package-runtime/test/full dry-run')
    t.alike(dry?.returned.message.split('\n').slice(0, 7), ['Would run at /test/full of haiccing/base-package-runtime, nothing run:', '/test/start', '/test/types', '/test/deployed', '/test/info', '/test/code', '/test/mrepo'], 'the runtime protocol here: a dry run says what would run, its types among them')
    t.is((await typed('haicc nowhere info/get'))?.returned.message, 'Failed, nothing of it kept.\nhaicc nowhere: no node there', 'a position that is not there: failed, said')
    // a URI with a slash: goto asks whether dispatch is active, the active protocols read through exec.xpath (activeOf); it is not here
    t.is((await typed('haicc nowhere/far info/get'))?.returned.message, 'Failed, nothing of it kept.\nhaicc nowhere/far: no node there', 'a peer\'s URI, dispatch not active: its active protocols read through exec.xpath, no node there, said')
    // a URI through the link, a rest left: the chunk ends there, the rest sent on as a haicc there;
    // the child (the runtime package alone) has no haicc protocol: refused there, said
    const far = await typed('haicc host/nowhere info/get')
    t.alike([far?.returned.status, far?.returned.message, far?.sent?.mrepo], ['failed', 'Refused, nothing run.\nno action: haicc (haicc has no default action)', 'local/host'], `a URI through the link: crossed, the rest sent on as a haicc there, refused by the child: ${far?.returned.message}`)
    // goto alone: the positions it selects, the link's own among them, nothing crossed
    t.alike([(await typed('haicc host'))?.returned.message, (await typed('haicc *'))?.returned.message.split('\n').includes('host')], ['host', true], 'haicc host alone: its position; a selection: the link listed with the rest')
    t.is((await typed('crud/read .'))?.returned.message, 'Refused, nothing run.\nno protocol: crud (boot, haicc, haici, help, info, protocol, runtime, warm-boot)', 'a protocol the boot mrepo does not link: not here, said with those that are')

    // redeployed, torn down
    const re = await typed('boot/redeploy host')
    const h2 = await ask({ repo: host, op: 'status' })
    t.alike([re?.returned.status, re?.returned.message.split('\n').slice(0, 2)], ['done', [`Torn down host (local/host): its runtime stopped, pid ${h.pid}, its folder removed, its link out.`, 'Deployed host as local/host, from haiccing/base-package-runtime.']], 'boot/redeploy host: torn down, deployed again from the package it was deployed from')
    t.ok(h2?.pid && h2.pid !== h.pid && !alive(h.pid), 'the old runtime ended, a new one running')
    t.alike(JSON.parse((await repo.read('/avro/shortcuts/main/host.json')).toString()), shortcut, 'linked again: its shortcut')
    t.is((await typed('boot/deploy host haiccing/base-package-runtime'))?.returned.message, 'host is deployed already, as local/host, from haiccing/base-package-runtime: nothing done.', 'deployed again: a repeat, said')
    const down = await typed('boot/teardown host')
    t.alike([down?.returned.message, existsSync(host), alive(h2.pid), await repo.find('/avro/shortcuts/main/host.json'), await repo.find('/avro/variants/main/host.json'), await repo.find('/main/host/.keep')], [`Torn down host (local/host): its runtime stopped, pid ${h2.pid}, its folder removed, its link out.`, false, false, null, null, null], 'boot/teardown host: its runtime ended, its folder, its shortcut, its variant and its .keep in main gone')
    t.alike((await p2pgitBackend(gitdirOf(work, 'boot'), { fs }).listBranches()).map(([b]) => b).filter(b => b.startsWith('execute/')), [], 'no request branch left')

    // the boot run again: what is there kept
    const again = boot(work, [`--sources=folder:${SOURCES}`])
    t.alike([again.code, again.lines[1], again.lines.at(-1)], [0, `local/boot is built already, at ${dir}: left as it is.`, `Booted: local/boot is running, pid ${s.pid}, at ${work}.`], 'run again: built already, its runtime the one running, kept')
    t.ok(again.lines[2].startsWith(`Placed its ${LIST.length} packages`), 'its packages placed again, its list its manifest\'s latest')
    t.is((await repo.select(`${MANIFEST}/*`)).length, 2, 'the manifest appended, each boot')
    t.ok((await ask({ repo: dir, op: 'stop' }))?.stopping, 'stopped')
    for (let i = 0; i < 100 && alive(s.pid); i++) await wait(100)
    t.absent(alive(s.pid))
    // the registry's runtime is its own: stopped by itself
    t.ok((await ask({ repo: registry, op: 'stop' }))?.stopping, 'the registry stopped')
    for (let i = 0; i < 100 && alive(rs.pid); i++) await wait(100)
    t.absent(alive(rs.pid))
  } finally {
    // whatever happened: its runtimes stopped (the host's, the registry's, the boot's), then its folder removed
    for (const r of [viewOf(work, 'local/host'), viewOf(work, 'local/avro-registry'), dir]) {
      const s = await ask({ repo: r, op: 'status' }).catch(() => null)
      if (s?.pid) { try { os.kill(s.pid, 'SIGTERM') } catch {} for (let i = 0; i < 50 && alive(s.pid); i++) await wait(100) }
    }
    rmSync(work, { recursive: true, force: true })
  }
})
