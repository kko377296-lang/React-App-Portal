const mongoose = require('mongoose');
const Question = require('../models/Question');
const Exam = require('../models/Exam');
const {
  normalizeQuestionText,
  normalizeOptions,
  normalizeTags,
  tokenize,
  similarityScore,
  parseBoolean,
  validateQuestionPayload
} = require('../utils/questionBank');

const duplicateProjection = 'questionText subject topic difficulty examId status';
const validId = (value) => mongoose.isValidObjectId(value);
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

const parseOptionalNumber = (value, fallback) => {
  if (value === undefined) return fallback;
  if (value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

const buildQuestionPayload = (req, previous = null) => {
  const body = req.body || {};
  const previousExamId = previous?.examId ? String(previous.examId._id || previous.examId) : null;
  const previousExamIds = Array.from(new Set([
    ...(previous?.examIds || []).map((id) => String(id._id || id)),
    ...(previousExamId ? [previousExamId] : [])
  ]));
  const examIdWasProvided = hasOwn(body, 'examId');
  const examIdsWereProvided = hasOwn(body, 'examIds');
  const rawExamId = examIdWasProvided ? body.examId : previousExamId;
  const selectedExamIds = examIdsWereProvided
    ? normalizeOptions(body.examIds).map(String).filter(Boolean)
    : examIdWasProvided
      ? (rawExamId ? [String(rawExamId)] : [])
      : previousExamIds;
  if (examIdWasProvided && rawExamId && !selectedExamIds.includes(String(rawExamId))) {
    selectedExamIds.unshift(String(rawExamId));
  }
  const examIds = Array.from(new Set(selectedExamIds));
  const examId = examIds[0] || null;
  const examChanged = examIdWasProvided && examId !== previousExamId;

  let correctAnswer = parseOptionalNumber(body.correctAnswer, previous?.correctAnswer ?? null);
  if (Number.isNaN(correctAnswer)) correctAnswer = Number.NaN;

  const questionType = body.questionType || previous?.questionType || 'mcq';
  const options = normalizeOptions(body.options === undefined ? previous?.options : body.options);
  let status = body.status || previous?.status || (examId ? 'approved' : 'draft');
  const validBoolean = body.isActive === undefined
    || typeof body.isActive === 'boolean'
    || ['true', 'false', '1', '0'].includes(String(body.isActive));
  let isActive = validBoolean
    ? parseBoolean(body.isActive, previous ? previous.isActive !== false : true)
    : null;

  if (status === 'archived' && validBoolean) isActive = false;

  return {
    examId,
    examIds,
    sectionId: body.sectionId !== undefined
      ? (body.sectionId || null)
      : (examChanged ? null : (previous?.sectionId || null)),
    questionText: body.questionText === undefined ? (previous?.questionText || '') : String(body.questionText),
    questionImage: req.file
      ? req.file.path.replace(/\\/g, '/')
      : (previous?.questionImage || body.questionImage || ''),
    questionType,
    options: questionType === 'mcq' ? options : [],
    correctAnswer: questionType === 'mcq' ? correctAnswer : null,
    textAnswer: questionType === 'text'
      ? String(body.textAnswer === undefined ? (previous?.textAnswer || '') : body.textAnswer)
      : '',
    explanation: String(body.explanation === undefined ? (previous?.explanation || '') : body.explanation),
    answerInputType: questionType === 'text'
      ? (body.answerInputType || previous?.answerInputType || 'single-line')
      : 'single-line',
    characterLimit: questionType === 'text'
      ? parseOptionalNumber(body.characterLimit, previous?.characterLimit ?? 150)
      : 150,
    marks: parseOptionalNumber(body.marks, previous?.marks ?? 1),
    subject: String(body.subject === undefined ? (previous?.subject || 'General') : body.subject).trim() || 'General',
    topic: String(body.topic === undefined ? (previous?.topic || 'General') : body.topic).trim() || 'General',
    difficulty: body.difficulty || previous?.difficulty || 'medium',
    tags: normalizeTags(body.tags === undefined ? previous?.tags : body.tags),
    status,
    isActive
  };
};

const validateExamAssociation = async (payload) => {
  const examIds = Array.from(new Set([...(payload.examIds || []), ...(payload.examId ? [payload.examId] : [])]));
  if (examIds.length === 0) return { exam: null, error: null };
  if (examIds.some((examId) => !validId(examId))) {
    return { exam: null, error: { status: 400, message: 'Choose valid exams.' } };
  }

  const exams = await Exam.find({ _id: { $in: examIds } });
  if (exams.length !== examIds.length) {
    return { exam: null, error: { status: 404, message: 'One or more selected exams were not found.' } };
  }
  const primaryExam = exams.find((exam) => String(exam._id) === String(payload.examId)) || exams[0];

  if (payload.sectionId) {
    if (!validId(payload.sectionId)) {
      return { exam: null, error: { status: 400, message: 'Choose a valid exam section.' } };
    }
    const sectionExists = (primaryExam.sections || []).some((section) => String(section._id) === String(payload.sectionId));
    if (!sectionExists) {
      return { exam: null, error: { status: 400, message: 'The selected section does not belong to this exam.' } };
    }
  }

  if (exams.some((exam) => exam.isActive) && (payload.status !== 'approved' || !payload.isActive)) {
    return {
      exam: primaryExam,
      error: {
        status: 409,
        message: 'Questions attached to an active exam must be active and approved. Deactivate the exam before changing this question.'
      }
    };
  }

  return { exam: primaryExam, error: null };
};

const toQuestionPreview = (question, similarity) => ({
  id: question._id,
  questionText: question.questionText,
  subject: question.subject || 'General',
  topic: question.topic || 'General',
  difficulty: question.difficulty || 'medium',
  similarity: Math.round(similarity * 100),
  examId: question.examId || null
});

const findDuplicateWarnings = async (questionText, excludedId = null) => {
  const normalized = normalizeQuestionText(questionText);
  if (!normalized) return { exactDuplicate: null, similarQuestions: [] };

  const baseFilter = { status: { $ne: 'archived' } };
  if (excludedId && validId(excludedId)) baseFilter._id = { $ne: excludedId };

  const exact = await Question.find({ ...baseFilter, normalizedQuestionText: normalized })
    .select(duplicateProjection)
    .limit(1)
    .lean();
  let exactMatch = exact[0] || null;

  // This fallback keeps duplicate detection useful until the one-time migration has run.
  if (!exactMatch) {
    const legacyQuestions = await Question.find({
      ...baseFilter,
      normalizedQuestionText: { $exists: false }
    }).select(duplicateProjection).limit(500).lean();
    exactMatch = legacyQuestions.find((question) => normalizeQuestionText(question.questionText) === normalized) || null;
  }

  if (exactMatch) {
    return { exactDuplicate: toQuestionPreview(exactMatch, 1), similarQuestions: [] };
  }

  const searchTerms = tokenize(questionText).slice(0, 12);
  if (searchTerms.length === 0) return { exactDuplicate: null, similarQuestions: [] };

  let candidates = [];
  try {
    candidates = await Question.find({
      ...baseFilter,
      $text: { $search: searchTerms.join(' ') }
    }).select(duplicateProjection).limit(100).lean();
  } catch (error) {
    // The text index is created by the model; the fallback covers deployments before index creation.
    candidates = await Question.find(baseFilter)
      .select(duplicateProjection)
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();
  }

  const similarQuestions = candidates
    .filter((question) => normalizeQuestionText(question.questionText) !== normalized)
    .map((question) => ({ question, score: similarityScore(questionText, question.questionText) }))
    .filter((entry) => entry.score >= 0.3)
    .sort((first, second) => second.score - first.score)
    .slice(0, 5)
    .map((entry) => toQuestionPreview(entry.question, entry.score));

  return { exactDuplicate: null, similarQuestions };
};

const createSnapshot = (question, changedBy) => ({
  version: question.version || 1,
  examId: question.examId,
  examIds: question.examIds,
  sectionId: question.sectionId,
  questionText: question.questionText,
  questionImage: question.questionImage,
  questionType: question.questionType,
  options: question.options,
  correctAnswer: question.correctAnswer,
  textAnswer: question.textAnswer,
  explanation: question.explanation,
  answerInputType: question.answerInputType,
  characterLimit: question.characterLimit,
  marks: question.marks,
  subject: question.subject,
  topic: question.topic,
  difficulty: question.difficulty,
  tags: question.tags,
  status: question.status,
  isActive: question.isActive,
  changedBy,
  changedAt: new Date()
});

const isQuestionContentChanged = (question, payload) => {
  const keys = [
    'questionText', 'questionImage', 'questionType', 'correctAnswer', 'textAnswer',
    'explanation', 'answerInputType', 'characterLimit', 'marks', 'subject',
    'topic', 'difficulty', 'status', 'isActive', 'examId', 'sectionId'
  ];

  return keys.some((key) => String(question[key] ?? '') !== String(payload[key] ?? ''))
    || JSON.stringify(question.options || []) !== JSON.stringify(payload.options || [])
    || JSON.stringify(question.tags || []) !== JSON.stringify(payload.tags || [])
    || JSON.stringify((question.examIds || []).map(String)) !== JSON.stringify((payload.examIds || []).map(String));
};

const returnControllerError = (res, error) => {
  if (error instanceof mongoose.Error.ValidationError) {
    const firstError = Object.values(error.errors)[0];
    return res.status(400).json({ message: firstError?.message || 'Question validation failed.' });
  }
  if (error instanceof mongoose.Error.CastError) {
    return res.status(400).json({ message: 'One of the supplied question or exam IDs is invalid.' });
  }
  if (error.code === 11000) {
    return res.status(409).json({ message: 'A question with these details already exists.' });
  }
  console.error('Question bank request failed:', error.message);
  return res.status(500).json({ message: 'The question could not be saved. Please try again.' });
};

exports.addQuestion = async (req, res) => {
  try {
    const payload = buildQuestionPayload(req);
    const validationMessage = validateQuestionPayload(payload);
    if (validationMessage) return res.status(400).json({ message: validationMessage });

    const association = await validateExamAssociation(payload);
    if (association.error) return res.status(association.error.status).json({ message: association.error.message });

    const warnings = await findDuplicateWarnings(payload.questionText);
    if (warnings.exactDuplicate && !parseBoolean(req.body.allowDuplicate)) {
      return res.status(409).json({
        message: 'An exact duplicate question already exists. Review it before saving another copy.',
        duplicateQuestion: warnings.exactDuplicate
      });
    }

    const question = await Question.create({
      ...payload,
      createdBy: req.user?._id || null,
      updatedBy: req.user?._id || null,
      version: 1,
      versionHistory: []
    });

    return res.status(201).json({ question, similarQuestions: warnings.similarQuestions });
  } catch (error) {
    return returnControllerError(res, error);
  }
};

exports.checkQuestionDuplicates = async (req, res) => {
  try {
    const questionText = String(req.body?.questionText || '').trim();
    if (!questionText) return res.status(400).json({ message: 'Enter question text before checking for duplicates.' });
    if (questionText.length > 5000) return res.status(400).json({ message: 'Question text must be 5,000 characters or fewer.' });

    const questionId = req.body.questionId || null;
    if (questionId && !validId(questionId)) return res.status(400).json({ message: 'A valid question ID is required.' });
    const warnings = await findDuplicateWarnings(questionText, questionId);
    return res.json(warnings);
  } catch (error) {
    return returnControllerError(res, error);
  }
};

// The existing exam-scoped editor remains available to administrators.
exports.getQuestions = async (req, res) => {
  try {
    if (!validId(req.params.examId)) return res.status(400).json({ message: 'A valid exam ID is required.' });
    const questions = await Question.find({ $or: [{ examId: req.params.examId }, { examIds: req.params.examId }] }).sort({ createdAt: -1 });
    return res.json(questions);
  } catch (error) {
    return returnControllerError(res, error);
  }
};

exports.getQuestionBank = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const sortFields = ['questionText', 'subject', 'topic', 'difficulty', 'status', 'createdAt', 'updatedAt'];
    const sortBy = sortFields.includes(req.query.sortBy) ? req.query.sortBy : 'updatedAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;
    const filter = {};

    if (req.query.search) {
      const escapedSearch = String(req.query.search).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const searchPattern = new RegExp(escapedSearch, 'i');
      filter.$or = [
        { questionText: searchPattern },
        { subject: searchPattern },
        { topic: searchPattern },
        { tags: searchPattern }
      ];
    }

    ['subject', 'topic', 'difficulty', 'status'].forEach((key) => {
      if (req.query[key] && req.query[key] !== 'all') filter[key] = String(req.query[key]).slice(0, 120);
    });

    if (req.query.isActive === 'true' || req.query.isActive === 'false') {
      filter.isActive = req.query.isActive === 'true';
    }

    const [questions, total] = await Promise.all([
      Question.find(filter)
        .populate('examId', 'title')
        .populate('examIds', 'title')
        .sort({ [sortBy]: sortOrder, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Question.countDocuments(filter)
    ]);

    return res.json({
      questions,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    });
  } catch (error) {
    return returnControllerError(res, error);
  }
};

exports.getQuestionById = async (req, res) => {
  try {
    if (!validId(req.params.id)) return res.status(400).json({ message: 'A valid question ID is required.' });
    const question = await Question.findById(req.params.id).populate('examId', 'title');
    if (!question) return res.status(404).json({ message: 'Question not found.' });
    return res.json(question);
  } catch (error) {
    return returnControllerError(res, error);
  }
};

exports.getQuestionHistory = async (req, res) => {
  try {
    if (!validId(req.params.id)) return res.status(400).json({ message: 'A valid question ID is required.' });
    const question = await Question.findById(req.params.id)
      .select('questionText version versionHistory')
      .populate('versionHistory.changedBy', 'name');
    if (!question) return res.status(404).json({ message: 'Question not found.' });
    return res.json({
      questionId: question._id,
      currentVersion: question.version || 1,
      currentQuestionText: question.questionText,
      versions: [...(question.versionHistory || [])].reverse()
    });
  } catch (error) {
    return returnControllerError(res, error);
  }
};

exports.updateQuestion = async (req, res) => {
  try {
    if (!validId(req.params.id)) return res.status(400).json({ message: 'A valid question ID is required.' });
    const question = await Question.findById(req.params.id);
    if (!question) return res.status(404).json({ message: 'Question not found.' });

    const payload = buildQuestionPayload(req, question);
    const validationMessage = validateQuestionPayload(payload);
    if (validationMessage) return res.status(400).json({ message: validationMessage });

    const association = await validateExamAssociation(payload);
    if (association.error) return res.status(association.error.status).json({ message: association.error.message });

    const contentChanged = isQuestionContentChanged(question, payload);
    const questionTextChanged = normalizeQuestionText(question.questionText) !== normalizeQuestionText(payload.questionText);
    const warnings = questionTextChanged
      ? await findDuplicateWarnings(payload.questionText, req.params.id)
      : { exactDuplicate: null, similarQuestions: [] };

    if (warnings.exactDuplicate && !parseBoolean(req.body.allowDuplicate)) {
      return res.status(409).json({
        message: 'An exact duplicate question already exists. Review it before saving this change.',
        duplicateQuestion: warnings.exactDuplicate
      });
    }

    if (contentChanged) {
      question.versionHistory = [...(question.versionHistory || []), createSnapshot(question, req.user?._id || null)].slice(-50);
      question.version = (question.version || 1) + 1;
    }
    question.set({ ...payload, updatedBy: req.user?._id || null });
    await question.save();

    return res.json({ question, similarQuestions: warnings.similarQuestions });
  } catch (error) {
    return returnControllerError(res, error);
  }
};

exports.bulkSetQuestionActivation = async (req, res) => {
  try {
    const { ids, isActive } = req.body || {};
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 || ids.some((id) => !validId(id))) {
      return res.status(400).json({ message: 'Select between 1 and 100 valid questions.' });
    }
    if (typeof isActive !== 'boolean' && !['true', 'false', '1', '0'].includes(String(isActive))) {
      return res.status(400).json({ message: 'Choose whether the selected questions should be active or inactive.' });
    }

    const activeValue = parseBoolean(isActive);
    if (activeValue) {
      const archivedQuestion = await Question.findOne({ _id: { $in: ids }, status: 'archived' }).select('_id');
      if (archivedQuestion) {
        return res.status(409).json({ message: 'Archived questions must be restored to an approved workflow status before activation.' });
      }
    }
    if (!activeValue) {
      const selectedQuestions = await Question.find({ _id: { $in: ids } }).select('examId examIds').lean();
      const examIds = Array.from(new Set(selectedQuestions.flatMap((question) => [
        ...(question.examIds || []).map(String),
        ...(question.examId ? [String(question.examId)] : [])
      ])));
      if (examIds.length > 0) {
        const activeExam = await Exam.findOne({ _id: { $in: examIds }, isActive: true }).select('title');
        if (activeExam) {
          return res.status(409).json({
            message: 'Questions used by an active exam cannot be deactivated. Deactivate the exam first.'
          });
        }
      }
    }

    const result = await Question.updateMany({ _id: { $in: ids } }, { $set: { isActive: activeValue } });
    return res.json({ matchedCount: result.matchedCount, modifiedCount: result.modifiedCount, isActive: activeValue });
  } catch (error) {
    return returnControllerError(res, error);
  }
};

exports.assignQuestionsToExam = async (req, res) => {
  try {
    const { ids, examId, sectionId } = req.body || {};
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 || ids.some((id) => !validId(id))) {
      return res.status(400).json({ message: 'Select between 1 and 100 valid questions.' });
    }
    if (!validId(examId)) return res.status(400).json({ message: 'Choose an exam.' });

    const exam = await Exam.findById(examId);
    if (!exam) return res.status(404).json({ message: 'The selected exam was not found.' });
    const sections = exam.sections || [];
    if (sections.length && !sectionId) return res.status(400).json({ message: 'Choose a section for these questions.' });
    if (sectionId && !sections.some((section) => String(section._id) === String(sectionId))) {
      return res.status(400).json({ message: 'The selected section does not belong to this exam.' });
    }

    const questions = await Question.find({ _id: { $in: ids } });
    if (questions.length !== ids.length) return res.status(404).json({ message: 'One or more selected questions could not be found.' });

    const alreadyUsedElsewhere = questions.some((question) => {
      const linkedExamIds = Array.from(new Set([
        ...(question.examIds || []).map(String),
        ...(question.examId ? [String(question.examId)] : [])
      ]));
      return linkedExamIds.some((linkedExamId) => linkedExamId !== String(exam._id));
    });
    if (alreadyUsedElsewhere) {
      return res.status(409).json({ message: 'Some selected questions already belong to another exam. Assign those questions separately to avoid changing their section in that exam.' });
    }

    for (const question of questions) {
      const nextExamIds = [exam._id];
      const changed = String(question.examId || '') !== String(exam._id)
        || String(question.sectionId || '') !== String(sectionId || '')
        || question.status !== 'approved'
        || question.isActive !== true
        || JSON.stringify((question.examIds || []).map(String)) !== JSON.stringify(nextExamIds.map(String));
      if (changed) {
        question.versionHistory = [...(question.versionHistory || []), createSnapshot(question, req.user?._id || null)].slice(-50);
        question.version = (question.version || 1) + 1;
      }
      question.examId = exam._id;
      question.examIds = nextExamIds;
      question.sectionId = sectionId || null;
      question.status = 'approved';
      question.isActive = true;
      question.updatedBy = req.user?._id || null;
      await question.save();
    }

    return res.json({
      assignedCount: questions.length,
      exam: { _id: exam._id, title: exam.title },
      section: sections.find((section) => String(section._id) === String(sectionId))?.title || 'Main section'
    });
  } catch (error) {
    return returnControllerError(res, error);
  }
};

exports.deleteQuestion = async (req, res) => {
  try {
    if (!validId(req.params.id)) return res.status(400).json({ message: 'A valid question ID is required.' });
    const question = await Question.findById(req.params.id);
    if (!question) return res.status(404).json({ message: 'Question not found.' });

    const questionExamIds = Array.from(new Set([
      ...(question.examIds || []).map((id) => String(id._id || id)),
      ...(question.examId ? [String(question.examId._id || question.examId)] : [])
    ]));
    if (questionExamIds.length > 0 && await Exam.findOne({ _id: { $in: questionExamIds }, isActive: true }).select('_id')) {
      return res.status(409).json({ message: 'Questions used by an active exam cannot be deleted. Deactivate the exam first.' });
    }

    await question.deleteOne();
    return res.json({ message: 'Question deleted successfully.' });
  } catch (error) {
    return returnControllerError(res, error);
  }
};
