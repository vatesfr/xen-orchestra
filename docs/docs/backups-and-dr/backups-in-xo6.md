---
sidebar_position: 3
---

# Backups in XO 6

XO 6 puts backup health where you look every day: on the dashboards. It is also where you create, edit and follow your backup jobs, and manage your backup repositories, archives and proxies, in **Administration → Backup & Replication**. Restoring a backup is still done in XO 5 (see [XO 6 and XO 5](../whats-new/xo6vsxo5.md)).

## Backup health on the dashboard

The Xen Orchestra dashboard dedicates three panels to data protection:

- **Backup jobs status**: how the runs of the last 7 days went.
- **Backup jobs issues**: jobs whose last 3 runs need attention.
- **VMs protection**: how many VMs are covered by at least one backup job, and how many are not protected at all.

<UiShot light="/img/xo6/dashboard-light.png" dark="/img/xo6/dashboard-dark.png" alt="The dashboard, with backup health panels at the bottom" url="https://your-xo/v6/#/dashboard" />

## Backup & Replication in the administration menu {#the-backups-view}

Open the **Administration** tab of the sidebar: its **Backup & Replication** section gathers everything about backups, in five tabs. It replaces the former **Backups** tab of the Xen Orchestra level.

- [**Jobs**](#backup-jobs): your backup jobs.
- [**Archives**](#backup-archives): the backups stored on your backup repositories.
- **Backup repositories**: create, edit and follow your [backup repositories](./backup-features-and-settings.md#remotes).
- **Logs**: the runs of all your backup jobs.
- **Proxies**: your [backup proxies](./scale-and-security/proxy.md#manage-proxies-in-xo-6).

Only administrators see the **Administration** tab.

### Backup jobs

The **Jobs** tab lists your backup jobs, with their mode (rolling snapshot, incremental backup, full backup and so on), the outcome of their last 3 runs, and their schedules. Click **New** to create a VM backup, mirror or metadata backup job.

Each job opens on its own page, with these tabs:

- **Logs**: the execution history.
- **Configuration**: the settings of the job.
- **Backed up VMs**: the VMs covered by the job (VM backup jobs only).
- **Backup targets**: the backup repositories and storage repositories the job writes to.

From this page, or from the side panel of the job, you can edit, run, enable, disable, duplicate and delete the job.

:::note
A job created in XO 6 has a single schedule. A job with several schedules cannot be edited in XO 6: edit it in XO 5, or split it into one job per schedule.
:::

### Backup archives

The **Archives** tab has three lists: **VMs**, **XO config** and **Pool metadata**. Each archive has a detail page, with its date, type, job and backup repository, and its disks for a VM backup.

From these lists, you can:

- **Run a health check** on a VM archive: XO restores the VM on the storage repository you choose and starts it, to make sure that the backup can be restored. See [Backup health check](./backup-features-and-settings.md#backup-health-check).
- **Delete** one or several archives. A deleted archive cannot be recovered.

## Per-VM protection

Every VM dashboard answers the question "is this VM protected?" directly:

- **Last 3 backup runs** with the protection status. A VM in no active backup job is flagged, with a link to configure a job for it.
- **Last 3 backup archives** available for restore.
- **Last replication** date, when the VM is covered by a replication job.

The **Backups** tab of the VM lists the jobs covering that specific VM.

<UiShot light="/img/xo6/vm-dashboard-light.png" dark="/img/xo6/vm-dashboard-dark.png" alt="A VM dashboard, with protection status and backup panels" url="https://your-xo/v6/#/vm/…/dashboard" />

## Abort a running backup job

A running backup, replication or mirror backup job can be aborted from XO 6, in the same two steps as [from XO 5](./backup-features-and-settings.md#abort-a-running-backup-job). On the job's page, open the **Logs** tab, select the run in progress and follow the link of its **Task** row: the side panel of that `backup run` task offers two actions, each asking for confirmation first.

1. **Abort**: the job starts no new step and its transfers stop, but its cleanup still runs. The job then ends as interrupted.
2. **Stop cleanup now**, once the job is aborted: the job ends as soon as possible. The snapshots, old backups and unfinished merges the cleanup would have removed are left in place: the next run of the job cleans them and reclaims their space.

Metadata backup jobs cannot be aborted: both actions are disabled on their runs.

## What is still in XO 5

Restoring a backup, [sequences](./backup-features-and-settings.md#sequences), editing a job with several schedules and deploying a proxy are done in XO 5, and are documented in the [XO 5 backup documentation](./backup-features-and-settings.md). Both interfaces work on the same jobs, repositories and archives: what you change in one is immediately visible in the other.
