import multer from 'multer';
import { IMAGE_RULES } from '../config/property.js';
import AppError from '../utils/AppError.js';

// multer parses multipart/form-data, the encoding browsers use to send files.
//
// memoryStorage keeps each upload in RAM (as req.files[i].buffer) instead of
// writing it to disk, because we never keep the original: image.service.js
// re-encodes it first. The size and count limits below bound how much memory one
// request can use (10 files × 5 MB = 50 MB at most).
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: IMAGE_RULES.maxFileBytes,
    files: IMAGE_RULES.maxFilesPerRequest,
    fields: 5,
  },
  // A first, cheap filter on the declared type. The real check is in image.service.js.
  fileFilter(req, file, cb) {
    if (IMAGE_RULES.allowedMimeTypes.includes(file.mimetype)) return cb(null, true);
    cb(new AppError(400, 'UNSUPPORTED_FILE_TYPE', `"${file.originalname}" is not a JPEG, PNG or WebP image.`));
  },
});

// Expects the files in a form field named "images".
export const uploadPropertyImages = upload.array('images', IMAGE_RULES.maxFilesPerRequest);
