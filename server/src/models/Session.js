const mongoose = require('mongoose');
const { Schema } = mongoose;

// US6 sign-in session. Only a SHA-256 hash of the bearer token is stored, so a
// database leak does not hand out working sessions. No password is ever stored.
const sessionSchema = new Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    username: { type: String, required: true, lowercase: true, trim: true },
    // Set only through PUT /api/auth/session/employee-mode while demo mode is on.
    demoEmployee: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// MongoDB deletes a session automatically once expiresAt passes.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Session', sessionSchema);
