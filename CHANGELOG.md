# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

* Unit tests using `node:test`
* Module exports for `index.js` to enable testing
* Support for the removal of stale git lock files of the workspace (eg: of submodules), left by interrupted jobs
* Support for the removal of the git submodules left half cloned in the workspace by interrupted jobs, which made every later checkout fail
* Recovery of an interrupted package manager on the runner (dpkg on Debian based systems), left by jobs cancelled during an installation
* Unit tests running on Linux, macOS and Windows
* Keeping of the mount points (eg: the persistent caches of a self-hosted runner) and their contents in every removal, with the `keep-mounts` option

### Changed

* Rewritten in TypeScript, with the tooling of GitHub's TypeScript action template
* Bumped Node.js action runtime to 24
* Bumped `@actions/core` to ^1.11.1
* Bumped `@vercel/ncc` to ^0.38.4
* Bumped `nodemon` to ^3.1.14
* Removed unused `@actions/github` dependency
* Removals done without shell commands, so that the action also runs on Windows, with the default paths of each platform

### Fixed

* `removeTools` now returns early when `AGENT_TOOLSDIRECTORY` is unset (previously warned but still ran `rm -rf` on an empty path)
* `runCmd` now correctly handles errors thrown by promisified `exec` and rethrows them so failures propagate to `core.setFailed`
* Temporary directory emptied instead of removed, which left the runner without one

## [0.3.0] - 2024-02-24

### Changed

* Bumped Node.js version to 20

## [0.2.0] - 2021-08-30

### Added

* Support for home colony directory removal

### Changed

* Bumped packages
