const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) === 1 ? 0xed_b8_83_20 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

export const crc32 = (bytes: Uint8Array, start: number, end: number): number => {
  let value = 0xff_ff_ff_ff
  for (let index = start; index < end; index += 1) {
    const byte = bytes[index] ?? 0
    value = (crcTable[(value ^ byte) & 0xff] ?? 0) ^ (value >>> 8)
  }
  return (value ^ 0xff_ff_ff_ff) >>> 0
}

export interface PngDimensions {
  readonly width: number
  readonly height: number
}

export const parsePng = (bytes: Uint8Array): PngDimensions | null => {
  if (bytes.length < PNG_SIGNATURE.length + 12) {
    return null
  }
  for (let index = 0; index < PNG_SIGNATURE.length; index += 1) {
    if (bytes[index] !== PNG_SIGNATURE[index]) {
      return null
    }
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = PNG_SIGNATURE.length
  let dimensions: PngDimensions | null = null
  let sawIend = false
  let first = true
  while (offset < bytes.length) {
    if (offset + 12 > bytes.length) {
      return null
    }
    const length = view.getUint32(offset, false)
    const dataStart = offset + 8
    const dataEnd = dataStart + length
    const crcPosition = dataEnd
    if (crcPosition + 4 > bytes.length) {
      return null
    }
    const type = String.fromCharCode(bytes[offset + 4] ?? 0, bytes[offset + 5] ?? 0, bytes[offset + 6] ?? 0, bytes[offset + 7] ?? 0)
    const expectedCrc = view.getUint32(crcPosition, false)
    if (crc32(bytes, offset + 4, dataEnd) !== expectedCrc) {
      return null
    }
    if (first) {
      if (type !== 'IHDR' || length !== 13) {
        return null
      }
      const width = view.getUint32(dataStart, false)
      const height = view.getUint32(dataStart + 4, false)
      if (width === 0 || height === 0) {
        return null
      }
      dimensions = { width, height }
      first = false
    }
    if (type === 'IEND') {
      if (length !== 0) {
        return null
      }
      sawIend = true
      offset = crcPosition + 4
      break
    }
    offset = crcPosition + 4
  }
  if (!sawIend || dimensions === null || offset !== bytes.length) {
    return null
  }
  return dimensions
}
