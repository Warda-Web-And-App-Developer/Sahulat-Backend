const mongoose = require('mongoose');
const { CATEGORIES } = require('../utils/constants');

const serviceSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    category: { type: String, enum: CATEGORIES, required: true },
    basePrice: { type: Number, required: true, min: 0 },
    description: { type: String, trim: true, default: '' },
    estimatedDuration: { type: String, trim: true, default: '' }, // e.g. "60 min"
  },
  { timestamps: true }
);

module.exports = mongoose.models.Service || mongoose.model('Service', serviceSchema);
