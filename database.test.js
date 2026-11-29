const mongoose = require('mongoose');
const connectDB = require('../database');

// Mock mongoose
jest.mock('mongoose');

// Mock console
global.console = {
  log: jest.fn(),
  error: jest.fn(),
};

// Mock process.exit
const mockExit = jest.spyOn(process, 'exit').mockImplementation(() => {});

describe('connectDB', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should connect to MongoDB successfully', async () => {
    mongoose.connect.mockResolvedValueOnce();

    await connectDB();

    expect(mongoose.connect).toHaveBeenCalledWith(process.env.MONGODB_URI || 'mongodb://localhost:27017/exam_management', {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    expect(console.log).toHaveBeenCalledWith('MongoDB connected successfully');
    expect(console.error).not.toHaveBeenCalled();
    expect(mockExit).not.toHaveBeenCalled();
  });

  it('should handle MongoDB connection error', async () => {
    const errorMessage = 'Connection error';
    mongoose.connect.mockRejectedValueOnce(new Error(errorMessage));

    await connectDB();

    expect(mongoose.connect).toHaveBeenCalledWith(process.env.MONGODB_URI || 'mongodb://localhost:27017/exam_management', {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    expect(console.error).toHaveBeenCalledWith('MongoDB connection error:', new Error(errorMessage));
    expect(mockExit).toHaveBeenCalledWith(1);
    expect(console.log).not.toHaveBeenCalled();
  });
});
