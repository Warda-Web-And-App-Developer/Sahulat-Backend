const jwt = require('jsonwebtoken');
const User = require('../models/User');

/**
 * Socket.IO setup: JWT handshake auth + one private room per user (`user_<id>`).
 * Client connects with: io(URL, { auth: { token } })
 */
function initSocket(io) {
  io.use(async (socket, next) => {
    try {
      const header = socket.handshake.headers?.authorization || '';
      const token = socket.handshake.auth?.token || (header.startsWith('Bearer ') ? header.slice(7) : null);
      if (!token) return next(new Error('Authentication error: token missing'));

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select('name role');
      if (!user) return next(new Error('Authentication error: user not found'));

      socket.user = { id: user._id.toString(), role: user.role, name: user.name };
      return next();
    } catch (err) {
      return next(new Error('Authentication error: invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user_${socket.user.id}`);
    socket.emit('connected', { userId: socket.user.id, role: socket.user.role });
    socket.on('disconnect', () => {});
  });
}

/**
 * Emit an event to one or more users' rooms. Safe no-op when no Socket.IO
 * server is attached (e.g. serverless Vercel deployment).
 */
function emitToUsers(app, userIds, event, payload) {
  const io = app.get('io');
  if (!io) return;
  [...new Set(userIds.filter(Boolean).map(String))].forEach((id) => io.to(`user_${id}`).emit(event, payload));
}

module.exports = initSocket;
module.exports.emitToUsers = emitToUsers;
