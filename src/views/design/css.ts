import { createCss } from 'yumcss/css'
import { deviceCockpitPreset } from './preset.ts'

export const css = createCss(deviceCockpitPreset, { tokenVariableNames: 'authored' })
