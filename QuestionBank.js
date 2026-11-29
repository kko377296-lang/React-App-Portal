import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { getMediaUrl } from '../../utils/helpers';
import './QuestionBank.css';

const emptyForm = () => ({
  examId: '',
  examIds: [],
  sectionId: '',
  questionText: '',
  questionImage: null,
  questionType: 'mcq',
  options: ['', '', '', ''],
  correctAnswer: 0,
  textAnswer: '',
  explanation: '',
  answerInputType: 'single-line',
  characterLimit: 150,
  marks: 1,
  subject: 'General',
  topic: 'General',
  difficulty: 'medium',
  tags: '',
  status: 'draft',
  isActive: true,
  existingQuestionImage: ''
});

const toFormData = (question) => ({
  examId: question?.examId?._id || question?.examId || '',
  examIds: Array.from(new Set([
    ...(question?.examIds || []).map((exam) => exam?._id || exam),
    ...(question?.examId ? [question.examId?._id || question.examId] : [])
  ])),
  sectionId: question?.sectionId || '',
  questionText: question?.questionText || '',
  questionImage: null,
  questionType: question?.questionType || 'mcq',
  options: question?.questionType === 'text' ? ['', ''] : (question?.options?.length ? [...question.options] : ['', '', '', '']),
  correctAnswer: question?.correctAnswer ?? 0,
  textAnswer: question?.textAnswer || '',
  explanation: question?.explanation || '',
  answerInputType: question?.answerInputType || 'single-line',
  characterLimit: question?.characterLimit || 150,
  marks: question?.marks || 1,
  subject: question?.subject || 'General',
  topic: question?.topic || 'General',
  difficulty: question?.difficulty || 'medium',
  tags: (question?.tags || []).join(', '),
  status: question?.status || 'approved',
  isActive: question?.isActive !== false,
  existingQuestionImage: question?.questionImage || ''
});

const questionPayload = (question, overrides = {}) => ({
  examId: question.examId?._id || question.examId || '',
  examIds: Array.from(new Set([
    ...(question.examIds || []).map((exam) => exam?._id || exam),
    ...(question.examId ? [question.examId?._id || question.examId] : [])
  ])),
  sectionId: question.sectionId || '',
  questionText: question.questionText,
  questionType: question.questionType,
  options: question.options || [],
  correctAnswer: question.correctAnswer,
  textAnswer: question.textAnswer || '',
  explanation: question.explanation || '',
  answerInputType: question.answerInputType || 'single-line',
  characterLimit: question.characterLimit || 150,
  marks: question.marks || 1,
  subject: question.subject || 'General',
  topic: question.topic || 'General',
  difficulty: question.difficulty || 'medium',
  tags: question.tags || [],
  status: question.status || 'approved',
  isActive: question.isActive !== false,
  ...overrides
});

const getErrorMessage = (error, fallback) => error.response?.data?.message || fallback;

