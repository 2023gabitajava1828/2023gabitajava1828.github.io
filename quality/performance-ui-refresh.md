# Targeted workspace refresh and startup loading

Internal implementation evidence, 2026-11-23. This is not a device, offline or release certification.

## What changed

`src/app/AppProvider.tsx` previously called a four-collection `load()` after every successful game/document write. The repository's local `document-changed` notification also called that load. A single save therefore caused two reads of every saved game, group, preset and scenario, including decryption and validation of unrelated records.

Writes and notifications now read only the changed record through the existing repository. Its validation, decryption, durable lock checks and tombstone semantics are preserved. A full workspace read remains necessary when attaching a session, explicitly refreshing or resuming the page. Settings/history writes do not refresh collections that do not contain them. Unchanged revisions keep their previous object references.

`src/app/refreshQueue.ts` serializes these reads within a session. A queued duplicate key shares the pending request. A notification arriving after a read starts schedules another read, because the active transaction may contain an older snapshot. A new workspace has an independent queue and does not wait for an obsolete workspace read. The provider checks the session and repository identities both before and after I/O; late private data is not applied after a switch/lock. Failed reads remain visible and do not poison later queued work. Storage compare-and-swap remains the authority for writes.

`src/app/App.tsx` now imports the public display on its route instead of at application startup. Its actual public-channel/display code is absent from the initial synchronous import graph. The moderator game route can still import its projection hook, and the static offline assembly continues to include every emitted chunk. A load failure has an explicit retry screen.

No schema, accepted game semantics, backup format, security limit or validator was changed. A build-only probe of smaller validator generation was not adopted: the compressed gain was small and did not justify changing diagnostic output for this task.

## Measured repository work

Reproducer: `node tests/performance/run-refresh-baseline.mjs tests/performance/refresh-after-targeted-reads.json`.

The probe builds a synthetic plain workspace containing 100 games, each with 12 players. It compares the previous two full refreshes with the conservative current case of two reads of the changed game. It uses the real repository and app validators, Vite SSR and fake-indexeddb in Node 24.22.3 on Linux/x64. Seven alternating measured rounds follow one warmup of each path.

| Refresh path after one save               | Collection lists | Individual reads | Documents validated | Mean time |
| ----------------------------------------- | ---------------: | ---------------: | ------------------: | --------: |
| Previous                                  |                8 |                0 |                 200 | 541.99 ms |
| Current, conservative duplicate-read case |                0 |                2 |                   2 |   6.53 ms |

The time is for repository reads/decode/validation in this synthetic environment only. It excludes engine execution, the persistence write, real disk, encryption, DOM rendering, worker transfer, mobile hardware and browser scheduling. It is not an overall application-speed claim. The reduction from 200 to 2 unrelated-document validations is the principal evidence; timings can vary on rerun. A new integration test independently observes one targeted read and no collection lists for a repeated notification in a 100-game fixture.

## Bundle evidence

The original build `8f209ccbc2d49804895e`, from baseline `b39d9eb`, had an entry of 685,338 bytes (141,316 gzip); its 44 essential assets totaled 2,489,850 bytes.

Concurrent visual changes also alter the entry. To isolate this performance change, an in-memory Vite build pair froze the same current source tree and restored only the previous `App.tsx` and `AppProvider.tsx` for its first build. Neither measurement wrote `dist`.

| Same-tree comparison              | Entry bytes | Gzip bytes | Public display in eager graph |
| --------------------------------- | ----------: | ---------: | ----------------------------- |
| Without these performance changes |     698,699 |    146,069 | Yes                           |
| With these performance changes    |     688,770 |    142,673 | No                            |

This removes 9,929 entry bytes and 3,396 gzip bytes from startup while deferring actual route-specific work. Browser-page JS across all chunks grows by 2,194 bytes because the queue, route boundary and loading/error UI are additional code. Offline precaching still downloads deferred route assets. The combined new entry is slightly larger than the original baseline; there is no claim that the entire visual update reduced initial JS overall. The worker and page chunks still need the final offline build check.

Raw output: `tests/performance/bundle-after-route-deferral.json`. The root integration build replaced `dist` during measurement; the report separates the initially observed baseline from that later integration build to avoid mislabeling them.

## Verification

- `npm run typecheck`: passed.
- `npx vitest run tests/app/refreshQueue.test.ts tests/integration/app-provider.test.ts`: 16 tests passed across 2 files, including 8 new targeted tests.
- `npx vitest run tests/integration tests/storage tests/app tests/offline`: 248 tests passed across 26 files at this checkpoint.
- Tests cover a 100-game targeted notification; duplicate pending notifications; a notification during a full read; an update during an active targeted read; workspace switching; failed reads and recovery; deletion/tombstones; and a local write with its own notification. Existing validation, backup, stale-writer, privacy and offline-worker regressions passed in the broader command above.

Real browser timing, cold offline routing, encrypted-workspace profiling and physical-device interaction remain separate evidence. F30 and all existing public-release gates keep their actual incomplete status.
