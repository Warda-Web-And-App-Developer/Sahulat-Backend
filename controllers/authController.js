const jwt = require('jsonwebtoken');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');
const { ROLES } = require('../utils/constants');

const signToken = (user) =>
  jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

const authResponse = (user, status, res) => res.status(status).json({ token: signToken(user), user });

// POST /api/auth/register
const register = asyncHandler(async (req, res) => {
  const {
    name, email, password, phone, area, adminInviteCode,
    category, hourlyRate, bio, experienceYears,
  } = req.body;
  const role = req.body.role || 'Customer';

  if (!name || !email || !password) return res.status(400).json({ message: 'name, email and password are required' });
  if (!ROLES.includes(role)) return res.status(400).json({ message: `role must be one of: ${ROLES.join(', ')}` });

  // Admin accounts can only be created with the secret invite code.
  if (role === 'Admin') {
    if (!process.env.ADMIN_INVITE_CODE || adminInviteCode !== process.env.ADMIN_INVITE_CODE) {
      return res.status(403).json({ message: 'Invalid admin invite code' });
    }
  }

  if (await User.exists({ email: String(email).toLowerCase().trim() })) {
    return res.status(409).json({ message: 'Email is already registered' });
  }

  const data = { name, email, password, phone, area, role };
  if (role === 'Provider') {
    data.providerProfile = { category, hourlyRate, bio, experienceYears, verificationStatus: 'Pending' };
  }

  const user = await User.create(data);
  return authResponse(user, 201, res);
});

// POST /api/auth/login
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ message: 'email and password are required' });

  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }
  return authResponse(user, 200, res);
});

// GET /api/auth/me
const me = asyncHandler(async (req, res) => res.json({ user: req.user }));

module.exports = { register, login, me };
