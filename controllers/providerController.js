const User = require('../models/User');
const Service = require('../models/Service');
const asyncHandler = require('../utils/asyncHandler');
const { CATEGORIES } = require('../utils/constants');
const { createNotification } = require('./notificationController');
const { emitToUsers } = require('../socket/socketHandler');

// POST /api/providers/apply  (multipart/form-data, file field: "document")
const applyAsProvider = asyncHandler(async (req, res) => {
  const { category, hourlyRate, bio, experienceYears } = req.body;
  if (!CATEGORIES.includes(category)) {
    return res.status(400).json({ message: `category must be one of: ${CATEGORIES.join(', ')}` });
  }

  const prev = req.user.providerProfile ? req.user.providerProfile.toObject() : {};
  const documentUrl = req.uploadedDocument?.url || prev.documentUrl;
  if (!documentUrl) return res.status(400).json({ message: 'A verification document is required (field: document)' });

  // Already-verified providers stay verified unless they change category or upload a new document.
  const needsReview =
    prev.verificationStatus !== 'Verified' || Boolean(req.uploadedDocument) || prev.category !== category;

  req.user.providerProfile = {
    ...prev,
    category,
    hourlyRate: hourlyRate !== undefined ? Number(hourlyRate) : prev.hourlyRate,
    bio: bio !== undefined ? bio : prev.bio,
    experienceYears: experienceYears !== undefined ? Number(experienceYears) : prev.experienceYears,
    documentUrl,
    verificationStatus: needsReview ? 'Pending' : 'Verified',
  };
  await req.user.save();

  if (needsReview) {
    const admins = await User.find({ role: 'Admin' }).select('_id');
    await Promise.all(
      admins.map((a) =>
        createNotification({
          recipient: a._id,
          title: 'New provider application',
          message: `${req.user.name} applied as a ${category} provider and is awaiting verification.`,
        })
      )
    );
    emitToUsers(req.app, admins.map((a) => a._id), 'provider_application', {
      providerId: req.user._id,
      name: req.user.name,
      category,
    });
  }

  res.json({
    message: needsReview ? 'Application submitted for verification' : 'Profile updated',
    storage: req.uploadedDocument?.storage,
    user: req.user,
  });
});

// GET /api/providers/verified?category=&area=
const getVerifiedProviders = asyncHandler(async (req, res) => {
  const filter = { role: 'Provider', 'providerProfile.verificationStatus': 'Verified' };
  if (req.query.category) filter['providerProfile.category'] = req.query.category;
  if (req.query.area) {
    const escaped = String(req.query.area).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.area = new RegExp(`^${escaped}$`, 'i');
  }

  const providers = await User.find(filter)
    .select(
      'name area phone providerProfile.category providerProfile.hourlyRate providerProfile.bio ' +
        'providerProfile.experienceYears providerProfile.verificationStatus providerProfile.ratingAvg providerProfile.totalReviews'
    )
    .sort({ 'providerProfile.ratingAvg': -1 });

  res.json({ count: providers.length, providers });
});

// GET /api/services?category=
const listServices = asyncHandler(async (req, res) => {
  const filter = req.query.category ? { category: req.query.category } : {};
  const services = await Service.find(filter).sort({ category: 1, title: 1 });
  res.json({ count: services.length, services });
});

module.exports = { applyAsProvider, getVerifiedProviders, listServices };
