const Exam = require('../models/Exam');
const Question = require('../models/Question');
const Result = require('../models/Result');
const User = require('../models/User');

const normalizeSections = (sections = [], fallbackDuration = 0) => {
  const rawSections = Array.isArray(sections) ? sections : [];
  const normalizedSections = rawSections
    .map((section) => ({
      _id: section._id,
      title: String(section.title || '').trim(),
      description: String(section.description || '').trim(),
      duration: Number(section.duration || 0)
    }))
    .filter((section) => section.title && section.duration > 0);

  if (normalizedSections.length > 0) {
    return normalizedSections;
  }

  return [
    {
      title: 'Main Section',
      description: '',
      duration: Number(fallbackDuration || 1)
    }
  ];
};

const getSectionsDuration = (exam, questions = []) => {
  const sections = Array.isArray(exam.sections) && exam.sections.length > 0
    ? exam.sections
    : [{ duration: exam.duration }];

  if (questions.length === 0 || sections.length <= 1) {
    return sections.reduce((sum, section) => sum + Number(section.duration || 0), 0);
  }

  const firstSectionId = String(sections[0]._id);
  const usedSectionIds = new Set(questions.map((question) => String(question.sectionId || firstSectionId)));

  return sections
    .filter((section) => usedSectionIds.has(String(section._id)))
    .reduce((sum, section) => sum + Number(section.duration || 0), 0);
};

const getExamAvailability = (exam, currentTime = new Date()) => {
  const scheduledStart = exam.scheduledStart ? new Date(exam.scheduledStart) : null;
  const scheduledEnd = exam.scheduledEnd ? new Date(exam.scheduledEnd) : null;

  if (!exam.isActive) {
    return {
      status: 'inactive',
      isLive: false,
      message: 'This exam is currently inactive.'
    };
  }

  if (scheduledStart && currentTime < scheduledStart) {
    return {
      status: 'scheduled',
      isLive: false,
      message: 'This exam is scheduled and has not started yet.'
    };
  }

  if (scheduledEnd && currentTime > scheduledEnd) {
    return {
      status: 'ended',
      isLive: false,
      message: 'This exam is no longer available.'
    };
  }

  if (exam.resultReleaseAt && currentTime >= new Date(exam.resultReleaseAt)) {
    return {
      status: 'ended',
      isLive: false,
      message: 'This exam is closed for result release.'
    };
  }

  return {
    status: 'live',
    isLive: true,
    message: 'This exam is live.'
  };
};

const validateExamSchedule = (payload) => {
  const hasStart = Object.prototype.hasOwnProperty.call(payload, 'scheduledStart');
  const hasEnd = Object.prototype.hasOwnProperty.call(payload, 'scheduledEnd');
  const scheduledStart = hasStart && payload.scheduledStart ? new Date(payload.scheduledStart) : null;
  const scheduledEnd = hasEnd && payload.scheduledEnd ? new Date(payload.scheduledEnd) : null;

  if (hasStart && payload.scheduledStart && Number.isNaN(scheduledStart.getTime())) {
    return 'Scheduled start time is invalid.';
  }

  if (hasEnd && payload.scheduledEnd && Number.isNaN(scheduledEnd.getTime())) {
    return 'Scheduled end time is invalid.';
  }

  if (scheduledStart && scheduledEnd && scheduledEnd <= scheduledStart) {
    return 'Scheduled end time must be later than scheduled start time.';
  }

  return null;
};

