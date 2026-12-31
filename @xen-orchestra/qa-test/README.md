<!-- DO NOT EDIT MANUALLY, THIS FILE HAS BEEN GENERATED -->

# @xen-orchestra/qa-test

> XenOrchestra QA Test Suite

## Usage

# @xen-orchestra/qa-test

End-to-end QA test suite for Xen Orchestra. Tests core features (VM, backup, export) against a real XO instance.

## Prerequisites

- Node.js >= 24 (required for `await using` and `--env-file-if-exists`)
  - **Workaround**: Engine constraint in `package.json` temporarily downgraded to >=22
    - QA test suite, isolated from the main repo build
    - Avoids installation failures on Node 22
    - TODO: Revert to >=24 once XOA officially uses Node 24
- A running Xen Orchestra instance (REST API + WebSocket)
- A reference VM to clone for tests
- An available Storage Repository
- ~20 GB of disk space on the XO server for backups

## Installation

From the monorepo root:

```bash
yarn install
```

## Configuration

Copy the example file and fill in the values:

```bash
cp .env.example .env
```

### Variables

All variables are required. The test suite fails immediately if any are missing.

| Variable                 | Description                                                                                                                                                                                | Example                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| `HOSTNAME`               | XO instance URL                                                                                                                                                                            | `http://10.1.4.216:9000`      |
| `USERNAME`               | XO user                                                                                                                                                                                    | `admin@admin.net`             |
| `PASSWORD`               | XO password                                                                                                                                                                                | `admin`                       |
| `REFERENCE_VM_ID`        | UUID of the VM to clone for tests                                                                                                                                                          | `61c24db9-262d-...`           |
| `SR_ID`                  | UUID of the Storage Repository, also used as the restore target                                                                                                                            | `8aa2fb4a-143e-...`           |
| `VM_PREFIX`              | Test VM name prefix                                                                                                                                                                        | `TST`                         |
| `BACKUP_REPOSITORY_NAME` | Backup repository name in XO                                                                                                                                                               | `Test backup QA`              |
| `BACKUP_REPOSITORY_URL`  | `@xen-orchestra/fs` URL for the test backup remote. For `file://` remotes the path must contain `test`, `qa`, or `tmp/xo`. Any supported backend works (`s3://`, `nfs://`, `azure://`, …). | `file:///tmp/xo-test-backups` |
| `VHD_EXPORT_PATH`        | VHD/XVA export directory (must contain `test`, `qa`, or `tmp/`)                                                                                                                            | `/tmp/xo-test-exports`        |

The following are required only for mirror backup tests (`qa:mirror`):

| Variable                             | Description                                                                                              | Example                      |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `MIRROR_DESTINATION_REPOSITORY_NAME` | Mirror destination repository name                                                                       | `Test mirror QA`             |
| `MIRROR_DESTINATION_REPOSITORY_URL`  | `@xen-orchestra/fs` URL for the mirror destination. Same backend flexibility as `BACKUP_REPOSITORY_URL`. | `file:///tmp/xo-test-mirror` |

The following are optional, for the VM folder lock tests (`qa:backup:lock`), which skip a backend whose URL is unset.
The machine running the suite must reach these repositories as XO does.

| Variable                       | Description                                   | Example                                                                           |
| ------------------------------ | --------------------------------------------- | --------------------------------------------------------------------------------- |
| `S3_BACKUP_REPOSITORY_NAME`    | S3 backup repository name in XO               | `Test backup QA S3`                                                               |
| `S3_BACKUP_REPOSITORY_URL`     | `@xen-orchestra/fs` URL of an S3 bucket       | `s3://<access key>:<secret key>@<host>/<bucket>/<directory>`                      |
| `AZURE_BACKUP_REPOSITORY_NAME` | Azure backup repository name in XO            | `Test backup QA Azure`                                                            |
| `AZURE_BACKUP_REPOSITORY_URL`  | `@xen-orchestra/fs` URL of an Azure container | `azure://<account>:<key>@<account>.blob.core.windows.net/<container>/<directory>` |

The following are optional, for load tests (disk churn via SSH). Leave `TEST_VM_SSH_KEY` unset
to let `ssh` fall back to its own default identity files / `ssh-agent`:

| Variable           | Description                                                                                                 | Example         |
| ------------------ | ----------------------------------------------------------------------------------------------------------- | --------------- |
| `TEST_VM_SSH_USER` | SSH user on the load-test VMs (default `root`)                                                              | `root`          |
| `TEST_VM_SSH_KEY`  | Path to the private key matching a public key already authorized on `REFERENCE_VM_ID` (e.g. via cloud-init) | `~/.ssh/qa_key` |

