'use strict'

const { DISK_TYPES, FILE_FORMAT_VERSION, FOOTER_COOKIE, FOOTER_SIZE } = require('./_constants')

module.exports = footer => {
  if (footer.cookie !== FOOTER_COOKIE) {
    throw new Error(`invalid footer cookie ${footer.cookie}, expected ${FOOTER_COOKIE}`)
  }
  if (footer.dataOffset !== FOOTER_SIZE) {
    throw new Error(`invalid footer dataOffset ${footer.dataOffset}, expected ${FOOTER_SIZE}`)
  }
  if (footer.fileFormatVersion !== FILE_FORMAT_VERSION) {
    throw new Error(`invalid footer fileFormatVersion ${footer.fileFormatVersion}, expected ${FILE_FORMAT_VERSION}`)
  }
  if (footer.originalSize > footer.currentSize) {
    throw new Error(`invalid footer originalSize ${footer.originalSize}, bigger than currentSize ${footer.currentSize}`)
  }
  if (footer.diskType !== DISK_TYPES.DIFFERENCING && footer.diskType !== DISK_TYPES.DYNAMIC) {
    throw new Error(`invalid footer diskType ${footer.diskType}, expected a dynamic or differencing disk`)
  }
}
