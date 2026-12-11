import { mergeInputWrapperMessages, toDangerMessage } from '@core/utils/input-wrapper-message.util.ts'

describe('toDangerMessage', () => {
  it('turns a text into a danger message', () => {
    expect(toDangerMessage('Name is required.')).toEqual({ content: 'Name is required.', accent: 'danger' })
  })
})

describe('mergeInputWrapperMessages', () => {
  it('lists every message given, in order, the lists of messages spread', () => {
    expect(
      mergeInputWrapperMessages('Info', undefined, [{ content: 'Error', accent: 'danger' }, 'Other info'])
    ).toEqual(['Info', { content: 'Error', accent: 'danger' }, 'Other info'])
  })

  it('lists no message when none is given', () => {
    expect(mergeInputWrapperMessages(undefined)).toEqual([])
  })
})