> **Safety**: for `file://` remotes the path component of the URL must contain `test`, `qa`, or `tmp/xo` to prevent accidental deletion of production data. Non-local remotes (`s3://`, `nfs://`, …) skip this local-path check — cleanup is delegated to the XO API.

## Logging

Console output defaults to `info` level. Two env variables control verbosity:

| Variable      | Description                               | Example            |
| ------------- | ----------------------------------------- | ------------------ |
| `DEBUG`       | Enable debug logs for matching namespaces | `DEBUG='qa:*'`     |
| `DEBUG_LEVEL` | Override the default console log level    | `DEBUG_LEVEL=warn` |

All debug-level logs are also written to a temp file at startup regardless of `DEBUG`. The path is printed to stderr:

```
[qa-test] debug log: /tmp/xo-qa-test-1715000000000.log
```

Log namespaces follow the pattern `qa:<suite>[:<variant>]`:

| Namespace                    | Test file                                   |
| ---------------------------- | ------------------------------------------- |
| `qa:infrastructure`          | `tests/infrastructure.test.js`              |
| `qa:backup:base`             | `tests/backup.test.js`                      |
| `qa:backup:nbd`              | `tests/backup.nbd.test.js`                  |
| `qa:backup:combined`         | `tests/backup-replication-combined.test.js` |
| `qa:backup:lock`             | `tests/backup.lock.test.js`                 |
| `qa:mirror`                  | `tests/backup-mirror.test.js`               |
| `qa:export`                  | `tests/export.vhd.test.js`                  |
| `qa:vif-trunks`              | `tests/vif-trunks.test.js`                  |
| `qa:load:backup:delta`       | `scripts/backup-load-delta.mjs`             |
| `qa:backup:live-mount-proxy` | `tests/backup.live-mount-proxy.test.js`     |
| `qa:bench:live-mount-proxy`  | `scripts/live-mount-proxy-bench.mjs`        |

## Running tests

All tests (sequential):

```bash
yarn workspace @xen-orchestra/qa-test qa
```

### Individual test suites

```bash
yarn workspace @xen-orchestra/qa-test qa:infrastructure   # Connectivity and configuration
yarn workspace @xen-orchestra/qa-test qa:vm                # VM lifecycle (clone, start, stop, delete)
yarn workspace @xen-orchestra/qa-test qa:backup            # Full and delta backup
yarn workspace @xen-orchestra/qa-test qa:backup:nbd        # Backup with NBD protocol
yarn workspace @xen-orchestra/qa-test qa:backup:combined   # Advanced scenarios (replication + backup)
yarn workspace @xen-orchestra/qa-test qa:backup:lock       # VM backup folder lock (S3 and Azure only)
yarn workspace @xen-orchestra/qa-test qa:export            # VHD/XVA export and restoration
yarn workspace @xen-orchestra/qa-test qa:vif-trunks        # VIF VLAN filtering (needs xapi >= 26.1.16)
```

`qa:backup:lock` locks the backup folder of its test VM itself, from the machine running the suite, and checks that
a backup of the VM fails while the folder is locked, and that XO releases its own lock at the end of a backup. It runs
once per repository set in `S3_BACKUP_REPOSITORY_URL` and `AZURE_BACKUP_REPOSITORY_URL` (see above), and skips on an
S3 bucket which XO does not lock (Object Lock).

### Live mount through a proxy

```bash
yarn workspace @xen-orchestra/qa-test qa:backup:live-mount-proxy   # needs PROXY_ID and PROXY_BACKUP_REPOSITORY_URL
```

`qa:backup:live-mount-proxy` backs up the test VM to a repository linked to the proxy `PROXY_ID` (named
`PROXY_BACKUP_REPOSITORY_NAME`, which must not contain the name of the default repository: lookups match on a
substring), then live mounts a
disk of that backup through the proxy, directly and during a restore, and unmounts it. With
`LIVE_MOUNT_EXPECTED_ERROR` set (a regular expression), it checks instead that every mount fails with that error,
reported as is in the API answer and in the restore log, and that nothing is left behind.

The bench runs that suite against a proxy started from this checkout, one scenario after the other:

```bash
yarn workspace @xen-orchestra/qa-test qa:bench:live-mount-proxy -- --scenario nominal --scenario unreachable-iscsi
```

