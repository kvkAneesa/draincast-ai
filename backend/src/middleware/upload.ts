import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env';

fs.mkdirSync(env.uploadDir, { recursive: true });

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const EXT_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, env.uploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = EXT_MAP[file.mimetype] || '.bin';
    cb(null, `${Date.now()}-${uuidv4().slice(0, 8)}${ext}`);
  },
});

export const imageUpload = multer({
  storage,
  limits: {
    fileSize: env.maxUploadSizeMb * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      const err = Object.assign(
        new Error('Unsupported image format. Only JPEG, PNG, and WEBP images are permitted.'),
        { statusCode: 400 }
      );
      return cb(err);
    }
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext && !['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
      const err = Object.assign(new Error('Invalid file extension for image upload.'), {
        statusCode: 400,
      });
      return cb(err);
    }
    return cb(null, true);
  },
});
