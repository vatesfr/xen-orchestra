# Type

```typescript
type TaskStatus = 'failure' | 'interrupted' | 'pending' | 'success'

type TaskObjectSegment = {
  text: string
  to?: RouteLocationRaw
  icon?: IconName
}

type Task = {
  id: string
  infos?: { data: unknown; message: string }[]
  name?: string
  nameParts?: TaskObjectSegment[]
  object?: TaskObjectSegment
  to?: LinkOptions['to']
  progress?: number
  tag?: string
  userName?: string
  start?: number
  end?: number
  status: TaskStatus
  abortable?: boolean
  abortRequested?: boolean
  subtasks?: Task[]
  warnings?: { data: unknown; message: string }[]
}
```
