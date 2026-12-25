# dsh-plugins

DSH plugin sources. Every plugin here is a Cordis plugin package with a
Host half and an optional browser half, loaded by a DSH profile through an
absolute path row in its `cordis.patch.yml`.

## Layout

```
dsh-opencode-go-quota/   OpenCode Go quota gauge in the sidebar footer
```

The build imports the shared Client tsdown preset from a DSH source checkout.
That checkout must live in a sibling directory of this repository.

## Build a plugin

```sh
cd dsh-opencode-go-quota
node_modules/.bin/tsdown --config tsdown.config.ts
```

Run this from the repository root.

`node_modules` is a symlink to the DSH checkout's `node_modules`, which is how
the build resolves `tsdown`, `react`, and the shared preset. It is ignored by
git.

## Install a plugin into a DSH profile

DSH loads an inserted row by absolute path, so a profile patch is all the
installation needs. Replace `<checkout>` with the absolute path to this
repository's working copy:

```yaml
- insert:
    - id: opencode-go-quota
      name: "<checkout>/dsh-opencode-go-quota/lib/index.js"
```

After changing a bundle, reload the page (⌘R) when the profile does not hot
reload client artifacts.

## Notes

- `lib/` is not committed: a fresh clone must be built before DSH can load it.
- Never commit credentials or machine-specific paths. `.env`, `keys`, and
  `*.local.json` are ignored.
