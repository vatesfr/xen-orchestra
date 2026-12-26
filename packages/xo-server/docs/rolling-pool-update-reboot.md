## On-disk traces

Each RPU/RPR run writes two files in `<datadir>/rpu-traces` (`/var/lib/xo-server/data/rpu-traces` on XOA, `rpu.tracesDir` to override):

```
rpu-<poolId>-<ISO timestamp>.ndjson           # the trace
rpu-<poolId>-<ISO timestamp>.heartbeat.json   # the liveness file
```

The trace is a tee of the task tree below: every `start`, `property` and `end` event, serialized one JSON object per line, linked by `id`/`parentId`. Writes are synchronous, so nothing is lost on SIGKILL and the file is parsable line by line after any crash (a truncated last line is possible, skip it). The `end` event of a failed task carries the full serialized error, XAPI traceback included.

The heartbeat is rewritten every 5 seconds while the run is alive:

| Heartbeat content                                 | Meaning                                                                       |
| ------------------------------------------------- | ----------------------------------------------------------------------------- |
| `{"lastUpdated": <fresh>, "status": "pending"}`   | run in progress                                                               |
| `{"lastUpdated": <stale>, "status": "pending"}`   | run died mid-flight, xo-server not restarted yet                              |
| `{"status": "interrupted", "lastAlive": ...}`     | xo-server restarted and reconciled; `lastAlive` = last heartbeat before death |
| `{"status": "success"}` / `{"status": "failure"}` | run finished, file frozen                                                     |

Old traces are garbage-collected on mtime (`rpu.tracesRetention`, 31 days by default), at startup and every 6 hours. Traces of running operations are never collected.

### Diagnosing a run (support)

1. Find the trace. Its path is logged at start and at reconciliation:

   ```
   journalctl -u xo-server | grep 'trace in'
   ```

   It's also the `traceFile` property on the root task.

2. Check the heartbeat first. It answers "is it dead or just slow?" in one read. During `Installing patches` the task tree can stay silent for 20 minutes, that's normal as long as the heartbeat moves.

3. Read the trace itself. The last line is the last thing that happened before the crash:

   ```bash
   tail -1 <trace>.ndjson
   ```

   To list the steps in the order they were reached:

   ```bash
   grep '"type":"start"' <trace>.ndjson | grep -o '"name":"[^"]*"'
   ```

   A step that shows up here but has no matching `"type":"end"` line was still running when the run died. The interrupted task in the XO tasks view shows the same thing per subtask.

4. A run can end in `success` and still have left VMs on another host. List them:

   ```bash
   grep '"name":"strandedVms"' <trace>.ndjson
   ```

   Each entry names the VM, the host it should be running on, and why its last migration was rejected, usually `HOST_NOT_ENOUGH_FREE_MEMORY`. Nothing is broken and the VMs are running; move them back once the pool has room.

5. For a `failure`, the root `end` event has the error. `journalctl` is not reliable for this: the UI polls `listMissingPatches` during the run and produces the exact same `updater plugin is busy` stack traces as a real failure.

### Failure signatures seen in the field

