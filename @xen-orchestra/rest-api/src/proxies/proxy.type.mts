export interface UpdateProxyRequestBody {
  /** @minLength 1 */
  address?: string | null
  /** @minLength 1 */
  name?: string
  /** @minLength 1 */
  vmUuid?: string | null
}
