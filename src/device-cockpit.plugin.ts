import { buildDeviceCockpitPlugin } from './device-cockpit-plugin.ts'
import { layerDeviceService } from './server/device-service.ts'

export default buildDeviceCockpitPlugin({ deviceServiceLayer: layerDeviceService })
