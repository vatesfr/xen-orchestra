> This file contains all changes that have not been released yet.
>
> Keep in mind the changelog is addressed to **users** and should be
> understandable by them.

### Security

### Enhancements

> Users must be able to say: "Nice enhancement, I'm eager to test it"

- [Backups] A backup job running in the xo-server process (`backups.disableWorkers`) can be aborted from its task (tasks view, REST API, or the "run schedule" action): the reads and writes stop, the partial backups are removed and the VMs are reported as interrupted (PR [#10875](https://github.com/vatesfr/xen-orchestra/pull/10875))
- [@vates/task] With the new `skipSubtasksAfterAbort` option of a root task, a subtask created after the abort fails without running, unless it is created with `cleanup: true`, which is meant for the cleanup steps of an aborted task (PR [#10875](https://github.com/vatesfr/xen-orchestra/pull/10875))
- [Backups] The cleanup of an aborted backup job running in the xo-server process (removal of old snapshots, clean of the backup repository, merges) can itself be stopped with `skipCleanup` (`POST /rest/v0/tasks/:id/actions/abort` with `{ "skipCleanup": true }`): what is left is cleaned by the next run (PR [#10918](https://github.com/vatesfr/xen-orchestra/pull/10918))
- [@vates/task] `task.abortCleanup()` stops the cleanup subtasks of a task, which follow `Task.cleanupSignal` (PR [#10918](https://github.com/vatesfr/xen-orchestra/pull/10918))
- [Backups] A backup job running in a backup worker, the default, can now be aborted from its task, and its cleanup skipped with `skipCleanup`, as in the xo-server process. Once its cleanup is skipped, a worker that sends nothing for `backups.workerKillDelay` (5 minutes by default) is killed (PR [#10980](https://github.com/vatesfr/xen-orchestra/pull/10980))
- [Backups] A merge shows its progress in the backup log (PR [#10980](https://github.com/vatesfr/xen-orchestra/pull/10980))

### Bug fixes

> Users must be able to say: "I had this issue, happy to know it's fixed"

- [Backup reports] Aborted or interrupted VMs are no longer counted as failed (PR [#10875](https://github.com/vatesfr/xen-orchestra/pull/10875))
- [Backups] A backup worker of xo-server (not of an XO Proxy) that ends without its result, e.g. killed by the out-of-memory killer, no longer leaves its backup log pending until XO restarts, and the log says how the worker ended (PR [#10980](https://github.com/vatesfr/xen-orchestra/pull/10980))

### Packages to release

> When modifying a package, add it here with its release type.
>
> The format is the following: `- $packageName $releaseType`
>
> Where `$releaseType` is
>
> - patch: if the change is a bug fix or a simple code improvement
> - minor: if the change is a new feature
> - major: if the change breaks compatibility
>
> Keep this list alphabetically ordered to avoid merge conflicts

<!--packages-start-->

- @vates/task minor
- @vates/types minor
- @xen-orchestra/backup-archive minor
- @xen-orchestra/backups minor
- @xen-orchestra/mixins minor
- @xen-orchestra/rest-api minor
- @xen-orchestra/xapi minor
- xo-server minor
- xo-server-backup-reports minor

<!--packages-end-->
