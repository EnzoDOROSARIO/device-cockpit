import { buildDeviceCockpitPlugin } from '../src/device-cockpit-plugin.ts'
import { layerFakeDeviceService } from '../src/testing/fake-device-service.ts'

export default buildDeviceCockpitPlugin({ deviceServiceLayer: layerFakeDeviceService })
