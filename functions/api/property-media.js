import {serverConfig} from '../../dist-ssr/entry-server.js'
import {createR2PropertyMediaHandler} from '../../server/r2-property-media.js'

export const onRequest = createR2PropertyMediaHandler(serverConfig)
