<!-- DO NOT EDIT MANUALLY, THIS FILE HAS BEEN GENERATED -->

# xen-api

[![Package Version](https://badgen.net/npm/v/xen-api)](https://npmjs.org/package/xen-api) ![License](https://badgen.net/npm/license/xen-api) [![PackagePhobia](https://badgen.net/bundlephobia/minzip/xen-api)](https://bundlephobia.com/result?p=xen-api) [![Node compatibility](https://badgen.net/npm/node/xen-api)](https://npmjs.org/package/xen-api)

> Connector to the Xen API

## Install

Installation of the [npm package](https://npmjs.org/package/xen-api):

```sh
npm install --save xen-api
```

## Usage

Tested with:

- XenServer 7.6
- XenServer 7.5
- XenServer 7.4
- XenServer 7.3
- XenServer 7.2
- XenServer 7.1
- XenServer 7
- XenServer 6.5
- XenServer 6.2
- XenServer 5.6

### Library

```javascript
const { createClient } = require('xen-api')

const xapi = createClient({
  url: 'https://xen1.company.net',
  allowUnauthorized: false,
  auth: {
    user: 'root',
    password: 'important secret password',
  },
  readOnly: false,
})
```

Options:

- `url`: address of a host in the pool we are trying to connect to
- `allowUnauthorized`: whether to accept self-signed certificates
- `auth`: credentials used to sign in (can also be specified in the URL)
- `readOnly = false`: if true, no methods with side-effects can be called
- `callTimeout`: number of milliseconds after which a call is considered failed (can also be a map of timeouts by methods)
- `httpProxy`: URL of the HTTP/HTTPS proxy used to reach the host, can include credentials. With the `xo-proxy:` scheme (`xo-proxy://<token>@<address>[:<port>]`) the proxy is another xo-server connected to the same pool (`<token>` is the authentication token of one of its administrators): it is still used as an HTTPS proxy for everything else, but calls and events go through its XAPI relay, which only transmits what changed, compressed, on a single connection (meant for slow links). If the proxy does not know the relay, the usual transports are used through it
- `ignoredTypes`: XAPI types which are neither fetched nor watched
- `relay`: settings of the XAPI relay: `level` (zstd level, default `9`), `windowLog` (zstd window, default `24`) and `pingInterval` (default `60e3` ms)
- `candidateHostnames`: addresses of other pool members to fall back on when the configured target becomes unreachable (e.g. the master died and another host took over). Refreshed automatically from the pool on each connection and exposed back through the `candidateHostnames` getter, so a caller can persist them and feed them back across restarts
- `probeTimeout = 20e3`: number of milliseconds after which an unreachable member is given up on while probing for a survivor

```js
// Force connection.
xapi.connect().catch(error => {
  console.error(error)
})

// Watch objects.
xapi.objects.on('add', objects => {
  console.log('new objects:', objects)
})
```

> Note: all objects are frozen and cannot be altered!

Custom fields on objects (hidden − ie. non enumerable):

- `$type`: the type of the object (`VM`, `task`, …);
- `$ref`: the (opaque) reference of the object;
- `$id`: the identifier of this object (its UUID if any; otherwise, its reference);
- `$pool`: the pool object this object belongs to.

Furthermore, any field containing a reference (or references if an
array) can be resolved by prepending the field name with a `$`:

```javascript
console.log(xapi.pool.$master.$resident_VMs[0].name_label)
// vm1
```

#### Calling a XAPI method

For very fast methods, use `call(method, ...args)`:

```js
const nameLabel = await xapi.call('VM.get_name_label', vmRef)
```

For methods that could take some time (doing an action, etc.), use `callAsync(method, ...args)`, it will automatically call the asynchronous variant of the method and monitor the associated task:

```js
const snapshotRef = await xapi.callAsync('VM.snapshot', vmRef, 'My snapshot')
```

`callAsync()` accepts an optional [`AbortSignal`](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal) as a first parameter, to cancel the task:

```js
const controller = new AbortController()

const promise = xapi.callAsync(controller.signal, 'VM.snapshot', vmRef, 'My snapshot')

// cancels the task: once it has ended, `promise` rejects with `controller.signal.reason`
controller.abort()
```

- if the signal is already aborted, the call rejects right away and no task is created;
- if the task completes before being cancelled, the call resolves with its result.

`getResource()` and `putResource()` accept the same optional first parameter: on abort, the HTTP request is closed and the task of the transfer is cancelled.

> Note: these methods used to accept a promise-toolbox `CancelToken` instead, which is no longer supported: passing one rejects with a `TypeError`.

Both `call()` and `callAsync()` accept an optional `Map`-like object as a first parameter to use as a cache (for `callAsync()`, after the optional signal: `callAsync(signal, cache, method, ...args)`):

```js
// to avoid leaking memory, make sure to not keep entries forever
//
// see:
// - https://www.npmjs.com/package/@isaacs/ttlcache
// - https://www.npmjs.com/package/lru-cache
const cache = new Map()

// the first time, the call is really executed
console.log(await xapi.call(cache, 'VM.get_name_label', vmRef))

// next times, the value of the cache is directly returned
console.log(await xapi.call(cache, 'VM.get_name_label', vmRef))

// to delete the entry from the cache, simply compute the key
//
// the signal of `callAsync()` is not part of the key
const key = xapi.computeCacheKey('VM.get_name_label', vmRef)
cache.delete(key)
```

> Note: Failures are not cached.

### CLI

A CLI is provided to help exploration and discovery of the XAPI.

```
> xen-api xen1.company.net root
Password: ******
root@xen1.company.net> xapi.status
'connected'
root@xen1.company.net> xapi.pool.master
'OpaqueRef:ec7c5147-8aee-990f-c70b-0de916a8e993'
root@xen1.company.net> xapi.pool.$master.name_label
'xen1'
```

You can optionally prefix the address by a protocol: `https://` (default) or `http://`.

In case of error due to invalid or self-signed certificates you can use the `--allow-unauthorized` flag (or `--au`):

```
> xen-api --au xen1.company.net root
```

To ease searches, `find()` and `findAll()` functions are available:

```
root@xen1.company.net> findAll({ $type: 'VM' }).length
183
```

To get a record from the local cache:

```
root@xen1.company.net> vm = getObject('17ccab66-9cc0-90a4-71a5-95874f9ad5e0')

root@xen1.company.net> vm.name_label
'My VM'

root@xen1.company.net> vm.$ref
'OpaqueRef:9a533a13-64bf-4755-ad6a-9b0f67d686ca'
```

To call a XAPI method:

```
root@xen1.company.net> call('VM.start', 'OpaqueRef:9a533a13-64bf-4755-ad6a-9b0f67d686ca', false, false)
''

root@xen1.company.net> vm.$call('start', false, false)
''
```

To call a XAPI method

## Contributions

Contributions are _very_ welcomed, either on the documentation or on
the code.

You may:

- report any [issue](https://github.com/vatesfr/xen-orchestra/issues)
  you've encountered;
- fork and create a pull request.

## License

[ISC](https://spdx.org/licenses/ISC) © [Vates SAS](https://vates.fr)
