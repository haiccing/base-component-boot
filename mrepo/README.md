# mrepo/

The boot component's part of the structure: the list of the packages the boot mrepo is made of, and its runtime config.

- **Its packages** (`packages/.layer.json`): the runtime, the protocol
  protocol, the warm boot, info, help, haici, boot, haicc, this component last:
  those brought to the request.
- **Its runtime config**: its hooks, below. No service, no
  `commission`: the root, put in place, not deployed.
- **One fixture deployed by its hook**, the schema registry; nothing
  else by itself; what it deploys, linked in its `main` and `avro`
  layer (the install's registry: the work folder's `mrepos/`).

## Runtime config

The link to the schema registry, `avro/registry/link/first.json`, a
laid record (of the runtime package's type `link`, `{ "uri":
"local/avro-registry" }`), and its links' index, `links/first.json`, a
laid record (a `link-index`, its registry link in it), are its setup's
the same way: laid in when this package is the one deployed.

With no service, everything hangs on `boot`, which its runtime runs
each time it starts, a line a command, before anything is taken in:

- The schema registry first, `boot/deploy avro-registry
  haiccing/base-component-avro-registry`: a fixture, at its fixed
  position, its commission loading its type data from the sources,
  strictly (a type file that is no contract fails the line). Again at a
  restart: deployed already, nothing done.
- `boot`, `haicc`, `haici`, `help`, `info`, `runtime` and `warm-boot` activated: the
  boot mrepo takes commands for them.
- Its info extracted.
