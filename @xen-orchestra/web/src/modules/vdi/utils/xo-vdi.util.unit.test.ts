import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import { compareVdiFormats, compareVdiUsages, getVdiFormat, getVdiIcon } from '@/modules/vdi/utils/xo-vdi.util.ts'
import { createVbd } from '@/test/create-vbd.ts'
import { createVdi } from '@/test/create-vdi.ts'
import { objectIcon } from '@core/icons'

describe('getVdiFormat', () => {
  it('uppercases the given format', () => {
    expect(getVdiFormat('raw')).toBe('RAW')
  })

  it('defaults to VHD when the format is undefined', () => {
    expect(getVdiFormat(undefined)).toBe('VHD')
  })
})

describe('getVdiIcon', () => {
  it('returns the detached icon when there are no VBDs', () => {
    expect(getVdiIcon([])).toBe(objectIcon('vdi', 'detached'))
  })

  it('returns the detached icon when every VBD is detached', () => {
    expect(getVdiIcon([createVbd({ attached: false }), createVbd({ attached: false })])).toBe(
      objectIcon('vdi', 'detached')
    )
  })

  it('returns the attached icon when every VBD is attached', () => {
    expect(getVdiIcon([createVbd({ attached: true }), createVbd({ attached: true })])).toBe(
      objectIcon('vdi', 'attached')
    )
  })

  it('returns the warning icon when some VBDs are attached and some are not', () => {
    expect(getVdiIcon([createVbd({ attached: true }), createVbd({ attached: false })])).toBe(
      objectIcon('vdi', 'warning')
    )
  })
})

function sortVdiLabels(vdis: FrontXoVdi[], compareFn: (vdi1: FrontXoVdi, vdi2: FrontXoVdi) => number) {
  return [...vdis].sort(compareFn).map(vdi => vdi.name_label)
}

describe('compareVdiFormats', () => {
  it('orders VDIs by displayed format, an undefined format being VHD', () => {
    const vdis = [
      createVdi({ name_label: 'VHD VDI', image_format: undefined }),
      createVdi({ name_label: 'QCOW2 VDI', image_format: 'qcow2' }),
      createVdi({ name_label: 'RAW VDI', image_format: 'raw' }),
    ]

    expect(sortVdiLabels(vdis, compareVdiFormats)).toEqual(['QCOW2 VDI', 'RAW VDI', 'VHD VDI'])
  })
})

describe('compareVdiUsages', () => {
  it('orders VDIs by the physical usage of their whole snapshot chain', () => {
    const vdis = [
      createVdi({ name_label: 'Big chain VDI', usage: 10, size: 1000, chainPhysicalUsage: 900 }),
      createVdi({ name_label: 'Small chain VDI', usage: 90, size: 100, chainPhysicalUsage: 90 }),
    ]

    expect(sortVdiLabels(vdis, compareVdiUsages)).toEqual(['Small chain VDI', 'Big chain VDI'])
  })
})
