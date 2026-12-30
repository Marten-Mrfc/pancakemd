---
title: Changelog
description: What changed in each release of Kettle.
order: 4
---

## [Unreleased]

### Added

- A guide for [running Kettle in production](./guide/production.md)

## [2.0.0] - 2026-11-18

### Added

- `work` takes an `AbortSignal`

### Changed

- `Queue.push` is now `Queue.add`

### Deprecated

- The option `ordered`. Use one queue per order with `concurrency: 1`

### Removed

- Support for Node 20

## [1.6.0] - 2026-09-02

### Added

- Schedules take a `timeZone`
- `kettle retry --all` retries every failed job of a queue

## [1.5.1] - 2026-07-21

### Fixed

- A worker no longer stops when the database restarts

### Security

- The password of the database no longer shows in error messages

[unreleased]: https://example.com/kettle/compare/v2.0.0...main
[2.0.0]: https://example.com/kettle/compare/v1.6.0...v2.0.0
[1.6.0]: https://example.com/kettle/compare/v1.5.1...v1.6.0
[1.5.1]: https://example.com/kettle/compare/v1.5.0...v1.5.1
