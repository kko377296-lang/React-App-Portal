jest.mock('../models/Exam', () => ({
  findById: jest.fn(),
  find: jest.fn(),
  updateMany: jest.fn()
}));
jest.mock('../models/Result', () => ({
  countDocuments: jest.fn(),
  updateMany: jest.fn()
}));

const Exam = require('../models/Exam');
const Result = require('../models/Result');
const { publishDueExamResults } = require('../services/resultReleaseScheduler');
const { scheduleExamResults } = require('../controllers/adminController');

const createMockResponse = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

describe('scheduled exam result releases', () => {
  beforeEach(() => jest.clearAllMocks());

  it('publishes all pending results for due exams at the same time', async () => {
    const now = new Date('2026-11-01T10:00:00.000Z');
    const dueExams = [{ _id: 'exam-1' }, { _id: 'exam-2' }];
    Exam.find.mockReturnValue({
      select: jest.fn().mockResolvedValue(dueExams)
    });
    Result.updateMany.mockResolvedValue({ modifiedCount: 3 });
    Exam.updateMany.mockResolvedValue({ modifiedCount: 2 });

    await expect(publishDueExamResults(now)).resolves.toBe(3);

    expect(Exam.find).toHaveBeenCalledWith({
      resultReleaseAt: { $ne: null, $lte: now },
      resultReleasedAt: null
    });
    expect(Result.updateMany).toHaveBeenCalledWith(
      { examId: { $in: ['exam-1', 'exam-2'] }, declarationStatus: 'pending' },
      { $set: { declarationStatus: 'published', publishedAt: now } }
    );
    expect(Exam.updateMany).toHaveBeenCalledWith(
      { _id: { $in: ['exam-1', 'exam-2'] }, resultReleasedAt: null },
      { $set: { resultReleasedAt: now } }
    );
  });

  it('does not query results when no release time is due', async () => {
    Exam.find.mockReturnValue({
      select: jest.fn().mockResolvedValue([])
    });

    await expect(publishDueExamResults(new Date())).resolves.toBe(0);

    expect(Result.updateMany).not.toHaveBeenCalled();
    expect(Exam.updateMany).not.toHaveBeenCalled();
  });

  it('schedules a future release for every pending result in an exam', async () => {
    const releaseAt = new Date(Date.now() + 60 * 60 * 1000);
    const exam = {
      _id: 'exam-1',
      scheduledEnd: new Date(Date.now() + 30 * 60 * 1000),
      save: jest.fn()
    };
    Exam.findById.mockResolvedValue(exam);
    Result.countDocuments.mockResolvedValue(4);
    const req = {
      params: { examId: 'exam-1' },
      body: { releaseAt: releaseAt.toISOString() }
    };
    const res = createMockResponse();

    await scheduleExamResults(req, res);

    expect(exam.resultReleaseAt).toEqual(releaseAt);
    expect(exam.resultReleasedAt).toBeNull();
    expect(exam.save).toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Results scheduled successfully.'
    }));
  });

  it('rejects a release scheduled before the exam closes', async () => {
    const releaseAt = new Date(Date.now() + 60 * 60 * 1000);
    const exam = {
      _id: 'exam-1',
      scheduledEnd: new Date(Date.now() + 2 * 60 * 60 * 1000),
      save: jest.fn()
    };
    Exam.findById.mockResolvedValue(exam);
    Result.countDocuments.mockResolvedValue(1);
    const req = {
      params: { examId: 'exam-1' },
      body: { releaseAt: releaseAt.toISOString() }
    };
    const res = createMockResponse();

    await scheduleExamResults(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(exam.save).not.toHaveBeenCalled();
  });
});
