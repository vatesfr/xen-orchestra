import { parseHealthCheckVmTags, parseRunSelection } from '@/modules/backup-job/utils/backup-job-run-expression.util.ts'

describe('parseRunSelection', () => {
  it('reads the month days, the week days and the hours', () => {
    expect(parseRunSelection('run:(|(dayOfMonth:1 dayOfMonth:15 dayOfWeek:1) |(hour:2 hour:14))')).toEqual({
      monthDays: [1, 15],
      weekDays: [1],
      hours: [2, 14],
    })
  })

  it('reads a single day and a single hour', () => {
    expect(parseRunSelection('run:(dayOfWeek:0 hour:3)')).toEqual({ monthDays: [], weekDays: [0], hours: [3] })
  })

  it('ignores what is outside of the run', () => {
    expect(parseRunSelection('vm:tags:/^prod$/ run:(dayOfWeek:1 hour:3)')).toEqual({
      monthDays: [],
      weekDays: [1],
      hours: [3],
    })
  })

  it('selects nothing without run', () => {
    expect(parseRunSelection('vm:tags:/^prod$/')).toEqual({ monthDays: [], weekDays: [], hours: [] })
  })

  it('selects nothing for an invalid expression', () => {
    expect(parseRunSelection('run:(')).toEqual({ monthDays: [], weekDays: [], hours: [] })
  })
})

describe('parseHealthCheckVmTags', () => {
  it('reads the tag of the VMs to check', () => {
    expect(parseHealthCheckVmTags('vm:tags:/^prod$/ run:(dayOfWeek:1 hour:3)')).toEqual(['prod'])
  })

  it('reads several tags', () => {
    expect(parseHealthCheckVmTags('vm:tags:|(/^prod$/ /^db$/) run:(dayOfWeek:1 hour:3)')).toEqual(['prod', 'db'])
  })

  it('unescapes the tag', () => {
    expect(parseHealthCheckVmTags('vm:tags:/^web\\.prod$/ run:(dayOfWeek:1 hour:3)')).toEqual(['web.prod'])
  })

  it('has no tag when every VM is checked', () => {
    expect(parseHealthCheckVmTags('run:(dayOfWeek:1 hour:3)')).toEqual([])
  })

  it('has no tag for an invalid expression', () => {
    expect(parseHealthCheckVmTags('vm:tags:(')).toEqual([])
  })
})