| Error                                                                                                             | What it is                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `The updater plugin is busy (current operation: update)` on `Listing missing patches`                             | Race between the LINSTOR update step and `check_update`: the updater lock on the host is not released yet. Not destructive, happens before anything is installed. Relaunch.                                                                                                                                                                                |
| `VM_LACKS_FEATURE` with OpaqueRefs, on `Updating and rebooting`                                                   | A running VM has no PV drivers. `assert_can_evacuate` runs on all hosts before anything starts, so the RPU refuses upfront. Shut the VM down or install guest tools.                                                                                                                                                                                       |
| `MESSAGE_PARAMETER_COUNT_MISMATCH(host.evacuate, 1, 3)` (DEBUG)                                                   | Expected signature fallback on XAPI 8.2. WARN only if every supported signature fails.                                                                                                                                                                                                                                                                     |
| Timeout on `Waiting for host to be up`                                                                            | Host takes too long to boot. `xapiOptions.restartHostTimeout` (default 20 minutes).                                                                                                                                                                                                                                                                        |
| `incorrect state` with `property: 'linstorHealth'`, before any host is updated                                    | The pool has an XOSTOR storage which is not healthy: `actual` lists the offline nodes and the volumes which are not up to date. Nothing was updated nor restarted, and the backup schedules, the load balancer and WLB disabled for the run are restored. Fix the storage (`linstor node list`, `linstor resource list`), then relaunch.                   |
| `incorrect state` with `property: 'linstorControllerHosts'`, on `Updating LINSTOR packages`                       | The LINSTOR controller runs on several hosts: `actual` lists them. Nothing was updated nor restarted, and the backup schedules, the load balancer and WLB disabled for the run are restored. Check `systemctl status linstor-controller` on those hosts, then relaunch once it runs on only one.                                                           |
| `LINSTOR is not healthy after 1200 seconds: …` on `Waiting for LINSTOR to be healthy`                             | XOSTOR did not recover in time from the restart of its services or from the reboot of a host: the message names the nodes and volumes in the way. The run stops before evacuating the next host. Same timeout as the host restart, `xapiOptions.restartHostTimeout`. Resume once the volumes are `UpToDate`: the resume waits for them too.                |
| `incorrect state` with `property: 'twinstorStorageState'`, before any host is updated                             | The TWINSTOR storage is not in sync: `actual` says why, e.g. `<SR> is syncing` or `the TWINSTOR daemon is not running on <host>`. Nothing was changed. Check `twinstor status` on both hosts, then relaunch once both copies are in sync.                                                                                                                  |
| `TWINSTOR storage is not in sync after 1800 seconds: …` on `Waiting for TWINSTOR storage to be in sync`           | The storage did not get back in sync in time: the message says why. The run stops before rebooting the host, or before evacuating the next one. `xapiOptions.twinstorSyncTimeout`, for each wait. Resume once both copies are in sync: the resume waits for them too.                                                                                      |
| `unsupported TWINSTOR schema`                                                                                     | The pool runs a TWINSTOR version whose advertisement this XO does not know. Update XO.                                                                                                                                                                                                                                                                     |
| `the operations running on the VMs of host … did not finish within 10 minutes` on `Check evacuation precondition` | VMs of the host still have an operation running, e.g. a migration or a snapshot started outside the run: the run waits for them, 10 minutes at most. The evacuation an interrupted run left behind is not concerned: the resume waits for it without limit. `cause` holds the `CANNOT_EVACUATE_HOST` error of XAPI. Resume once these operations are over. |
| Pool stays `disconnected` after the master rebooted, `EHOSTUNREACH`                                               | Stale connection error, the retry did not kick in yet. `POST /rest/v0/servers/<id>/actions/connect` reconnects immediately.                                                                                                                                                                                                                                |

Note on granularity: `Evacuate` is a single `host.evacuate` XAPI call, there is no per-VM detail in the tree for that phase. When `shutdownPinnedVms` is enabled and pinned VMs are present, per-VM subtasks also appear under `Shut down pinned VMs` and `Restart pinned VMs`.

## Task logs

Rolling pool update and rolling pool reboot task logs have major parts in common.

### Rolling pool reboot

```
task.start({ name: 'Rolling pool reboot', poolId: string, poolName: string })
├─ task.start({ name: 'Restarting hosts', total: number, progress: number, done: number })
|  ├─ task.start({ name: `Restarting host ${hostId}`, hostId: string, hostName: string })
|  |  ├─ task.start({ name: 'Shut down pinned VMs', hostId: string, hostName: string })
|  |  |  ├─ task.start({ name: `Shutting down VM ${vmId}`, hostId: string, hostName: string, vmId: string, vmName: string })
│  │  │  │  └─ task.end
│  │  │  └─ task.end
|  |  ├─ task.start({ name: 'Evacuate', hostId: string, hostName: string })
│  │  │  └─ task.end
|  |  ├─ task.start({ name: 'Waiting for TWINSTOR storage to be in sync', hostId: string, hostName: string, progress: number, twinstorState: string })
│  │  │  └─ task.end
|  |  ├─ task.start({ name: 'Restart', hostId: string, hostName: string })
│  │  │  └─ task.end
|  |  ├─ task.start({ name: 'Waiting for host to be up', hostId: string, hostName: string })
│  │  │  └─ task.end
|  |  ├─ task.start({ name: 'Restart pinned VMs', hostId: string, hostName: string })
|  |  |  ├─ task.start({ name: `Restarting VM ${vmId} on host ${hostId}`, hostId: string, hostName: string, vmId: string, vmName: string })
│  │  │  │  └─ task.end
│  │  │  └─ task.end
|  |  ├─ task.start({ name: 'Waiting for TWINSTOR storage to be in sync', hostId: string, hostName: string, progress: number, twinstorState: string })
│  │  │  └─ task.end
│  │  └─ task.end
│  └─ task.end
├─ task.start({ name: 'Migrate VMs back' })
|  ├─ task.start({ name: `Migrating VMs back to host ${hostId}`, hostId: string, hostName: string })
|  |  ├─ task.start({ name: `Migrating VM ${vmId} back to host ${hostId}`, hostId: string, hostName: string, vmId: string, vmName: string })
│  │  │  └─ task.end
│  │  └─ task.end
|  ├─ task.start({ name: 'Retry migrating VMs back', total: number })
|  |  ├─ task.start({ name: `Migrating VM ${vmId} back to host ${hostId}`, hostId: string, hostName: string, vmId: string, vmName: string })
│  │  │  └─ task.end
│  │  └─ task.end
│  └─ task.end
└─ task.end
```

