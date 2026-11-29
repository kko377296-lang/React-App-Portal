import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../services/api';
import { getMediaUrl } from '../../utils/helpers';

const buildFormData = (question) => ({
  sectionId: question?.sectionId || '',
  questionText: question?.questionText || '',
  questionImage: null,
  existingQuestionImage: question?.questionImage || '',
  questionType: question?.questionType || 'mcq',
  options: question?.questionType === 'text' ? ['', '', '', ''] : (question?.options?.length ? question.options : ['', '', '', '']),
  correctAnswer: question?.correctAnswer ?? 0,
  textAnswer: question?.textAnswer || '',
  answerInputType: question?.answerInputType || 'single-line',
  characterLimit: question?.characterLimit || 150,
  marks: question?.marks || 1
});

const suggestionBank = {
  mcq: [
    {
      questionText: 'Which concept best matches this section objective?',
      options: ['Core principle', 'Unrelated detail', 'Deprecated practice', 'Random outcome'],
      correctAnswer: 0,
      marks: 1
    },
    {
      questionText: 'What is the most reliable first step when solving this type of problem?',
      options: ['Read the requirement carefully', 'Guess the output', 'Skip validation', 'Ignore edge cases'],
      correctAnswer: 0,
      marks: 2
    }
  ],
  text: [
    {
      questionText: 'Explain the main idea of this section in two or three sentences.',
      textAnswer: 'A clear explanation covering the section objective.',
      answerInputType: 'multi-line',
      characterLimit: 300,
      marks: 3
    },
    {
      questionText: 'Write one practical example related to this section.',
      textAnswer: 'A relevant practical example.',
      answerInputType: 'multi-line',
      characterLimit: 250,
      marks: 2
    }
  ]
};

