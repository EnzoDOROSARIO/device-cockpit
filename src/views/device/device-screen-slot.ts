import type { Html } from '@effect/ui/html'
import type { DeviceCockpitState, DeviceSession } from '../../domain/device-state.ts'
import type { Device } from '../../domain/device-values.ts'
import { platformLabel } from '../../domain/device-values.ts'
import { css } from '../design/css.ts'
import type { DevicePanelMessage } from './device-panel-message.ts'
import { deviceIcons } from './device-icons.ts'

export interface DeviceScreenProps {
  readonly threadId: string
  readonly device: Device
  readonly session: DeviceSession
  readonly state: DeviceCockpitState
}

const styles = {
  host: css.class({
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1.5,
    padding: 3,
    backgroundColor: 'bg-muted',
    color: 'fg-muted',
    textAlign: 'center',
  }),
  icon: css.class({ color: 'fg-muted' }),
  name: css.class({ margin: 0, color: 'fg', fontSize: 'base', fontWeight: 'medium' }),
  meta: css.class({ margin: 0, color: 'fg-muted', fontSize: '2xs' }),
} as const

export const DeviceScreen = (h: Html.H<DevicePanelMessage>, props: DeviceScreenProps) =>
  h.section
    .attr('aria-label', `${props.device.name} screen`)
    .attr('data-device-screen-slot', '')
    .class(styles.host)
    .children(
      h.span.class(`${deviceIcons.smartphoneLarge} ${styles.icon}`).attr('aria-hidden', 'true'),
      h.p.class(styles.name).children(props.device.name),
      h.p.class(styles.meta).children(`${platformLabel(props.device.platform)} · ${props.device.version}`),
    )