`Migrate VMs back` is best effort. The per-host pass brings each VM back to the host it was running on before the reboot. A VM rejected because that host is still full is retried in a `Retry migrating VMs back` pass, which repeats as long as a pass moves at least one VM, so there are zero to n of them, each carrying the number of VMs it tried in its `total`. Whatever is left after that does not fail the run: those VMs are running, only not where they started. They are listed on the `strandedVms` property of `Migrate VMs back`, one entry per VM with `vmId`, `vmName`, `hostId`, `hostName` and the XAPI `code`/`message` of the last rejection, and logged as `could not migrate all the VMs back to their host`. A VM stopped or deleted during the run belongs to the operator: it is not migrated back, does not fail anything, and is listed on the `vmsLeftAlone` property of `Migrate VMs back` (`hostId`, `vmId`, `vmName` and `powerState`, both unknown for a deleted VM), logged as `VMs stopped or destroyed during the run were not migrated back`. Both kinds are stored in the recovery record as `vmConflicts` (`reason`: `stopped`, `deleted` or `migration-failed`), which keeps the record: `failed` while a VM could not be migrated, so that a resume tries again, `succeeded` when the VMs were only stopped or deleted, until an operator finalizes it.

A pool can opt out of that phase entirely by setting `xo:rpuMigrateVmsBack` to `false` in its `other_config`, with `xo-cli pool.set id=<pool> rpuMigrateVmsBack=false` or with `xe pool-param-set uuid=<pool> other-config:xo:rpuMigrateVmsBack=false`. The run then ends after the reboots and leaves the VMs where the successive `host.evacuate` calls put them, which halves the migrations of the run. `Migrate VMs back` is replaced by a `Skip migrating VMs back` task, so a trace still tells a disabled phase apart from a run which died before reaching it. Without a load balancer to rebalance the pool afterwards, the placement stays scrambled and the host rebooted last stays empty.

### Rolling pool update

```
task.start({ name: 'Rolling pool update', poolId: string, poolName: string })
├─ task.start({ name: 'Listing missing patches', total: number, progress: number, done: number })
│  ├─ task.start({ name: 'Listing missing patches for host ${hostUuid}', hostId: string, hostName: string })
│  │  └─ task.end
│  └─ task.end
├─ task.start({ name: 'Updating LINSTOR packages', progress: number })
│  ├─ task.start({ name: 'Waiting for LINSTOR to be healthy' })
│  │  └─ task.end
│  └─ task.end
├─ task.start({ name: 'Updating and rebooting' })
│  ├─ task.start({ name: 'Installing XS patches' })
│  │  └─ task.end
│  ├─ task.start({ name: 'Restarting hosts', total: number, progress: number, done: number })
│  |  ├─ task.start({ name: `Restarting host ${hostId}`, hostId: string, hostName: string })
│  |  |  ├─ task.start({ name: 'Shut down pinned VMs', hostId: string, hostName: string })
│  |  |  |  ├─ task.start({ name: `Shutting down VM ${vmId}`, hostId: string, hostName: string, vmId: string, vmName: string })
│  │  │  │  │  └─ task.end
│  │  │  │  └─ task.end
│  |  |  ├─ task.start({ name: 'Evacuate', hostId: string, hostName: string })
│  │  │  │  └─ task.end
│  |  |  ├─ task.start({ name: 'Installing patches', hostId: string, hostName: string })
│  │  │  │  └─ task.end
│  |  |  ├─ task.start({ name: 'Waiting for TWINSTOR storage to be in sync', hostId: string, hostName: string, progress: number, twinstorState: string })
│  │  │  │  └─ task.end
│  |  |  ├─ task.start({ name: 'Restart', hostId: string, hostName: string })
│  │  │  │  └─ task.end
│  |  |  ├─ task.start({ name: 'Waiting for host to be up', hostId: string, hostName: string })
│  │  │  │  └─ task.end
│  |  |  ├─ task.start({ name: 'Restart pinned VMs', hostId: string, hostName: string })
│  |  |  |  ├─ task.start({ name: `Restarting VM ${vmId} on host ${hostId}`, hostId: string, hostName: string, vmId: string, vmName: string })
│  │  │  │  │  └─ task.end
│  │  │  │  └─ task.end
│  |  |  ├─ task.start({ name: 'Waiting for TWINSTOR storage to be in sync', hostId: string, hostName: string, progress: number, twinstorState: string })
│  │  │  │  └─ task.end
│  |  |  ├─ task.start({ name: 'Waiting for LINSTOR to be healthy', hostId: string, hostName: string })
│  │  │  │  └─ task.end
│  │  │  └─ task.end
│  │  └─ task.end
│  ├─ task.start({ name: 'Migrate VMs back' })
│  |  ├─ task.start({ name: `Migrating VMs back to host ${hostId}`, hostId: string, hostName: string })
│  |  |  ├─ task.start({ name: `Migrating VM ${vmId} back to host ${hostId}`, hostId: string, hostName: string, vmId: string, vmName: string })
│  │  │  │  └─ task.end
│  │  │  └─ task.end
│  |  ├─ task.start({ name: 'Retry migrating VMs back', total: number })
│  |  |  ├─ task.start({ name: `Migrating VM ${vmId} back to host ${hostId}`, hostId: string, hostName: string, vmId: string, vmName: string })
│  │  │  │  └─ task.end
│  │  │  └─ task.end
│  │  └─ task.end
│  └─ task.end
└─ task.end
```

