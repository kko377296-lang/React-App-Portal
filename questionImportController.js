0const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const mongoose = require('mongoose');
const Question = require('../models/Question');
const Result = require('../models/Result');
const QuestionImportBatch = require('../models/QuestionImportBatch');
const QuestionImportRow = require('../models/QuestionImportRow');
const { normalizeQuestionText } = require('../utils/questionBank');
const { parseQuestionFile, ImportFileError } = require('../services/questionImportParser');
const { parsePdfQuestions } = require('../services/pdfQuestionParser');
const { extractPdfPages } = require('../services/pdfBoxExtractor');
const { extractPdfPagesWithOcr } = require('../services/pdfOcr');

const CHUNK_SIZE = 100;
const MAX_CONCURRENT_PDF_JOBS = 1;
let activePdfJobs = 0;
const activePdfBatchIds = new Set();
const DEFAULT_EXTRACTION_CONFIG = {
  questionFormat: 'number-dot',
  optionFormat: 'letter-paren',
  answerKeyLabel: 'Answer Key'
};
const EXTRACTION_FORMATS = {
  questionFormat: ['number-dot', 'number-paren', 'q-number', 'question-number'],
  optionFormat: ['letter-dot', 'letter-paren', 'number-dot', 'number-paren']
};
const safeName = (name) => path.basename(String(name || 'questions')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 180) || 'questions';
const validObjectId = mongoose.isValidObjectId;
const errorCsvCell = (value) => {
  let text = String(value ?? '').replace(/[\r\n]+/g, ' ');
  if (/^[=+\-@\t]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};
const isTransientDatabaseError = (error) => {
  if (error?.code === 121 || error?.codeName === 'DocumentValidationFailure') return false;
  return /MongoNetworkError|MongoServerSelectionError|MongooseServerSelectionError|MongoTopologyClosedError|MongoPoolClearedError|ServerSelection|Topology|connection timed out|connection refused|connection closed|network|socket|buffering timed out|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN/i
    .test(`${error?.name || ''} ${error?.message || ''} ${error?.code || ''}`);
};
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const withTransientDatabaseRetry = async (operation, attempts = 3) => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (!isTransientDatabaseError(error) || attempt >= attempts - 1) throw error;
      await wait(400 * (2 ** attempt));
    }
  }
};

async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

async function inspectUploadedFile(filePath, fileType) {
  const fileHandle = await fs.promises.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(1024);
    const { bytesRead } = await fileHandle.read(buffer, 0, buffer.length, 0);
    if (fileType === 'xlsx' && (bytesRead < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b)) {
      throw new ImportFileError('The uploaded file is not a valid XLSX workbook.');
    }
    if (fileType === 'pdf' && !buffer.subarray(0, bytesRead).toString('latin1').includes('%PDF-')) {
      throw new ImportFileError('The uploaded file is not a valid PDF document.');
    }
    if (fileType === 'csv' && buffer.subarray(0, bytesRead).includes(0)) {
      throw new ImportFileError('The uploaded CSV contains binary data.');
    }
  } finally {
    await fileHandle.close();
  }
  if (fileType === 'csv') {
    for await (const chunk of fs.createReadStream(filePath)) {
      if (chunk.includes(0)) throw new ImportFileError('The uploaded CSV contains binary data.');
    }
  }
}

function getExtractionConfig(rawConfig) {
  let config = rawConfig || {};
  if (typeof config === 'string') {
    try {
      config = JSON.parse(config);
    } catch (error) {
      throw new ImportFileError('The PDF question format settings are invalid.');
    }
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new ImportFileError('The PDF question format settings are invalid.');
  }
  const result = { ...DEFAULT_EXTRACTION_CONFIG };
  for (const [field, allowed] of Object.entries(EXTRACTION_FORMATS)) {
    if (config[field] !== undefined) {
      if (!allowed.includes(config[field])) throw new ImportFileError(`Unsupported PDF ${field}.`);
      result[field] = config[field];
    }
  }
  if ((result.questionFormat === 'number-dot' && result.optionFormat === 'number-dot')
    || (result.questionFormat === 'number-paren' && result.optionFormat === 'number-paren')) {
    throw new ImportFileError('Numeric question and option markers cannot use the same delimiter; use Q-number format or choose a different option marker.');
  }
  if (config.answerKeyLabel !== undefined) {
    const label = String(config.answerKeyLabel).trim();
    if (label.length > 40) throw new ImportFileError('The answer key label must be 40 characters or fewer.');
    result.answerKeyLabel = label;
  }
  return result;
}

