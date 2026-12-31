'use strict'

const { HEADER_COOKIE, HEADER_VERSION, SECTOR_SIZE } = require('./_constants')

module.exports = (header, footer) => {
  if (header.cookie !== HEADER_COOKIE) {
    throw new Error(`invalid header cookie ${header.cookie}, expected ${HEADER_COOKIE}`)
  }
  if (header.dataOffset !== undefined) {
    throw new Error(`invalid header dataOffset ${header.dataOffset}, expected undefined`)
  }
  if (header.headerVersion !== HEADER_VERSION) {
    throw new Error(`invalid header headerVersion ${header.headerVersion}, expected ${HEADER_VERSION}`)
  }
  if (!Number.isInteger(Math.log2(header.blockSize / SECTOR_SIZE))) {
    throw new Error(`invalid header blockSize ${header.blockSize}`)
  }

  if (footer !== undefined && header.maxTableEntries < footer.currentSize / header.blockSize) {
    throw new Error(`invalid header maxTableEntries ${header.maxTableEntries}, too small for the disk size`)
  }
}
