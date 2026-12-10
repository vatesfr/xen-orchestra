---
sidebar_label: Repair a broken chain
sidebar_position: 8.5
---

# Repair a broken incremental backup chain

An [incremental backup](./backup-types/incremental_backups.md) is a chain: one key backup, then deltas that each depend on the previous one. _Key_ is the current term: older versions, and settings such as **Force full backup** or **Full backup interval**, call it a _full_ backup. If a disk file of the chain is missing or unreadable on the backup repository (BR), no restore point after it can be restored.

:::tip
A [full backup interval](./backup-types/incremental_backups.md#key-backup-interval) caps the length of a chain, and so the number of restore points one broken file can take down, at the cost of a regular full export.
:::

This procedure only uses the XO web interface and its REST API, so it also works on an [air-gapped](../airgap.md) XOA.

:::warning
Never delete, move or rename files on the BR by hand: that is how chains break.
:::

## In short

1. Read the job log to find the broken restore points.
2. Run the job once: in most cases, XO repairs the chain by itself.
3. If it doesn't, delete the broken restore points (from the break up to the next key backup),
4. then force a full backup of the VM, by deleting the job's snapshot on it, to start a new chain.
5. Check that the new chain restores.

## Before you start

- **An admin account**, and an [authentication token](../automation/restapi.md#creation) for the REST calls.
- **Healthy storage**: fix a BR that is full, read-only or disconnecting first.
- **Your XO version** (_About_ page in XO 5):
  - 6.9.0 or later is needed for [option A](#clean) of step 3
  - 6.10.0 fixes merges that fail at every run: if you are older, [upgrade](../getting-started/updater.md) first if you can
- **An XO Proxy**, if the BR uses one, at the same release as the XOA.

## 1. Read the job log {#identify}

In XO 5, open **Backup → Overview**, then the log of the last run (the button next to the schedule's **Run** button). The _Clean VM directory_ task of the VM lists what is broken:

<UiDetail src="/img/xo5/backup-log-broken-chain.png" alt="Log of a backup run: the Clean VM directory task of the VM shows the warnings disk broken: parent missing or broken, disk file missing, incremental backup is incomplete, disk check error and parent disk is missing; the run then ends with Type: full" width={600} />

| warning                                                                 | before XO 6.5.0                              | meaning                     |
| ----------------------------------------------------------------------- | -------------------------------------------- | --------------------------- |
| `parent disk is missing`, `disk broken: parent missing or broken`       | `parent VHD is missing`                      | a delta lost its parent     |
| `failed to open disk`, `disk check error`                               | `VHD check error`                            | a disk is unreadable        |
| `incremental backup is incomplete`, `disk file missing`                 | `some VHDs linked to the backup are missing` | a restore point lost a disk |
| `merge chain lost disks before its cleanup step…`, `orphan merge state` | `orphan merge state`                         | a merge was interrupted     |

The file name in a warning is the date of its backup: `20261130T220012Z.vhd` is the run of 30 November 2026 at 22:00:12 UTC. The restore points from that date up to the next key backup are broken: a key backup starts a new chain, which the break doesn't reach.

:::tip
Download the log first (the buttons at the top of the log window copy or download it): it is what Vates support needs if you open a ticket.
:::

## 2. Run the job once {#run}

Every run of an incremental backup job starts with this _Clean VM directory_ check, and repairs what it finds:

- it deletes the restore points whose chain is broken
- when no valid restore point is left to build on, the run exports a full backup (`Type: full` at the bottom of the log above), which starts a new chain

The run still ends successfully. So click the schedule's **Run** button, or wait for the next scheduled run, then check its log:

- **no warning anymore** in the next run's _Clean VM directory_ task: the chain is repaired, go to [step 5](#verify)
- **otherwise** (the run fails, the warnings come back, or a restore fails while the log shows no warning): go on with step 3

## 3. Delete the broken restore points {#clean}

First, in **Backup → Overview**, disable every schedule of the job and wait for a run in progress to end: a run could otherwise add a delta on top of the broken chain.

### Option A: let XO find them (XO 6.9.0 and later)

To find the ID of the BR, open it in XO 6 (**Administration → Backup & Replication → Backup repositories**): it is its **UUID**. The first call below is a dry run: with `merge` and `remove` disabled, XO only reports. The second cleans for real:

<Terminal shell title="clean one VM's backups through the REST API">{`TOKEN=KQxQdm2vMiv7jBIK0hgkmgxKzemd8wSJ7ugFGKFkTbs
XO=https://xoa.example.org
BR=c4284e12-37c9-7967-b9e8-83ef229c3e03
curl -X POST -b authenticationToken=$TOKEN -H 'Content-Type: application/json' -d '{"vmUuid":"9d0d04f7-bb1f-8292-3294-17c6371827c5","merge":false,"remove":false}' "$XO/rest/v0/backup-repositories/$BR/actions/reclaim-space"
curl -X POST -b authenticationToken=$TOKEN -H 'Content-Type: application/json' -d '{"vmUuid":"9d0d04f7-bb1f-8292-3294-17c6371827c5"}' "$XO/rest/v0/backup-repositories/$BR/actions/reclaim-space"`}</Terminal>

- `vmUuid` is the UUID of the VM (also the name of its folder in `xo-vm-backups/`); it works for a VM deleted from the pool too.
- Each call answers a `taskId`: once the task has ended, `GET /rest/v0/tasks/<taskId>` lists the `warnings` of [step 1](#identify).
- The real run deletes the broken restore points and the files nothing uses anymore, and finishes or drops interrupted merges. Valid restore points are kept.

### Option B: from the interface (any version)

1. In XO 5, open **Backup → Restore**, find the VM, then click its red **Delete backups…** button (the trash icon).

   <UiDetail src="/img/xo5/restore-health-check.png" alt="The Backup → Restore view: each VM row ends with three buttons, Restore health check (check mark), Restore (arrow) and Delete backups (trash)" width={620} />

2. Select the restore points from the date of the break up to the last one before the next key backup (the newest one if there is none), keep **Free delta disk space now** enabled, then click **OK**:

   <UiDetail src="/img/xo5/delete-vm-backups.png" alt="The Delete backups modal: the two most recent restore points, both differencing, are selected; the two key backups below are not; Free delta disk space now is enabled" width={600} />

## 4. Force a full backup {#full}

The check of step 2 reads the headers of the disks, not their data: when the data of a disk is corrupted, the next delta would still build on it. A full backup starts a new chain that depends on nothing.

### Option A: delete the job's snapshot on the VM (this VM only)

A delta is built on the snapshot the job left on the VM at its previous run. Without it, the next run exports a full backup of this VM, and of this VM only:

1. In XO 6, open the VM, then its **Snapshots** tab.
2. For each snapshot named `[XO Backup <job name>] <VM name>`, open its **⋯** menu, then click **Delete**:

   <UiDetail src="/img/xo6/vm-snapshot-delete.png" alt="The Snapshots tab of a VM in XO 6: the actions menu of the snapshot [XO Backup Nightly delta backup] KAN-qa-reference is open, with Revert VM here and Delete" width={620} />

   A job can leave more than one snapshot on the VM: delete them all, or the next run builds on the one left.

3. Enable the job's schedules again, and run it (or wait for its next run).
4. In the log, check `Type: full` at the bottom.

This works for backup jobs. An incremental replication job can also build on a snapshot left by another job, so it may still export a delta.

### Option B: force a full backup of every VM of the schedule

When several VMs of the job need a new chain:

1. In **Backup → Overview**, edit the job. In its **Schedules** panel, click the edit (pencil) button of the schedule:

   <UiDetail src="/img/xo5/backup-schedule-list.png" alt="The job edit page: the Schedules panel lists each schedule with its state, cron pattern, timezone, Force full backup setting and retention, and an edit button" width={700} />

2. Check **Force full backup**, then click **OK** and save the job:

   <UiDetail src="/img/xo5/create-backup-schedule.png" alt="The Schedule form: name, retention, then the Health check and Force full backup checkboxes above the month/day/hour/minute pickers" width={480} />

3. Back in **Backup → Overview**, enable this schedule and click its **Run** button.
4. In the log, check `Type: full` at the bottom.
5. **Uncheck Force full backup** again, or every run stays a full.
6. Enable the other schedules of the job again.

The BR needs room for one more full backup: the valid restore points of the old chain stay until retention removes them.

## 5. Check that the new chain restores {#verify}

- In **Backup → Restore**, find the VM, click its **Restore health check** button (the check mark, see [step 3](#clean)), then pick the newest restore point and an SR.
- To check every future run, enable [Health check](./backup-features-and-settings.md#backup-health-check) on the schedule.

## Special cases

- **A merge fails at every run** (for example with `ENOENT`): fixed in XO 6.10.0. [Upgrade](../getting-started/updater.md) the XOA and its proxies, then start over. If you can't, contact Vates support with the log before touching any file.
- **[Immutable BR](./scale-and-security/immutability.md)**: protected files can't be deleted before their protection ends, so the broken restore points stay until then. Steps 4 and 5 still give you a healthy chain right away.
- **[S3 Object Lock](./scale-and-security/object-lock.md)**: deleting doesn't fail: the broken restore points disappear from XO, but the bucket keeps a locked copy of their files, billed until its retention ends.
- **Incremental replication**: the chain lives on the target SR, see [Could not find the base VM](./backup_troubleshooting.md#could-not-find-the-base-vm).