async function processPdfBatch(batchId, filePath) {
  try {
    const batch = await QuestionImportBatch.findById(batchId);
    if (!batch) throw new Error('The PDF import batch no longer exists.');
    const pages = batch.processingMode === 'ocr'
      ? await extractPdfPagesWithOcr(filePath)
      : await extractPdfPages(filePath);
    const { rows: parsedRows, pagesWithoutQuestions } = parsePdfQuestions(pages, batch.extractionConfig);
    let buffer = [];
    const flush = async () => {
      if (!buffer.length) return;
      const normalized = Array.from(new Set(buffer.map((row) => row.normalizedQuestionText).filter(Boolean)));
      const [existingQuestions, previousRows] = await Promise.all([
        Question.find({ normalizedQuestionText: { $in: normalized }, status: { $ne: 'archived' } }).select('_id normalizedQuestionText').lean(),
        QuestionImportRow.find({ batchId: batch._id, normalizedQuestionText: { $in: normalized } }).select('normalizedQuestionText').lean()
      ]);
      const existingByText = new Map(existingQuestions.map((question) => [question.normalizedQuestionText, question._id]));
      const seenPrior = new Set(previousRows.map((row) => row.normalizedQuestionText));
      const seenChunk = new Set();
      for (const row of buffer) {
        row.subject = batch.defaultSubject || 'General';
        const existingQuestionId = existingByText.get(row.normalizedQuestionText);
        const duplicate = Boolean(row.normalizedQuestionText
          && (existingQuestionId || seenPrior.has(row.normalizedQuestionText) || seenChunk.has(row.normalizedQuestionText)));
        if (row.normalizedQuestionText) seenChunk.add(row.normalizedQuestionText);
        if (duplicate) {
          row.duplicate = true;
          row.duplicateQuestionId = existingQuestionId || null;
          row.included = false;
          row.errors.push(existingQuestionId
            ? 'An exact duplicate exists in the question bank.'
            : 'An exact duplicate exists in this import file.');
        }
      }
      await QuestionImportRow.insertMany(buffer.map(({ errors, ...row }) => ({
        ...row, rowErrors: errors, batchId: batch._id
      })), { ordered: true });
      buffer = [];
    };

    for (const row of parsedRows) {
      buffer.push(row);
      if (buffer.length >= CHUNK_SIZE) await flush();
    }
    await flush();
    const [validRows, duplicateCount] = await Promise.all([
      QuestionImportRow.countDocuments({ batchId: batch._id, included: true, rowErrors: { $size: 0 } }),
      QuestionImportRow.countDocuments({ batchId: batch._id, duplicate: true })
    ]);
    batch.pageCount = pages.length;
    batch.pagesWithoutQuestions = pagesWithoutQuestions;
    batch.totalRows = parsedRows.length;
    batch.validRows = validRows;
    batch.duplicateCount = duplicateCount;
    batch.status = 'preview';
    batch.processingError = '';
    batch.sourcePath = '';
    await batch.save();
    await fs.promises.unlink(filePath).catch((error) => {
      console.error('Unable to remove processed PDF import source:', error.message);
    });
  } catch (error) {
    console.error('PDF question extraction failed:', error.message);
    await QuestionImportRow.deleteMany({ batchId }).catch((cleanupError) => {
      console.error('Unable to remove incomplete PDF extraction rows:', cleanupError.message);
    });
    await QuestionImportBatch.updateOne({ _id: batchId }, {
      $set: { status: 'failed', processingError: String(error.message || 'PDF processing failed.').slice(0, 1000) }
    }).catch((updateError) => console.error('Unable to record PDF extraction failure:', updateError.message));
  }
}

const startPdfBatchProcessing = (batchId, filePath) => {
  const batchKey = String(batchId);
  activePdfBatchIds.add(batchKey);
  setImmediate(async () => {
    try {
      await processPdfBatch(batchId, filePath);
    } finally {
      activePdfJobs = Math.max(0, activePdfJobs - 1);
      activePdfBatchIds.delete(batchKey);
    }
  });
};

