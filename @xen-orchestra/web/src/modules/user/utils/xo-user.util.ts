import type { SshKey } from '@/modules/account/types/ssh-key.type.ts'
import type { XoAuthenticationToken, XoUser } from '@vates/types'
import { omit } from 'lodash-es'

export function getUserProvidersLabel(user: Pick<XoUser, 'authProviders'>, localLabel: string) {
  const providerNames = Object.keys(user.authProviders ?? {})

  return providerNames.length === 0 ? localLabel : providerNames.join(', ')
}

export function getUserDisplayName(user: Pick<XoUser, 'username' | 'email'>) {
  return user.username || user.email
}

export function getUserLastLoginTimestamp(tokens: XoAuthenticationToken[]) {
  let mostRecentTimestamp: number | undefined

  for (const token of tokens) {
    for (const usage of Object.values(token.last_uses ?? {})) {
      if (mostRecentTimestamp === undefined || usage.timestamp > mostRecentTimestamp) {
        mostRecentTimestamp = usage.timestamp
      }
    }
  }

  return mostRecentTimestamp
}

export function getXoUserSshKeys(user: XoUser): SshKey[] {
  return user.preferences?.sshKeys ?? []
}

export function getXoUserPreferencesWithSshKeys(user: XoUser, sshKeys: SshKey[]) {
  return { ...omit(user.preferences, 'otp'), sshKeys }
}

export function isXoUserOtpEnabled(user: XoUser) {
  return user.preferences?.otp !== undefined
}

export function isXoUserSynchronized(user: XoUser) {
  return Object.keys(user.authProviders ?? {}).length > 0
}
