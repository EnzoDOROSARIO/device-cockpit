import type { Html } from '@effect/ui/html'
import type { DeviceCockpitState } from '../../domain/device-state.ts'
import { css } from '../design/css.ts'
import type { DevicePanelMessage } from './device-panel-message.ts'

export interface DeviceSetupProps {
  readonly threadId: string | null
  readonly state: DeviceCockpitState
}

const styles = {
  host: css.class({
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    paddingBlock: 4,
    paddingInline: 2.5,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  }),
  column: css.class({ width: '100%', maxWidth: '576px', display: 'flex', flexDirection: 'column', gap: 1.5 }),
  title: css.class({ margin: 0, color: 'fg', fontSize: 'lg', fontWeight: 'semibold' }),
  text: css.class({ margin: 0, color: 'fg-muted', fontSize: 'base' }),
} as const

export const DeviceSetup = (h: Html.H<DevicePanelMessage>, _props: DeviceSetupProps) =>
  h.section
    .attr('data-device-setup-slot', '')
    .class(styles.host)
    .children(
      h.div
        .class(styles.column)
        .children(
          h.h2.class(styles.title).children('Set up devices'),
          h.p.class(styles.text).children('Review what runs on this environment before using simulators and emulators.'),
        ),
    )
