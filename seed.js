require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const Service = require('./models/Service');
const Booking = require('./models/Booking');
const Transaction = require('./models/Transaction');
const Notification = require('./models/Notification');
const Counter = require('./models/Counter');

const hoursAgo = (h) => new Date(Date.now() - h * 3600 * 1000);
const daysFromNow = (d) => new Date(Date.now() + d * 86400 * 1000);

async function seed() {
  await connectDB();
  console.log('Clearing existing data...');
  await Promise.all([User, Service, Booking, Transaction, Notification, Counter].map((m) => m.deleteMany({})));

  // ---- Users (create() so passwords are hashed) ----
  const admin = await User.create({
    name: 'Sahulat Admin', email: 'admin@sahulat.pk', password: 'Admin@123', role: 'Admin', phone: '0300-0000000', area: 'Karachi',
  });
  const ayesha = await User.create({
    name: 'Ayesha Khan', email: 'ayesha@sahulat.pk', password: 'User@123', role: 'Customer',
    phone: '0301-1111111', area: 'Gulshan-e-Iqbal', walletBalance: 15000,
  });
  const bilal = await User.create({
    name: 'Bilal Ahmed', email: 'bilal@sahulat.pk', password: 'User@123', role: 'Customer',
    phone: '0302-2222222', area: 'North Nazimabad',
  });
  const usman = await User.create({
    name: 'Usman Electric', email: 'usman.electric@sahulat.pk', password: 'User@123', role: 'Provider',
    phone: '0303-3333333', area: 'Gulshan-e-Iqbal',
    providerProfile: {
      category: 'Home Repair', hourlyRate: 800, experienceYears: 8, verificationStatus: 'Verified',
      bio: 'Licensed electrician for wiring, fans and fault finding.', ratingAvg: 4.7, totalReviews: 31,
      documentUrl: 'https://example.com/docs/usman-cnic.pdf',
    },
  });
  const sara = await User.create({
    name: 'Dr. Sara Malik', email: 'dr.sara@sahulat.pk', password: 'User@123', role: 'Provider',
    phone: '0304-4444444', area: 'Clifton',
    providerProfile: {
      category: 'Healthcare', hourlyRate: 1500, experienceYears: 10, verificationStatus: 'Verified',
      bio: 'MBBS physician offering home visits and online consultations.', ratingAvg: 4.9, totalReviews: 52,
      documentUrl: 'https://example.com/docs/sara-license.pdf',
    },
  });
  const kamran = await User.create({
    name: 'Kamran Tutor', email: 'kamran.tutor@sahulat.pk', password: 'User@123', role: 'Provider',
    phone: '0305-5555555', area: 'DHA',
    providerProfile: {
      category: 'Tutoring', hourlyRate: 600, experienceYears: 4, verificationStatus: 'Pending',
      bio: 'Math and science tutor for Matric and O-Levels.',
      documentUrl: 'https://example.com/docs/kamran-degree.pdf',
    },
  });

  // ---- Services ----
  const s = {};
  const serviceData = [
    { key: 'wiring', title: 'Electrical Wiring Repair', category: 'Home Repair', basePrice: 2500, estimatedDuration: '90 min', description: 'Diagnose and repair faulty wiring, sockets and switches.' },
    { key: 'fan', title: 'Ceiling Fan Installation', category: 'Home Repair', basePrice: 1500, estimatedDuration: '60 min', description: 'Install or replace a ceiling fan.' },
    { key: 'plumb', title: 'Plumbing Leak Fix', category: 'Home Repair', basePrice: 2000, estimatedDuration: '60 min', description: 'Fix leaking taps, pipes and fittings.' },
    { key: 'visit', title: 'Home Doctor Visit', category: 'Healthcare', basePrice: 3000, estimatedDuration: '45 min', description: 'A doctor visits you at home for a check-up.' },
    { key: 'online', title: 'Online Doctor Consultation', category: 'Healthcare', basePrice: 1500, estimatedDuration: '30 min', description: 'Video consultation with a registered doctor.' },
    { key: 'nurse', title: 'Nurse Care at Home', category: 'Healthcare', basePrice: 2200, estimatedDuration: '120 min', description: 'Injections, dressing and post-operative care.' },
    { key: 'bills', title: 'Utility Bill Payment Help', category: 'Bill Assistance', basePrice: 500, estimatedDuration: '30 min', description: 'Help paying electricity, gas and water bills.' },
    { key: 'tax', title: 'Tax Filing Assistance', category: 'Bill Assistance', basePrice: 3000, estimatedDuration: '90 min', description: 'Guidance for filing your annual return.' },
    { key: 'math', title: 'Matric Math & Science Tutoring', category: 'Tutoring', basePrice: 1200, estimatedDuration: '60 min', description: 'One-on-one tutoring session.' },
    { key: 'english', title: 'English Speaking Coaching', category: 'Tutoring', basePrice: 1000, estimatedDuration: '60 min', description: 'Conversation practice and fluency coaching.' },
  ];
  for (const { key, ...rest } of serviceData) s[key] = await Service.create(rest);

  // ---- Sample bookings across every status ----
  const year = new Date().getFullYear();
  const track = async () => `SH-${year}-${String(await Counter.next(`booking-${year}`)).padStart(4, '0')}`;
  const hist = (customer, provider, steps) =>
    steps.map(([status, who, h]) => ({
      status, changedBy: who === 'c' ? customer._id : provider._id, role: who === 'c' ? 'Customer' : 'Provider', timestamp: hoursAgo(h),
    }));
  const mk = async (customer, provider, svc, status, steps, extra = {}) =>
    Booking.create({
      trackingNumber: await track(), customer: customer._id, provider: provider._id, service: svc._id,
      area: customer.area, address: `House ${Math.floor(Math.random() * 90) + 10}, Block ${'ABCDEF'[Math.floor(Math.random() * 6)]}, ${customer.area}, Karachi`,
      scheduledDate: daysFromNow(extra.days ?? 2), scheduledTime: extra.time || '11:00', notes: extra.notes || '',
      amount: svc.basePrice, status, paymentStatus: extra.paymentStatus || 'Unpaid', statusHistory: hist(customer, provider, steps),
    });

  const b1 = await mk(ayesha, usman, s.wiring, 'Requested', [['Requested', 'c', 2]], { notes: 'Sparks from the bedroom socket.' });
  await mk(ayesha, sara, s.visit, 'Accepted', [['Requested', 'c', 20], ['Accepted', 'p', 18]], { days: 1, time: '16:00' });
  await mk(ayesha, usman, s.fan, 'In Progress', [['Requested', 'c', 30], ['Accepted', 'p', 28], ['On the way', 'p', 3], ['In Progress', 'p', 1]], { days: 0, time: '10:00' });
  const done = await mk(bilal, sara, s.online, 'Completed',
    [['Requested', 'c', 72], ['Accepted', 'p', 70], ['On the way', 'p', 49], ['In Progress', 'p', 48], ['Completed', 'p', 47]],
    { days: -2, time: '18:00', paymentStatus: 'Paid' });
  await mk(bilal, usman, s.plumb, 'On the way', [['Requested', 'c', 6], ['Accepted', 'p', 5], ['On the way', 'p', 1]], { days: 0, time: '15:00' });
  await mk(bilal, sara, s.nurse, 'Cancelled', [['Requested', 'c', 40], ['Cancelled', 'c', 38]], { days: 3 });

  // Paid booking -> matching transaction + wallet movements
  const rcpSeq = await Counter.next(`receipt-${year}`);
  await Transaction.create({
    idempotencyKey: `seed-pay-${done._id}`, booking: done._id, customer: bilal._id, provider: sara._id,
    amount: done.amount, receiptNumber: `RCP-${year}-${String(rcpSeq).padStart(4, '0')}`,
  });
  await User.updateOne({ _id: bilal._id }, { $inc: { walletBalance: -done.amount } });
  await User.updateOne({ _id: sara._id }, { $inc: { walletBalance: done.amount } });

  // A few notifications
  await Notification.insertMany([
    { recipient: usman._id, title: 'New booking request', message: `Ayesha Khan requested "Electrical Wiring Repair" (${b1.trackingNumber}).`, bookingId: b1._id },
    { recipient: sara._id, title: 'Payment received', message: `PKR ${done.amount} received for booking ${done.trackingNumber}.`, bookingId: done._id },
    { recipient: admin._id, title: 'New provider application', message: 'Kamran Tutor applied as a Tutoring provider and is awaiting verification.' },
  ]);
  void kamran;

  console.log('Seed complete.\n');
  console.log('Admin    admin@sahulat.pk / Admin@123');
  console.log('Customer ayesha@sahulat.pk / User@123  (PKR 15,000)');
  console.log('Customer bilal@sahulat.pk  / User@123');
  console.log('Provider usman.electric@sahulat.pk / User@123 (Verified)');
  console.log('Provider dr.sara@sahulat.pk        / User@123 (Verified)');
  console.log('Provider kamran.tutor@sahulat.pk   / User@123 (Pending)');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
