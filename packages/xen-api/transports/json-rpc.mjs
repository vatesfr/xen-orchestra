import { format, parse } from 'json-rpc-protocol'
import { request } from 'undici'

import { ACCEPT_GZIP, readText } from '../_contentEncoding.mjs'
import XapiError from '../_XapiError.mjs'

import UnsupportedTransport from './_UnsupportedTransport.mjs'

// https://github.com/xenserver/xenadmin/blob/0df39a9d83cd82713f32d24704852a0fd57b8a64/XenModel/XenAPI/Session.cs#L403-L433
export default ({ dispatcher, httpCompression, url }) => {
  url = new URL('./jsonrpc', Object.assign(new URL('http://localhost'), url))

  // `requestOpts`: per-request undici options, e.g. `headersTimeout`
  return async function (method, args, requestOpts) {
    const res = await request(url, {
      ...requestOpts,
      dispatcher,
      body: format.request(0, method, args),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(httpCompression ? ACCEPT_GZIP : undefined),
      },
      method: 'POST',
    })

    if (((res.statusCode / 100) | 0) !== 2) {
      throw new Error('unexpect statusCode ' + res.statusCode)
    }

    // content-type is `text/xml` on old hosts where JSON-RPC is unsupported
    if (res.headers['content-type'] !== 'application/json') {
      throw new UnsupportedTransport()
    }

    const response = parse(httpCompression ? await readText(res) : await res.body.text())

    if (response.type === 'response') {
      return response.result
    }

    throw XapiError.wrap(response.error)
  }
}
