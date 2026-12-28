import { buildDeviceCockpitPlugin } from './device-cockpit-plugin.ts'
import { layerRealDeviceService } from './server/device-service-layer.ts'

export default buildDeviceCockpitPlugin({ deviceServiceLayer: layerRealDeviceService })
