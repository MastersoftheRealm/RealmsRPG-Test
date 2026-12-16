/**
 * Image Validation Utilities
 * ==========================
 * Validates file uploads via magic byte (file signature) inspection.
 * Prevents malicious files from bypassing MIME-type-only checks.
 */

export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;
/** Raw multipart cap: file limit plus typical boundaries and small text fields. */
export const MAX_IMAGE_MULTIPART_BODY_BYTES = MAX_IMAGE_UPLOAD_BYTES + 384 * 1024;
export const MAX_IMAGE_UPLOAD_LABEL = `${MAX_IMAGE_UPLOAD_BYTES / (1024 * 1024)}MB`;
export const IMAGE_TOO_LARGE_MESSAGE = `Image must be less than ${MAX_IMAGE_UPLOAD_LABEL}`;

export async function readAcceptedImageFile(
  file: File | null,
  options?: { maxBytes?: number; tooLargeMessage?: string },
): Promise<{ ok: true; mime: string; ext: string } | { ok: false; error: string; status: number }> {
  if (!file) return { ok: false, error: 'file required', status: 400 };
  const maxBytes = options?.maxBytes ?? MAX_IMAGE_UPLOAD_BYTES;
  const tooLargeMessage = options?.tooLargeMessage ?? IMAGE_TOO_LARGE_MESSAGE;
  if (file.size > maxBytes) return { ok: false, error: tooLargeMessage, status: 400 };
  const mime = await detectImageMime(file);
  if (!mime) return { ok: false, error: 'Invalid image file', status: 400 };
  return { ok: true, mime, ext: extensionForImageMime(mime) };
}

/** Supported image signatures (magic bytes) */
const IMAGE_SIGNATURES: { mime: string; bytes: number[] }[] = [
  // JPEG: FF D8 FF
  { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  // GIF87a: 47 49 46 38 37 61
  { mime: 'image/gif', bytes: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] },
  // GIF89a: 47 49 46 38 39 61
  { mime: 'image/gif', bytes: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] },
  // WebP: 52 49 46 46 ... 57 45 42 50 (RIFF....WEBP)
  { mime: 'image/webp', bytes: [0x52, 0x49, 0x46, 0x46] },
  // BMP: 42 4D
  { mime: 'image/bmp', bytes: [0x42, 0x4d] },
];

/** Maximum bytes needed to identify any supported image format */
const MAX_HEADER_SIZE = 12;

/** Map a detected image MIME type to a safe file extension. */
const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
};

/**
 * Detect a file's true image MIME type by inspecting its magic bytes, ignoring
 * the (client-controlled) declared type and filename.
 *
 * @param file - The uploaded File object
 * @returns the detected MIME string, or `null` if it isn't a known image format
 */
async function detectImageMime(file: File): Promise<string | null> {
  const headerSlice = file.slice(0, MAX_HEADER_SIZE);
  const buffer = await headerSlice.arrayBuffer();
  const header = new Uint8Array(buffer);

  for (const sig of IMAGE_SIGNATURES) {
    if (header.length < sig.bytes.length) continue;

    // WebP needs special handling: RIFF at 0..3 and WEBP at 8..11
    if (sig.mime === 'image/webp') {
      const riffMatch = sig.bytes.every((b, i) => header[i] === b);
      const webpMatch =
        header.length >= 12 &&
        header[8] === 0x57 && // W
        header[9] === 0x45 && // E
        header[10] === 0x42 && // B
        header[11] === 0x50; // P
      if (riffMatch && webpMatch) return sig.mime;
      continue;
    }

    const match = sig.bytes.every((b, i) => header[i] === b);
    if (match) return sig.mime;
  }

  return null;
}

/** Safe file extension for a detected image MIME (defaults to `jpg`). */
export function extensionForImageMime(mime: string | null): string {
  return (mime && MIME_TO_EXT[mime]) || 'jpg';
}
