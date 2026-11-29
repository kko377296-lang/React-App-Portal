jest.mock('../models/User', () => ({
  findOne: jest.fn(),
  create: jest.fn()
}));

jest.mock('jsonwebtoken', () => ({
  sign: jest.fn(() => 'signed-token')
}));

const User = require('../models/User');
const { register } = require('../controllers/authController');

const createMockResponse = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

describe('authController security', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('forces public registration to create student accounts only', async () => {
    User.findOne.mockResolvedValue(null);
    User.create.mockImplementation(async (payload) => ({
      _id: 'user-1',
      ...payload
    }));

    const req = {
      body: {
        name: 'Alice',
        email: 'Alice@example.com',
        password: 'securepass123',
        role: 'admin'
      },
      file: null
    };
    const res = createMockResponse();

    await register(req, res);

    expect(User.create).toHaveBeenCalledWith(expect.objectContaining({
      role: 'student',
      email: 'alice@example.com'
    }));
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      role: 'student'
    }));
  });

  it('rejects weak passwords during registration', async () => {
    const req = {
      body: {
        name: 'Bob',
        email: 'bob@example.com',
        password: 'short'
      },
      file: null
    };
    const res = createMockResponse();

    await register(req, res);

    expect(User.create).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringMatching(/at least 8/i)
    }));
  });
});
