const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const uploadDirectory = path.resolve(__dirname, '..', 'private_uploads', 'question-imports');
fs.mkdirSync(uploadDirectory, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDirectory,
    filename(req, file, callback) {
      callback(null, `question-import-${crypto.randomUUID()}.upload`);
    }
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 5 },
  fileFilter(req, file, callback) {
    const ext = path.extname(path.basename(String(file.originalname || ''))).toLowerCase();
    if (!['.csv', '.xlsx', '.pdf'].includes(ext)) return callback(new Error('Upload a .csv, .xlsx, or .pdf file.'));
    callback(null, true);
  }
}).single('file');

module.exports = (req, res, next) => upload(req, res, (error) => {
  if (!error) return next();
  const tooLarge = error.code === 'LIMIT_FILE_SIZE';
  return res.status(tooLarge ? 413 : 400).json({
    message: tooLarge ? 'The upload must be 10 MB or smaller.' : error.message || 'The file could not be uploaded.'
  });
});