const QuestionFormModal = ({ examId, sections, question, onSave, onCancel }) => {
  const [formData, setFormData] = useState(buildFormData(question));

  useEffect(() => {
    setFormData(buildFormData(question));
  }, [question]);

  const handleOptionChange = (index, value) => {
    setFormData((current) => {
      const nextOptions = [...current.options];
      nextOptions[index] = value;
      return { ...current, options: nextOptions };
    });
  };

  const addOption = () => {
    setFormData((current) => ({ ...current, options: [...current.options, ''] }));
  };

  const removeOption = (index) => {
    setFormData((current) => {
      const nextOptions = current.options.filter((_, optionIndex) => optionIndex !== index);
      const nextCorrectAnswer = current.correctAnswer >= index ? Math.max(0, current.correctAnswer - 1) : current.correctAnswer;
      return {
        ...current,
        options: nextOptions,
        correctAnswer: nextCorrectAnswer
      };
    });
  };

  const handleQuestionTypeChange = (event) => {
    const nextType = event.target.value;

    setFormData((current) => ({
      ...current,
      questionType: nextType,
      options: nextType === 'mcq' ? (current.options.length ? current.options : ['', '', '', '']) : ['', '', '', ''],
      correctAnswer: 0
    }));
  };

  const applySuggestion = (suggestion, type) => {
    setFormData((current) => ({
      ...current,
      questionType: type,
      questionText: suggestion.questionText,
      options: type === 'mcq' ? suggestion.options : ['', '', '', ''],
      correctAnswer: type === 'mcq' ? suggestion.correctAnswer : 0,
      textAnswer: type === 'text' ? suggestion.textAnswer : '',
      answerInputType: type === 'text' ? suggestion.answerInputType : 'single-line',
      characterLimit: type === 'text' ? suggestion.characterLimit : 150,
      marks: suggestion.marks
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!formData.questionText.trim()) {
      alert('Please enter question text.');
      return;
    }

    if (formData.questionType === 'mcq') {
      if (formData.options.length < 2) {
        alert('Please keep at least 2 options.');
        return;
      }

      if (formData.options.some((option) => !option.trim())) {
        alert('Please fill all options.');
        return;
      }
    }

    if (formData.questionType === 'text') {
      if (!formData.textAnswer.trim()) {
        alert('Please add the correct text answer.');
        return;
      }

      if (!formData.characterLimit || Number(formData.characterLimit) < 5) {
        alert('Please set a character limit of at least 5.');
        return;
      }
    }

    const payload = {
      examId,
      sectionId: formData.sectionId,
      questionText: formData.questionText.trim(),
      questionType: formData.questionType,
      options: formData.questionType === 'mcq' ? formData.options.map((option) => option.trim()) : [],
      correctAnswer: formData.questionType === 'mcq' ? parseInt(formData.correctAnswer, 10) : null,
      textAnswer: formData.questionType === 'text' ? formData.textAnswer.trim() : '',
      answerInputType: formData.questionType === 'text' ? formData.answerInputType : 'single-line',
      characterLimit: formData.questionType === 'text' ? parseInt(formData.characterLimit, 10) : 150,
      marks: parseInt(formData.marks, 10)
    };

    const multipartPayload = new FormData();
    Object.entries(payload).forEach(([key, value]) => {
      if (Array.isArray(value)) {
        multipartPayload.append(key, JSON.stringify(value));
      } else if (value !== null && value !== undefined) {
        multipartPayload.append(key, String(value));
      }
    });

    if (formData.questionImage) {
      multipartPayload.append('questionImage', formData.questionImage);
    }

    try {
      if (question) await api.put(`/questions/${question._id}`, multipartPayload);
      else await api.post('/questions', multipartPayload);

      onSave();
    } catch (err) {
      console.error('Error saving question:', err);
      alert(err.response?.data?.message || 'Error saving question. Please try again.');
    }
  };

  return (
    <div className="question-form-overlay">
      <div className="question-form admin-modal-card">
        <div className="admin-panel-heading">
          <div>
            <h3>{question ? 'Edit Question' : 'Add New Question'}</h3>
            <p>Choose the answer format, set response limits, and keep scoring rules organized.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="exam-form-grid">
          {sections.length > 0 ? (
            <label className="exam-form-field exam-form-field-wide">
              <span>Section</span>
              <select
                value={formData.sectionId}
                onChange={(event) => setFormData({ ...formData, sectionId: event.target.value })}
              >
                <option value="">Unassigned</option>
                {sections.map((section) => (
                  <option key={section._id} value={section._id}>{section.title} ({section.duration}m)</option>
                ))}
              </select>
            </label>
          ) : null}

          <div className="exam-form-field exam-form-field-wide">
            <span>AI Question Suggestions</span>
            <div className="admin-option-list">
              {suggestionBank.mcq.map((suggestion, index) => (
                <div key={`mcq-${index}`} className="admin-option-row">
                  <strong>MCQ</strong>
                  <span>{suggestion.questionText}</span>
                  <button type="button" className="btn btn-secondary" onClick={() => applySuggestion(suggestion, 'mcq')}>
                    Use
                  </button>
                </div>
              ))}
              {suggestionBank.text.map((suggestion, index) => (
                <div key={`text-${index}`} className="admin-option-row">
                  <strong>Text</strong>
                  <span>{suggestion.questionText}</span>
                  <button type="button" className="btn btn-secondary" onClick={() => applySuggestion(suggestion, 'text')}>
                    Use
                  </button>
                </div>
              ))}
            </div>
            <small className="exam-field-hint">Use a suggestion to fill the form, then edit it before saving.</small>
          </div>

          <label className="exam-form-field exam-form-field-wide">
            <span>Question Text</span>
            <textarea
              rows="4"
              value={formData.questionText}
              onChange={(event) => setFormData({ ...formData, questionText: event.target.value })}
            />
          </label>

          <label className="exam-form-field exam-form-field-wide">
            <span>Question Image</span>
            <input
              type="file"
              accept="image/*"
              onChange={(event) => setFormData({ ...formData, questionImage: event.target.files?.[0] || null })}
            />
            {formData.existingQuestionImage ? (
              <img
                src={getMediaUrl(formData.existingQuestionImage)}
                alt="Question reference"
                className="question-image-preview"
              />
            ) : null}
          </label>

          <label className="exam-form-field">
            <span>Question Type</span>
            <select value={formData.questionType} onChange={handleQuestionTypeChange}>
              <option value="mcq">Multiple Choice</option>
              <option value="text">Text Answer</option>
            </select>
          </label>

          {formData.questionType === 'mcq' ? (
            <div className="exam-form-field exam-form-field-wide">
              <span>Options</span>
              <div className="admin-option-list">
                {formData.options.map((option, index) => (
                  <div key={index} className="admin-option-row">
                    <input
                      type="text"
                      value={option}
                      onChange={(event) => handleOptionChange(index, event.target.value)}
                      placeholder={`Option ${index + 1}`}
                    />
                    <label className="admin-option-correct">
                      <input
                        type="radio"
                        name="correctAnswer"
                        checked={formData.correctAnswer === index}
                        onChange={() => setFormData({ ...formData, correctAnswer: index })}
                      />
                      Correct
                    </label>
                    {formData.options.length > 2 ? (
                      <button type="button" className="btn btn-danger" onClick={() => removeOption(index)}>
                        Remove
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
              <button type="button" className="btn btn-secondary" onClick={addOption}>Add Option</button>
            </div>
          ) : (
            <>
              <label className="exam-form-field">
                <span>Answer Input</span>
                <select
                  value={formData.answerInputType}
                  onChange={(event) => setFormData({ ...formData, answerInputType: event.target.value })}
                >
                  <option value="single-line">Single line</option>
                  <option value="multi-line">Multi line</option>
                </select>
              </label>

              <label className="exam-form-field">
                <span>Character Limit</span>
                <input
                  type="number"
                  min="5"
                  max="1000"
                  value={formData.characterLimit}
                  onChange={(event) => setFormData({ ...formData, characterLimit: event.target.value })}
                />
              </label>

              <label className="exam-form-field exam-form-field-wide">
                <span>Correct Text Answer</span>
                {formData.answerInputType === 'multi-line' ? (
                  <textarea
                    rows="4"
                    maxLength={Number(formData.characterLimit) || 150}
                    value={formData.textAnswer}
                    onChange={(event) => setFormData({ ...formData, textAnswer: event.target.value })}
                    placeholder="Enter the expected answer text"
                  />
                ) : (
                  <input
                    type="text"
                    maxLength={Number(formData.characterLimit) || 150}
                    value={formData.textAnswer}
                    onChange={(event) => setFormData({ ...formData, textAnswer: event.target.value })}
                    placeholder="Enter the expected answer text"
                  />
                )}
              </label>
            </>
          )}

          <label className="exam-form-field">
            <span>Marks</span>
            <input
              type="number"
              min="1"
              value={formData.marks}
              onChange={(event) => setFormData({ ...formData, marks: event.target.value })}
            />
          </label>

          <div className="exam-wizard-actions exam-form-field-wide">
            <button type="submit" className="btn btn-primary">{question ? 'Update Question' : 'Save Question'}</button>
            <button type="button" onClick={onCancel} className="btn btn-secondary">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
};

const AddQuestions = () => {
  const { examId } = useParams();
  const [exam, setExam] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState(null);

  useEffect(() => {
    const fetchExamData = async () => {
      try {
        const [examRes, questionsRes] = await Promise.all([
          api.get(`/exams/${examId}`),
          api.get(`/questions/${examId}`)
        ]);
        setExam(examRes.data);
        setQuestions(questionsRes.data);
      } catch (err) {
        console.error('Error fetching exam data:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchExamData();
    const intervalId = setInterval(fetchExamData, 20000);

    return () => clearInterval(intervalId);
  }, [examId]);

  const refreshData = async () => {
    const questionsRes = await api.get(`/questions/${examId}`);
    setQuestions(questionsRes.data);
    setShowAddForm(false);
    setEditingQuestion(null);
  };

  const deleteQuestion = async (questionId) => {
    if (!window.confirm('Are you sure you want to delete this question?')) return;

    try {
      await api.delete(`/questions/${questionId}`);
      refreshData();
    } catch (err) {
      console.error('Error deleting question:', err);
      alert('Error deleting question. Please try again.');
    }
  };

  if (loading) {
    return <div className="loading">Loading question workspace...</div>;
  }

  if (!exam) {
    return <div className="error-message">Exam not found.</div>;
  }

  const allocatedMarks = questions.reduce((sum, question) => sum + question.marks, 0);
  const textQuestions = questions.filter((question) => question.questionType === 'text').length;
  const sections = exam.sections || [];
  const getSectionTitle = (sectionId) => {
    const section = sections.find((item) => String(item._id) === String(sectionId));
    return section?.title || 'Unassigned';
  };

  return (
    <div className="admin-questions-page">
      <section className="admin-task-hero">
        <div>
          <span className="admin-dashboard-kicker">Question builder</span>
          <h2>{exam.title}</h2>
          <p>Design MCQs or text-answer prompts, control input limits, and keep marks aligned with the exam structure.</p>
        </div>
        <div className="admin-dashboard-hero-actions">
          <Link to="/admin/exams" className="btn btn-secondary">Back to Exams</Link>
          <button onClick={() => { setEditingQuestion(null); setShowAddForm(true); }} className="btn btn-primary">Add Question</button>
        </div>
      </section>

      <section className="admin-dashboard-stats">
        <article className="admin-dashboard-stat-card cyan">
          <span className="admin-stat-label">Questions</span>
          <strong>{questions.length}</strong>
          <p>Total questions currently attached to this exam.</p>
        </article>
        <article className="admin-dashboard-stat-card amber">
          <span className="admin-stat-label">Allocated Marks</span>
          <strong>{allocatedMarks}</strong>
          <p>Marks already assigned across existing questions.</p>
        </article>
        <article className="admin-dashboard-stat-card cyan">
          <span className="admin-stat-label">Sections</span>
          <strong>{sections.length || 1}</strong>
          <p>Timed divisions available for question placement.</p>
        </article>
        <article className="admin-dashboard-stat-card violet">
          <span className="admin-stat-label">Text Answer Prompts</span>
          <strong>{textQuestions}</strong>
          <p>Questions using text input with admin-defined limits.</p>
        </article>
      </section>

      <section className="admin-dashboard-panel">
        <div className="admin-panel-heading">
          <div>
            <h3>Question Library</h3>
            <p>Review, edit, or remove questions from the current exam.</p>
          </div>
        </div>

        {questions.length === 0 ? (
          <div className="admin-dashboard-empty">No questions added yet. Start by creating the first question for this exam.</div>
        ) : (
          <div className="admin-question-list">
            {questions.map((question, index) => (
              <article key={question._id} className="admin-question-card">
                <div className="admin-panel-heading">
                  <div>
                    <h4>Q{index + 1}. {question.questionText}</h4>
                    <p>
                      {getSectionTitle(question.sectionId)} | {question.marks} marks | {question.questionType === 'text'
                        ? `Text answer | ${question.answerInputType === 'multi-line' ? 'Multi-line' : 'Single-line'} | Limit ${question.characterLimit} chars`
                        : `MCQ | Correct answer: Option ${question.correctAnswer + 1}`}
                    </p>
                  </div>
                  <div className="exam-action-row">
                    <button className="btn btn-secondary" onClick={() => setEditingQuestion(question)}>Edit</button>
                    <button className="btn btn-danger" onClick={() => deleteQuestion(question._id)}>Delete</button>
                  </div>
                </div>

                {question.questionImage ? (
                  <img
                    src={getMediaUrl(question.questionImage)}
                    alt={`Question ${index + 1}`}
                    className="question-image-preview"
                  />
                ) : null}

                <div className="admin-option-preview">
                  {question.questionType === 'text' ? (
                    <div className="admin-option-pill correct">
                      Correct text: {question.textAnswer}
                    </div>
                  ) : (
                    question.options.map((option, optionIndex) => (
                      <div key={optionIndex} className={`admin-option-pill ${optionIndex === question.correctAnswer ? 'correct' : ''}`}>
                        {optionIndex + 1}. {option}
                      </div>
                    ))
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {(showAddForm || editingQuestion) ? (
        <QuestionFormModal
          examId={examId}
          sections={sections}
          question={editingQuestion}
          onSave={refreshData}
          onCancel={() => {
            setShowAddForm(false);
            setEditingQuestion(null);
          }}
        />
      ) : null}
    </div>
  );
};

export default AddQuestions;
