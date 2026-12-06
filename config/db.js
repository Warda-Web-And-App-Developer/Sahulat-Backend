const mongoose = require('mongoose');

// Cache the connection on `global` so warm serverless invocations (Vercel) reuse it.
const cached = global._sahulatMongo || (global._sahulatMongo = { conn: null, promise: null });

async function connectDB() {
  if (cached.conn && mongoose.connection.readyState === 1) return cached.conn;
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not defined');

  if (!cached.promise) {
    cached.promise = mongoose.connect(process.env.MONGO_URI, {
      bufferCommands: false,
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 10,
    });
  }
  try {
    cached.conn = await cached.promise;
  } catch (err) {
    cached.promise = null; // allow retry on next invocation
    throw err;
  }
  return cached.conn;
}

module.exports = connectDB;