exports.downloadTemplate = async (req, res) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Questions');
  sheet.addRow(['question_text', 'option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f', 'option_g', 'option_h', 'correct_answer', 'subject', 'topic', 'difficulty', 'explanation']);
  const instructions = workbook.addWorksheet('Instructions');
  instructions.addRows([
    ['Column', 'Required', 'Description'],
    ['question_text', 'Yes', 'Question prompt (up to 5,000 characters).'],
    ['option_a, option_b', 'Yes', 'At least two options are required; option_c through option_h are optional.'],
    ['correct_answer', 'Yes', 'Option letter (A-H), 1-based option number, or exact option text.'],
    ['subject, topic, difficulty, explanation', 'No', 'Difficulty: easy, medium, or hard. A default subject can be selected during upload.'],
    ['Important', '', 'Only the first worksheet is read. Keep the header names unchanged. Imported questions are saved as inactive and pending review.']
  ]);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="question-import-template.xlsx"');
  return workbook.xlsx.write(res).then(() => res.end()).catch((error) => {
    console.error('Question import template failed:', error.message);
    if (!res.headersSent) return res.status(500).json({ message: 'The template could not be generated.' });
    return undefined;
  });
};

exports.downloadCsvTemplate = (req, res) => {
  const header = 'question_text,option_a,option_b,option_c,option_d,option_e,option_f,option_g,option_h,correct_answer,subject,topic,difficulty,explanation\r\n';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="question-import-template.csv"');
  return res.send(`\uFEFF${header}`);
};

