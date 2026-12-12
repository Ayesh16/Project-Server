import sharp from 'sharp';
import { IMAGE_RULES } from '../config/property.js';
import AppError from '../utils/AppError.js';

// Never trust an upload as-is. The browser-supplied MIME type is just a label:
// anyone can send a script or a PDF labelled "image/jpeg". So every file is
// decoded by sharp, which reads the actual bytes, and then RE-ENCODED. What we
// store is an image we generated ourselves, not the user's original file.
//
// Re-encoding also:
//   - strips metadata (EXIF), which can contain the GPS location where the
//     photo was taken: a privacy problem for owners photographing their home;
//   - applies the camera's rotation flag, so photos are not shown sideways;
//   - resizes huge phone photos (often 4000 px+, 5 MB) to a sensible size;
//   - converts to WebP, typically 30-50% smaller than JPEG at similar quality.

const SUPPORTED_FORMATS = ['jpeg', 'png', 'webp'];

// Refuse images over 40 megapixels before decoding them. A tiny file can declare
// enormous dimensions (a "decompression bomb") and exhaust the server's memory.
const MAX_INPUT_PIXELS = 40_000_000;

export async function processImage(buffer, originalName) {
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  } catch {
    throw new AppError(400, 'INVALID_IMAGE', `"${originalName}" is not a valid image file.`);
  }

  if (!SUPPORTED_FORMATS.includes(meta.format)) {
    throw new AppError(400, 'INVALID_IMAGE', `"${originalName}" must be a JPEG, PNG or WebP image.`);
  }

  // EXIF orientations 5-8 mean the photo is rotated 90°, so width and height swap.
  const rotated = meta.orientation >= 5;
  const width = rotated ? meta.height : meta.width;
  const height = rotated ? meta.width : meta.height;
  if (width < IMAGE_RULES.minWidth || height < IMAGE_RULES.minHeight) {
    throw new AppError(
      400,
      'IMAGE_TOO_SMALL',
      `"${originalName}" is ${width}×${height}px; images must be at least ${IMAGE_RULES.minWidth}×${IMAGE_RULES.minHeight}px.`,
    );
  }

  const base = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).rotate(); // rotate() with no angle = apply EXIF orientation

  try {
    // clone() lets us produce two outputs from one decoded input.
    // sharp drops metadata by default unless .keepMetadata() / .withMetadata() is called.
    const [main, thumbnail] = await Promise.all([
      base
        .clone()
        .resize({ width: IMAGE_RULES.mainMaxSize, height: IMAGE_RULES.mainMaxSize, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true }),
      base
        .clone()
        .resize({ width: IMAGE_RULES.thumbnailWidth, withoutEnlargement: true })
        .webp({ quality: 70 })
        .toBuffer(),
    ]);
    return { main: main.data, thumbnail, width: main.info.width, height: main.info.height };
  } catch {
    throw new AppError(400, 'INVALID_IMAGE', `"${originalName}" could not be processed. It may be corrupted.`);
  }
}
