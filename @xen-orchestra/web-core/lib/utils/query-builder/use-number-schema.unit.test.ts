import { useNumberSchema } from '@core/utils/query-builder/use-number-schema.ts'

describe('useNumberSchema', () => {
  it('offers no emptiness operator, as 0 would be considered empty', () => {
    const { operators } = useNumberSchema('MTU')

    expect(operators).not.toHaveProperty('isEmpty')
    expect(operators).not.toHaveProperty('isNotEmpty')
  })
})
