<!-- DO NOT EDIT MANUALLY, THIS FILE HAS BEEN GENERATED -->

# @xen-orchestra/vmdk

[![Package Version](https://badgen.net/npm/v/@xen-orchestra/vmdk)](https://npmjs.org/package/@xen-orchestra/vmdk) ![License](https://badgen.net/npm/license/@xen-orchestra/vmdk) [![PackagePhobia](https://badgen.net/bundlephobia/minzip/@xen-orchestra/vmdk)](https://bundlephobia.com/result?p=@xen-orchestra/vmdk) [![Node compatibility](https://badgen.net/npm/node/@xen-orchestra/vmdk)](https://npmjs.org/package/@xen-orchestra/vmdk)

> parse and produce vmdk files

## Install

Installation of the [npm package](https://npmjs.org/package/@xen-orchestra/vmdk):

```sh
npm install --save @xen-orchestra/vmdk
```

## Usage

Generate a stream optimized VMDK from any `Disk` of `@xen-orchestra/disk-transform`:

```js
import { toVmdkStream } from '@xen-orchestra/vmdk'

const stream = await toVmdkStream(disk, { diskName: 'my-disk.vmdk' })
```

By default the grain directory and the grain tables are written after the data, like any stream
optimized disk: nothing is padded, and the size of the output is only known once it has been fully
generated, so `stream.length` is left undefined.

With the `withLength` layout, the same grains are followed by a single block of padding, sized so
that the file reaches a length computed before anything is generated: `stream.length` is then the
exact size of the output, which an HTTP upload or a tar entry needs in advance — vSphere's
`HttpNfcLease` refuses a chunked body, for instance. It weights the uncompressed size of the
allocated grains, plus 0.78%, whatever the content compresses to:

```js
const stream = await toVmdkStream(disk, { layout: 'withLength' })
console.log(stream.length) // exact size of the file
```

Open a `monolithicSparse` or `streamOptimized` VMDK as a `RandomAccessDisk`, through a `FileAccessor`
such as a handler of `@xen-orchestra/fs`:

```js
import { getSyncedHandler } from '@xen-orchestra/fs'
import { openVmdk } from '@xen-orchestra/vmdk'

const { value: accessor, dispose } = await getSyncedHandler({ url: 'file:///path/to/folder' })
const disk = await openVmdk({ accessor, path: 'my-disk.vmdk' })
try {
  if (disk.isDifferencing()) {
    throw new Error('this disk is a delta, its parent is needed')
  }
  for (const index of disk.getBlockIndexes()) {
    const { data } = await disk.readBlock(index)
  }
} finally {
  await disk.close()
  await dispose()
}
```

A delta is opened alone and only has its own blocks. `isDifferencing()` must be checked before
converting a disk: some conversions of a delta end without an error and give a wrong content.

The format itself, and what is not supported yet, are described in [docs/vmdk.md](./docs/vmdk.md).

## Contributions

Contributions are _very_ welcomed, either on the documentation or on
the code.

You may:

- report any [issue](https://github.com/vatesfr/xen-orchestra/issues)
  you've encountered;
- fork and create a pull request.

## License

[ISC](https://spdx.org/licenses/ISC) © [Vates SAS](https://vates.fr)
