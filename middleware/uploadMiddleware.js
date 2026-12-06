const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { cloudinary, isCloudinaryConfigured } = require('../config/cloudinary');

// Vercel's filesystem is read-only except /tmp (ephemeral!). Use Cloudinary in production.
const UPLOAD_DIR = process.env.VERCEL ? '/tmp/uploads' : path.join(__dirname, '..', 'uploads');
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter: (req, file, cb) =>
    ALLOWED.includes(file.mimetype) ? cb(null, true) : cb(new Error('Only JPG, PNG, WEBP or PDF files are allowed')),
});

const uploadToCloudinary = (file) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'sahulat/provider-documents', resource_type: 'auto' },
      (err, result) => (err ? reject(err) : resolve(result))
    );
    stream.end(file.buffer);
  });

const saveLocally = async (req, file) => {
  await fs.promises.mkdir(UPLOAD_DIR, { recursive: true });
  const name = `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname).toLowerCase()}`;
  await fs.promises.writeFile(path.join(UPLOAD_DIR, name), file.buffer);
  return `${req.protocol}://${req.get('host')}/uploads/${name}`;
};

// Cloudinary first; automatic local /uploads fallback if unconfigured or the upload fails.
const handleDocument = async (req, res, next) => {
  if (!req.file) return next();
  try {
    if (!isCloudinaryConfigured) throw new Error('Cloudinary not configured');
    const result = await uploadToCloudinary(req.file);
    req.uploadedDocument = { url: result.secure_url, storage: 'cloudinary' };
  } catch (err) {
    console.warn(`[upload] Cloudinary unavailable (${err.message}); using local /uploads fallback`);
    try {
      req.uploadedDocument = { url: await saveLocally(req, req.file), storage: 'local' };
    } catch (fsErr) {
      return next(fsErr);
    }
  }
  return next();
};

// Usage: router.post('/apply', ..., uploadDocument, controller)  (form field name: "document")
const uploadDocument = [upload.single('document'), handleDocument];

module.exports = { uploadDocument, UPLOAD_DIR };
