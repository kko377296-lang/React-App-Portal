const request = require('supertest');
const express = require('express');
const authRouter = require('../routes/auth');

// Mock the controller functions
jest.mock('../controllers/authController', () => ({
  register: jest.fn((req, res) => res.status(201).json({ message: 'User registered successfully' })),
  login: jest.fn((req, res) => res.status(200).json({ token: 'fake-token' })),
  requestPasswordReset: jest.fn((req, res) => res.status(200).json({ message: 'Verification code sent' })),
  resetPassword: jest.fn((req, res) => res.status(200).json({ message: 'Password reset' })),
}));

const app = express();
app.use(express.json());
app.use('/auth', authRouter);

describe('Auth Routes', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /auth/register', () => {
    it('should call the register controller and return 201', async () => {
      const response = await request(app)
        .post('/auth/register')
        .send({ username: 'testuser', password: 'password' });

      expect(response.status).toBe(201);
      expect(response.body.message).toBe('User registered successfully');
      const { register } = require('../controllers/authController');
      expect(register).toHaveBeenCalledTimes(1);
    });
  });

  describe('POST /auth/login', () => {
    it('should call the login controller and return 200 with a token', async () => {
      const response = await request(app)
        .post('/auth/login')
        .send({ username: 'testuser', password: 'password' });

      expect(response.status).toBe(200);
      expect(response.body.token).toBe('fake-token');
      const { login } = require('../controllers/authController');
      expect(login).toHaveBeenCalledTimes(1);
    });

    it('should rate limit repeated login attempts', async () => {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const response = await request(app)
          .post('/auth/login')
          .set('X-Forwarded-For', '203.0.113.10')
          .send({ username: 'testuser', password: 'password' });

        expect(response.status).toBe(200);
      }

      const blockedResponse = await request(app)
        .post('/auth/login')
        .set('X-Forwarded-For', '203.0.113.10')
        .send({ username: 'testuser', password: 'password' });

      expect(blockedResponse.status).toBe(429);
      expect(blockedResponse.body.message).toMatch(/too many authentication attempts/i);
    });
  });

  describe('password reset routes', () => {
    it('should call the forgot-password controller', async () => {
      const response = await request(app)
        .post('/auth/forgot-password')
        .set('X-Forwarded-For', '203.0.113.11')
        .send({ email: 'test@example.com' });

      expect(response.status).toBe(200);
      expect(require('../controllers/authController').requestPasswordReset).toHaveBeenCalledTimes(1);
    });

    it('should call the reset-password controller', async () => {
      const response = await request(app)
        .post('/auth/reset-password')
        .set('X-Forwarded-For', '203.0.113.12')
        .send({ email: 'test@example.com', code: '123456', password: 'newpassword123' });

      expect(response.status).toBe(200);
      expect(require('../controllers/authController').resetPassword).toHaveBeenCalledTimes(1);
    });
  });
});
