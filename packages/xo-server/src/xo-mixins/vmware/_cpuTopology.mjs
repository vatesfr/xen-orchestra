/**
 * The `cores-per-socket` to give an imported VM: XAPI refuses to start a VM whose vCPU count is not a
 * multiple of it (VCPU_MAX_NOT_CORES_PER_SOCKET_MULTIPLE), and the template's value (2 for Windows) does
 * not always divide the vCPU count of the source VM.
 *
 * The topology of the source VM is not used: VMware reports 1 core per socket by default, which would give
 * one socket per vCPU, more than some guests (Windows client editions) and XO allow.
 *
 * @param {number} nCpus - vCPU count of the source VM
 * @param {string | undefined} templateCoresPerSocket - `platform['cores-per-socket']` of the template, 1 when unset
 * @returns {number} the template's value if it divides the vCPU count, otherwise a single socket
 */
export function getCoresPerSocket(nCpus, templateCoresPerSocket) {
  const coresPerSocket = templateCoresPerSocket === undefined ? 1 : +templateCoresPerSocket
  return coresPerSocket > 0 && nCpus % coresPerSocket === 0 ? coresPerSocket : nCpus
}