const QuestionBank = () => {
  const [filters, setFilters] = useState({
    search: '', subject: '', topic: '', difficulty: 'all', status: 'all', isActive: 'all',
    sortBy: 'updatedAt', sortOrder: 'desc', page: 1, limit: 10
  });
  const [questions, setQuestions] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 0 });
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [similarQuestions, setSimilarQuestions] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [assignExamId, setAssignExamId] = useState('');
  const [assignSectionId, setAssignSectionId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [formData, setFormData] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [duplicateCheckMessage, setDuplicateCheckMessage] = useState('');
  const [duplicateQuestion, setDuplicateQuestion] = useState(null);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [saving, setSaving] = useState(false);
  const [viewQuestion, setViewQuestion] = useState(null);
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState('');

  const fetchQuestions = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError('');
    try {
      const response = await api.get('/questions/bank', { params: filters });
      setQuestions(response.data.questions || []);
      setPagination(response.data.pagination || { page: filters.page, limit: filters.limit, total: 0, totalPages: 0 });
      setSelectedIds([]);
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not load the question bank. Please retry.'));
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchQuestions();
  }, [fetchQuestions]);

  useEffect(() => {
    api.get('/exams')
      .then((response) => setExams(Array.isArray(response.data) ? response.data : []))
      .catch(() => setExams([]));
  }, []);

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value, page: 1 }));
  };

  const openCreate = () => {
    setEditingQuestion(null);
    setFormData(emptyForm());
    setFormError('');
    setDuplicateCheckMessage('');
    setDuplicateQuestion(null);
    setSimilarQuestions([]);
    setFormOpen(true);
  };

  const openEdit = (question) => {
    setEditingQuestion(question);
    setFormData(toFormData(question));
    setFormError('');
    setDuplicateCheckMessage('');
    setDuplicateQuestion(null);
    setSimilarQuestions([]);
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
    setDuplicateQuestion(null);
  };

  const setField = (key, value) => {
    setFormData((current) => ({ ...current, [key]: value }));
    if (key === 'questionText') {
      setDuplicateCheckMessage('');
      setDuplicateQuestion(null);
      setSimilarQuestions([]);
    }
  };

  const checkDuplicates = async () => {
    if (!formData.questionText.trim()) {
      setFormError('Enter question text before checking for duplicates.');
      return;
    }
    setCheckingDuplicates(true);
    setFormError('');
    setDuplicateCheckMessage('');
    try {
      const response = await api.post('/questions/check-duplicates', {
        questionText: formData.questionText,
        questionId: editingQuestion?._id
      });
      const duplicate = response.data.exactDuplicate || null;
      const similar = response.data.similarQuestions || [];
      setDuplicateQuestion(duplicate);
      setSimilarQuestions(similar);
      setDuplicateCheckMessage(duplicate
        ? 'An exact match exists. Review it before deciding whether to save a duplicate.'
        : similar.length
          ? 'No exact match found. Review the similar questions below.'
          : 'No exact or similar questions were found.');
    } catch (requestError) {
      setFormError(getErrorMessage(requestError, 'Could not check for duplicate questions.'));
    } finally {
      setCheckingDuplicates(false);
    }
  };

  const submitQuestion = async (allowDuplicate = false) => {
    setSaving(true);
    setFormError('');

    const payload = {
      ...formData,
      examId: formData.examIds[0] || '',
      examIds: formData.examIds,
      options: formData.questionType === 'mcq' ? formData.options.map((option) => option.trim()) : [],
      correctAnswer: formData.questionType === 'mcq' ? Number(formData.correctAnswer) : '',
      textAnswer: formData.questionType === 'text' ? formData.textAnswer.trim() : '',
      characterLimit: formData.questionType === 'text' ? Number(formData.characterLimit) : 150,
      marks: Number(formData.marks),
      tags: formData.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      allowDuplicate
    };
    const multipartPayload = new FormData();
    Object.entries(payload).forEach(([key, value]) => {
      if (Array.isArray(value)) multipartPayload.append(key, JSON.stringify(value));
      else if (value !== null && value !== undefined) multipartPayload.append(key, String(value));
    });
    if (formData.questionImage) multipartPayload.append('questionImage', formData.questionImage);

    try {
      const response = editingQuestion
        ? await api.put('/questions/' + editingQuestion._id, multipartPayload)
        : await api.post('/questions', multipartPayload);
      const similar = response.data.similarQuestions || [];
      setSimilarQuestions(similar);
      setFormOpen(false);
      setDuplicateQuestion(null);
      setNotice(similar.length
        ? 'Saved. Review ' + similar.length + ' similar question suggestion(s) below before creating more questions.'
        : 'Question saved successfully.');
      await fetchQuestions(false);
    } catch (requestError) {
      const responseData = requestError.response?.data;
      if (requestError.response?.status === 409 && responseData?.duplicateQuestion && !allowDuplicate) {
        setDuplicateQuestion(responseData.duplicateQuestion);
      } else {
        setFormError(getErrorMessage(requestError, 'Could not save the question. Check the fields and retry.'));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    setDuplicateQuestion(null);
    submitQuestion(false);
  };

  const toggleSelected = (questionId) => {
    setSelectedIds((current) => current.includes(questionId)
      ? current.filter((id) => id !== questionId)
      : [...current, questionId]);
  };

  const togglePageSelection = () => {
    const pageIds = questions.map((question) => question._id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    setSelectedIds((current) => allSelected
      ? current.filter((id) => !pageIds.includes(id))
      : Array.from(new Set([...current, ...pageIds])));
  };

  const bulkActivation = async (isActive) => {
    try {
      await api.patch('/questions/bulk-activation', { ids: selectedIds, isActive });
      setNotice(selectedIds.length + ' question(s) ' + (isActive ? 'activated.' : 'deactivated.'));
      await fetchQuestions(false);
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not update the selected questions.'));
    }
  };

  const assignSelectedToExam = async () => {
    if (!selectedIds.length || !assignExamId) {
      setError('Select questions and choose an exam first.');
      return;
    }
    const exam = exams.find((item) => item._id === assignExamId);
    if (exam?.sections?.length && !assignSectionId) {
      setError('Choose the section for these questions.');
      return;
    }
    setError('');
    try {
      const response = await api.patch('/questions/bulk-assignment', {
        ids: selectedIds,
        examId: assignExamId,
        sectionId: assignSectionId || null
      });
      setNotice(`${response.data.assignedCount} question(s) assigned to ${response.data.exam.title} · ${response.data.section}. They are approved and active.`);
      await fetchQuestions(false);
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not assign the selected questions.'));
    }
  };

  const toggleActivation = async (question) => {
    try {
      await api.put('/questions/' + question._id, questionPayload(question, { isActive: question.isActive === false }));
      setNotice('Question activation updated.');
      await fetchQuestions(false);
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not update this question.'));
    }
  };

  const archiveQuestion = async (question) => {
    try {
      await api.put('/questions/' + question._id, questionPayload(question, { status: 'archived', isActive: false }));
      setNotice('Question archived.');
      await fetchQuestions(false);
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not archive this question.'));
    }
  };

  const openHistory = async (question) => {
    setHistoryError('');
    setHistory({ loading: true, question });
    try {
      const response = await api.get('/questions/' + question._id + '/history');
      setHistory({ ...response.data, question, loading: false });
    } catch (requestError) {
      setHistoryError(getErrorMessage(requestError, 'Could not load question history.'));
      setHistory({ question, loading: false, versions: [] });
    }
  };

  const allPageSelected = questions.length > 0 && questions.every((question) => selectedIds.includes(question._id));

  return (
    <div className="question-bank-page">
      <section className="question-bank-hero">
        <div>
          <span className="question-bank-kicker">Content library</span>
          <h2>Build a trusted question bank</h2>
          <p>Organize reusable questions, review versions, and keep unapproved content out of active exams.</p>
        </div>
        <div className="question-bank-hero-actions">
          <Link to="/admin/questions/imports" className="btn btn-secondary">Import Center</Link>
          <button type="button" className="btn btn-primary" onClick={openCreate}>Create question</button>
        </div>
      </section>

      {notice ? (
        <div className="question-bank-notice" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss message">×</button>
        </div>
      ) : null}
      {similarQuestions.length > 0 ? (
        <section className="question-bank-similar" aria-label="Similar questions for review">
          <div><strong>Similar questions to review</strong><span>These existing questions have overlapping wording and may be worth comparing.</span></div>
          {similarQuestions.map((similar) => (
            <article key={similar.id}>
              <p>{similar.questionText}</p>
              <span>{similar.subject} · {similar.topic} · {similar.similarity}% text overlap</span>
            </article>
          ))}
          <button type="button" onClick={() => setSimilarQuestions([])} aria-label="Dismiss similar question suggestions">Dismiss</button>
        </section>
      ) : null}
      {error ? (
        <div className="question-bank-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-secondary" onClick={() => fetchQuestions()}>Retry</button>
        </div>
      ) : null}

      <section className="question-bank-toolbar" aria-label="Question search and filters">
        <label className="question-bank-search">
          <span>Search</span>
          <input value={filters.search} onChange={(event) => updateFilter('search', event.target.value)} placeholder="Question text, subject, topic, or tag" />
        </label>
        <label>
          <span>Subject</span>
          <input value={filters.subject} onChange={(event) => updateFilter('subject', event.target.value)} placeholder="Any subject" />
        </label>
        <label>
          <span>Topic</span>
          <input value={filters.topic} onChange={(event) => updateFilter('topic', event.target.value)} placeholder="Any topic" />
        </label>
        <label>
          <span>Difficulty</span>
          <select value={filters.difficulty} onChange={(event) => updateFilter('difficulty', event.target.value)}>
            <option value="all">All levels</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </label>
        <label>
          <span>Status</span>
          <select value={filters.status} onChange={(event) => updateFilter('status', event.target.value)}>
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="pending_review">Pending review</option>
            <option value="approved">Approved</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <label>
          <span>Activation</span>
          <select value={filters.isActive} onChange={(event) => updateFilter('isActive', event.target.value)}>
            <option value="all">All</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
        </label>
        <label>
          <span>Sort</span>
          <select value={filters.sortBy} onChange={(event) => updateFilter('sortBy', event.target.value)}>
            <option value="updatedAt">Recently updated</option>
            <option value="createdAt">Recently created</option>
            <option value="questionText">Question text</option>
            <option value="subject">Subject</option>
            <option value="difficulty">Difficulty</option>
            <option value="status">Status</option>
          </select>
        </label>
        <button
          type="button"
          className="question-bank-sort-direction"
          onClick={() => updateFilter('sortOrder', filters.sortOrder === 'asc' ? 'desc' : 'asc')}
          aria-label={'Sort ' + (filters.sortOrder === 'asc' ? 'descending' : 'ascending')}
        >{filters.sortOrder === 'asc' ? 'Ascending ↑' : 'Descending ↓'}</button>
      </section>

      <section className="question-bank-list-panel">
        <div className="question-bank-list-heading">
          <div>
            <h3>Question library</h3>
            <p>{pagination.total} question(s) · Page {pagination.page} of {Math.max(1, pagination.totalPages)}</p>
          </div>
          <div className="question-bank-bulk-actions">
            <label className="question-bank-page-select">
              <input type="checkbox" checked={allPageSelected} onChange={togglePageSelection} aria-label="Select all questions on this page" />
              Select page
            </label>
            <button type="button" className="btn btn-secondary" disabled={!selectedIds.length} onClick={() => bulkActivation(true)}>Activate selected</button>
            <button type="button" className="btn btn-secondary" disabled={!selectedIds.length} onClick={() => bulkActivation(false)}>Deactivate selected</button>
          </div>
        </div>
        <div className="question-bank-assignment" aria-label="Assign selected questions to an exam">
          <label><span>Assign selected questions to exam</span>
            <select value={assignExamId} onChange={(event) => {
              const nextExamId = event.target.value;
              const nextExam = exams.find((exam) => exam._id === nextExamId);
              setAssignExamId(nextExamId);
              setAssignSectionId(nextExam?.sections?.[0]?._id || '');
            }}>
              <option value="">Choose exam</option>
              {exams.map((exam) => <option key={exam._id} value={exam._id}>{exam.title}{exam.isActive ? ' · Active' : ''}</option>)}
            </select>
          </label>
          <label><span>Section</span>
            <select value={assignSectionId} disabled={!assignExamId} onChange={(event) => setAssignSectionId(event.target.value)}>
              <option value="">Choose section</option>
              {(exams.find((exam) => exam._id === assignExamId)?.sections || []).map((section) => <option key={section._id} value={section._id}>{section.title}</option>)}
            </select>
          </label>
          <button type="button" className="btn btn-primary" disabled={!selectedIds.length || !assignExamId} onClick={assignSelectedToExam}>
            Assign {selectedIds.length || ''} selected
          </button>
          <small>Assigning approves and activates selected questions for the chosen exam.</small>
        </div>

        {loading ? (
          <div className="question-bank-loading" role="status"><span className="question-bank-spinner" />Loading questions…</div>
        ) : error && questions.length === 0 ? null : questions.length === 0 ? (
          <div className="question-bank-empty">
            <strong>No questions match these filters.</strong>
            <span>Create a question or adjust the search and filters.</span>
          </div>
        ) : (
          <div className="question-bank-table-wrap">
            <table className="question-bank-table">
              <thead>
                <tr>
                  <th aria-label="Select" />
                  <th>Question</th>
                  <th>Subject / Topic</th>
                  <th>Difficulty</th>
                  <th>Status</th>
                  <th>Exam</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {questions.map((question) => (
                  <tr key={question._id}>
                    <td><input type="checkbox" checked={selectedIds.includes(question._id)} onChange={() => toggleSelected(question._id)} aria-label={'Select question ' + question.questionText} /></td>
                    <td className="question-bank-question-cell">
                      <strong>{question.questionText}</strong>
                      <span>{question.questionType === 'mcq' ? 'Multiple choice' : 'Text answer'} · {question.marks} mark(s) · v{question.version || 1}</span>
                      {question.tags?.length ? <div className="question-bank-tags">{question.tags.map((tag) => <span key={tag}>{tag}</span>)}</div> : null}
                    </td>
                    <td><strong>{question.subject || 'General'}</strong><span>{question.topic || 'General'}</span></td>
                    <td><span className={'question-bank-difficulty ' + (question.difficulty || 'medium')}>{question.difficulty || 'medium'}</span></td>
                    <td>
                      <span className={'question-bank-status ' + (question.status || 'approved')}>{(question.status || 'approved').replace('_', ' ')}</span>
                      <span className={'question-bank-active-label ' + (question.isActive === false ? 'inactive' : 'active')}>{question.isActive === false ? 'Inactive' : 'Active'}</span>
                    </td>
              <td>{(question.examIds?.length ? question.examIds : question.examId ? [question.examId] : []).length
                ? (question.examIds?.length ? question.examIds : [question.examId]).map((exam) => exam?.title || 'Exam').join(', ')
                : <span className="question-bank-muted">Bank only</span>}</td>
                    <td>
                      <div className="question-bank-row-actions">
                        <button type="button" onClick={() => setViewQuestion(question)}>View</button>
                        <button type="button" onClick={() => openEdit(question)}>Edit</button>
                        <button type="button" onClick={() => openHistory(question)}>History</button>
                        {question.examId?._id ? <Link to={'/admin/exam/' + question.examId._id + '/questions'}>Exam</Link> : null}
                        {question.status !== 'archived' ? <button type="button" className="archive" onClick={() => archiveQuestion(question)}>Archive</button> : null}
                        {question.status !== 'archived' ? <button type="button" onClick={() => toggleActivation(question)}>{question.isActive === false ? 'Activate' : 'Deactivate'}</button> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="question-bank-pagination">
          <label>
            <span>Rows</span>
            <select value={filters.limit} onChange={(event) => updateFilter('limit', Number(event.target.value))}>
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </label>
          <div>
            <button type="button" className="btn btn-secondary" disabled={pagination.page <= 1} onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}>Previous</button>
            <span>{pagination.page} / {Math.max(1, pagination.totalPages)}</span>
            <button type="button" className="btn btn-secondary" disabled={pagination.page >= pagination.totalPages} onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}>Next</button>
          </div>
        </div>
      </section>

      {formOpen ? (
        <div className="question-bank-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeForm(); }}>
          <section className="question-bank-modal" role="dialog" aria-modal="true" aria-labelledby="question-form-title">
            <div className="question-bank-modal-heading">
              <div><span className="question-bank-kicker">Question details</span><h3 id="question-form-title">{editingQuestion ? 'Edit question' : 'Create question'}</h3></div>
              <button type="button" className="question-bank-close" onClick={closeForm} aria-label="Close question editor">×</button>
            </div>
            {formError ? <div className="question-bank-error" role="alert">{formError}</div> : null}
            {duplicateCheckMessage ? <div className="question-bank-notice" role="status">{duplicateCheckMessage}</div> : null}
            {duplicateQuestion ? (
              <div className="question-bank-duplicate" role="alert">
                <strong>Exact duplicate found</strong>
                <p>{duplicateQuestion.questionText}</p>
                <span>{duplicateQuestion.subject} · {duplicateQuestion.topic} · {duplicateQuestion.difficulty}</span>
                <div><button type="button" className="btn btn-secondary" onClick={() => setDuplicateQuestion(null)}>Review question</button><button type="button" className="btn btn-primary" disabled={saving} onClick={() => submitQuestion(true)}>Save duplicate anyway</button></div>
              </div>
            ) : null}
            {similarQuestions.length > 0 ? (
              <div className="question-bank-modal-similar" aria-label="Similar questions">
                <strong>Similar questions to review</strong>
                {similarQuestions.map((similar) => <article key={similar.id}><p>{similar.questionText}</p><span>{similar.subject} · {similar.topic} · {similar.similarity}% text overlap</span></article>)}
              </div>
            ) : null}
            <form className="question-bank-form" onSubmit={handleSubmit}>
              <label className="wide"><span>Question text</span><textarea rows="4" required maxLength="5000" value={formData.questionText} onChange={(event) => setField('questionText', event.target.value)} /></label>
              <label><span>Question type</span><select value={formData.questionType} onChange={(event) => setField('questionType', event.target.value)}><option value="mcq">Multiple choice</option><option value="text">Text answer</option></select></label>
              <label><span>Exam associations</span><select multiple size="4" value={formData.examIds} onChange={(event) => setFormData((current) => ({ ...current, examIds: Array.from(event.target.selectedOptions, (option) => option.value) }))}>{exams.map((exam) => <option key={exam._id} value={exam._id}>{exam.title}{exam.isActive ? ' · Active' : ''}</option>)}</select><small>Leave empty for a bank-only question. Select more than one exam to reuse the question.</small></label>
              <label><span>Subject</span><input maxLength="100" value={formData.subject} onChange={(event) => setField('subject', event.target.value)} /></label>
              <label><span>Topic</span><input maxLength="120" value={formData.topic} onChange={(event) => setField('topic', event.target.value)} /></label>
              <label><span>Difficulty</span><select value={formData.difficulty} onChange={(event) => setField('difficulty', event.target.value)}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
              <label><span>Tags</span><input value={formData.tags} onChange={(event) => setField('tags', event.target.value)} placeholder="algebra, equations" /></label>
              <label><span>Workflow status</span><select value={formData.status} onChange={(event) => setField('status', event.target.value)}><option value="draft">Draft</option><option value="pending_review">Pending review</option><option value="approved">Approved</option><option value="archived">Archived</option></select></label>
              <label><span>Marks</span><input type="number" min="0.1" max="1000" step="0.1" required value={formData.marks} onChange={(event) => setField('marks', event.target.value)} /></label>

              {formData.questionType === 'mcq' ? (
                <fieldset className="question-bank-options wide">
                  <legend>Answer options · Select the correct answer</legend>
                  {formData.options.map((option, index) => (
                    <div className="question-bank-option-row" key={'option-' + index}>
                      <input aria-label={'Option ' + (index + 1)} value={option} onChange={(event) => setFormData((current) => ({ ...current, options: current.options.map((item, itemIndex) => itemIndex === index ? event.target.value : item) }))} placeholder={'Option ' + (index + 1)} />
                      <label><input type="radio" name="correctAnswer" checked={Number(formData.correctAnswer) === index} onChange={() => setField('correctAnswer', index)} /> Correct</label>
                      {formData.options.length > 2 ? <button type="button" className="question-bank-remove-option" onClick={() => setFormData((current) => ({ ...current, options: current.options.filter((_, itemIndex) => itemIndex !== index), correctAnswer: Number(current.correctAnswer) >= index ? Math.max(0, Number(current.correctAnswer) - 1) : Number(current.correctAnswer) }))}>Remove</button> : null}
                    </div>
                  ))}
                  <button type="button" className="btn btn-secondary" disabled={formData.options.length >= 12} onClick={() => setFormData((current) => ({ ...current, options: [...current.options, ''] }))}>Add option</button>
                </fieldset>
              ) : (
                <>
                  <label className="wide"><span>Correct text answer</span><textarea rows="3" value={formData.textAnswer} onChange={(event) => setField('textAnswer', event.target.value)} /></label>
                  <label><span>Answer input</span><select value={formData.answerInputType} onChange={(event) => setField('answerInputType', event.target.value)}><option value="single-line">Single line</option><option value="multi-line">Multi line</option></select></label>
                  <label><span>Character limit</span><input type="number" min="5" max="1000" value={formData.characterLimit} onChange={(event) => setField('characterLimit', event.target.value)} /></label>
                </>
              )}

              <label className="wide"><span>Optional explanation</span><textarea rows="3" maxLength="10000" value={formData.explanation} onChange={(event) => setField('explanation', event.target.value)} placeholder="Shown in review after submission." /></label>
              <label className="wide"><span>Question image</span><input type="file" accept="image/*" onChange={(event) => setField('questionImage', event.target.files?.[0] || null)} />{formData.existingQuestionImage ? <img src={getMediaUrl(formData.existingQuestionImage)} alt="Existing question" className="question-bank-image-preview" /> : null}</label>
              <label className="question-bank-checkbox wide"><input type="checkbox" checked={formData.isActive} onChange={(event) => setField('isActive', event.target.checked)} /><span>Active in question bank</span></label>
              <div className="question-bank-form-actions wide"><button type="button" className="btn btn-secondary" disabled={saving || checkingDuplicates} onClick={closeForm}>Cancel</button><button type="button" className="btn btn-secondary" disabled={saving || checkingDuplicates} onClick={checkDuplicates}>{checkingDuplicates ? 'Checking…' : 'Check duplicates'}</button><button type="submit" className="btn btn-primary" disabled={saving || checkingDuplicates}>{saving ? 'Saving…' : editingQuestion ? 'Save changes' : 'Create question'}</button></div>
            </form>
          </section>
        </div>
      ) : null}

      {viewQuestion ? (
        <div className="question-bank-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewQuestion(null); }}>
          <section className="question-bank-modal question-bank-view-modal" role="dialog" aria-modal="true" aria-labelledby="question-view-title">
            <div className="question-bank-modal-heading"><div><span className="question-bank-kicker">Question preview</span><h3 id="question-view-title">{viewQuestion.subject} · {viewQuestion.topic}</h3></div><button type="button" className="question-bank-close" onClick={() => setViewQuestion(null)} aria-label="Close question preview">×</button></div>
            <h4>{viewQuestion.questionText}</h4>
            {viewQuestion.questionImage ? <img src={getMediaUrl(viewQuestion.questionImage)} alt="Question reference" className="question-bank-image-preview" /> : null}
            {viewQuestion.questionType === 'mcq' ? <ol className="question-bank-preview-options">{(viewQuestion.options || []).map((option, index) => <li key={index} className={index === viewQuestion.correctAnswer ? 'correct' : ''}>{option}{index === viewQuestion.correctAnswer ? ' · Correct' : ''}</li>)}</ol> : <p><strong>Expected text:</strong> {viewQuestion.textAnswer}</p>}
            {viewQuestion.explanation ? <p className="question-bank-explanation"><strong>Explanation</strong><br />{viewQuestion.explanation}</p> : <p className="question-bank-muted">No explanation added.</p>}
          </section>
        </div>
      ) : null}

      {history ? (
        <div className="question-bank-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setHistory(null); }}>
          <section className="question-bank-modal question-bank-history-modal" role="dialog" aria-modal="true" aria-labelledby="question-history-title">
            <div className="question-bank-modal-heading"><div><span className="question-bank-kicker">Version control</span><h3 id="question-history-title">Question history</h3></div><button type="button" className="question-bank-close" onClick={() => setHistory(null)} aria-label="Close version history">×</button></div>
            {history.loading ? <div className="question-bank-loading"><span className="question-bank-spinner" />Loading version history…</div> : historyError ? <div className="question-bank-error" role="alert">{historyError}</div> : (history.versions || []).length === 0 ? <div className="question-bank-empty">No edits have been recorded yet. Current version: {history.currentVersion}.</div> : (
              <div className="question-bank-history-list">{history.versions.map((version) => <article key={version.version}><div><strong>Version {version.version}</strong><time>{version.changedAt ? new Date(version.changedAt).toLocaleString() : 'Date unavailable'}</time></div><p>{version.questionText}</p><span>{version.changedBy?.name || 'Admin'} · {version.subject || 'General'} · {version.topic || 'General'} · {version.status || 'approved'}</span></article>)}</div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
};

export default QuestionBank;
