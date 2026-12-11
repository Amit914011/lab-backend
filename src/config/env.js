require('dotenv').config();

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/lab_management',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  jwtExpires: process.env.JWT_EXPIRES || '7d',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:3000',
  redisUrl: process.env.REDIS_URL || '', // empty = run without cache
  lab: {
    name: process.env.LAB_NAME || 'CityCare Diagnostics & Pathology Lab',
    address: process.env.LAB_ADDRESS || '12, Medical Road, Lucknow, Uttar Pradesh - 226001',
    phone: process.env.LAB_PHONE || '+91 98765 43210',
    email: process.env.LAB_EMAIL || 'reports@citycarelab.in',
  },
};

if (env.nodeEnv === 'production' && env.jwtSecret === 'dev-secret-change-me') {
  throw new Error('JWT_SECRET must be set in production');
}

module.exports = env;
