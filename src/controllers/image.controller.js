import { randomUUID } from 'node:crypto';
import { IMAGE_RULES } from '../config/property.js';
import { processImage } from '../services/image.service.js';
import * as storage from '../services/storage.service.js';
import { assertEditable, isLive, onOwnerEdit } from '../services/listingWorkflow.js';
import AppError from '../utils/AppError.js';

// All three handlers run after loadOwnProperty, so req.property is the
// current user's own listing.

// Deletes files without failing the request. Used for clean-up: a leftover file
// wastes a little disk space, but must not turn a success into an error.
async function removeFiles(keys) {
  const results = await Promise.allSettled(keys.map((key) => storage.remove(key)));
  results.forEach((r, i) => {
    if (r.status === 'rejected') console.error(`Could not delete ${keys[i]}:`, r.reason);
  });
}

// POST /api/v1/properties/:id/images   (multipart/form-data, field "images")
export async function addImages(req, res) {
  const property = req.property;
  const files = req.files ?? [];

  onOwnerEdit(property); // new photos on a live listing need moderation again (FR-048)

  if (files.length === 0) {
    throw new AppError(400, 'NO_FILES', 'Choose at least one image to upload (form field "images").');
  }
  if (property.images.length + files.length > IMAGE_RULES.maxImagesPerProperty) {
    const room = IMAGE_RULES.maxImagesPerProperty - property.images.length;
    throw new AppError(
      400,
      'TOO_MANY_IMAGES',
      `A listing can have at most ${IMAGE_RULES.maxImagesPerProperty} images; you can add ${room} more.`,
    );
  }

  // 1. Process every file BEFORE writing anything. If the 3rd of 5 files is
  //    invalid, the whole upload is refused and nothing is half-saved.
  const processed = [];
  for (const file of files) {
    // One at a time on purpose: image processing is memory-heavy.
    processed.push(await processImage(file.buffer, file.originalname));
  }

  // 2. Write the files, then save the database record. A random UUID per image
  //    means names never clash, and URLs can be cached forever (a new photo
  //    always gets a new URL).
  const written = [];
  try {
    let nextOrder = property.images.reduce((max, img) => Math.max(max, img.order + 1), 0);
    for (const img of processed) {
      const id = randomUUID();
      const key = `properties/${property._id}/${id}.webp`;
      const thumbnailKey = `properties/${property._id}/${id}_thumb.webp`;

      await storage.save(key, img.main);
      written.push(key);
      await storage.save(thumbnailKey, img.thumbnail);
      written.push(thumbnailKey);

      property.images.push({ key, thumbnailKey, width: img.width, height: img.height, order: nextOrder++ });
    }
    await property.save();
  } catch (err) {
    // The disk and the database must agree. If saving failed (for example a
    // 409 because the listing changed meanwhile), remove the files we wrote.
    await removeFiles(written);
    throw err;
  }

  res.status(201).json({ success: true, data: { property } });
}

// DELETE /api/v1/properties/:id/images/:imageId
export async function deleteImage(req, res) {
  const property = req.property;
  assertEditable(property); // removing a reviewed photo adds nothing new: no re-review

  const image = property.images.id(req.params.imageId);
  if (!image) throw new AppError(404, 'NOT_FOUND', 'Image not found.');

  // A live listing must keep at least one photo.
  if (isLive(property) && property.images.length <= IMAGE_RULES.minImagesToSubmit) {
    throw new AppError(409, 'LAST_IMAGE', 'A live listing must keep at least one image. Add another one first.');
  }

  const keys = [image.key, image.thumbnailKey];
  image.deleteOne();
  renumber(property);
  await property.save();

  // Files go only AFTER the database no longer points at them. The reverse order
  // could leave the listing showing a broken image if the save failed.
  await removeFiles(keys);

  res.json({ success: true, data: { property } });
}

// PUT /api/v1/properties/:id/images/order   body: { imageIds: [...] }
// The first id becomes the cover photo.
export async function reorderImages(req, res) {
  const property = req.property;
  assertEditable(property);

  const { imageIds } = req.body;
  const current = property.images.map((img) => img._id.toString());
  const sameSet = imageIds.length === current.length && current.every((id) => imageIds.includes(id));
  if (!sameSet) {
    throw new AppError(400, 'INVALID_ORDER', 'imageIds must list every image of this listing exactly once.');
  }

  for (const img of property.images) img.order = imageIds.indexOf(img._id.toString());
  await property.save();

  res.json({ success: true, data: { property } });
}

// Keeps orders 0, 1, 2, ... with no gaps, so order 0 is always the cover photo.
function renumber(property) {
  [...property.images].sort((a, b) => a.order - b.order).forEach((img, i) => {
    img.order = i;
  });
}

// Used when a draft is deleted: removes all of its files.
export async function removeAllImageFiles(property) {
  await removeFiles(property.images.flatMap((img) => [img.key, img.thumbnailKey]));
}
