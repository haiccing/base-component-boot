// lay({ store, sources, target, into }): a target package's list laid into a
// folder, the structure an mrepo is built from (README.md beside it).
import { mkdirSync, writeFileSync } from 'bare-fs'
import { join, dirname } from 'bare-path'
import { stamp, tick, nameOf } from 'mrepo-base-request'
import { fetch, structureOf } from '../fetch/index.js'

// Runtime config: what a package drops into the runtime layer (its hooks,
// its service state, ...), not the layer's own definition.
export const isRuntimeConfig = p => p.startsWith('runtime/') && p !== 'runtime/.layer.json'
// The link to the schema registry, in the avro layer: a package's setup,
// counted only from the package that defines the mrepo, as runtime config
// is; the registry component carries none, so the registry has none.
export const isRegistryLink = p => p.startsWith('avro/registry/')
// A laid record: a JSON file under runtime/ that is a record not yet in its
// topic (a string topic, a null offset, its value's type named in its
// headers), the first of a topic a package lays. -> the record, or null
export function laidRecord (p, bytes) {
  if (!p.startsWith('runtime/') || !p.endsWith('.json')) return null
  let r
  // catch: not JSON: no record, a file as any other
  try { r = JSON.parse(bytes.toString()) } catch { return null }
  return r && typeof r === 'object' && !Array.isArray(r) && typeof r.topic === 'string' && r.offset === null && typeof r.headers?.valueType === 'string' ? r : null
}

export function lay ({ store, sources, target, into }) {
  // The target's list, in order, from its own structure.
  fetch({ store, sources, pkg: target })
  const listed = structureOf({ store, pkg: target })['packages/.layer.json']
  if (!listed) throw new Error(`${target} lists no packages (mrepo/packages/.layer.json)`)
  const parsed = JSON.parse(listed.toString())
  const list = parsed.packages || []
  // The package that defines the mrepo: the last in the list.
  const last = list[list.length - 1]
  for (const pkg of list) {
    // a documentation package (docs in its manifest entry): no structure,
    // its READMEs only (extracted into the help layer)
    if (fetch({ store, sources, pkg }).docs) continue
    for (const [p, bytes] of Object.entries(structureOf({ store, pkg }))) {
      if (p.endsWith('README.md')) continue // documentation: the help layer's, never a layer's
      // runtime config from the last package only: a package's own counts
      // only when it is itself the one deployed
      if ((isRuntimeConfig(p) || isRegistryLink(p)) && pkg !== last) continue
      mkdirSync(dirname(join(into, p)), { recursive: true })
      // a laid record: given its offset as it is laid (the mrepo's clock),
      // written under it in its topic's folder; its timestamp kept, when it
      // was written in the package
      const r = laidRecord(p, bytes)
      if (r) { const rec = stamp(r, tick()); writeFileSync(join(into, dirname(p), `${nameOf(rec.offset)}.json`), JSON.stringify(rec, null, 2) + '\n') } else writeFileSync(join(into, p), bytes)
    }
  }
  // (what it documents beyond its list, documents: store, is read from the
  // store by its info extraction: nothing of it placed here)
  if (parsed.documents !== undefined && parsed.documents !== 'store') throw new Error(`${target}: documents what? ${parsed.documents} (store)`)
  return { list }
}