exports.previewUpload = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'Choose an XLSX, CSV, or PDF file to upload.' });
  const filePath = req.file.path;
  let batch = null;
  let retainFile = false;
  let pdfJobReserved = false;
  let pdfJobScheduled = false;
  try {
    const originalName = safeName(req.file.originalname);
    const extension = path.extname(originalName).toLowerCase();
    const fileType = extension === '.xlsx' ? 'xlsx' : extension === '.pdf' ? 'pdf' : 'csv';
    if (fileType === 'pdf') {
      if (activePdfJobs >= MAX_CONCURRENT_PDF_JOBS) {
        return res.status(503).json({ message: 'PDF processing is busy. Wait for a running document to finish, then retry.' });
      }
      activePdfJobs += 1;
      pdfJobReserved = true;
    }
    const defaultSubject = String(req.body?.defaultSubject || '').trim().slice(0, 100);
    const extractionConfig = fileType === 'pdf' ? getExtractionConfig(req.body?.extractionConfig) : DEFAULT_EXTRACTION_CONFIG;
    const processingMode = req.body?.processingMode || 'text';
    if (fileType === 'pdf' && !['text', 'ocr'].includes(processingMode)) {
      throw new ImportFileError('Choose text extraction or OCR processing for the PDF.');
    }
    await inspectUploadedFile(filePath, fileType);
    const fileHash = await sha256File(filePath);
    const existing = await QuestionImportBatch.findOne({ fileHash }).lean();
    if (existing) {
      return res.status(409).json({
        message: 'This exact file has already been submitted. Open the existing import batch to review its status.',
        batchId: existing.batchId
      });
    }

    batch = await QuestionImportBatch.create({
      batchId: crypto.randomUUID(), fileHash, fileType, originalName,
      uploadedBy: req.user?._id || null, defaultSubject,
      status: fileType === 'pdf' ? 'processing' : 'preview',
      processingMode,
      extractionConfig: fileType === 'pdf' ? extractionConfig : undefined,
      sourcePath: fileType === 'pdf' ? filePath : ''
    });

    if (fileType === 'pdf') {
      retainFile = true;
      startPdfBatchProcessing(batch._id, filePath);
      pdfJobScheduled = true;
      const batchResponse = batch.toObject();
      delete batchResponse.sourcePath;
      return res.status(202).json({ batch: batchResponse });
    }

    let buffer = [];
    const flush = async () => {
      if (!buffer.length) return;
      const normalized = Array.from(new Set(buffer.map((row) => row.normalizedQuestionText).filter(Boolean)));
      const [existingQuestions, previousRows] = await Promise.all([
        Question.find({ normalizedQuestionText: { $in: normalized }, status: { $ne: 'archived' } }).select('_id normalizedQuestionText').lean(),
        QuestionImportRow.find({ batchId: batch._id, normalizedQuestionText: { $in: normalized } }).select('normalizedQuestionText').lean()
      ]);
      const existingByText = new Map(existingQuestions.map((question) => [question.normalizedQuestionText, question._id]));
      const seenPrior = new Set(previousRows.map((row) => row.normalizedQuestionText));
      const seenChunk = new Set();
      for (const row of buffer) {
        const existingQuestionId = existingByText.get(row.normalizedQuestionText);
        const duplicate = Boolean(row.normalizedQuestionText && (existingQuestionId || seenPrior.has(row.normalizedQuestionText) || seenChunk.has(row.normalizedQuestionText)));
        if (row.normalizedQuestionText) seenChunk.add(row.normalizedQuestionText);
        if (duplicate) {
          row.duplicate = true;
          row.duplicateQuestionId = existingQuestionId || null;
          row.included = false;
          row.errors.push(existingQuestionId ? 'An exact duplicate exists in the question bank.' : 'An exact duplicate exists in this import file.');
        }
      }
      await QuestionImportRow.insertMany(buffer.map(({ errors, ...row }) => ({ ...row, rowErrors: errors, batchId: batch._id })), { ordered: true });
      buffer = [];
    };

    const parsed = await parseQuestionFile(filePath, fileType, {
      defaultSubject,
      onRecord: async (row) => {
        buffer.push(row);
        if (buffer.length >= CHUNK_SIZE) await flush();
      }
    });
    await flush();
    const [validRows, duplicateCount] = await Promise.all([
      QuestionImportRow.countDocuments({ batchId: batch._id, included: true, rowErrors: { $size: 0 } }),
      QuestionImportRow.countDocuments({ batchId: batch._id, duplicate: true })
    ]);
    batch.totalRows = parsed.totalRows;
    batch.validRows = validRows;
    batch.duplicateCount = duplicateCount;
    await batch.save();
    return res.status(201).json({ batch: batch.toObject() });
  } catch (error) {
    if (batch) {
      await QuestionImportRow.deleteMany({ batchId: batch._id }).catch(() => {});
      await QuestionImportBatch.deleteOne({ _id: batch._id }).catch(() => {});
    }
    if (error instanceof ImportFileError) return res.status(400).json({ message: error.message });
    if (error.code === 11000) {
      const existing = await QuestionImportBatch.findOne({ fileHash: await sha256File(filePath).catch(() => '') }).lean().catch(() => null);
      return res.status(409).json({ message: 'This exact file has already been submitted.', batchId: existing?.batchId });
    }
    console.error('Question import preview failed:', error.message);
    return res.status(500).json({ message: 'The file could not be processed. Check the template and try again.' });
  } finally {
    if (pdfJobReserved && !pdfJobScheduled) activePdfJobs = Math.max(0, activePdfJobs - 1);
    if (!retainFile) await fs.promises.unlink(filePath).catch(() => {});
  }
};

