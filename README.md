# joamag/cleanup-hosted

Simple GitHub action to cleanup an hosted GitHub Runner environment.

Runs on Linux, macOS and Windows runners, the paths being the ones of the platform (eg: the temporary directory of the system and the home of the user), and the steps that do not apply to a platform being skipped with a warning.

## Development

The action is written in TypeScript, in `src/`, and bundled with Rollup into `dist/index.js`, the file the runners run, which is committed with every change, as the `Check Transpiled JavaScript` workflow fails when it differs from a fresh bundle.

```bash
npm install
npm run bundle
npm test
```

`npm run all` formats, lints, tests and bundles in one go, the tests (Jest, in `__tests__/`) reporting their coverage.

## Usage

```yaml
- uses: joamag/cleanup-hosted@master
  with:
    remove-temp: true
    remove-home-cache: true
    remove-home-colony: true
    remove-tools: true
    remove-git-locks: true
    remove-half-cloned: true
    recover-package-manager: true
    keep-mounts: true
```

The `remove-half-cloned` step removes the git submodules that were being cloned when a job was cancelled during its checkout, which would make every later checkout on that runner fail (`Unable to find current revision in submodule path`), so that they are cloned again. The submodules that were completely cloned are kept.

The `recover-package-manager` step completes an operation of the package manager of the runner that was interrupted (eg: a job cancelled during an `apt-get install`), which would make every later installation on that runner fail. It runs `dpkg --configure -a` (with `sudo -n` when not running as root) on the Linux runners whose dpkg was interrupted, and is skipped on the other platforms and package managers. A failed recovery is reported as a warning, not failing the job.

The `keep-mounts` option (on by default) keeps every mount point and its contents when removing, so that the persistent caches bind mounted into a self-hosted runner (eg: the tool cache, `~/.cache/pip` or `~/.npm`) survive the cleanup, while everything around them is still removed. The temporary directory is scratch space, so its contents are always removed, even when the directory is itself a mount point (eg: a tmpfs `/tmp`), and only the mount points found inside it are kept. The mount points come from `/proc/self/mountinfo`, so on the platforms without it nothing changes.
