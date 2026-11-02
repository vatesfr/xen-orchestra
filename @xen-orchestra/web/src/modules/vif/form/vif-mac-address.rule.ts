import { and, macAddress, or, regex } from '@core/packages/form-validation'

// unicast only, as the REST API enforces: the first byte must be even
export const vifMacAddress = and(or(macAddress(':'), macAddress('-')), regex(/^[0-9a-f][02468ace]/i))
