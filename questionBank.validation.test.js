const {
  normalizeQuestionText,
  normalizeOptions,
  normalizeTags,
  similarityScore,
  validateQuestionPayload
} = require('../utils/questionBank');

const validMcq = {
  questionText: 'What is 2 + 2?',
  questionType: 'mcq',
  options: ['3', '4'],
  correctAnswer: 1,
  textAnswer: '',
  answerInputType: 'single-line',
  characterLimit: 150,
  marks: 1,
  subject: 'Math',
  topic: 'Arithmetic',
  difficulty: 'easy',
  tags: ['basics'],
  status: 'draft',
  isActive: true,
  explanation: ''
};

describe('question bank validation helpers', () => {
  it('normalizes punctuation and case for exact duplicate checks', () => {
    expect(normalizeQuestionText('  What IS 2+2? ')).toBe(normalizeQuestionText('what is 2 + 2'));
  });

  it('normalizes configurable options and de-duplicates tags', () => {
    expect(normalizeOptions('[" First ", "Second"]')).toEqual(['First', 'Second']);
    expect(normalizeTags('Biology, biology, Cells')).toEqual(['biology', 'cells']);
  });

  it('accepts a well-formed multiple-choice question', () => {
    expect(validateQuestionPayload(validMcq)).toBeNull();
  });

  it('rejects a correct answer index outside the option list', () => {
    expect(validateQuestionPayload({ ...validMcq, correctAnswer: 2 }))
      .toMatch(/select one of the available options/i);
  });

  it('rejects blank configurable options', () => {
    expect(validateQuestionPayload({ ...validMcq, options: ['First', '  '] }))
      .toMatch(/every multiple-choice option/i);
  });

  it('validates text-answer questions without losing support for the existing type', () => {
    const textQuestion = {
      ...validMcq,
      questionType: 'text',
      textAnswer: 'A correct answer',
      characterLimit: 200
    };

    expect(validateQuestionPayload(textQuestion)).toBeNull();
    expect(validateQuestionPayload({ ...textQuestion, textAnswer: '' })).toMatch(/correct text answer/i);
  });

  it('scores token overlap to provide review suggestions', () => {
    expect(similarityScore('Explain cellular respiration', 'Explain respiration in a cell')).toBeGreaterThan(0.3);
    expect(similarityScore('Completely different prompt', 'Cellular respiration process')).toBe(0);
  });
});
