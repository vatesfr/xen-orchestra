---
sidebar_position: 3
---

# Backups in XO 6

XO 6 puts backup health where you look every day: on the dashboards. Since XO 6.12, you can also create and edit backup jobs, manage backup archives and proxies from XO 6; restoring is still done in XO 5 (see [XO 6 and XO 5](../whats-new/xo6vsxo5.md)).

## Backup health on the dashboard

The Xen Orchestra dashboard dedicates three panels to data protection:

- **Backup jobs status**: how the runs of the last 7 days went.
- **Backup jobs issues**: jobs whose last 3 runs need attention.
- **VMs protection**: how many VMs are covered by at least one backup job, and how many are not protected at all.

<UiShot light="/img/xo6/dashboard-light.png" dark="/img/xo6/dashboard-dark.png" alt="The dashboard, with backup health panels at the bottom" url="https://your-xo/v6/#/dashboard" />

## The Backups view

The **Backups** tab at the Xen Orchestra level lists your backup jobs, with their mode (rolling snapshot, delta, full and so on), the outcome of their last 3 runs, and their schedules. Each job opens on its own page with four tabs: **Logs** (the execution history), **Configuration**, **Backed up VMs** and **Backup targets**. From the job page, you can also edit, run, enable or disable, duplicate and delete the job.

<UiShot light="/img/xo6/backup-jobs-light.png" dark="/img/xo6/backup-jobs-dark.png" alt="The backup jobs list" url="https://your-xo/v6/#/backups" />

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

## Where the rest lives

In XO 6, **Administration > Backup & Replication** also gathers:

- **Backup jobs**: create and edit VM backup, mirror and metadata jobs, health checks included. A job with several schedules can only be edited in XO 5.
- **Backup repositories**: create and edit them.
- **Backup archives**: the VM, XO configuration and pool metadata archives, each with a detail page. Delete archives, or run a health check to make sure an archive restores and boots on a storage repository.
- **Proxies**: their status, available updates and the jobs and repositories using them; edit, upgrade, force upgrade or delete them. Deploying a new proxy is still done in XO 5.

Restore and sequences are still managed in XO 5, and are documented in the [XO 5 backup documentation](./backup-features-and-settings.md). Everything you configure there is immediately reflected in the XO 6 views above.
