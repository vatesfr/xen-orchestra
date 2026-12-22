import type { MaybeRefOrGetter } from 'vue'

export type HeaderConfig = {
  headerLabel?: MaybeRefOrGetter<string | undefined>
}

export type FlexibleColumnConfig = HeaderConfig & {
  flexible?: boolean
}

export type CappedColumnConfig = HeaderConfig & {
  capped?: boolean
}

export type FixedWidthColumnConfig = HeaderConfig & {
  fixedWidth?: boolean
}
