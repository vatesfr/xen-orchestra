import PropTypes from 'prop-types'
import React from 'react'

import _ from './intl'
import Icon from './icon'
import Link from './link'
import { Card, CardHeader, CardBlock } from './card'
import { connectStore, getXoaPlan } from './utils'
import { isAdmin } from 'selectors'

const Upgrade = connectStore({
  isAdmin,
})(({ available, children, isAdmin, place, required = available }) =>
  process.env.XOA_PLAN < required ? (
    <Card>
      <CardHeader>{_('upgradeNeeded')}</CardHeader>
      {isAdmin ? (
        <CardBlock className='text-xs-center'>
          <p>{_('availableIn', { plan: getXoaPlan(required) })}</p>
          <p>
            <a
              href={`https://vates.tech/en/pricing-and-support/?pk_campaign=xoa_${getXoaPlan()}_upgrade&pk_kwd=${place}`}
              target='_blank'
              rel='noreferrer'
              className='btn btn-primary btn-lg'
            >
              <Icon icon='plan-upgrade' /> {_('upgradeNow')}
            </a>{' '}
            {_('or')}
            &nbsp;
            <Link className='btn btn-success btn-lg' to='/xoa/update'>
              <Icon icon='plan-trial' /> {_('tryIt')}
            </Link>
          </p>
        </CardBlock>
      ) : (
        <CardBlock className='text-xs-center'>
          <p>{_('notAvailable')}</p>
        </CardBlock>
      )}
    </Card>
  ) : (
    children
  )
)

Upgrade.propTypes = {
  available: PropTypes.number,
  place: PropTypes.string.isRequired,
  required: PropTypes.number,
}

export { Upgrade as default }
