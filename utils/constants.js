const ROLES = ['Customer', 'Provider', 'Admin'];
const CATEGORIES = ['Home Repair', 'Healthcare', 'Bill Assistance', 'Tutoring', 'Cleaning', 'Pest Control', 'AC Repair', 'Painting', 'Appliance Repair', 'Plumbing', 'Electrical', 'Carpentry', ''];
const BOOKING_STATUSES = ['Requested', 'Accepted', 'On the way', 'In Progress', 'Completed', 'Cancelled'];
const VERIFICATION_STATUSES = ['Pending', 'Verified', 'Rejected'];

// Allowed booking state machine: current status -> next statuses
const TRANSITIONS = {
  Requested: ['Accepted', 'Cancelled'],
  Accepted: ['On the way', 'Cancelled'],
  'On the way': ['In Progress', 'Cancelled'],
  'In Progress': ['Completed'],
  Completed: [],
  Cancelled: [],
};

module.exports = { ROLES, CATEGORIES, BOOKING_STATUSES, VERIFICATION_STATUSES, TRANSITIONS };
