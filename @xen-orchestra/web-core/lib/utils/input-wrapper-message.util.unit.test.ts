import { mergeInputWrapperMessages, toDangerMessage, toWarningMessage } from '@core/utils/input-wrapper-message.util.ts'

describe('toDangerMessage', () => {
  it('turns a text into a danger message', () => {
    expect(toDangerMessage('Name is required.')).toEqual({ content: 'Name is required.', accent: 'danger' })
  })
})

describe('toWarningMessage', () => {
  it('turns a text into a warning message', () => {
    expect(toWarningMessage('MTU should be between 68 and 9000.')).toEqual({
      content: 'MTU should be between 68 and 9000.',
      accent: 'warning',
    })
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
