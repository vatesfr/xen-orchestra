import assert from 'node:assert'

/** `other_config` key stamped on the SR of a live mount, holding the mount id */
export const OC_LIVE_MOUNT = 'xo:live-mount'

/** uuid, in the backup, of the disk labelled `name` */
export function diskUuid(backup, name) {
  const disk = backup.disks.find(candidate => candidate.name === name)
  assert(disk !== undefined, `No disk named ${name} in backup ${backup.id}`)
  return disk.uuid
}

/** ids of the SRs currently serving a live mount, whichever appliance serves them */
export async function liveMountSrIds(dispatchClient) {
  const srs = await dispatchClient.restApiClient.get('/rest/v0/srs?fields=id,other_config')
  return srs.filter(sr => sr.other_config?.[OC_LIVE_MOUNT] !== undefined).map(sr => sr.id)
}

/**
 * Id of the mount serving an SR.
 *
 * There is no endpoint listing the mounts, so it is read back from the SR the mount introduced,
 * which is also how a user would find it again after a restore.
 */
export async function liveMountId(dispatchClient, srId) {
  const sr = await dispatchClient.restApiClient.get(`/rest/v0/srs/${srId}?fields=other_config`)
  const mountId = sr.other_config?.[OC_LIVE_MOUNT]

  assert(mountId !== undefined, `SR ${srId} does not belong to a live mount`)
  return mountId
}

/** whether the REST API still knows an object, `path` being relative to `/rest/v0/` */
export async function restObjectExists(dispatchClient, path) {
  try {
    await dispatchClient.restApiClient.get(`/rest/v0/${path}?fields=id`)
    return true
  } catch (error) {
    if (/HTTP 404/.test(error.message)) {
      return false
    }
    throw error
  }
}
