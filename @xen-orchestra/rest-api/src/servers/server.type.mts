import { XoServer } from '@vates/types'

export interface InsertableXoServer extends Pick<XoServer, 'host' | 'httpProxy' | 'label' | 'username'> {
  allowUnauthorized?: XoServer['allowUnauthorized']
  httpCompression?: XoServer['httpCompression']
  lowBandwidth?: XoServer['lowBandwidth']
  password: string
  readOnly?: XoServer['readOnly']
}
