import PoolConnectionDrawer from '@/modules/pool/components/drawer/PoolConnectionDrawer.vue'
import { getCheckbox } from '@/test/get-checkbox.ts'
import { t } from '@/test/i18n.ts'
import { mountWithProps } from '@/test/mount-with-props.ts'
import { itCancelsFromCancelButton, itConfirms, itDoesNotConfirm, itTellsRequiredFields } from '@core-test/drawer.ts'
import { dangerMessage } from '@core-test/field-messages.ts'
import { fillField } from '@core-test/find-input-labels.ts'

const CONNECTION = { host: '192.168.1.10', username: 'root', password: 'secret' }

function mountDrawer() {
  return mountWithProps(PoolConnectionDrawer, {})
}

async function mountFilledDrawer() {
  const wrapper = await mountDrawer()
  await fillField(wrapper, t('ip-address'), CONNECTION.host)
  await fillField(wrapper, t('username'), CONNECTION.username)
  await fillField(wrapper, t('password'), CONNECTION.password)

  return wrapper
}

async function mountDrawerWithOptions() {
  const wrapper = await mountFilledDrawer()
  await fillField(wrapper, t('proxy-url'), 'http://proxy.local:3128')
  await getCheckbox(wrapper, t('read-only')).setValue(true)
  await getCheckbox(wrapper, t('accept-self-signed-certificates')).setValue(true)

  return wrapper
}

itTellsRequiredFields(mountDrawer)

describe('confirm', () => {
  itDoesNotConfirm('does not confirm an incomplete connection, and tells what is missing', mountDrawer, {
    [t('ip-address')]: expect.arrayContaining([dangerMessage(t('ip-address-required'))]),
    [t('username')]: expect.arrayContaining([dangerMessage(t('username-required'))]),
    [t('password')]: dangerMessage(t('password-required')),
  })

  itConfirms('confirms with the connection to the pool master', mountFilledDrawer, {
    ...CONNECTION,
    httpProxy: undefined,
    readOnly: false,
    allowUnauthorized: false,
  })

  itConfirms('confirms with the proxy and the options checked', mountDrawerWithOptions, {
    ...CONNECTION,
    httpProxy: 'http://proxy.local:3128',
    readOnly: true,
    allowUnauthorized: true,
  })
})

itCancelsFromCancelButton(mountDrawer)
