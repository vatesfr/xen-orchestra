# Permissions (RBAC)

An admin can do everything. Any other user can only do what their roles allow.

The server checks every request, and only returns the objects the user can read. There is nothing to filter in the UI. But seeing an object is not being allowed to use it: a visible object can still be restricted.

The UI must show the user what they cannot do, before they try.

This page is about the UI only. Roles, privileges and selectors are explained in the [RBAC user documentation](../../../docs/docs/security/user-management/rbac.md).

## Disabled or restricted?

An action that cannot run is in one of two states:

| State          | When                                                                        | What the user sees              |
| -------------- | --------------------------------------------------------------------------- | ------------------------------- |
| **Disabled**   | The action makes no sense right now: nothing selected, VM already running…  | A tooltip that gives the reason |
| **Restricted** | The action makes sense, but the user does not have the permission to run it | A "Permission required" tooltip |

A restricted action stays visible. Do not hide it.

## When do I have to do something?

| You add…                                                     | What to do                                                                   |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| A job (an action that calls the API)                         | [Restrict the job](#restrict-a-job)                                          |
| A button, a menu item or a bulk action that runs a job       | [Pass `isRestricted` to the component](#show-the-restriction)                |
| A button that opens a drawer, a modal or a page              | [Restrict the button with `cannot`](#restrict-an-action-without-a-job)       |
| A list of choices where each choice needs its own permission | [Restrict each choice with `cannot`](#restrict-an-action-without-a-job)      |
| An action or a link that only admins can use                 | [Use `requireAdmin` or `isAdmin`](#admin-only)                               |
| A component that runs an action on a native element          | Use the [`vRestricted` directive](../lib/directives/restricted.directive.md) |

## Restrict a job

Call `requirePrivilege` in `validate`. It throws a `JobRestrictedError` when the user does not have the privilege.

```ts
export const useXoVmStartJob = defineJob('vm.start', [xoVmsArg], () => {
  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    validate(isRunning, vms?: FrontXoVm[]) {
      if (isRunning) {
        throw new JobRunningError(t('job:vm-start:in-progress'))
      }

      if (!vms || vms.length === 0) {
        throw new JobError(t('job:vm-start:missing-vm'))
      }

      if (areVmsOperationPending(vms, VM_OPERATIONS.START)) {
        throw new JobRunningError(t('job:vm-start:in-progress'))
      }

      requirePrivilege({ resource: 'vm', action: 'start', objects: vms, knownFields: vmFields })

      if (notAllVmsAllowingOperation(vms, VM_OPERATIONS.START)) {
        throw new JobError(t('job:vm-start:bad-power-state'))
      }
    },
    // ...
  }
})
```

Check the privilege **as soon as you can**: right after the checks that give you the objects it needs. Here, the job cannot check a privilege on VMs before it knows there are VMs.

Check an operation already in progress on these objects (`JobRunningError`) before the privilege. `isRunning` is then `true` for every user while the VM starts, even when someone else started it, and the button shows it is busy.

`validate` stops at the first error. A user who is not allowed must see "Permission required" first. Otherwise they fix another reason, then find out they are not allowed anyway.

Do not use `canRun` to decide whether a UI element is shown. Test the state of the object instead: show "Start" when the VM is halted, not when the job can run.

A job that needs several privileges calls `requirePrivilege` once for each.

`useJobPrivilegeRequirement` is in `@/shared/composables/job-privilege-requirement.composable.ts`.

## Show the restriction

A job returns `isRestricted`. Pass it to the `restricted` prop of the component that runs the job.

```vue
<template>
  <VtsActionButton
    :disabled="!canStart"
    :restricted="isStartRestricted"
    :busy="isStarting"
    :hint="startErrorMessage"
    @click="start()"
  >
    {{ t('action:start') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
const {
  run: start,
  canRun: canStart,
  isRunning: isStarting,
  errorMessage: startErrorMessage,
  isRestricted: isStartRestricted,
} = useXoVmStartJob(() => [vm])
</script>
```

Keep `disabled` and `hint` as they are. A restricted job is also not runnable (`canRun` is `false`), and the component shows "Permission required" in place of the hint.

These components have a `restricted` prop: `UiButton`, `UiButtonIcon`, `UiLink`, `UiTabItem`, `MenuItem`, `VtsActionButton`, `VtsDeleteButton`, `VtsForgetButton` and `VtsTagSelect`.

In a `VtsActionsMenu` or a `VtsTableBulkActions`, set `restricted` on the action item:

```ts
const bulkActions = computed<ActionItem[]>(() => [
  {
    label: t('action:delete'),
    onClick: () => deleteBackupJobs(),
    disabled: !canDeleteBackupJobs.value,
    hint: deleteBackupJobsErrorMessage.value,
    restricted: isDeleteBackupJobsRestricted.value,
  },
])
```

A `MenuItem` with its own `v-tooltip` must not show it when restricted:

```vue
<MenuItem
  v-tooltip="!canDisableHost && !isDisableHostRestricted && disableHostErrorMessage"
  :disabled="!canDisableHost"
  :restricted="isDisableHostRestricted"
/>
```

A composable that wraps a job returns the restriction with the rest, named `is<Action>Restricted`:

```ts
return { deleteBackupJobs, canDeleteBackupJobs, isDeletingBackupJobs, isDeleteBackupJobsRestricted }
```

## Restrict an action without a job

Some buttons do not run a job when clicked: they open a drawer, a modal or a page. The user must know they are not allowed **before** they fill the form.

Use `cannot` from `useCurrentUserPrivileges`. It takes the same argument as `requirePrivilege`.

```ts
const { cannot } = useCurrentUserPrivileges()

const isCreateNetworkRestricted = computed(
  () =>
    cannot({ resource: 'pool', action: 'create:network', objects: pool.value, knownFields: poolFields }) ||
    cannot({ resource: 'network', action: 'create', objects: {} })
)
```

Check the same privileges as the job that runs at the end. The job still checks them too.

Use `cannot` the same way to restrict each choice of a list:

```ts
const hostItems = computed(() =>
  hosts.value.map(host => ({
    host,
    isRestricted: cannot({ resource: 'host', action: 'allow-vm', objects: host, knownFields: hostFields }),
  }))
)
```

In a select, pass the restriction to `option.restricted` of `useFormSelect`:

```ts
const { id, selectedValue } = useFormSelect(hosts, {
  option: {
    restricted: host => cannot({ resource: 'host', action: 'allow-vm', objects: host, knownFields: hostFields }),
  },
})
```

`useCurrentUserPrivileges` is in `@/modules/user/composables/use-current-user-privileges.composable.ts`.

## The privilege request

`requirePrivilege` and `cannot` take the same object:

| Property      | What it is                                                                              |
| ------------- | --------------------------------------------------------------------------------------- |
| `resource`    | The type of object: `'vm'`, `'host'`, `'pool'`, `'network'`…                            |
| `action`      | What the user wants to do with it: `'start'`, `'create:network'`, `'shutdown:clean'`…   |
| `objects`     | The object, or the array of objects, the action applies to                              |
| `knownFields` | The fields the front fetches for this resource: `vmFields`, `hostFields`, `poolFields`… |

- `resource` and `action` are typed. The actions of a resource are listed in `@xen-orchestra/acl/src/actions/<resource>.mts`. Nested actions are joined with `:`.
- With an array, the user needs the privilege on **every** object.
- To create an object, there is no object yet: pass `objects: {}` (and `knownFields: []` to `requirePrivilege`).
- `knownFields` is the `*Fields` constant exported by the collection of the resource. It is required by `requirePrivilege`.

### Which privilege does my action need?

Look at the endpoint the action calls. Its privileges are listed in the Swagger UI (`/rest/v0/swagger`), and in the `acl([...])` of the endpoint in `@xen-orchestra/rest-api`.

- Ask for the exact action of the endpoint, never its parent: `shutdown:clean`, not `shutdown`. A user who is only allowed `shutdown:clean` would be restricted. See [Action hierarchy](../../../docs/docs/security/user-management/rbac.md#action-hierarchy).
- An endpoint with no privilege is for admins only: use [`requireAdmin`](#admin-only).

### Why `knownFields`?

A privilege can have a [selector](../../../docs/docs/security/user-management/rbac.md#selectors): it then applies only to some objects, for example the VMs with a given tag. The front does not fetch every field of an object. If a privilege depends on a field the front does not have, the front cannot decide.

In that case, the action is **not** restricted, and the server decides. This is why the underlying function is named `maybeCan`.

## Admin only

For an action only admins can run, call `requireAdmin` in the job:

```ts
const { requireAdmin } = useJobPrivilegeRequirement()

// In `validate`
requireAdmin()
```

Without a job, use `isAdmin` from `useCurrentUserPrivileges`:

```ts
const { isAdmin } = useCurrentUserPrivileges()

const isCreatePrivateNetworkRestricted = computed(() => !isAdmin.value)
```

The pages under `/admin` are closed to non-admin users: the layout redirects them. A link to one of these pages must exist only for admins:

```ts
const logsRoute = computed(() =>
  isAdmin.value ? { name: '/admin/backup-job/[id]/logs' as const, params: { id: backupJob.id } } : undefined
)
```

## While the privileges are loading

Until the current user and their privileges are loaded, `cannot` returns `true`: everything is restricted. Nothing to handle on your side.

## Tests

In every test, an admin is logged in by default. Log in a non-admin user with `currentUserMock`:

```ts
it('is restricted for a user without the privilege to start the VM', () => {
  currentUserMock.logInUser()

  const job = mountStartJob()

  expect(job.isRestricted).toBe(true)
})

it('is not restricted for a user with the privilege to start the VM', () => {
  currentUserMock.logInUser([createPrivilege({ resource: 'vm', action: 'start' })])

  const job = mountStartJob()

  expect(job.isRestricted).toBe(false)
})
```

- On a job, assert `isRestricted`.
- On a component, assert the `restricted` prop it sets on the web-core component.

See [Mocking dependencies](../../web/docs/tests/mocking.md) for `currentUserMock`, and [Factories](../../web/docs/tests/factories.md) for `createPrivilege`.
