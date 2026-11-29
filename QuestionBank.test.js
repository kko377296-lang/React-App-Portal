/* eslint-disable testing-library/no-unnecessary-act -- React 18 root APIs are used directly because Testing Library is not installed. */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import api from '../../services/api';
import QuestionBank from './QuestionBank';

jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn() }
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

const bankResponse = {
  data: {
    questions: [{
      _id: 'question-1',
      questionText: 'What is the capital of France?',
      questionType: 'mcq',
      options: ['Rome', 'Paris'],
      correctAnswer: 1,
      marks: 1,
      subject: 'Geography',
      topic: 'Europe',
      difficulty: 'easy',
      tags: ['capitals'],
      status: 'approved',
      isActive: true,
      version: 1,
      examId: null,
      examIds: []
    }],
    pagination: { page: 1, limit: 10, total: 1, totalPages: 1 }
  }
};

let container;
let root;

const flush = async () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

const renderQuestionBank = async () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><QuestionBank /></MemoryRouter>);
  });
  await flush();
};

const clickButton = async (label) => {
  const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent.trim().toLowerCase() === label.toLowerCase());
  expect(button).toBeTruthy();
  await act(async () => button.dispatchEvent(new MouseEvent('click', { bubbles: true })));
};

describe('QuestionBank', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    api.get.mockImplementation((url) => Promise.resolve(url === '/questions/bank' ? bankResponse : { data: [] }));
  });

  afterEach(() => {
    if (root) act(() => root.unmount());
    if (container) container.remove();
    root = null;
    container = null;
  });

  it('loads bank questions and displays their workflow status', async () => {
    await renderQuestionBank();

    expect(container.textContent).toContain('What is the capital of France?');
    expect(container.textContent).toContain('approved');
    expect(api.get).toHaveBeenCalledWith('/questions/bank', expect.objectContaining({
      params: expect.objectContaining({ page: 1, limit: 10 })
    }));
  });

  it('opens the editor with configurable choices and workflow states', async () => {
    await renderQuestionBank();
    await clickButton('Create question');

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('Workflow status');
    expect(dialog.textContent).toContain('Add option');
    expect(dialog.querySelector('select').value).toBe('mcq');
  });

  it('shows a retry state when the bank request fails', async () => {
    api.get.mockImplementation((url) => url === '/questions/bank'
      ? Promise.reject({ response: { data: { message: 'Question service unavailable.' } } })
      : Promise.resolve({ data: [] }));
    await renderQuestionBank();

    expect(container.textContent).toContain('Question service unavailable.');
    expect(Array.from(container.querySelectorAll('button')).some((button) => button.textContent.trim() === 'Retry')).toBe(true);
  });
});
