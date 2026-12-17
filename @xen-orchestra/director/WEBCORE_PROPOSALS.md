# web-core: gaps met while building the Director PoC

Done in web-core since: `VtsKeyFigure` (label, formatted value, unit, reference, icon and footnote slots), now used by the overview, usage and creation pages.

Nothing below was worked around with local copies or `:deep()` overrides. Each item is a proposal for web-core, with
what the PoC does instead.

| Need                                               | web-core today                                                                     | PoC does                                               | Proposal                                                                 |
| -------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------ |
| Active item in a navigation menu                   | `MenuItem` has `checked` but renders no visible state in a sidebar list            | Nothing visible                                        | A `selected` state on `MenuItem`, or a `UiNavItem` with the sidebar look |
| Brand-colored progress bars for quotas             | `UiProgressBar` accents are `info / warning / danger`, `VtsProgressBar` thresholds | Info blue, thresholds unchanged                        | Allow `brand` as the "normal" accent in the thresholds                   |
| Chart series styled per series (dashed projection) | Works, but only with `distinct-series`, and the color index is positional          | `distinct-series` + `colorIndex: 2` (brand)            | Document it; allow an explicit accent name instead of an index           |
| Selectable table rows                              | `VtsRow` has `selected` but no click affordance                                    | `cursor: pointer` on the row + radio in the first cell | A `selectable` mode on `VtsTable`/`VtsRow` emitting `select`             |
| Price on two lines in a table cell                 | `VtsNumberCell` takes a unit only                                                  | Strong + muted span inside `VtsNumberCell`             | A cell with primary and secondary values                                 |
| Neutral / brand chip for size choices              | `UiChip` accents are `info / success / warning / danger`                           | `UiRadioButton` group                                  | A `neutral` accent on `UiChip`, or a segmented control                   |
| Activity timeline                                  | `UiLogEntryViewer`, `VtsTaskList` are task-shaped                                  | Plain list with `VtsIcon` and typography               | A `UiTimelineItem` (icon, text, meta)                                    |
| User avatar with initials                          | `UiUserLogo` is a styled empty span                                                | Empty avatar                                           | An `initials` or `name` prop                                             |
| Stepper with all steps visible at once (long form) | `UiStepper` is a progress bar for wizards                                          | Numbered `UiCounter` in each card title                | Nothing needed if the numbered-card pattern is acceptable                |
| Disabled reason on a primary button                | `UiButton` has `disabled` only                                                     | Button disabled, reason in the form                    | `disabledReason` tooltip like `UiRadioButton`                            |
| Font per tenant                                    | Poppins is set by the typography classes, not by a token                           | Poppins                                                | A `--font-family` token                                                  |
| Icons outside the curated list                     | `fa:*` is a fixed list of about 200 icons                                          | Closest available icon                                 | Expected; add on demand                                                  |
