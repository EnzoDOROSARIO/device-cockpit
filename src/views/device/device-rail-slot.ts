import type { Html } from '@effect/ui/html'
import type { DeviceCockpitState, DeviceSession } from '../../domain/device-state.ts'
import type { Device } from '../../domain/device-values.ts'
import { css } from '../design/css.ts'
import type { DevicePanelMessage } from './device-panel-message.ts'

export interface DeviceRailProps {
  readonly threadId: string
  readonly device: Device
  readonly session: DeviceSession
  readonly state: DeviceCockpitState
}

const styles = {
  rail: css.class({
    flex: 'none',
    width: '56px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 1,
    borderLeftWidth: '1px',
    borderLeftStyle: 'solid',
    borderLeftColor: 'border',
    backgroundColor: 'bg',
  }),
} as const

export const DeviceRail = (h: Html.H<DevicePanelMessage>, _props: DeviceRailProps) =>
  h.aside.attr('aria-label', 'Device controls').attr('data-device-rail-slot', '').class(styles.rail)
