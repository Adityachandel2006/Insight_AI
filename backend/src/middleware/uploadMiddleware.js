import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { validateFileType } from '../services/fileParserService.js';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 5);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeRandom = crypto.randomBytes(12).toString('hex');
    cb(null, `batch-${Date.now()}-${safeRandom}${ext === '.xlsx' ? '.xlsx' : '.csv'}`);
  },
});

export const uploadReviewFile = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_MB * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const fileType = validateFileType(file.originalname, file.mimetype);
    if (!fileType) {
      return cb(new Error('Invalid file type. Only .csv and .xlsx files are permitted.'));
    }
    cb(null, true);
  },
});