exports.retryPdfBatch = async (req, res) => {
  let pdfJobReserved = false;
  let pdfJobScheduled = false;
  try {
    if (activePdfJobs >= MAX_CONCURRENT_PDF_JOBS) {
      return res.status(503).json({ message: 'PDF processing is busy. Wait for a running document to finish, then retry.' });
    }
    activePdfJobs += 1;
    pdfJobReserved = true;
    const extractionConfig = req.body?.extractionConfig === undefined
      ? undefined
      : getExtractionConfig(req.body.extractionConfig);
    const processingMode = req.body?.processingMode;
    if (processingMode !== undefined && !['text', 'ocr'].includes(processingMode)) {
      return res.status(400).json({ message: 'Choose text extraction or OCR processing for the PDF.' });
    }
    const updates = { status: 'processing', processingError: '' };
    if (extractionConfig) updates.extractionConfig = extractionConfig;
    if (processingMode) updates.processingMode = processingMode;
    const batch = await QuestionImportBatch.findOneAndUpdate(
      { batchId: req.params.batchId, fileType: 'pdf', status: 'failed' },
      { $set: updates },
      { new: true }
    ).select('+sourcePath');
    if (!batch) {
      const existing = await QuestionImportBatch.findOne({ batchId: req.params.batchId }).lean();
      if (!existing) return res.status(404).json({ message: 'Import batch not found.' });
      return res.status(409).json({ message: 'Only failed PDF batches can be retried.', batch: existing });
    }
    if (!batch.sourcePath || !fs.existsSync(batch.sourcePath)) {
      await QuestionImportBatch.updateOne({ _id: batch._id }, {
        $set: { status: 'failed', processingError: 'The original PDF is unavailable; upload the document again.' }
      });
      return res.status(410).json({ message: 'The original PDF is unavailable; upload the document again.' });
    }
    await QuestionImportRow.deleteMany({ batchId: batch._id });
    startPdfBatchProcessing(batch._id, batch.sourcePath);
    pdfJobScheduled = true;
    const batchResponse = batch.toObject();
    delete batchResponse.sourcePath;
    return res.status(202).json({ batch: batchResponse });
  } catch (error) {
    if (error instanceof ImportFileError) return res.status(400).json({ message: error.message });
    console.error('PDF import retry failed:', error.message);
    return res.status(500).json({ message: 'The PDF import could not be retried.' });
  } finally {
    if (pdfJobReserved && !pdfJobScheduled) activePdfJobs = Math.max(0, activePdfJobs - 1);
  }
};

