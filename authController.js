const User = require('../models/User');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const https = require('https');

const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '30d' });
};

const normalizeEmail = (email = '') => String(email).trim().toLowerCase();

const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

const RESET_CODE_TTL_MS = 10 * 60 * 1000;

const hashResetCode = (code) => crypto.createHash('sha256').update(code).digest('hex');

const sendResetCodeEmail = (email, code) => new Promise((resolve, reject) => {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESET_EMAIL_FROM;

  if (!apiKey || !from) {
    return reject(new Error('Password reset email is not configured.'));
  }

  const body = JSON.stringify({
    from,
    to: [email],
    subject: 'Your Exam Portal password reset code',
    text: `Your password reset code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this email.`
  });

  const request = https.request({
    hostname: 'api.resend.com',
    path: '/emails',
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body)
    }
  }, (response) => {
    let responseBody = '';
    response.on('data', (chunk) => { responseBody += chunk; });
    response.on('end', () => {
      if (response.statusCode >= 200 && response.statusCode < 300) return resolve();
      return reject(new Error(`Email provider rejected the request (${response.statusCode}): ${responseBody}`));
    });
  });

  request.on('error', reject);
  request.write(body);
  request.end();
});

const generateStudentId = () => `STU-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

const isDuplicateKeyError = (error, field) => (
  error?.code === 11000 &&
  (
    error?.keyPattern?.[field] ||
    error?.keyValue?.[field] ||
    String(error?.message || '').includes(field)
  )
);

const createStudentUser = async (payload) => {
  let lastError;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await User.create({
        ...payload,
        studentId: generateStudentId()
      });
    } catch (error) {
      if (!isDuplicateKeyError(error, 'studentId')) {
        throw error;
      }

      lastError = error;
    }
  }

  throw lastError;
};

// Register user
exports.register = async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || '');

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required.' });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({ message: 'Please provide a valid email address.' });
    }

    if (password.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters long.' });
    }

    // Check if user exists
    const userExists = await User.findOne({ email });
    if (userExists) {
      return res.status(400).json({ message: 'User already exists' });
    }

    // Create user
    const user = await createStudentUser({
      name,
      email,
      password,
      role: 'student',
      profilePicture: req.file ? req.file.path.replace(/\\/g, '/') : ''
    });

    if (user) {
      res.status(201).json({
        _id: user._id,
        studentId: user.studentId,
        name: user.name,
        email: user.email,
        role: user.role,
        profilePicture: user.profilePicture,
        token: generateToken(user._id)
      });
    } else {
      res.status(400).json({ message: 'Invalid user data' });
    }
  } catch (error) {
    if (isDuplicateKeyError(error, 'email')) {
      return res.status(400).json({ message: 'User already exists' });
    }

    if (error?.name === 'ValidationError') {
      return res.status(400).json({ message: error.message });
    }

    res.status(500).json({ message: 'Unable to register user.' });
  }
};

// Login user
exports.login = async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || '');

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    // Check for user email
    const user = await User.findOne({ email }).select('+password');

    if (user && await user.correctPassword(password)) {
      res.json({
        _id: user._id,
        studentId: user.studentId,
        name: user.name,
        email: user.email,
        role: user.role,
        profilePicture: user.profilePicture,
        token: generateToken(user._id)
      });
    } else {
      res.status(401).json({ message: 'Invalid email or password' });
    }
  } catch (error) {
    res.status(500).json({ message: 'Unable to process login.' });
  }
};

// Request a six-digit code for a password reset. The same response is used for
// every address so this endpoint does not reveal whether an account exists.
exports.requestPasswordReset = async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);

    if (!isValidEmail(email)) {
      return res.status(400).json({ message: 'Please provide a valid email address.' });
    }

    const user = await User.findOne({ email }).select('+passwordResetCode +passwordResetExpires');
    if (!user) {
      return res.json({ message: 'If an account exists for that email, a verification code has been sent.' });
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    user.passwordResetCode = hashResetCode(code);
    user.passwordResetExpires = new Date(Date.now() + RESET_CODE_TTL_MS);
    await user.save({ validateBeforeSave: false });

    if (process.env.NODE_ENV === 'production') {
      await sendResetCodeEmail(user.email, code);
      return res.json({ message: 'If an account exists for that email, a verification code has been sent.' });
    }

    // Local development has no email service by default. Never enable this in production.
    return res.json({
      message: 'Verification code created. In production it will be sent by email.',
      developmentCode: code
    });
  } catch (error) {
    return res.status(503).json({ message: 'Unable to send a verification code right now. Please try again later.' });
  }
};

// Verify the code and replace the password in a single request, making every
// successful code single-use.
exports.resetPassword = async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const code = String(req.body.code || '').trim();
    const password = String(req.body.password || '');

    if (!isValidEmail(email) || !/^\d{6}$/.test(code) || password.length < 8) {
      return res.status(400).json({ message: 'Enter a valid email, 6-digit verification code, and a password with at least 8 characters.' });
    }

    const user = await User.findOne({
      email,
      passwordResetCode: hashResetCode(code),
      passwordResetExpires: { $gt: new Date() }
    }).select('+password +passwordResetCode +passwordResetExpires');

    if (!user) {
      return res.status(400).json({ message: 'The verification code is invalid or has expired. Request a new code and try again.' });
    }

    user.password = password;
    user.passwordResetCode = undefined;
    user.passwordResetExpires = undefined;
    await user.save();

    return res.json({ message: 'Your password has been reset. You can now sign in.' });
  } catch (error) {
    return res.status(500).json({ message: 'Unable to reset password. Please try again.' });
  }
};
