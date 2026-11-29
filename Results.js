import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../services/api';
import Countdown from 'react-countdown';

const formatDuration = (seconds = 0) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs}s`;
};

const Results = () => {
  const { id } = useParams();
  const [result, setResult] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchResult = async () => {
      try {
        const res = await api.get(`/results/${id}`);
        setResult(res.data.result);
        setQuestions(res.data.questions);
      } catch (err) {
        console.error('Error fetching result:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchResult();
    const intervalId = setInterval(fetchResult, 10000);

    return () => clearInterval(intervalId);
  }, [id]);

  if (loading) {
    return (
      <div className="dashboard">
        <div className="loading">
          <div className="spinner"></div>
        </div>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="dashboard">
        <div className="error-message">Result not found</div>
      </div>
    );
  }

  if (result.declarationStatus === 'pending') {
    return (
      <div className="student-result-page">
        <section className="student-result-hero">
          <div>
            <span className="student-dashboard-kicker">Result studio</span>
            <h1>{result.examId.title}</h1>
            <p>Your exam was submitted successfully. The result has not been declared yet.</p>
          </div>

          <div className="student-result-hero-status pending">
            <span>Result status</span>
            <strong>Pending</strong>
          </div>
        </section>

        <section className="student-result-overview">
          <article className="student-result-spotlight">
            <div className="student-result-summary-copy">
              <h2>Submission received</h2>
              <p>
                Your answers are saved. Once the result is published, the score and question-wise analysis will appear here.
              </p>
              {result.examId.resultReleaseAt ? (
                <p>
                  {new Date(result.examId.resultReleaseAt) > new Date()
                    ? <>Results will be available in <Countdown date={result.examId.resultReleaseAt} /></>
                    : 'The scheduled release time has passed. Your result will appear shortly.'}
                </p>
              ) : null}

              <div className="student-result-hero-actions">
                <Link to="/student/dashboard" className="btn btn-primary">Back to Dashboard</Link>
                <Link to="/student/profile" className="btn btn-secondary">Open Profile</Link>
              </div>
            </div>
          </article>

          <div className="student-result-metrics">
            <article className="student-result-metric-card">
              <span>Submitted</span>
              <strong>{new Date(result.submittedAt).toLocaleString()}</strong>
              <p>Your exam submission time has been recorded.</p>
            </article>

            <article className="student-result-metric-card">
              <span>Time Taken</span>
              <strong>{formatDuration(result.timeTaken)}</strong>
              <p>The final score will appear after result declaration.</p>
            </article>
          </div>
        </section>
      </div>
    );
  }

  const percentage = result.totalMarks > 0 ? Number(((result.score / result.totalMarks) * 100).toFixed(1)) : 0;
  const isPassed = result.score >= result.examId.passingMarks;
  const correctAnswers = result.responses.filter((response) => response.isCorrect).length;
  const incorrectAnswers = result.responses.length - correctAnswers;
  const accuracy = result.responses.length > 0
    ? Number(((correctAnswers / result.responses.length) * 100).toFixed(1))
    : 0;

  return (
    <div className="student-result-page">
      <section className="student-result-hero">
        <div>
          <span className="student-dashboard-kicker">Result studio</span>
          <h1>{result.examId.title}</h1>
          <p>
            Review your score, timing, and question-by-question performance with a clearer breakdown.
          </p>
        </div>

        <div className={`student-result-hero-status ${isPassed ? 'pass' : 'fail'}`}>
          <span>{isPassed ? 'Passed' : 'Needs improvement'}</span>
          <strong>{percentage}%</strong>
        </div>
      </section>

      <section className="student-result-overview">
        <article className="student-result-spotlight">
          <div className="student-result-score-ring">
            <div className="student-result-score-ring-inner">
              <span>Score</span>
              <strong>{result.score}/{result.totalMarks}</strong>
            </div>
          </div>

          <div className="student-result-summary-copy">
            <h2>{isPassed ? 'Strong work on this attempt' : 'A solid base to improve from'}</h2>
            <p>
              {isPassed
                ? 'You cleared the passing threshold and unlocked a strong performance summary.'
                : 'You can use the analysis below to spot weak areas and improve on the next attempt.'}
            </p>

            <div className="student-result-hero-actions">
              <Link to="/student/dashboard" className="btn btn-primary">Back to Dashboard</Link>
              <Link to="/student/profile" className="btn btn-secondary">Open Profile</Link>
            </div>
          </div>
        </article>

        <div className="student-result-metrics">
          <article className="student-result-metric-card">
            <span>Accuracy</span>
            <strong>{accuracy}%</strong>
            <p>{correctAnswers} correct out of {result.responses.length} answered items.</p>
          </article>

          <article className="student-result-metric-card">
            <span>Passing Mark</span>
            <strong>{result.examId.passingMarks}</strong>
            <p>{isPassed ? 'You finished above the required threshold.' : 'You finished below the required threshold.'}</p>
          </article>

          <article className="student-result-metric-card">
            <span>Time Taken</span>
            <strong>{formatDuration(result.timeTaken)}</strong>
            <p>Submitted on {new Date(result.submittedAt).toLocaleString()}.</p>
          </article>

          <article className="student-result-metric-card">
            <span>Question Split</span>
            <strong>{correctAnswers} / {incorrectAnswers}</strong>
            <p>{correctAnswers} correct and {incorrectAnswers} incorrect responses.</p>
          </article>
        </div>
      </section>

      <section className="student-result-analysis-shell">
        <div className="student-result-analysis-header">
          <div>
            <h2>Question-wise Analysis</h2>
            <p>See exactly what went right, what missed, and how each response was evaluated.</p>
          </div>
          <span className="student-result-analysis-pill">{result.responses.length} reviewed responses</span>
        </div>

        <div className="student-result-review-list">
          {result.responses.map((response, index) => {
            const question = questions.find((item) => item._id === response.questionId);
            return (
              <QuestionReview
                key={`${response.questionId}-${index}`}
                response={response}
                question={question}
                questionNumber={index + 1}
              />
            );
          })}
        </div>
      </section>
    </div>
  );
};

const QuestionReview = ({ response, question, questionNumber }) => {
  if (!question) {
    return (
      <article className="student-result-review-card pending">
        <div className="student-result-review-top">
          <strong>Question {questionNumber}</strong>
          <span>Loading</span>
        </div>
        <p>Question details are still loading.</p>
      </article>
    );
  }

  const isTextQuestion = question.questionType === 'text';

  return (
    <article className={`student-result-review-card ${response.isCorrect ? 'correct' : 'incorrect'}`}>
      <div className="student-result-review-top">
        <div>
          <span className="student-result-question-index">Question {questionNumber}</span>
          <h3>{question.questionText}</h3>
        </div>
        <span className={`student-result-status-pill ${response.isCorrect ? 'correct' : 'incorrect'}`}>
          {response.isCorrect ? 'Correct' : 'Incorrect'}
        </span>
      </div>

      {isTextQuestion ? (
        <div className="student-result-answer-stack">
          <div className="student-result-answer-block correct-answer">
            <span>Expected Answer</span>
            <strong>{question.textAnswer || 'Not provided'}</strong>
          </div>
          <div className={`student-result-answer-block ${response.textAnswer ? 'student-answer' : 'empty-answer'}`}>
            <span>Your Answer</span>
            <strong>{response.textAnswer || 'No answer submitted'}</strong>
          </div>
        </div>
      ) : (
        <div className="student-result-option-stack">
          {question.options.map((option, index) => {
            const isSelected = index === response.selectedOption;
            const isCorrectOption = index === question.correctAnswer;

            return (
              <div
                key={`${question._id}-${index}`}
                className={`student-result-option ${isSelected ? 'selected' : ''} ${isCorrectOption ? 'correct-option' : ''}`}
              >
                <span className="student-result-option-key">{String.fromCharCode(65 + index)}</span>
                <span className="student-result-option-text">{option}</span>
                {isCorrectOption ? <span className="student-result-option-badge good">Correct</span> : null}
                {isSelected && !response.isCorrect ? <span className="student-result-option-badge alert">Your answer</span> : null}
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
};

export default Results;