exports.listBatches = async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
    const [batches, total] = await Promise.all([
      QuestionImportBatch.find().sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('uploadedBy', 'name email').lean(),
      QuestionImportBatch.countDocuments()
    ]);
    return res.json({ batches, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (error) {
    console.error('Question import history failed:', error.message);
    return res.status(500).json({ message: 'Import history could not be loaded.' });
  }
};

exports.getBatch = async (req, res) => {
  try {
    const result = await findBatch(req.params.batchId);
    let { batch } = result;
    const { batchError } = result;
    if (batchError) return res.status(batchError.status).json({ message: batchError.message });
    if (batch.fileType === 'pdf' && batch.status === 'processing' && !activePdfBatchIds.has(String(batch.batchId))
      && Date.now() - new Date(batch.updatedAt).getTime() > 10 * 60 * 1000) {
      const processingError = 'PDF processing appears to have been interrupted. Retry this batch to continue.';
      await QuestionImportBatch.updateOne({ _id: batch._id, status: 'processing' }, {
        $set: { status: 'failed', processingError }
      });
      batch = { ...batch, status: 'failed', processingError };
    }
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const [rows, total] = await Promise.all([
      QuestionImportRow.find({ batchId: batch._id }).sort({ sourceRow: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      QuestionImportRow.countDocuments({ batchId: batch._id })
    ]);
    return res.json({ batch, rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (error) {
    console.error('Question import batch failed:', error.message);
    return res.status(500).json({ message: 'Import batch could not be loaded.' });
  }
};

async function findBatch(batchId) {
  const valid = validObjectId(batchId) ? { _id: batchId } : { batchId: String(batchId || '') };
  const batch = await QuestionImportBatch.findOne(valid).lean();
  return batch ? { batch, batchError: null } : { batch: null, batchError: { status: 404, message: 'Import batch not found.' } };
}

const validateEditedRow = (body, { allowPendingAnswer = false, maxOptions = 8 } = {}) => {
  const questionText = String(body.questionText || '').trim();
  const rawOptions = Array.isArray(body.options) ? body.options.map((option) => String(option || '').trim()) : [];
  const options = rawOptions.slice(0, maxOptions);
  while (options.length && !options[options.length - 1]) options.pop();
  const hasCorrectAnswer = body.correctAnswer !== '' && body.correctAnswer !== null && body.correctAnswer !== undefined;
  const correctAnswer = hasCorrectAnswer ? Number(body.correctAnswer) : null;
  const subject = String(body.subject || 'General').trim();
  const topic = String(body.topic || 'General').trim();
  const difficulty = String(body.difficulty || 'medium').trim().toLowerCase();
  const explanation = String(body.explanation || '').trim();
  const errors = [];
  if (!questionText) errors.push('Question text is required.');
  if (questionText.length > 5000) errors.push('Question text must be 5,000 characters or fewer.');
  if (rawOptions.length > maxOptions) errors.push(`Questions may have at most ${maxOptions} options.`);
  if (options.filter(Boolean).length < 2) errors.push('At least two non-empty options are required.');
  const firstBlankOption = options.findIndex((option) => !option);
  if (firstBlankOption >= 0 && options.slice(firstBlankOption + 1).some(Boolean)) errors.push('Options must be filled in order without gaps.');
  if (!hasCorrectAnswer && !allowPendingAnswer) errors.push('Select a correct answer from the available options.');
  if (hasCorrectAnswer && (!Number.isInteger(correctAnswer) || correctAnswer < 0 || correctAnswer >= options.length || !options[correctAnswer])) {
    errors.push('Select a correct answer from the available options.');
  }
  if (subject.length > 100) errors.push('Subject must be 100 characters or fewer.');
  if (topic.length > 120) errors.push('Topic must be 120 characters or fewer.');
  if (!['easy', 'medium', 'hard'].includes(difficulty)) errors.push('Difficulty must be easy, medium, or hard.');
  if (explanation.length > 10000) errors.push('Explanation must be 10,000 characters or fewer.');
  return { questionText, normalizedQuestionText: normalizeQuestionText(questionText), options, correctAnswer, subject, topic, difficulty, explanation, errors };
};

exports.updateRow = async (req, res) => {
  try {
    const { batch, batchError } = await findBatch(req.params.batchId);
    if (batchError) return res.status(batchError.status).json({ message: batchError.message });
    if (!['preview', 'partial_failed'].includes(batch.status)) {
      return res.status(409).json({ message: 'Rows can only be edited before import or after a partial failure.' });
    }
    const row = await QuestionImportRow.findOne({ _id: req.params.rowId, batchId: batch._id });
    if (!row) return res.status(404).json({ message: 'Import row not found.' });
    const pdfImport = batch.fileType === 'pdf';
    const edited = validateEditedRow(req.body || {}, { allowPendingAnswer: pdfImport, maxOptions: pdfImport ? 12 : 8 });
    const extractionWarnings = (row.extractionWarnings || []).filter((warning) => !/answer key match|answer .* does not match/i.test(warning));
    if (pdfImport && edited.correctAnswer === null) {
      extractionWarnings.push('No verified correct answer is set; keep this question pending review.');
    }
    let duplicate = false;
    if (edited.normalizedQuestionText) {
      const [existingQuestion, otherBatchRow] = await Promise.all([
        Question.findOne({ normalizedQuestionText: edited.normalizedQuestionText, status: { $ne: 'archived' } }).select('_id').lean(),
        QuestionImportRow.findOne({ batchId: batch._id, _id: { $ne: row._id }, normalizedQuestionText: edited.normalizedQuestionText }).select('_id').lean()
      ]);
      duplicate = Boolean(existingQuestion || otherBatchRow);
      if (duplicate) edited.errors.push('An exact duplicate exists in the question bank or this import file.');
      row.duplicateQuestionId = existingQuestion?._id || null;
    }
    const { errors, ...editedFields } = edited;
    row.set({
      ...editedFields,
      rowErrors: errors,
      extractionWarnings,
      duplicate,
      included: Boolean(req.body.included) && errors.length === 0 && !duplicate
    });
    await row.save();
    const [validRows, duplicateCount] = await Promise.all([
      QuestionImportRow.countDocuments({ batchId: batch._id, included: true, rowErrors: { $size: 0 } }),
      QuestionImportRow.countDocuments({ batchId: batch._id, duplicate: true })
    ]);
    await QuestionImportBatch.updateOne({ _id: batch._id }, { $set: { validRows, duplicateCount } });
    return res.json({ row: row.toObject(), validRows, duplicateCount });
  } catch (error) {
    console.error('Question import row update failed:', error.message);
    return res.status(500).json({ message: 'The import row could not be updated.' });
  }
};

exports.confirmBatch = async (req, res) => {
  let batch;
  try {
    batch = await QuestionImportBatch.findOneAndUpdate(
      { batchId: req.params.batchId, status: { $in: ['preview', 'partial_failed'] } },
      { $set: { status: 'importing' } }, { new: true }
    );
    if (!batch) {
      const existing = await QuestionImportBatch.findOne({ batchId: req.params.batchId }).lean();
      if (!existing) return res.status(404).json({ message: 'Import batch not found.' });
      return res.status(409).json({ message: 'This batch is not available for confirmation.', batch: existing });
    }
    await QuestionImportRow.updateMany({
      batchId: batch._id, status: 'preview',
      $or: [{ included: false }, { duplicate: true }, { rowErrors: { $ne: [] } }]
    }, { $set: { status: 'skipped' } });
    const rowCursor = QuestionImportRow.find({
      batchId: batch._id, included: true, duplicate: false,
      $or: [
        { status: 'preview', rowErrors: { $size: 0 } },
        { status: 'failed' }
      ]
    }).sort({ sourceRow: 1 }).cursor();
    let databaseFailure = false;
    for await (const row of rowCursor) {
      try {
        row.rowErrors = [];
        const previouslySaved = await withTransientDatabaseRetry(() => Question.findOne({ importBatchId: batch._id, importRowNumber: row.sourceRow })
          .select('_id').lean());
        if (previouslySaved) {
          row.questionId = previouslySaved._id;
          row.status = 'imported';
          await row.save();
          continue;
        }
        const duplicate = await withTransientDatabaseRetry(() => Question.findOne({ normalizedQuestionText: row.normalizedQuestionText, status: { $ne: 'archived' } }).select('_id').lean());
        if (duplicate) {
          row.duplicate = true;
          row.duplicateQuestionId = duplicate._id;
          row.included = false;
          row.rowErrors = ['An exact duplicate was added after preview.'];
          row.status = 'skipped';
          await row.save();
          continue;
        }
        const question = await withTransientDatabaseRetry(() => Question.create({
          questionText: row.questionText,
          normalizedQuestionText: row.normalizedQuestionText,
          questionType: 'mcq', options: row.options, correctAnswer: row.correctAnswer,
          subject: row.subject, topic: row.topic, difficulty: row.difficulty, explanation: row.explanation,
          status: 'pending_review', isActive: false, marks: 1, version: 1, versionHistory: [],
          createdBy: batch.uploadedBy, updatedBy: batch.uploadedBy,
          importBatchId: batch._id, importRowNumber: row.sourceRow
        }));
        row.questionId = question._id;
        row.status = 'imported';
        await withTransientDatabaseRetry(() => row.save());
      } catch (error) {
        if (error.code === 11000) {
          const savedImportRow = await withTransientDatabaseRetry(() => Question.findOne({
            importBatchId: batch._id, importRowNumber: row.sourceRow
          }).select('_id').lean());
          if (savedImportRow) {
            row.questionId = savedImportRow._id;
            row.status = 'imported';
            row.rowErrors = [];
            await withTransientDatabaseRetry(() => row.save());
            continue;
          }
          row.duplicate = true;
          row.included = false;
          row.rowErrors = ['A duplicate question was detected while saving.'];
          row.status = 'skipped';
          await row.save();
          continue;
        }
        if (isTransientDatabaseError(error)) {
          row.status = 'failed';
          row.rowErrors = ["MongoDB stayed unreachable after automatic retries. Check the backend's MONGODB_URI and database availability, then retry this row."];
          await row.save().catch(() => {});
          databaseFailure = true;
          break;
        }
        row.status = 'failed';
        if (error.name === 'ValidationError') {
          row.rowErrors = [`Question data was rejected: ${Object.values(error.errors || {}).map((item) => item.message).join(' ') || 'check required fields and answer options.'}`];
        } else if (error.name === 'CastError') {
          row.rowErrors = [`Question data has an invalid value for ${error.path || 'a required field'}. Correct the value and retry this row.`];
        } else {
          console.error(`Question import row ${row.sourceRow} failed:`, error.message);
          row.rowErrors = ['The server could not save this row. Check the server log for its technical error, then retry the row.'];
        }
        await row.save();
      }
    }
    const [importedCount, skippedCount, duplicateCount, failedCount] = await Promise.all([
      QuestionImportRow.countDocuments({ batchId: batch._id, status: 'imported' }),
      QuestionImportRow.countDocuments({ batchId: batch._id, status: 'skipped' }),
      QuestionImportRow.countDocuments({ batchId: batch._id, duplicate: true }),
      QuestionImportRow.countDocuments({ batchId: batch._id, status: 'failed' })
    ]);
    const stillPreview = await QuestionImportRow.countDocuments({ batchId: batch._id, status: 'preview', included: true });
    const finalStatus = databaseFailure || failedCount || stillPreview ? 'partial_failed' : 'completed';
    const updated = await QuestionImportBatch.findByIdAndUpdate(batch._id, {
      $set: { status: finalStatus, importedCount, skippedCount, duplicateCount, failedCount, completedAt: new Date() }
    }, { new: true });
    return res.json({ batch: updated, counts: { imported: importedCount, skipped: skippedCount, duplicates: duplicateCount, failed: failedCount } });
  } catch (error) {
    if (batch) await QuestionImportBatch.updateOne({ _id: batch._id, status: 'importing' }, { $set: { status: 'partial_failed' } }).catch(() => {});
    console.error('Question import confirmation failed:', error.message);
    return res.status(500).json({ message: 'The import stopped before completion. Review the batch and retry remaining rows.' });
  }
};

exports.downloadErrorReport = async (req, res) => {
  try {
    const { batch, batchError } = await findBatch(req.params.batchId);
    if (batchError) return res.status(batchError.status).json({ message: batchError.message });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="question-import-${batch.batchId}-errors.csv"`);
    res.write('\uFEFFsource_row,page,question_text,errors,warnings,duplicate,status\r\n');
    const cursor = QuestionImportRow.find({ batchId: batch._id, $or: [{ rowErrors: { $ne: [] } }, { extractionWarnings: { $ne: [] } }, { duplicate: true }, { status: { $in: ['failed', 'skipped', 'rollback_skipped'] } }] }).sort({ sourceRow: 1 }).cursor();
    for await (const row of cursor) {
      res.write([row.sourceRow, row.sourcePage || '', row.questionText, (row.rowErrors || []).join('; '), (row.extractionWarnings || []).join('; '), row.duplicate ? 'yes' : 'no', row.status].map(errorCsvCell).join(',') + '\r\n');
    }
    return res.end();
  } catch (error) {
    console.error('Question import report failed:', error.message);
    if (!res.headersSent) return res.status(500).json({ message: 'The error report could not be generated.' });
    return res.end();
  }
};

exports.rollbackBatch = async (req, res) => {
  try {
    const { batch, batchError } = await findBatch(req.params.batchId);
    if (batchError) return res.status(batchError.status).json({ message: batchError.message });
    if (!['completed', 'partial_failed', 'partially_rolled_back'].includes(batch.status)) return res.status(409).json({ message: 'Only a completed import batch can be rolled back.' });
    const rows = QuestionImportRow.find({ batchId: batch._id, status: { $in: ['imported', 'rollback_skipped'] } }).cursor();
    let rolledBack = 0;
    let rollbackSkippedCount = 0;
    for await (const row of rows) {
      const question = await Question.findById(row.questionId).select('_id version examId examIds').lean();
      if (!question) {
        row.status = 'rolled_back';
        await row.save();
        rolledBack += 1;
        continue;
      }
      const usedInExam = Boolean(question.examId || (question.examIds || []).length);
      const referencedInResult = await Result.exists({ 'responses.questionId': question._id });
      if (question.version === 1 && !usedInExam && !referencedInResult) {
        await Question.deleteOne({ _id: question._id, importBatchId: batch._id });
        row.status = 'rolled_back';
        rolledBack += 1;
      } else {
        row.status = 'rollback_skipped';
        row.rowErrors = [...(row.rowErrors || []), 'Rollback skipped because this question has been edited, assigned to an exam, or used in a result.'];
        rollbackSkippedCount += 1;
      }
      await row.save();
    }
    const updated = await QuestionImportBatch.findByIdAndUpdate(batch._id, {
      $set: { status: rollbackSkippedCount ? 'partially_rolled_back' : 'rolled_back', rollbackSkippedCount, rolledBackAt: new Date() }
    }, { new: true });
    return res.json({ batch: updated, counts: { rolledBack, rollbackSkipped: rollbackSkippedCount } });
  } catch (error) {
    console.error('Question import rollback failed:', error.message);
    return res.status(500).json({ message: 'The import batch could not be rolled back safely.' });
  }
};

exports._internals = { sha256File, inspectUploadedFile, validateEditedRow, errorCsvCell, CHUNK_SIZE };
