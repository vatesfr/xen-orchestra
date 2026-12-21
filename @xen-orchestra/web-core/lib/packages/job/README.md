# Job System Documentation

The Job System provides a type-safe way to manage asynchronous operations with built-in state handling and identity-based concurrency control.

## Core Concepts

- **Job**: An asynchronous operation with validation, state management, and concurrency control
- **Job Arguments**: Typed parameters that can be single values or arrays
- **Job Identity**: Values used to track concurrent executions of the same job

## Usage

### When to use argument identity?

You'll want to use a Job argument as identity when two different values means two different processes.

Let's imagine a job to save a document, which will take `id` and `content` as arguments.

Should the job be tracked by the document ID? Yes, because `isRunning` could be `true` for file A and `false` for file B.

Should the job be tracked by the document content? No, because `isRunning` should stay `true` for a specific file, even if the `content` value changes.

### Defining Job Arguments

```typescript
const userIdArg = defineJobArg<string>({
  identify: true, // Automatically use value as identity for primitive types
})

const itemsArg = defineJobArg<Item>({
  identify: item => item.id, // `Item` not being a primitive, we need to use a function to get its identity
  toArray: true, // this argument will always be converted to an array if needed
})

const forceArg = defineJobArg<boolean>({
  identify: false, // Don't track this argument for concurrency. Whether it to be true or false shouldn't affect the running state of the job
})
```

### Defining a Job

```typescript
const myJob = defineJob('processItems', [userIdArg, itemsArg, optionsArg], () => ({
  validate(isRunning, userId, items) {
    if (isRunning) {
      throw new JobRunningError('Items are being processed')
    }

    if (items.length === 0) {
      throw new JobError('No item to process')
    }

    if (!userId) {
      throw new JobError('User ID required')
    }

    // You can add your own running check to the internal one
    if (isProcessingItems(userId, items)) {
      throw new JobRunningError('Items are being processed')
    }

    if (!canProcessItems(userId, items)) {
      throw new JobRestrictedError('Permission required')
    }
  },
  run(userId, items, force) {
    // Job implementation
    return processItems(userId, items, force)
  },
}))
```

## Type System

### Argument Types

When defining a job argument with `defineJobArg<string>({ toArray?: false })`, then:

- the `defineJob`'s `run` handler will receive a `string`
- the `defineJob`'s `validate` handler will receive a `string | undefined`
- the generated `useJob` will receive a `MaybeRefOrGetter<string | undefined>`
- the `identify` function will receive a `string`: an `undefined` argument keeps `undefined` as its identity

When defining a job argument with `defineJobArg<string>({ toArray: true })`, then:

- the `defineJob`'s `run` handler will receive a `string[]`
- the `defineJob`'s `validate` handler will receive a `string[] | undefined`
- the generated `useJob` will receive a `MaybeRefOrGetter<MaybeArray<string | undefined>>`

### Using a Job

```typescript
// Define reactive arguments
const userId = ref()

const selectedItems = computed(() => props.selectedItems)

// Create job instance with destructured properties
const {
  run, // Execute the handler
  canRun, // A `boolean` computed
  errorMessage, // A `string | undefined` computed
  isRunning, // A `boolean` computed
  isRestricted, // A `boolean` computed
} = useMyJob(userId, selectedItems, false)
```

### Restricting a job

Throw a `JobRestrictedError` from `validate` when the user is not allowed to run the job. `isRestricted` is then `true`, and `canRun` is `false`.

`validate` stops at the first error it throws. Check the permission as soon as its arguments are there: `isRestricted` is then `true` whatever else prevents the job from running.

Throw your own `JobRunningError` before the permission check: `isRunning` then stays `true` for a user who is not allowed to run the job.

### Detaching a job from its caller

Called without arguments, `run` returns a promise you are meant to await. When the caller must stay
responsive instead — typically a modal confirmation handler, which keeps the overlay open until its
handler resolves — pass `{ detached: true }`: the job starts on its own, `run` returns nothing, and
any failure is logged. The progress is reported by `isRunning`, usually through the `busy` state of
the button that opened the modal.

```typescript
const { run } = useMyJob(userId, selectedItems)

// The modal closes right away, the job keeps running
open({ events: { onConfirm: () => run({ detached: true }) } })
```

Whatever has to happen once the job succeeded goes in `onSuccess`, which receives the job result and
may be async. It is skipped when the job failed, so a redirection never claims a success that did
not happen:

```typescript
run({ detached: true, onSuccess: results => redirectIfOnObjectPage(results) })
```

When calling `run`, the job will be marked as "running" for the specified `userId` and `selectedItems` (`force` is ignored because it has been configured with `identify: false`)

When using an array, the tracking is done for each item individually.

Let's take a simplified example for a 5-second handling process:

```typescript
const userId = ref(1)

const selectedItems = ref([{ id: 'A' }, { id: 'B' }])

const { run, isRunning } = useMyJob(userId, selectedItems)

run()

// isRunning = true

userId.value = 2

// isRunning = false

userId.value = 1

// isRunning = true

selectedItems.value = [{ id: 'A' }, { id: 'C' }]

// isRunning = true

selectedItems.value = [{ id: 'C' }]

// isRunning = false
```

### Warning before the page unloads

Some jobs lose their work when the page unloads: an upload sent from the browser stops on a reload or a
tab close. Pass `{ warnBeforeUnload: true }` as the 4th argument of `defineJob`: while a run of that
job lasts, reloading or closing the page shows the browser's own leave-page dialog. The option is
`false` by default.

```typescript
const useSendFileJob = defineJob('sendFile', [fileArg], () => ({ validate, run }), { warnBeforeUnload: true })
```
