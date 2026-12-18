/** Image uploads for the workspace icon. Validation lives here so the route stays thin. */
import { createHash } from 'node:crypto'

export const LOGO_MAX = 2 * 1024 * 1024

export const LOGO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
}

const EXT: Record<string, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
  gif: 'gif',
  'svg+xml': 'svg',
}

const starts = (bytes: Buffer, prefix: number[]) => prefix.every((value, index) => bytes[index] === value)

export interface DecodedLogo {
  ext: string
  bytes: Buffer
}

/** Decode `data:image/...;base64,...` and reject anything that is not the declared image. */
export function decodeLogo(data: unknown): DecodedLogo {
  if (typeof data !== 'string') throw new Error('logo data required')
  const comma = data.indexOf(',')
  if (comma < 0) throw new Error('logo must be a data URL')
  const match = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64$/.exec(data.slice(0, comma))
  if (match === null) throw new Error('unsupported image type')
  const subtype = match[1]
  const bytes = Buffer.from(data.slice(comma + 1), 'base64')
  if (bytes.length === 0) throw new Error('image is empty')
  if (bytes.length > LOGO_MAX) throw new Error('image is larger than 2 MB')
  const valid = subtype === 'png' ? starts(bytes, [0x89, 0x50, 0x4e, 0x47])
    : subtype === 'jpeg' ? starts(bytes, [0xff, 0xd8, 0xff])
      : subtype === 'gif' ? starts(bytes, [0x47, 0x49, 0x46, 0x38])
        : subtype === 'webp' ? starts(bytes, [0x52, 0x49, 0x46, 0x46]) && bytes.toString('ascii', 8, 12) === 'WEBP'
          : bytes.toString('utf8', 0, 512).includes('<svg')
  if (!valid) throw new Error('image content does not match its type')
  return { ext: EXT[subtype], bytes }
}

/** Stable per-workspace file stem; the path never reaches the filesystem. */
export function logoFileName(path: string): string {
  return createHash('sha256').update(path).digest('hex').slice(0, 16)
}
