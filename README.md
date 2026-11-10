# dsh-plugins

Private DSH plugin sources. Every plugin here is a Cordis plugin package with a
Host half and an optional browser half, loaded by a DSH profile through an
absolute path row in its `cordis.patch.yml`.

## Layout

```
dsh-opencode-go-quota/   OpenCode Go quota gauge in the sidebar footer
```

Sibling checkout: the build imports the shared Client tsdown preset from
`../deepseek-harness/packages/client/tsdown.client.ts`, so the DSH source
checkout is expected next to this repository:

```
/Users/zhaohui/openclaw-data/git/
├── deepseek-harness/          # DSH source checkout (build toolchain)
└── dsh-plugins/               # this repository
    └── dsh-opencode-go-quota/
```

## Build a plugin

```sh
cd /Users/zhaohui/openclaw-data/git/dsh-plugins/dsh-opencode-go-quota
node_modules/.bin/tsdown --config tsdown.config.ts
```

`node_modules` is a symlink to the DSH checkout's `node_modules`, which is how
the build resolves `tsdown`, `react`, and the shared preset. It is ignored by
git.

## Install a plugin into a DSH profile

DSH loads an inserted row by absolute path, so a profile patch is all the
installation needs:

```yaml
- insert:
    - id: opencode-go-quota
      name: "/Users/zhaohui/openclaw-data/git/dsh-plugins/dsh-opencode-go-quota/lib/index.js"
```

After changing a bundle, reload the page (⌘R) when the profile does not hot
reload client artifacts.

## Notes

- `lib/` is not committed: a fresh clone must be built before DSH can load it.
- Plugin repositories stay private; no credentials live here.
