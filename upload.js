const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const uploadsDirectory = path.resolve(__dirname, '..', 'uploads');
fs.mkdirSync(uploadsDirectory, { recursive: true });

// Set up storage engine
const storage = multer.diskStorage({
  destination: uploadsDirectory,
  filename: function(req, file, cb){
    cb(null, `${file.fieldname}-${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`);
  }
});

// Check file type
function checkFileType(file, cb){
  const allowedExtensions = new Set(['.jpeg', '.jpg', '.png', '.gif', '.webp']);
  const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
  const extname = path.extname(file.originalname).toLowerCase();
  const mimetype = String(file.mimetype || '').toLowerCase();

  if (allowedExtensions.has(extname) && allowedMimeTypes.has(mimetype)) {
    return cb(null,true);
  } else {
    cb(new Error('Only image uploads are allowed.'));
  }
}

// Init upload
const upload = multer({
  storage: storage,
  limits:{fileSize: 1000000}, // 1MB
  fileFilter: function(req, file, cb){
    checkFileType(file, cb);
  }
}).single('profilePicture');

module.exports = upload;
module.exports.handleProfilePictureUpload = (req, res, next) => {
  upload(req, res, (error) => {
    if (!error) {
      return next();
    }

    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'Profile picture must be 1MB or smaller.' });
    }

    return res.status(400).json({ message: error.message || 'Profile picture upload failed.' });
  });
};