// Create a new exam
exports.createExam = async (req, res) => {
  try {
    const { title, description, duration, totalMarks, passingMarks, negativeMarking, negativeMarkingValue, category, isActive, scheduledStart, scheduledEnd } = req.body;
    const scheduleError = validateExamSchedule(req.body);

    if (scheduleError) {
      return res.status(400).json({ message: scheduleError });
    }

    const sections = normalizeSections(req.body.sections, duration);
    const normalizedDuration = sections.reduce((sum, section) => sum + section.duration, 0);
    
    const exam = await Exam.create({
      title,
      description,
      duration: normalizedDuration,
      sections,
      totalMarks,
      passingMarks,
      negativeMarking,
      negativeMarkingValue,
      category,
      isActive,
      scheduledStart: scheduledStart || null,
      scheduledEnd: scheduledEnd || null,
      createdBy: req.user._id
    });

    res.status(201).json(exam);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get all exams
exports.getAllExams = async (req, res) => {
  try {
    const now = new Date();
    // isActive is the admin's publish switch. Requiring an already-approved
    // question association here hid scheduled exams before students could see them.
    const query = req.user.role === 'admin'
      ? {}
      : {
        isActive: true,
        $or: [{ resultReleaseAt: null }, { resultReleaseAt: { $gt: now } }]
      };
    const exams = await Exam.find(query)
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 });
    
    res.json(exams);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get exam by ID
exports.getExamById = async (req, res) => {
  try {
    const exam = await Exam.findById(req.params.id)
      .populate('createdBy', 'name email');
    
    if (!exam) {
      return res.status(404).json({ message: 'Exam not found' });
    }

    if (req.user.role === 'student') {
      const availability = getExamAvailability(exam);

      if (!exam.isActive) {
        return res.status(403).json({ message: availability.message });
      }

    }

    res.json(exam);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get exam questions
exports.getExamQuestions = async (req, res) => {
  try {
    const exam = await Exam.findById(req.params.id);

    if (!exam) {
      return res.status(404).json({ message: 'Exam not found' });
    }

    if (req.user.role === 'student') {
      const availability = getExamAvailability(exam);

      if (!availability.isLive) {
        return res.status(403).json({ message: availability.message, status: availability.status });
      }
    }

    const questionFilter = { $or: [{ examId: req.params.id }, { examIds: req.params.id }] };
    if (req.user.role === 'student') {
      questionFilter.$and = [
        { $or: [{ status: 'approved' }, { status: { $exists: false } }] },
        { $or: [{ isActive: true }, { isActive: { $exists: false } }] }
      ];
    }
    const questions = await Question.find(questionFilter);

    if (req.user.role === 'student' && questions.length === 0) {
      return res.status(404).json({ message: 'This exam is not ready for students yet.' });
    }
    
    // For students, don't send correct answers
    if (req.user.role === 'student') {
      const questionsWithoutAnswers = questions.map(q => ({
        _id: q._id,
        examId: q.examId,
        sectionId: q.sectionId,
        questionText: q.questionText,
        questionImage: q.questionImage,
        questionType: q.questionType,
        options: q.options,
        answerInputType: q.answerInputType,
        characterLimit: q.characterLimit,
        marks: q.marks
      }));
      return res.json(questionsWithoutAnswers);
    }

    res.json(questions);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};



// Get leaderboard for an exam
exports.getLeaderboard = async (req, res) => {
  try {
    const examId = req.params.id;
    
    const leaderboard = await Result.find({ examId, declarationStatus: 'published' })
      .populate('userId', 'name')
      .sort({ score: -1, timeTaken: 1 })
      .limit(10);

    const safeLeaderboard = leaderboard.map((entry, index) => ({
      _id: entry._id,
      rank: index + 1,
      score: entry.score,
      totalMarks: entry.totalMarks,
      timeTaken: entry.timeTaken,
      submittedAt: entry.submittedAt,
      user: {
        name: entry.userId?.name || 'Unknown'
      }
    }));

    res.json(safeLeaderboard);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get analytics for an exam
exports.getExamAnalytics = async (req, res) => {
  try {
    const examId = req.params.id;
    const exam = await Exam.findById(examId);

    if (!exam) {
      return res.status(404).json({ message: 'Exam not found' });
    }
    
    // Get all results for this exam
    const results = await Result.find({ examId })
      .populate('userId', 'name email');
    
    // Calculate analytics
    const totalParticipants = results.length;
    const averageScore = totalParticipants > 0 
      ? results.reduce((sum, result) => sum + result.score, 0) / totalParticipants 
      : 0;
    
    const passCount = results.filter(result => result.score >= exam.passingMarks).length;
    const passPercentage = totalParticipants > 0 ? Number(((passCount / totalParticipants) * 100).toFixed(2)) : 0;
    
    // Get score distribution
    const scoreDistribution = {
      '0-25%': 0,
      '26-50%': 0,
      '51-75%': 0,
      '76-100%': 0
    };
    
    results.forEach(result => {
      const percentage = exam.totalMarks > 0 ? (result.score / exam.totalMarks) * 100 : 0;
      
      if (percentage <= 25) {
        scoreDistribution['0-25%']++;
      } else if (percentage <= 50) {
        scoreDistribution['26-50%']++;
      } else if (percentage <= 75) {
        scoreDistribution['51-75%']++;
      } else {
        scoreDistribution['76-100%']++;
      }
    });
    
    res.json({
      totalParticipants,
      averageScore,
      passCount,
      passPercentage,
      scoreDistribution,
      examTitle: exam.title
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
// Submit exam - Fixed version
exports.submitExam = async (req, res) => {
  try {
    const { responses, timeTaken, forceSubmit, proctoringViolationReason } = req.body;
    const examId = req.params.id;
    const userId = req.user._id;
    const normalizedViolationReason = String(proctoringViolationReason || '').trim().slice(0, 240);
    const isProctoringForcedSubmit = Boolean(forceSubmit && normalizedViolationReason);

    if (!Array.isArray(responses) || typeof timeTaken !== 'number' || timeTaken <= 0) {
      return res.status(400).json({ message: 'Invalid exam submission payload.' });
    }

    // Get exam details
    const exam = await Exam.findById(examId);
    if (!exam) {
      return res.status(404).json({ message: 'Exam not found' });
    }

    if (req.user.role === 'student') {
      const availability = getExamAvailability(exam);

      if (!availability.isLive) {
        return res.status(403).json({ message: availability.message, status: availability.status });
      }
    }

    const existingResult = await Result.findOne({ userId, examId });
    if (existingResult) {
      return res.status(409).json({ message: 'You have already submitted this exam.' });
    }
    
    // Get all questions for this exam
    const questionFilter = { $or: [{ examId }, { examIds: examId }] };
    if (req.user.role === 'student') {
      questionFilter.$and = [
        { $or: [{ status: 'approved' }, { status: { $exists: false } }] },
        { $or: [{ isActive: true }, { isActive: { $exists: false } }] }
      ];
    }
    const questions = await Question.find(questionFilter);

    if (questions.length === 0) {
      return res.status(400).json({ message: 'This exam has no active, approved questions.' });
    }

    if (req.user.role === 'student') {
      const approvedQuestionIds = new Set(questions.map((question) => String(question._id)));
      if (responses.some((response) => !approvedQuestionIds.has(String(response.questionId)))) {
        return res.status(400).json({ message: 'The submission includes a question that is no longer active and approved.' });
      }
    }

    const minimumTimeTaken = getSectionsDuration(exam, questions) * 60;

    if (Array.isArray(exam.sections) && exam.sections.length > 1 && timeTaken < minimumTimeTaken && !isProctoringForcedSubmit) {
      return res.status(400).json({ message: 'You can submit only after all section timers are complete.' });
    }

    let score = 0;
    const responseDetails = [];
    
    // Calculate score
    for (const response of responses) {
      const question = questions.find(q => q._id.toString() === response.questionId);
      
      if (question) {
        const normalizedTextAnswer = String(response.textAnswer || '').trim();
        const normalizedExpectedText = String(question.textAnswer || '').trim().toLowerCase();
        const isMcqQuestion = question.questionType !== 'text';
        const isCorrect = isMcqQuestion
          ? question.correctAnswer === response.selectedOption
          : normalizedTextAnswer.toLowerCase() === normalizedExpectedText;
        const hasAnswered = isMcqQuestion
          ? response.selectedOption !== -1
          : normalizedTextAnswer.length > 0;
        
        if (isCorrect) {
          score += question.marks;
        } else if (exam.negativeMarking && hasAnswered) {
          // Only apply negative marking if the student attempted the question.
          score -= exam.negativeMarkingValue;
        }
        
        // Ensure score doesn't go below 0
        score = Math.max(0, score);
        
        responseDetails.push({
          questionId: response.questionId,
          selectedOption: isMcqQuestion ? response.selectedOption : undefined,
          textAnswer: isMcqQuestion ? '' : normalizedTextAnswer,
          isCorrect: isCorrect
        });
      }
    }
    
    // Save result
    const result = await Result.create({
      userId: userId,
      examId: examId,
      score: score,
      totalMarks: exam.totalMarks,
      declarationStatus: 'pending',
      publishedAt: null,
      responses: responseDetails,
      timeTaken: timeTaken,
      forcedSubmit: isProctoringForcedSubmit,
      proctoringViolationReason: normalizedViolationReason
    });
    
    // Populate result with exam details
    const populatedResult = await Result.findById(result._id)
      .populate('examId', 'title totalMarks passingMarks')
      .populate('userId', 'name email');

    res.status(201).json(populatedResult);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getDashboardStats = async (req, res) => {
  try {
    const activeStudents = await User.countDocuments();
    const ongoingExams = await Exam.countDocuments({ isActive: true });

    const results = await Result.find();
    const averageScore = results.length > 0
      ? (results.reduce((acc, result) => acc + result.score, 0) / results.length).toFixed(2)
      : 0;

    res.json({ activeStudents, ongoingExams, averageScore, serverStatus: 'Optimal' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.updateExam = async (req, res) => {
  try {
    const examId = req.params.id;
    const scheduleError = validateExamSchedule(req.body);

    if (scheduleError) {
      return res.status(400).json({ message: scheduleError });
    }

    if (req.body.isActive === true || req.body.isActive === 'true') {
      const unavailableQuestion = await Question.findOne({
        $and: [
          { $or: [{ examId }, { examIds: examId }] },
          { $or: [
            { status: { $exists: true, $ne: 'approved' } },
            { isActive: { $exists: true, $ne: true } }
          ] }
        ]
      }).select('_id');

      if (unavailableQuestion) {
        return res.status(409).json({
          message: 'This exam cannot be activated while it contains inactive or unapproved questions.'
        });
      }
    }

    const updatePayload = { ...req.body };

    if (Object.prototype.hasOwnProperty.call(req.body, 'sections')) {
      updatePayload.sections = normalizeSections(req.body.sections, req.body.duration);
      updatePayload.duration = updatePayload.sections.reduce((sum, section) => sum + section.duration, 0);
    }

    const exam = await Exam.findByIdAndUpdate(examId, updatePayload, { new: true, runValidators: true });
    if (!exam) {
      return res.status(404).json({ message: 'Exam not found' });
    }
    res.json(exam);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.deleteExam = async (req, res) => {
  try {
    const examId = req.params.id;

    // Delete the exam
    const exam = await Exam.findByIdAndDelete(examId);
    if (!exam) {
      return res.status(404).json({ message: 'Exam not found' });
    }

    // Detach shared bank questions; delete only questions with no remaining exam association.
    const associatedQuestions = await Question.find({ $or: [{ examId }, { examIds: examId }] });
    const questionsToDelete = [];
    for (const question of associatedQuestions) {
      const remainingExamIds = Array.from(new Set([
        ...(question.examIds || []).map((linkedExamId) => String(linkedExamId)),
        ...(question.examId ? [String(question.examId)] : [])
      ])).filter((linkedExamId) => linkedExamId !== String(examId));

      if (remainingExamIds.length > 0) {
        question.examIds = remainingExamIds;
        question.examId = remainingExamIds[0];
        question.sectionId = null;
        await question.save();
      } else {
        questionsToDelete.push(question._id);
      }
    }
    if (questionsToDelete.length > 0) {
      await Question.deleteMany({ _id: { $in: questionsToDelete } });
    }

    // Delete associated results
    await Result.deleteMany({ examId });

    res.json({ message: 'Exam and associated data deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getAiInsights = async (req, res) => {
  try {
    const aiInsights = [
      {
        id: 1,
        type: 'warning',
        message: 'Most students struggled with Q12 in JavaScript Basics - Consider revising this question',
        exam: 'JavaScript Basics',
        severity: 'High'
      },
      {
        id: 2,
        type: 'info',
        message: 'Students performed exceptionally well in React Fundamentals section',
        exam: 'React Advanced',
        severity: 'Low'
      },
      {
        id: 3,
        type: 'success',
        message: 'New coding questions are engaging students effectively',
        exam: 'Node.js Mastery',
        severity: 'Medium'
      }
    ];
    res.json(aiInsights);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getExamTypeData = async (req, res) => {
  try {
    const exams = await Exam.find();
    const examTypeData = exams.reduce((acc, exam) => {
      acc[exam.category] = (acc[exam.category] || 0) + 1;
      return acc;
    }, {});

    const labels = Object.keys(examTypeData);
    const data = Object.values(examTypeData);

    res.json({
      labels,
      datasets: [
        {
          data,
          backgroundColor: [
            '#00B4D8',
            '#8A2BE2',
            '#39FF14',
            '#FFD700'
          ],
          borderColor: '#1A1A1A',
          borderWidth: 2,
        },
      ],
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getPerformanceData = async (req, res) => {
  try {
    const today = new Date();
    const last7Days = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);

    const results = await Result.find({ createdAt: { $gte: last7Days } });

    const labels = [];
    const examCompletions = [];
    const avgScores = [];

    for (let i = 6; i >= 0; i--) {
      const date = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
      labels.push(date.toLocaleDateString('en-US', { weekday: 'short' }));

      const dailyResults = results.filter(result => {
        const resultDate = new Date(result.createdAt);
        return resultDate.getDate() === date.getDate() &&
               resultDate.getMonth() === date.getMonth() &&
               resultDate.getFullYear() === date.getFullYear();
      });

      examCompletions.push(dailyResults.length);
      const dailyAverage = dailyResults.length > 0
        ? (dailyResults.reduce((acc, result) => acc + result.score, 0) / dailyResults.length).toFixed(2)
        : 0;
      avgScores.push(dailyAverage);
    }

    res.json({
      labels,
      datasets: [
        {
          label: 'Exam Completions',
          data: examCompletions,
          borderColor: '#00B4D8',
          backgroundColor: 'rgba(0, 180, 216, 0.1)',
          borderWidth: 3,
          tension: 0.4,
          fill: true,
        },
        {
          label: 'Avg. Scores',
          data: avgScores,
          borderColor: '#8A2BE2',
          backgroundColor: 'rgba(138, 43, 226, 0.1)',
          borderWidth: 3,
          tension: 0.4,
          fill: true,
        }
      ],
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
