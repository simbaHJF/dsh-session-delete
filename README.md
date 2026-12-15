# Session delete

Adds **Delete session** to the sidebar Session menu, beside **Archive session**. After a confirmation, the plugin permanently deletes the session instead of hiding it.

## Install

The npm package is not published yet, so install from the repository for now:

```sh
dsh plugin --profile web add github:simbaHJF/dsh-session-delete
```

Once `@simbaHJF/dsh-session-delete` is published, `dsh plugin --profile web add @simbaHJF/dsh-session-delete` works the same way. Restart DSH, or toggle the plugin off and on, when the running process does not reload it. Requires DSH `^0.2.3-alpha.3 || ^0.3.0-rc.2` and a Web profile using the JSONL session-persistence backend.

The package ships plain ESM with no build step, so Git installation needs no build-script approval. Pin the install to a commit with `github:simbaHJF/dsh-session-delete#<full-sha>`. A local tarball works too: `npm pack`, then `dsh plugin --profile web add ./simbaHJF-dsh-session-delete-0.1.1.tgz`.

## What it deletes

- The Session's own log directory under the configured session-persistence root, including every stored format generation and the write-lock file.
- The Session's projection-cache record, when the shipped `storages/session_projcache/sessions/<id>.json` layout is present.
- The Session's Workspace accounting, archive entry, and pin entry, so the row disappears from the sidebar.

Connected pages drop the row immediately through the existing `api-session/removed` notification.

## Limitations

- A session still open in this Host (one with a live Agent) cannot be deleted: the Host's append path would recreate a headerless log. Restart DSH, then delete it. The plugin never deletes under an open write handle.
- A session that still has running background work (a job, a subagent descendant, an active schedule) is refused rather than deleted under that writer.
- Only the JSONL persistence backend is supported. A session stored by any other backend is refused instead of guessing at its files.
- Attachment blobs are content-addressed and may be shared with other sessions, so they are kept.
- Caches owned by other plugins are not inspected; this plugin removes its own derived records and the shipped projection cache only.
- A Git worktree created by the session is not reclaimed, because worktree cleanup runs only through the archive follow-up hook.
- The legacy single-file `storages/session_projcache.json` record is not rewritten.
- The Session search index reconciles deleted sources on its next observation; it is not rewritten in place.
- A Host process other than the one that receives the request cannot be detected, so delete only sessions that no other DSH process has open.

## Requirements

- Web profile with the shipped `connection`, `sessionPersistence`, `workspaceRegistry`, and JSONL persistence packages. Missing optional services degrade the receipt with warnings instead of throwing.
