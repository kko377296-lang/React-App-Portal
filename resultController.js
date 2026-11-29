const Result = require('../models/Result');
const Question = require('../models/Question');
const Exam = require('../models/Exam');
const calculateScore = require('../utils/calculateScore');

const hidePendingResultDetails = (result) => {
  if (result.declarationStatus !== 'pending') {
    return result;
  }

  const safeResult = result.toObject ? result.toObject() : { ...result };
  safeResult.score = null;
  safeResult.responses = [];
  safeResult.publishedAt = null;
  return safeResult;
};

// Get all results for the logged-in student
exports.getResults = async (req, res) => {
  try {
    const results = await Result.find({ userId: req.user.id })
      .populate('examId', ['title', 'totalMarks', 'passingMarks', 'resultReleaseAt'])
      .sort({ createdAt: -1 });
    res.json(results.map(hidePendingResultDetails));
  } catch (err) {
    console.error(err.message);
    res.status(500).send('Server Error');
  }
};

// @route   POST api/results
// @desc    Submit a result for an exam
// @access  Private
exports.submitResult = async (req, res) => {
  const { examId, responses, timeTaken } = req.body;
  const userId = req.user.id;

  try {
    if (!examId || !Array.isArray(responses) || typeof timeTaken !== 'number') {
      return res.status(400).json({ message: 'Invalid result submission payload.' });
    }

    const exam = await Exam.findById(examId);
    if (!exam || !exam.isActive) {
      return res.status(404).json({ message: 'Exam not found.' });
    }

    const existingResult = await Result.findOne({ userId, examId });
    if (existingResult) {
      return res.status(409).json({ message: 'You have already submitted this exam.' });
    }

    const { score, totalMarks, detailedResponses } = await calculateScore(responses);

    const newResult = new Result({
      userId,
      examId,
      score,
      totalMarks,
      declarationStatus: 'pending',
      publishedAt: null,
      responses: detailedResponses,
      timeTaken,
    });

    const result = await newResult.save();
    res.json(result);
  } catch (err) {
    res.status(500).send('Server Error');
  }
};

// Get a single result by ID
exports.getResultById = async (req, res) => {
  try {
    const result = await Result.findById(req.params.id)
      .populate('examId', ['title', 'passingMarks', 'resultReleaseAt']);
    if (!result) {
      return res.status(404).json({ msg: 'Result not found' });
    }

    const isStudentOwner =
      req.user.role === 'student' &&
      result.userId.toString() === req.user.id.toString();

    if (req.user.role === 'student' && !isStudentOwner) {
      return res.status(403).json({ msg: 'Access denied' });
    }

    if (result.declarationStatus === 'pending' && req.user.role === 'student') {
      return res.json({ result: hidePendingResultDetails(result), questions: [] });
    }

    const questions = await Question.find({ examId: result.examId._id });
    res.json({ result, questions });
  } catch (err) {
    if (err.kind === 'ObjectId') {
      return res.status(404).json({ msg: 'Result not found' });
    }
    res.status(500).send('Server Error');
  }
};
