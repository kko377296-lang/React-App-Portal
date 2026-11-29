const fs = require('fs');
const os = require('os');
const path = require('path');

jest.mock('../models/Question', () => ({
  find: jest.fn(), findOne: jest.fn(), create: jest.fn(), findById: jest.fn(), deleteOne: jest.fn()
}));
jest.mock('../models/QuestionImportBatch', () => ({
  create: jest.fn(), findOne: jest.fn(), findById: jest.fn(), updateOne: jest.fn(), deleteOne: jest.fn()
}));
jest.mock('../models/QuestionImportRow', () => ({
  find: jest.fn(), insertMany: jest.fn(), countDocuments: jest.fn(), deleteMany: jest.fn(), updateMany: jest.fn()
}));
jest.mock('../services/pdfBoxExtractor', () => ({ extractPdfPages: jest.fn(), renderPdfPages: jest.fn() }));
jest.mock('../services/pdfOcr', () => ({ extractPdfPagesWithOcr: jest.fn() }));

const Question = require('../models/Question');
const Batch = require('../models/QuestionImportBatch');
const Row = require('../models/QuestionImportRow');
const { extractPdfPages } = require('../services/pdfBoxExtractor');
const controller = require('./questionImportController');

const makeResponse = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; }
});

describe('question import preview controller', () => {
  let directory;
  let batchDocument;
  beforeEach(() => {
    jest.clearAllMocks();
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'question-import-controller-'));
    batchDocument = {
      _id: 'batch-object-id', batchId: 'batch-123',
      save: jest.fn().mockResolvedValue(undefined),
      toObject() {
        return {
          _id: this._id, batchId: this.batchId, totalRows: this.totalRows, validRows: this.validRows,
          status: this.status, fileType: this.fileType, processingMode: this.processingMode,
          sourcePath: this.sourcePath
        };
      }
    };
    Batch.findOne.mockReturnValue({ lean: async () => null });
    Batch.create.mockImplementation(async (values) => {
      Object.assign(batchDocument, values);
      return batchDocument;
    });
    Batch.deleteOne.mockResolvedValue({ deletedCount: 1 });
    Question.find.mockReturnValue({ select: () => ({ lean: async () => [] }) });
    Row.find.mockReturnValue({ select: () => ({ lean: async () => [] }) });
    Row.insertMany.mockResolvedValue([]);
    Row.deleteMany.mockResolvedValue({ deletedCount: 0 });
    Row.updateMany.mockResolvedValue({ modifiedCount: 0 });
    Row.countDocuments.mockResolvedValueOnce(1).mockResolvedValueOnce(1);
  });
  afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

  const makeRequest = (content, originalname = 'questions.csv') => {
    const filePath = path.join(directory, `${Date.now()}-${Math.random()}.upload`);
    fs.writeFileSync(filePath, content);
    return { file: { path: filePath, originalname, mimetype: 'application/octet-stream' }, body: {}, user: { _id: 'admin-id' } };
  };

  test('stages a valid CSV preview without creating questions', async () => {
    const req = makeRequest('question_text,option_a,option_b,correct_answer\nPick,One,Two,B\nPick,One,Two,B\n');
    const res = makeResponse();
    await controller.previewUpload(req, res);
    expect(res.statusCode).toBe(201);
    expect(res.body.batch.totalRows).toBe(2);
    expect(Row.insertMany).toHaveBeenCalledTimes(1);
    const stagedRows = Row.insertMany.mock.calls[0][0];
    expect(stagedRows[0].duplicate).toBe(false);
    expect(stagedRows[1].duplicate).toBe(true);
    expect(stagedRows[1].rowErrors[0]).toContain('exact duplicate');
    expect(Question.create).not.toHaveBeenCalled();
  });

  test('rejects a file with invalid headers', async () => {
    const req = makeRequest('prompt,answer\nPick,One\n');
    const res = makeResponse();
    await controller.previewUpload(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toContain('Missing required column');
    expect(Batch.deleteOne).toHaveBeenCalled();
  });

  test('rejects an XLSX extension when its file signature is not a ZIP workbook', async () => {
    const req = makeRequest('not an xlsx file', 'fake.xlsx');
    const res = makeResponse();
    await controller.previewUpload(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toContain('not a valid XLSX');
    expect(Batch.create).not.toHaveBeenCalled();
  });

  test('stages authorized PDF processing asynchronously without exposing its private file path', async () => {
    const pdfPath = path.join(directory, 'questions.upload');
    fs.writeFileSync(pdfPath, '%PDF-1.7\nprivate content');
    Batch.findById.mockResolvedValue(batchDocument);
    extractPdfPages.mockResolvedValue(['1. Question?\nA) One\nB) Two']);
    const req = {
      file: { path: pdfPath, originalname: 'questions.pdf' },
      body: { processingMode: 'text', extractionConfig: JSON.stringify({ questionFormat: 'number-dot' }) },
      user: { _id: 'admin-id' }
    };
    const scheduled = [];
    const setImmediateSpy = jest.spyOn(global, 'setImmediate').mockImplementation((callback) => {
      scheduled.push(callback);
      return 1;
    });
    const res = makeResponse();
    await controller.previewUpload(req, res);
    setImmediateSpy.mockRestore();

    expect(res.statusCode).toBe(202);
    expect(res.body.batch.status).toBe('processing');
    expect(res.body.batch.sourcePath).toBeUndefined();
    expect(scheduled).toHaveLength(1);
    expect(fs.existsSync(pdfPath)).toBe(true);
    expect(extractPdfPages).not.toHaveBeenCalled();
    await scheduled[0]();
    expect(extractPdfPages).toHaveBeenCalledWith(pdfPath);
    expect(fs.existsSync(pdfPath)).toBe(false);
  });

  test('extracts PDF pages into ordered, editable preview rows', async () => {
    const pdfPath = path.join(directory, 'extractable.upload');
    fs.writeFileSync(pdfPath, '%PDF-1.7\nprivate content');
    Batch.findById.mockResolvedValue(batchDocument);
    extractPdfPages.mockResolvedValue([
      '1. Capital of France?\nA) Paris\nB) Rome\nAnswer Key\n1. A'
    ]);
    const scheduled = [];
    const setImmediateSpy = jest.spyOn(global, 'setImmediate').mockImplementation((callback) => {
      scheduled.push(callback);
      return 1;
    });
    const res = makeResponse();
    await controller.previewUpload({
      file: { path: pdfPath, originalname: 'questions.pdf' }, body: {}, user: { _id: 'admin-id' }
    }, res);
    setImmediateSpy.mockRestore();
    await scheduled[0]();

    expect(res.statusCode).toBe(202);
    expect(extractPdfPages).toHaveBeenCalledWith(pdfPath);
    expect(Row.insertMany).toHaveBeenCalledTimes(1);
    expect(Row.insertMany.mock.calls[0][0][0]).toMatchObject({
      sourcePage: 1, sourceQuestionNumber: '1', correctAnswer: 0,
      questionText: 'Capital of France?', options: ['Paris', 'Rome'],
      rowErrors: [], extractionWarnings: [], included: true
    });
    expect(batchDocument.status).toBe('preview');
    expect(batchDocument.pageCount).toBe(1);
    expect(batchDocument.totalRows).toBe(1);
    expect(fs.existsSync(pdfPath)).toBe(false);
  });

  test('rejects an invalid PDF signature', async () => {
    const req = makeRequest('not a PDF document', 'fake.pdf');
    const res = makeResponse();
    await controller.previewUpload(req, res);
    expect(res.statusCode).toBe(400);
    expect(res.body.message).toContain('not a valid PDF');
    expect(fs.existsSync(req.file.path)).toBe(false);
    expect(Batch.create).not.toHaveBeenCalled();
  });

  test('blocks a repeated file hash before staging another preview', async () => {
    const req = makeRequest('question_text,option_a,option_b,correct_answer\nPick,One,Two,A\n');
    const secondPath = path.join(directory, 'repeat.upload');
    fs.writeFileSync(secondPath, 'question_text,option_a,option_b,correct_answer\nPick,One,Two,B\nPick,One,Two,B\n');
    const response = { batchId: 'already-imported' };
    Batch.findOne.mockReturnValueOnce({ lean: async () => null }).mockReturnValueOnce({ lean: async () => response });
    const first = makeResponse();
    await controller.previewUpload(req, first);
    const second = makeResponse();
    await controller.previewUpload({ ...req, file: { ...req.file, path: secondPath } }, second);
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(409);
    expect(second.body.batchId).toBe('already-imported');
    expect(Batch.create).toHaveBeenCalledTimes(1);
  });

  test('keeps a missing-answer row in preview with a validation error', async () => {
    Row.countDocuments.mockReset().mockResolvedValueOnce(0).mockResolvedValueOnce(0);
    const req = makeRequest('question_text,option_a,option_b,correct_answer\nPick,One,Two,\n');
    const res = makeResponse();
    await controller.previewUpload(req, res);
    expect(res.statusCode).toBe(201);
    const stagedRows = Row.insertMany.mock.calls[0][0];
    expect(stagedRows[0].rowErrors).toContain('Correct answer is required.');
    expect(stagedRows[0].included).toBe(false);
  });

  test('returns a safe error when the database fails while creating a batch', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    Batch.create.mockRejectedValueOnce(new Error('database failed'));
    const req = makeRequest('question_text,option_a,option_b,correct_answer\nPick,One,Two,A\n');
    const res = makeResponse();
    await controller.previewUpload(req, res);
    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe('The file could not be processed. Check the template and try again.');
    consoleSpy.mockRestore();
  });

  test('records a database failure during confirmation for a safe retry', async () => {
    const importRow = {
      _id: 'row-id', sourceRow: 2, questionText: 'Pick', normalizedQuestionText: 'pick',
      options: ['One', 'Two'], correctAnswer: 0, subject: 'General', topic: 'General', difficulty: 'medium',
      explanation: '', included: true, duplicate: false, rowErrors: [], status: 'preview',
      save: jest.fn().mockResolvedValue(undefined)
    };
    const asyncRows = async function* () { yield importRow; };
    const updatedBatch = { ...batchDocument, status: 'partial_failed' };
    Batch.findOneAndUpdate = jest.fn().mockResolvedValue(batchDocument);
    Batch.findByIdAndUpdate = jest.fn().mockResolvedValue(updatedBatch);
    Question.findOne.mockReturnValue({ select: () => ({ lean: async () => null }) });
    Question.create.mockRejectedValueOnce(new Error('MongoServerSelectionError: database unavailable'));
    Row.find.mockReturnValue({ sort: () => ({ cursor: () => asyncRows() }) });
    Row.countDocuments.mockReset()
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    const res = makeResponse();
    await controller.confirmBatch({ params: { batchId: 'batch-123' } }, res);
    expect(res.statusCode).toBe(200);
    expect(importRow.status).toBe('failed');
    expect(res.body.batch.status).toBe('partial_failed');
    expect(res.body.counts.failed).toBe(1);
  });

  test('imports a PDF question without a detected key as inactive pending review', async () => {
    const importRow = {
      _id: 'pdf-row-id', sourceRow: 1, sourcePage: 1, questionText: 'Choose a color',
      normalizedQuestionText: 'choose a color', options: ['Blue', 'Green'], correctAnswer: null,
      subject: 'General', topic: 'General', difficulty: 'medium', explanation: '',
      included: true, duplicate: false, rowErrors: [], status: 'preview',
      save: jest.fn().mockResolvedValue(undefined)
    };
    const asyncRows = async function* () { yield importRow; };
    Batch.findOneAndUpdate = jest.fn().mockResolvedValue({ ...batchDocument, fileType: 'pdf' });
    Batch.findByIdAndUpdate = jest.fn().mockResolvedValue({ ...batchDocument, status: 'completed' });
    Question.findOne.mockReturnValue({ select: () => ({ lean: async () => null }) });
    Question.create.mockResolvedValue({ _id: 'new-question' });
    Row.find.mockReturnValue({ sort: () => ({ cursor: () => asyncRows() }) });
    Row.countDocuments.mockReset()
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0);

    const res = makeResponse();
    await controller.confirmBatch({ params: { batchId: 'batch-123' } }, res);

    expect(res.statusCode).toBe(200);
    expect(Question.create).toHaveBeenCalledWith(expect.objectContaining({
      correctAnswer: null, status: 'pending_review', isActive: false
    }));
    expect(res.body.counts.imported).toBe(1);
  });
});
