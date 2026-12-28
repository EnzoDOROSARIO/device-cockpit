import { isJsonObject, jsonArrayOf } from './json.ts'
import type { Json } from './json.ts'

export const hubErrorText = (body: Json | null): string => {
  if (!isJsonObject(body)) {
    return ''
  }
  const pieces: Array<string> = []
  const add = (value: Json | undefined): void => {
    if (typeof value === 'string' && value.trim() !== '') {
      pieces.push(value.trim())
      return
    }
    if (isJsonObject(value)) {
      const message = value['message']
      if (typeof message === 'string' && message.trim() !== '') {
        pieces.push(message.trim())
      }
    }
  }
  add(body['error'])
  add(body['message'])
  for (const item of jsonArrayOf(body['errors']) ?? []) {
    if (typeof item === 'string') {
      add(item)
    } else if (isJsonObject(item)) {
      add(item['message'] ?? item['error'] ?? item)
    }
  }
  return [...new Set(pieces)].join(' ').slice(0, 2000)
}