| Scenario            | Proxy configuration                  | What the suite expects                                              |
| ------------------- | ------------------------------------ | ------------------------------------------------------------------- |
| `nominal`           | defaults                             | mounts succeed, a host of another pool is refused with a XAPI error |
| `unreachable-iscsi` | `iscsi.advertisedAddress` unroutable | the host cannot reach the iSCSI target (login times out)            |
| `closed-iscsi-port` | `iscsi.bindAddress = 127.0.0.1`      | the host cannot reach the iSCSI target (connection refused)         |

For each scenario the proxy is registered in XO, the suite runs with `PROXY_ID` set, the proxy is unregistered and
stopped, and the lines of its output about the mounts are printed. Its full output, its configuration and its data
are kept under `--output-dir` (default `bench-results/live-mount-proxy/<scenario>/`). The proxy runs as the current
user, so `PROXY_BACKUP_REPOSITORY_URL` must point to a repository that user can read and write; `--keep-proxy` leaves
the last one running and registered, to inspect it.

### Test subsets

```bash
yarn workspace @xen-orchestra/qa-test qa:backup:combined:cycle  # Full Cycle only
yarn workspace @xen-orchestra/qa-test qa:export:vhd             # VDI VHD export only
yarn workspace @xen-orchestra/qa-test qa:export:xva             # XVA export only
yarn workspace @xen-orchestra/qa-test qa:export:restore         # Restoration only
yarn workspace @xen-orchestra/qa-test qa:backup:base:restore    # Full backup, bit-to-bit restore only
```

### Restore integrity

A health check proves only that a restored VM boots. It reads the blocks on the boot path and
nothing else, so a restore that returns a _secondary_ disk empty — or with blocks at the wrong
offset — passes it: the OS comes up regardless.

Two suites therefore validate content instead of bootability:

| Suite                    | Transport | Mode                      | Export format   |
| ------------------------ | --------- | ------------------------- | --------------- |
| `qa:backup:base:restore` | plain     | full                      | n/a (XVA)       |
| `qa:backup:nbd`          | NBD       | delta (1 full + 2 deltas) | vhd, then qcow2 |

Each restores the last backup onto `SR_ID` and streams a raw export of **every** disk of the
restored VM against the snapshot the run captured, comparing byte for byte (see
`utils/diskComparisonUtils.js`). Disks are paired by their position on the VBD bus, since a restore
rewrites VDI names.

#### Export format

Which disk reader an incremental backup uses — `XapiVhdStreamSource` or `XapiQcow2StreamSource` —
normally follows the SR's `image-format`, so a pool with one kind of SR would only ever cover one of
the two. The `exportFormat` job setting overrides that: XAPI emits whichever format is requested, and
what is under test is our consumption of the stream, not XAPI's conversion. The NBD suite therefore
runs its whole sequence once per format.

This applies to incremental backups only. A full backup is an XVA produced by `VM_export` and never
reads a VDI in vhd or qcow2 form, so the setting is a no-op there.

### Load tests

Unlike the suites above, load tests are standalone scripts (not `node --test` files): they clone a
fleet of VMs from `REFERENCE_VM_ID`, churn their disks over SSH between runs, and repeatedly execute
one backup job spanning the whole fleet — measuring total job duration (export + merge/cleanup) per
run to help answer questions like "what's the optimal concurrency/retention for my setup?".

```bash
yarn workspace @xen-orchestra/qa-test qa:load:backup:delta -- \
  --vms 16 --concurrency 4 --churn-percent 5 --runs 10 --retention 3
```

