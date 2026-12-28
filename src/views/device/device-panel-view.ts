import type { Html } from '@effect/ui/html'
import { panelIcons, PanelParts } from '@notrecode/web-plugin/panel'
import type { DeviceServiceState, DeviceServiceStatus } from '../../domain/device-service.ts'
import { css } from '../design/css.ts'
import type { DeviceStatusUnreadable } from '../queries/device-status.ts'
import { latestValueOf } from '../queries/remote-answer.ts'
import type { RemoteAnswer } from '../queries/remote-answer.ts'
import { DevicePanelMessage } from './device-panel-message.ts'

const styles = {
  content: css.class({ display: 'flex', flexDirection: 'column', gap: 2 }),
  status: css.class({
    display: 'flex',
    flexDirection: 'column',
    gap: 0.5,
    paddingBlock: 1.5,
    paddingInline: 1.5,
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: 'border',
    borderRadius: 'lg',
    backgroundColor: 'bg-muted',
  }),
  statusLabel: css.class({ margin: 0, color: 'fg-muted', fontSize: 'xs', fontWeight: 'medium', letterSpacing: 'open', textTransform: 'uppercase' }),
  statusValue: css.class({ margin: 0, color: 'fg', fontSize: 'lg', fontWeight: 'semibold' }),
  statusDetail: css.class({ margin: 0, color: 'fg-muted', fontSize: 'sm' }),
}

const stateWords: Readonly<Record<DeviceServiceState, string>> = {
  off: 'Off',
  idle: 'Idle',
  installing: 'Installing',
  starting: 'Starting',
  ready: 'Ready',
  failed: 'Failed',
}
const stateDetails: Readonly<Record<DeviceServiceState, string>> = {
  off: 'The device service is off: nothing is discovered, started or driven yet.',
  idle: 'The device service is ready to list devices.',
  installing: 'Installing device support.',
  starting: 'Starting device support.',
  ready: 'Devices are listed and ready to open.',
  failed: 'Device support could not start.',
}

const DeviceServiceStatusView = (h: Html.H<DevicePanelMessage>, status: DeviceServiceStatus) =>
  h.section
    .class(styles.status)
    .attr('aria-label', 'Device service')
    .children(
      h.h2.class(styles.statusLabel).children('Device service'),
      h.p.class(styles.statusValue).attr('data-device-service-status', status.state).children(stateWords[status.state]),
      h.p.class(styles.statusDetail).children(stateDetails[status.state]),
    )

const RetryButton = { label: 'Retry', onPress: DevicePanelMessage.ClickedRetry() }

export const DevicePanelContent = (
  h: Html.H<DevicePanelMessage>,
  options: {
    readonly restored: boolean
    readonly threadId: string | null
    readonly status: RemoteAnswer<DeviceServiceStatus, DeviceStatusUnreadable>
  },
) => {
  if (!options.restored) {
    return PanelParts.loading(h, { label: 'Loading the Device panel' })
  }
  if (options.threadId === null) {
    return PanelParts.empty(h, {
      icon: panelIcons.box,
      title: 'Open beside a thread',
      text: 'Open Device from a thread header to see that thread’s devices.',
      marker: 'data-device-no-thread',
    })
  }
  const shown = latestValueOf(options.status)
  if (shown === null) {
    return options.status._tag === 'Failure'
      ? PanelParts.error(h, {
          message: options.status.failure.message,
          recovery: 'Try again.',
          action: RetryButton,
        })
      : PanelParts.loading(h, { label: 'Loading the device service status' })
  }
  return h.div.class(styles.content).children(
    DeviceServiceStatusView(h, shown),
    options.status._tag === 'Failure' &&
      PanelParts.error(h, {
        message: `Could not read the service status again: ${options.status.failure.message}`,
        action: RetryButton,
      }),
    PanelParts.empty(h, {
      icon: panelIcons.box,
      title: 'No devices yet',
      text: 'iOS simulators, Android emulators and Android phones will appear here once the device service is built.',
      marker: 'data-device-empty',
    }),
  )
}
