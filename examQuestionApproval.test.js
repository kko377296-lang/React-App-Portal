jest.mock('../models/Exam', () => ({
  findById: jest.fn(),
  findByIdAndUpdate: jest.fn()
}));

jest.mock('../models/Question', () => ({
  find: jest.fn(),
  findOne: jest.fn()
}));

jest.mock('../models/Result', () => ({}));
jest.mock('../models/User', () => ({}));

const Exam = require('../models/Exam');
const Question = require('../models/Question');
const { getExamQuestions, updateExam } = require('../controllers/examController');

const createMockResponse = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

describe('exam question approval rules', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns only safe fields and queries active approved questions for students', async () => {
    Exam.findById.mockResolvedValue({ _id: 'exam-1', isActive: true });
    Question.find.mockResolvedValue([{
      _id: 'question-1',
      examId: 'exam-1',
      questionText: 'Pick the correct answer',
      questionImage: '',
      questionType: 'mcq',
      options: ['A', 'B'],
      correctAnswer: 1,
      textAnswer: '',
      explanation: 'Private explanation',
      answerInputType: 'single-line',
      characterLimit: 150,
      marks: 1
    }]);
    const req = { params: { id: 'exam-1' }, user: { role: 'student' } };
    const res = createMockResponse();

    await getExamQuestions(req, res);

    expect(Question.find).toHaveBeenCalledWith({
      $or: [{ examId: 'exam-1' }, { examIds: 'exam-1' }],
      $and: [
        { $or: [{ status: 'approved' }, { status: { $exists: false } }] },
        { $or: [{ isActive: true }, { isActive: { $exists: false } }] }
      ]
    });
    const returnedQuestion = res.json.mock.calls[0][0][0];
    expect(returnedQuestion.questionText).toBe('Pick the correct answer');
    expect(returnedQuestion).not.toHaveProperty('correctAnswer');
    expect(returnedQuestion).not.toHaveProperty('textAnswer');
    expect(returnedQuestion).not.toHaveProperty('explanation');
  });

  it('refuses to activate an exam that contains unapproved questions', async () => {
    Question.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue({ _id: 'question-2' }) });
    const req = { params: { id: 'exam-1' }, body: { isActive: true } };
    const res = createMockResponse();

    await updateExam(req, res);

    expect(Question.findOne).toHaveBeenCalledWith({
      $and: [
        { $or: [{ examId: 'exam-1' }, { examIds: 'exam-1' }] },
        { $or: [
          { status: { $exists: true, $ne: 'approved' } },
          { isActive: { $exists: true, $ne: true } }
        ] }
      ]
    });
    expect(res.status).toHaveBeenCalledWith(409);
    expect(Exam.findByIdAndUpdate).not.toHaveBeenCalled();
  });
});