| Flag              | Default                        | Description                                                                                                                                                              |
| ----------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--vms`           | `4`                            | Number of VMs cloned from `REFERENCE_VM_ID` into the fleet                                                                                                               |
| `--concurrency`   | `2`                            | Job's `concurrency` setting — how many VMs export in parallel; also bounds fleet clone/boot and per-run churn parallelism                                                |
| `--churn-percent` | `5`                            | % of each VM's primary disk overwritten with fresh data before every run                                                                                                 |
| `--runs`          | `5`                            | Number of backup runs                                                                                                                                                    |
| `--retention`     | `2`                            | Job's `exportRetention` — restore points kept before a merge is triggered. Set `< runs` or no merge ever fires                                                           |
| `--repositories`  | `BACKUP_REPOSITORY_NAME`       | Comma-separated backup repository name(s) to write to. The default name is auto-created from `BACKUP_REPOSITORY_URL` if missing; any other name must already exist in XO |
| `--output-dir`    | `load-test-results/<jobName>/` | Where per-run JSON logs and `summary.json` are written                                                                                                                   |
| `--keep`          | off                            | Skip all cleanup — fleet, job, schedule and backups are left in place                                                                                                    |
| `--keep-backups`  | off                            | Delete only the fleet VMs; leave the job, schedule and backup data in place (e.g. to inspect a dedup backend's on-disk state afterward)                                  |

Requires `SR_ID` (used to restore the latest backup of one fleet VM at the end of the run, validating
the chain is actually restorable) and optionally `TEST_VM_SSH_USER`/`TEST_VM_SSH_KEY` (see above).

Each run's full backup log is written to `<output-dir>/run-<n>.json`; `summary.json` has per-run
timing/throughput plus fleet-wide totals — feed either back for analysis the same way as any other
backup log dump.

### Demo (quick connectivity check)

```bash
yarn workspace @xen-orchestra/qa-test demo
```

## Architecture

```
@xen-orchestra/qa-test/
├── index.js                  # Entry point (connectivity demo)
├── backup.config.js          # Backup job configuration generator
├── client/
│   ├── dispatchClient.js     # Central hub: orchestrates connections and handlers
│   ├── restApiClient.js      # HTTP REST API client
│   ├── xoLibClient.js        # WebSocket connection via xo-lib (writes not in REST)
│   ├── cleanupClient.js      # Automatic test resource cleanup
│   ├── FilterBuilder.js      # REST API filter builder
│   └── requests/             # Specialized handlers per resource
│       ├── abstract.js       #   Base class (generic CRUD)
│       ├── vm.js             #   VMs (clone, start, stop, export)
│       ├── backup.js         #   Backup jobs
│       ├── backupLog.js      #   Backup logs
│       ├── misc.js           #   Backup repositories
│       ├── sr.js             #   Storage Repositories
│       └── vdi.js            #   Virtual Disk Images
├── tests/
│   ├── setup.js              # Shared setup/teardown (clone VM, create repository)
│   ├── infrastructure.test.js
│   ├── vm.test.js
│   ├── backup.test.js
│   ├── backup.nbd.test.js
│   ├── backup-replication-combined.test.js
│   └── export.vhd.test.js
├── utils/
│   ├── index.js              # Assertions and utilities (waitUntil, scheduling)
│   ├── backupUtils.js        # Backup validation utilities
│   ├── exportUtils.js        # VHD/XVA integrity validation
│   ├── resourceTracker.js    # Resource tracking for automatic cleanup
│   ├── vmChurn.js            # SSH-based disk churn for load tests
│   └── fleetUtils.js         # Clone/boot a fleet of VMs for load tests
└── scripts/
    ├── test-backup-and-purge.js   # Standalone script: backup + purge E2E
    ├── test-purge-backups.js      # Standalone script: purge diagnostics
    └── backup-load-delta.mjs      # Load test: delta backup on a cloned VM fleet
```

### Dispatch pattern

The `DispatchClient` is the main entry point. It orchestrates:

- **REST API** (`restApiClient`) for reads (GET) and the writes it supports, e.g. creating, updating, deleting and running backup jobs and schedules
- **WebSocket** (`xoLibClient` via `xo-lib`) for the writes not yet exposed by the REST API (JSON-RPC calls)

Each handler in `requests/` extends `AbstractRequest` which provides generic CRUD operations with a REST-first approach.

### Test lifecycle

1. **Setup** (`tests/setup.js`): connect to XO, clone reference VM, create backup repository
2. **Run**: each `*.test.js` file uses `setup()` and `teardown()`
3. **Teardown**: automatic deletion of all tracked resources (VMs, jobs, schedules)

The `ResourceTracker` ensures no test resource is left orphaned after execution.

## ESLint

The local `.eslintrc.cjs` configures:

- `@babel/eslint-parser` to support `await using` syntax (Explicit Resource Management)
- `sourceType: 'module'` (root ESLint defaults to `sourceType: 'script'`)

## Contributions

Contributions are _very_ welcomed, either on the documentation or on
the code.

You may:

- report any [issue](https://github.com/vatesfr/xen-orchestra/issues)
  you've encountered;
- fork and create a pull request.

## License

[AGPL-3.0-or-later](https://spdx.org/licenses/AGPL-3.0-or-later) © [Vates SAS](https://vates.fr)
