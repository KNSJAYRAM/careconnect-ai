import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure the dedicated uploads directory exists safely
const uploadDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Permitted extensions and their corresponding standard MIME types
const ALLOWED_MIME_TYPES = {
  '.pdf': ['application/pdf'],
  '.png': ['image/png'],
  '.jpg': ['image/jpeg', 'image/pjpeg'],
  '.jpeg': ['image/jpeg', 'image/pjpeg'],
  '.txt': ['text/plain'],
  '.docx': [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
    'application/octet-stream'
  ]
};

/**
 * Multer disk storage configuration:
 * Generates collision-resistant, sanitized filenames using timestamp + random hex bytes + sanitized base name.
 */
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    // Sanitize the base name removing path traversal chars and non-alphanumeric symbols
    const sanitizedBase = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 50);
    const randomSuffix = crypto.randomBytes(6).toString('hex');
    cb(null, `${Date.now()}-${randomSuffix}-${sanitizedBase}${ext}`);
  }
});

/**
 * File filter:
 * Validates both the file extension and the client-reported MIME type against permitted medical record formats.
 */
const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const validMimes = ALLOWED_MIME_TYPES[ext];

  if (!validMimes) {
    const allowedList = Object.keys(ALLOWED_MIME_TYPES).map(e => e.replace('.', '').toUpperCase()).join(', ');
    return cb(new Error(`Invalid file type (${ext || 'unknown'}). Permitted types: ${allowedList}`), false);
  }

  // If MIME type was provided, verify it belongs to the allowed set for this extension
  if (file.mimetype && !validMimes.includes(file.mimetype.toLowerCase())) {
    return cb(new Error(`MIME type mismatch (${file.mimetype}) for extension ${ext}`), false);
  }

  cb(null, true);
};

/**
 * File signature (magic bytes) validation helper:
 * Inspects initial bytes of uploaded file to verify true file type where practical.
 */
export const validateFileMagicBytes = (filePath, ext) => {
  try {
    if (!fs.existsSync(filePath)) return true;
    const buffer = Buffer.alloc(8);
    const fd = fs.openSync(filePath, 'r');
    fs.readSync(fd, buffer, 0, 8, 0);
    fs.closeSync(fd);

    const lowerExt = ext.toLowerCase();

    // PDF signature: %PDF (25 50 44 46)
    if (lowerExt === '.pdf') {
      return buffer.slice(0, 4).toString('utf8') === '%PDF';
    }

    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    if (lowerExt === '.png') {
      return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47;
    }

    // JPEG signature: FF D8 FF
    if (lowerExt === '.jpg' || lowerExt === '.jpeg') {
      return buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
    }

    // DOCX signature: PK.. (ZIP archive 50 4B 03 04)
    if (lowerExt === '.docx') {
      return buffer[0] === 0x50 && buffer[1] === 0x4B;
    }

    // TXT: text files don't have a fixed magic header; plain text validation
    return true;
  } catch (err) {
    console.warn('File signature check warning:', err.message);
    return true; // Fail open if read fails to avoid blocking valid workflows
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024 // Strict 10MB limit
  }
});
