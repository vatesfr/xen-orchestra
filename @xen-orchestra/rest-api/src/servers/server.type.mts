import { XoServer } from '@vates/types'

export interface InsertableXoServer extends Pick<XoServer, 'host' | 'httpProxy' | 'label' | 'username'> {
  allowUnauthorized?: XoServer['allowUnauthorized']
  httpCompression?: XoServer['httpCompression']
  password: string
  readOnly?: XoServer['readOnly']
}
