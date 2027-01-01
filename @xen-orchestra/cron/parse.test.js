'use strict'

const { describe, it } = require('node:test')
const assert = require('assert').strict

const parse = require('./parse')

describe('parse()', () => {
  it('works', () => {
    assert.deepStrictEqual(parse('0 0-10 */10 jan,2,4-11/3 *'), {
      minute: [0],
      hour: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      dayOfMonth: [1, 11, 21, 31],
      month: [0, 2, 4, 7, 10],
    })
  })

  it('correctly parse months', () => {
    assert.deepStrictEqual(parse('* * * 0,11 *'), {
      month: [0, 11],
    })
    assert.deepStrictEqual(parse('* * * jan,dec *'), {
      month: [0, 11],
    })
  })

  it('correctly parse days', () => {
    assert.deepStrictEqual(parse('* * * * mon,sun'), {
      dayOfWeek: [0, 1],
    })
  })

  it('reports missing integer', () => {
    assert.throws(() => parse('*/a'), { message: 'minute: missing integer at character 2' })
    assert.throws(() => parse('*'), { message: 'hour: missing integer at character 1' })
  })

  it('reports invalid aliases', () => {
    assert.throws(() => parse('* * * jan-foo *'), { message: 'month: missing alias or integer at character 10' })
  })

  it('dayOfWeek: 0 and 7 bind to sunday', () => {
    assert.deepStrictEqual(parse('* * * * 0'), {
      dayOfWeek: [0],
    })
    assert.deepStrictEqual(parse('* * * * 7'), {
      dayOfWeek: [0],
    })
  })

  it('dayOfWeek: ranges can end on sunday', () => {
    const everyDay = [0, 1, 2, 3, 4, 5, 6]
    const patterns = {
      '6-7': [0, 6],
      'sat-sun': [0, 6],
      'fri-7': [0, 5, 6],
      '1-7': everyDay,
      '0-7': everyDay,
      '1-7/2': [0, 1, 3, 5],
      '7-2': [0, 1, 2],
      '7-7': [0],
    }
    for (const pattern of Object.keys(patterns)) {
      assert.deepStrictEqual(parse('* * * * ' + pattern), { dayOfWeek: patterns[pattern] }, pattern)
    }

    assert.throws(() => parse('* * * * 6-8'), { message: 'dayOfWeek: 8 is not between 0 and 7' })
  })

  it('ranges can go past the end of the field', () => {
    assert.deepStrictEqual(parse('50-10/10 22-2 30-2 nov-feb *'), {
      minute: [0, 10, 50],
      hour: [0, 1, 2, 22, 23],
      dayOfMonth: [1, 2, 30, 31],
      month: [0, 1, 10, 11],
    })
  })

  it('reports a step of 0', () => {
    assert.throws(() => parse('*/0'), { message: 'minute: step cannot be 0' })
    assert.throws(() => parse('* 1-5/0'), { message: 'hour: step cannot be 0' })
  })
})
