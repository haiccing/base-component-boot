// teardown(exec, { uri }): the boot protocol's teardown (README.md beside it).
import { rmSync } from 'bare-fs'
import { stop, decommission } from 'mrepo-base-runtime'
import { pathOf } from 'mycelium-topic-folder'
import { latestOf } from 'mrepo-base-request'
import { relinked, LINKS } from 'mrepo-base-xpath'
import { child } from '../../internal/child.js'

export async function teardown (exec, { uri }) {
  const c = await child(exec, uri)
  const recorded = await c.recorded()
  // Idempotent: not deployed (torn down already): allowed, a warning,
  // nothing done. Data at the position: not the boot protocol's, refused.
  if (!recorded) {
    await c.refuse()
    exec.log('warn', 'not deployed', `A repeat: ${c.at} is not deployed; nothing done.`)
    return `${c.at} is not deployed: nothing torn down.`
  }
  // Its decommission first, by its runtime: what the mrepo does before it
  // goes, what it deployed torn down. A line that fails stops the
  // teardown, nothing removed. Its runtime not answering: nothing to ask,
  // torn down all the same. Then its runtime stopped (when it runs),
  // waited for until its process has ended (mrepo-base-runtime's stop:
  // asked, then SIGTERM, then SIGKILL), and its folder removed. (A pair's
  // teardown comes back with the container package.)
  const d = await exec.step('decommission', r => `Its decommission asked of its runtime: ${r ? (r.ok ? r.decommission : r.error) : 'its runtime not answering'}.`, () => decommission({ repo: c.dir }))
  if (d && !d.ok) throw new Error(`not torn down: ${c.at}: its ${d.error}`)
  const stopped = await exec.step('runtime', r => (r ? `Its runtime stopped, pid ${r.pid} (${r.how}).` : 'No runtime of it running.'), () => stop({ repo: c.dir, pid: recorded.runtime?.pid }))
  await exec.step('folder', `Its folder removed: ${c.dir}.`, async () => rmSync(c.dir, { recursive: true, force: true }))
  // its link at its mount point (its folder, .keep; its variant and
  // its shortcut, by the runtime's internal handler) and in the links'
  // index (the helper, by its mount point, on its latest read through
  // exec.xpath)
  exec.remove(c.keep)
  const rec = relinked(await latestOf(exec, LINKS), [{ key: c.mount, value: null }])
  exec.put(pathOf(LINKS, rec.offset), Buffer.from(JSON.stringify(rec) + '\n'))
  await exec.runtime.link(c.mount, null)
  return `Torn down ${c.at} (${c.mrepo}): ${stopped ? `its runtime stopped, pid ${stopped.pid}` : 'no runtime of it running'}, its folder removed, its link out.`
}
