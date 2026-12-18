export interface SpeechSegment {
  text: string
  engine: 'kokoro' | 'vieneu'
}

const VIETNAMESE = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i

export function isVietnamese(text: string): boolean {
  return VIETNAMESE.test(text)
}

/** Split a reply into sentence-sized TTS jobs and route Vietnamese to VieNeu. */
export function speechSegments(text: string): SpeechSegment[] {
  const pieces = text
    .replace(/\r\n?/g, '\n')
    .split(/(?<=[.!?…])\s+|\n+/)
    .map(piece => piece.replace(/\s+/g, ' ').trim())
    .filter(piece => piece !== '')
  const segments: SpeechSegment[] = []
  for (const piece of pieces) {
    const chunks = piece.length <= 280 ? [piece] : chunkText(piece, 280)
    for (const chunk of chunks) {
      const clean = chunk.trim()
      if (clean === '') continue
      segments.push({ text: clean, engine: isVietnamese(clean) ? 'vieneu' : 'kokoro' })
    }
  }
  return segments
}

function chunkText(value: string, size: number): string[] {
  const result: string[] = []
  let rest = value
  while (rest.length > size) {
    let cut = rest.lastIndexOf(' ', size)
    if (cut < size * 0.5) cut = size
    result.push(rest.slice(0, cut))
    rest = rest.slice(cut).trim()
  }
  if (rest !== '') result.push(rest)
  return result
}
