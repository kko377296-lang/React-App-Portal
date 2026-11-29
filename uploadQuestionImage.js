const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const uploadsDirectory = path.resolve(__dirname, '..', 'uploads');
fs.mkdirSync(uploadsDirectory, { recursive: true });

const storage = multer.diskStorage({
  destination: uploadsDirectory,
  filename(req, file, cb) {
    cb(null, `questionImage-${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`);
  }
});

function checkFileType(file, cb) {
  const allowedExtensions = new Set(['.jpeg', '.jpg', '.png', '.gif', '.webp']);
  const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
  const extname = path.extname(file.originalname).toLowerCase();
  const mimetype = String(file.mimetype || '').toLowerCase();

  if (allowedExtensions.has(extname) && allowedMimeTypes.has(mimetype)) {
    return cb(null, true);
  }

  cb(new Error('Only image uploads are allowed.'));
}

module.exports = multer({
  storage,
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    checkFileType(file, cb);
  }
}).single('questionImage');
