import compression from 'compression'

export default compression({
  filter(req, res) {
    if (!/^application\/x-ndjson(?:\s*;|$)/i.test(res.getHeader('Content-Type'))) {
      return compression.filter(req, res)
    }

    // Dashboard rows can arrive seconds apart. Flush once per batch so clients
    // can process them early without breaking compression between collection rows.
    let pending = false
    function scheduleFlush() {
      if (!pending) {
        pending = true
        setImmediate(() => {
          pending = false
          if (!res.destroyed && !res.writableEnded) {
            res.flush()
          }
        })
      }
    }

    // The filter runs when headers are sent, often inside the first write.
    scheduleFlush()
    const write = res.write
    res.write = function (...args) {
      const accepted = write.apply(this, args)
      scheduleFlush()
      return accepted
    }

    return true
  },
})
