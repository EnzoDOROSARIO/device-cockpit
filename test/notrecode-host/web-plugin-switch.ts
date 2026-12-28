import type { Html } from '@effect/ui/html'

export const switchControl = <M>(
  h: Html.Tags<M>,
  input: {
    readonly id: string
    readonly label: string
    readonly checked: boolean
    readonly onToggle: M
    readonly disabled?: boolean
    readonly showLabel: boolean
    readonly labelAfter?: boolean
    readonly text?: string
    readonly size?: 'small'
  },
) =>
  h.button
    .attr('type', 'button')
    .attr('role', 'switch')
    .attr('id', input.id)
    .attr('aria-checked', String(input.checked))
    .attr('aria-label', input.label)
    .attr('disabled', input.disabled === true ? '' : undefined)
    .class(input.size === 'small' ? 'switch-small-target' : 'switch-target')
    .on('click', input.onToggle)
    .children(
      ...(input.showLabel && input.labelAfter !== true ? [input.text ?? input.label] : []),
      h.span.class(input.size === 'small' ? 'switch-small-track' : 'switch-track').attr('aria-hidden', 'true'),
      ...(input.showLabel && input.labelAfter === true ? [input.text ?? input.label] : []),
    )