On a pool with an XOSTOR storage, the run only goes on while LINSTOR is healthy: every node online, every volume up to date. It is checked once before any host is updated or any LINSTOR service restarted, and a pool which is not healthy is refused. The backup schedules, the load balancer and WLB are already disabled by then: they are restored when the run is refused. The LINSTOR tasks above only exist on such a pool: the run waits for LINSTOR after it restarted its services, and after each host is back from its reboot, before the next one is evacuated. A resumed run starts with the same wait instead of the check. The capacity of the storage pools is not part of it. A host whose `linstor-manager` plugin has no health check is not checked.

On a pool with a TWINSTOR SR, the run only takes a host down while TWINSTOR advertises both copies of the data in sync. It reads what the pool master publishes in the `other_config` of the SR, `twinstor-synced=true` and `twinstor-storage-state=synced`, both, with a current `twinstor-updated-at` heartbeat, and the `twinstor-alive` heartbeat of the daemon of each host. TWINSTOR rewrites both heartbeats every minute: one is current when it changed since the last state the run accepted or, with no such state, when it is less than 150 seconds old on the clock of the pool master. A `twinstor-schema` other than `1` fails the run.

It is checked once before anything is changed, and a pool which is not in sync is refused: this is the `twinstorSync` check of the precheck. The TWINSTOR tasks above only exist on such a pool: the run waits for the storage before each reboot, and after each host is back from its reboot, the last one included, before the next one is evacuated or HA is restored. After a reboot, only a state published once the host is back counts, since the host may have written one more heartbeat on its way down. A resumed run starts with that wait instead of the check. Each wait lasts at most `xapiOptions.twinstorSyncTimeout`, 30 minutes by default; its `twinstorState` property says what it waits for, and its `progress` follows the resync.

TWINSTOR enables a host which stays disabled for 5 minutes with healthy storage, unless the host has `MAINTENANCE_MODE=true` in its `other_config`. The run sets it, with `xo:rpuMaintenanceMode=true`, on each host it evacuates, and removes both once the host runs its new agent, or when the run fails. A host updated and not rebooted keeps them: the run leaves it disabled until a resume reboots it. A `MAINTENANCE_MODE` set by an operator is left alone, and one a run left on a host which is enabled again is removed by the next run.

The check covers the replication of the data as TWINSTOR advertises it, nothing more: it does not see the other conditions TWINSTOR reports on a host, such as writes acknowledged by a single host while the hosts were disconnected and not reconciled yet, or a storage target which stopped answering. Check `twinstor status` on both hosts before starting a rolling run.

The same verdict guards the other operations which take a host of such a pool down: `host.restart`, with or without `suspendResidentVms`, `host.stop`, and the REST actions `clean_reboot`, `smart_reboot` and `clean_shutdown`. They cannot wait like a rolling run, so they refuse with an `incorrect state` on `twinstorStorageState`, whose `actual` says why. `bypassTwinstorCheck` goes ahead anyway; it defaults to `force` for `host.restart` and `clean_reboot`, to `false` otherwise. XO 5 asks for a confirmation and sets it. A reboot or a shutdown checks again once the host is evacuated, and puts the host back in service if it refuses then; a smart reboot checks once. The emergency shutdowns are never refused. The host shutdown of a load balancer density plan is refused too, with no bypass: the plan logs it and tries again on its next run.

If the load balancer was loaded before the rolling pool update, its cooldown and re-enablement are reported as a separate root task. This task starts during cleanup after either success or failure, so its delay does not extend the rolling pool update task. If rolling pool updates overlap or another starts during the cooldown, the load balancer stays disabled and a fresh cooldown starts after the last update ends.

```
task.start({ name: 'Waiting before re-enabling the load balancer', objectId: string, poolId: string, poolName: string })
└─ task.end
```
