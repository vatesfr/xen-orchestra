/**
 * The `cores-per-socket` to give an imported VM: XAPI refuses to start a VM whose vCPU count is not a
 * multiple of it (VCPU_MAX_NOT_CORES_PER_SOCKET_MULTIPLE), and the template's value (2 for Windows) does
 * not always divide the vCPU count of the source VM.
 *
 * @param {number} nCpus - vCPU count of the source VM
 * @param {number | undefined} sourceCoresPerSocket - of the source VM, undefined when VMware does not report it
 * @returns {number} the topology of the source VM if it divides the vCPU count, otherwise a single socket
 */
export function getCoresPerSocket(nCpus, sourceCoresPerSocket) {
  return sourceCoresPerSocket > 0 && nCpus % sourceCoresPerSocket === 0 ? sourceCoresPerSocket : nCpus
}
