jest.mock('../models/Question', () => ({
  create: jest.fn(),
  find: jest.fn()
}));

jest.mock('../models/Exam', () => ({ find: jest.fn() }));

const Question = require('../models/Question');
const { addQuestion } = require('../controllers/questionController');

const createMockResponse = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

const createFindChain = (value) => {
  const chain = {};
  chain.select = jest.fn(() => chain);
  chain.limit = jest.fn(() => chain);
  chain.sort = jest.fn(() => chain);
  chain.lean = jest.fn(() => Promise.resolve(value));
  return chain;
};

const validBody = () => ({
  questionText: 'What is the capital of France?',
  questionType: 'mcq',
  options: ['Rome', 'Paris'],
  correctAnswer: '1',
  marks: '1',
  subject: 'Geography',
  topic: 'Europe',
  difficulty: 'easy',
  tags: '["capitals"]'
});

describe('question bank controller', () => {
  beforeEach(() => jest.clearAllMocks());

  it('creates an unassigned question in draft status with normalized tags', async () => {
    Question.find.mockImplementation(() => createFindChain([]));
    Question.create.mockImplementation(async (payload) => ({ _id: 'question-1', ...payload }));
    const req = { body: validBody(), file: null, user: { _id: '507f1f77bcf86cd799439011' } };
    const res = createMockResponse();

    await addQuestion(req, res);

    expect(Question.create).toHaveBeenCalledWith(expect.objectContaining({
      examId: null,
      examIds: [],
      status: 'draft',
      tags: ['capitals'],
      version: 1
    }));
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it('returns a field-specific validation error before querying the database', async () => {
    const req = { body: { ...validBody(), options: ['Rome', 'Paris'], correctAnswer: '5' }, file: null };
    const res = createMockResponse();

    await addQuestion(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/available options as the correct answer/i) }));
    expect(Question.find).not.toHaveBeenCalled();
    expect(Question.create).not.toHaveBeenCalled();
  });

  it('detects an exact duplicate and asks for review before creating another copy', async () => {
    Question.find.mockImplementationOnce(() => createFindChain([{
      _id: 'duplicate-1',
      questionText: 'What is the capital of France?',
      subject: 'Geography',
      topic: 'Europe',
      difficulty: 'easy'
    }]));
    const req = { body: validBody(), file: null, user: { _id: '507f1f77bcf86cd799439011' } };
    const res = createMockResponse();

    await addQuestion(req, res);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      duplicateQuestion: expect.objectContaining({ id: 'duplicate-1', similarity: 100 })
    }));
    expect(Question.create).not.toHaveBeenCalled();
  });
});
