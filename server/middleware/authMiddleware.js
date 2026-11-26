import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';

/**
 * JWT Secret Management & Candidate Verification:
 * - Active signing secret: process.env.JWT_SECRET (strictly required in production).
 *   In non-production/testing, a deterministic fallback ensures local tests run out-of-the-box.
 * - Previous secret (JWT_PREVIOUS_SECRET): supported for seamless key rotation, allowing tokens
 *   signed under the previous key to still be verified until expired.
 * - Production check: fails safely and halts request verification if JWT_SECRET is absent in production.
 */
const getActiveSecret = () => {
  return process.env.JWT_SECRET || (process.env.NODE_ENV !== 'production' ? 'dev_secret_key' : undefined);
};

const getCandidateSecrets = () => {
  const active = getActiveSecret();
  const previous = process.env.JWT_PREVIOUS_SECRET;
  return [active, previous].filter(Boolean);
};

export const protect = async (req, res, next) => {
  let token;

  // Fail safely if in production and active secret is missing
  const activeSecret = getActiveSecret();
  if (process.env.NODE_ENV === 'production' && !activeSecret) {
    console.error('FATAL: JWT_SECRET environment variable is missing in production');
    return res.status(500).json({ message: 'Authentication service configuration error' });
  }

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];

      const candidateSecrets = getCandidateSecrets();
      let decoded = null;

      // Verification loop supports controlled secret rotation:
      // Attempts active secret first; falls back to previous secret if configured.
      for (const secret of candidateSecrets) {
        try {
          decoded = jwt.verify(token, secret);
          if (decoded) break;
        } catch {
          // Token did not verify with this secret; try next candidate secret
        }
      }

      if (!decoded || !decoded.id) {
        return res.status(401).json({ message: 'Not authorized, token invalid or expired' });
      }

      // Attach user info to req (ensuring multi-tenant patient data isolation)
      if (req.app.locals.useMemoryDb) {
        const user = req.app.locals.inMemoryDb?.users?.find(u => String(u._id) === String(decoded.id));
        if (!user) {
          return res.status(401).json({ message: 'Not authorized, user not found' });
        }
        const { password: _, ...userSafe } = user;
        req.user = userSafe;
      } else {
        if (!mongoose.Types.ObjectId.isValid(decoded.id)) {
          return res.status(401).json({ message: 'Not authorized, invalid user token ID' });
        }
        req.user = await User.findById(decoded.id).select('-password');
        if (!req.user) {
          return res.status(401).json({ message: 'Not authorized, user not found' });
        }
      }
      return next();
    } catch (error) {
      console.error('JWT Verification Error:', error.message);
      return res.status(401).json({ message: 'Not authorized, token failed' });
    }
  }

  return res.status(401).json({ message: 'Not authorized, no token provided' });
};
