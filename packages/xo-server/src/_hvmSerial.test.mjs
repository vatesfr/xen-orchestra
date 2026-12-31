import assert from 'assert/strict'
import test from 'node:test'

import { getInvalidHvmSerial, isValidHvmSerial } from './_hvmSerial.mjs'

const { describe, it } = test

// every value was checked against xenopsd
describe('isValidHvmSerial', function () {
  for (const value of [
    'pty',
    'none',
    'tcp::7001',
    'tcp::7001,server,nowait',
    'tcp::7001,server,nodelay,nowait',
    'tcp::7001,nowait,server',
    'tcp:localhost:7001,server,nowait',
    'tcp:127.0.0.1:7001,server',
    'tcp:0.0.0.0:7001,server,nowait',
    'tcp:192.168.1.10:1',
    'tcp::65535',
    'tcp:01.002.3.4:7001',
    'tcp::07001',
    'telnet::23,server,nowait',
    'telnet:10.0.0.1:2323',
  ]) {
    it(`accepts ${value}`, function () {
      assert.equal(isValidHvmSerial(value), true)
    })
  }

  for (const value of [
    '',
    ' pty',
    'pty ',
    'PTY',
    'pty,server',
    'none,nowait',
    'null',
    'stdio',
    'vc',
    'mon:stdio',
    'file:/tmp/serial.log',
    'file:/var/log/x,server',
    'unix:/tmp/serial.sock,server,nowait',
    'pipe:/tmp/serial',
    'udp::7001',
    'tcp:',
    'tcp::',
    'tcp:7001',
    'tcp::0',
    'tcp::65536',
    'tcp::007001',
    'tcp::+7001',
    'tcp:: 7001',
    'TCP::7001',
    'tcp:example.com:7001',
    'tcp:host:7001',
    'tcp:[::1]:7001',
    'tcp:::1:7001',
    'tcp:256.0.0.1:7001',
    'tcp:1.2.3:7001',
    'tcp:1.2.3.4.5:7001',
    'tcp:1.2.3.:7001',
    'tcp:0001.2.3.4:7001',
    'tcp::7001,server,server',
    'tcp::7001,server,',
    'tcp::7001,,server',
    'tcp::7001,Server',
    'tcp::7001,wait',
    'tcp::7001,reconnect=5',
    'tcp::7001,logfile=/tmp/x',
    'tcp::7001,server,nowait,logfile=/tmp/x',
    'telnet::23,server,nowait,nodelay,ipv4',
  ]) {
    it(`refuses ${JSON.stringify(value)}`, function () {
      assert.equal(isValidHvmSerial(value), false)
    })
  }
})

describe('getInvalidHvmSerial', function () {
  const check = (platform, otherConfig) =>
    getInvalidHvmSerial({
      uuid: 'vm-1',
      platform: platform === undefined ? {} : { hvm_serial: platform },
      other_config: otherConfig === undefined ? {} : { hvm_serial: otherConfig },
    })
  const platformCommand = 'xe vm-param-remove uuid=vm-1 param-name=platform param-key=hvm_serial'
  const otherConfigCommand = 'xe vm-param-remove uuid=vm-1 param-name=other-config param-key=hvm_serial'

  it('returns nothing when the key is not set or its value is valid', function () {
    assert.equal(check(), undefined)
    assert.equal(check('tcp::7001,server,nowait'), undefined)
  })

  it('returns the refused value with its field and the command to remove it', function () {
    assert.deepEqual(check('file:/tmp/x'), { field: 'platform', value: 'file:/tmp/x', commands: [platformCommand] })
    assert.deepEqual(check(undefined, 'file:/tmp/x'), {
      field: 'other_config',
      value: 'file:/tmp/x',
      commands: [otherConfigCommand],
    })
  })

  it('lets platform override other_config, even when empty', function () {
    assert.equal(check('pty', 'file:/tmp/x'), undefined)
    assert.deepEqual(check('file:/tmp/x', 'pty'), {
      field: 'platform',
      value: 'file:/tmp/x',
      commands: [platformCommand],
    })
    assert.deepEqual(check('', 'pty'), { field: 'platform', value: '', commands: [platformCommand] })
  })

  it('gives a command for each field with a refused value', function () {
    assert.deepEqual(check('file:/tmp/x', 'file:/tmp/y').commands, [platformCommand, otherConfigCommand])
  })
})
