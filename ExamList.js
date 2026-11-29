import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { formatScheduleDateTime } from '../../utils/helpers';

const getExamStatus = (exam, currentTime) => {
  const scheduledStart = exam.scheduledStart ? new Date(exam.scheduledStart) : null;
  const scheduledEnd = exam.scheduledEnd ? new Date(exam.scheduledEnd) : null;
  const resultReleaseAt = exam.resultReleaseAt ? new Date(exam.resultReleaseAt) : null;

  if (!exam.isActive) {
    return {
      code: 'inactive',
      label: 'Inactive',
      message: 'This exam is currently hidden from students.'
    };
  }

  if (scheduledStart && currentTime < scheduledStart) {
    return {
      code: 'scheduled',
      label: 'Scheduled',
      message: `Starts at ${formatScheduleDateTime(exam.scheduledStart)}`
    };
  }

  if (scheduledEnd && currentTime > scheduledEnd) {
    return {
      code: 'ended',
      label: 'Closed',
      message: `Ended at ${formatScheduleDateTime(exam.scheduledEnd)}`
    };
  }

  if (resultReleaseAt && currentTime >= resultReleaseAt) {
    return {
      code: 'ended',
      label: 'Closed',
      message: 'Exam closed for result release'
    };
  }

  return {
    code: 'live',
    label: 'Live now',
    message: scheduledEnd
      ? `Available until ${formatScheduleDateTime(exam.scheduledEnd)}`
      : 'Available to take now'
  };
};

const ExamList = () => {
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(() => new Date());

  useEffect(() => {
    const fetchExamsAndResults = async () => {
      try {
        const [examsRes, resultsRes] = await Promise.all([
          api.get('/exams'),
          api.get('/results')
        ]);

        const completedExamIds = new Set(resultsRes.data.map((result) => result.examId._id));
        setExams(examsRes.data.filter((exam) => !completedExamIds.has(exam._id)));
      } catch (err) {
        console.error('Error fetching data:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchExamsAndResults();
    const intervalId = setInterval(fetchExamsAndResults, 20000);

    return () => clearInterval(intervalId);
  }, []);

  useEffect(() => {
    const intervalId = setInterval(() => {
      setCurrentTime(new Date());
    }, 30000);

    return () => clearInterval(intervalId);
  }, []);

  if (loading) {
    return <div className="loading">Loading available exams...</div>;
  }

  return (
    <div className="student-exams-page">
      <section className="student-section-hero">
        <div>
          <span className="student-dashboard-kicker">Exam library</span>
          <h1>Choose your next assessment</h1>
          <p>Review available exams, compare difficulty signals, and start when you are ready.</p>
        </div>
      </section>

      {exams.length === 0 ? (
        <div className="student-dashboard-empty">No new exams are available right now. You have completed everything currently published.</div>
      ) : (
        <div className="student-upcoming-grid">
          {exams.map((exam) => {
            const status = getExamStatus(exam, currentTime);

            return (
              <article key={exam._id} className="student-upcoming-card">
                <span className="student-upcoming-category">{exam.category}</span>
                <span className={`exam-status-pill ${status.code === 'live' ? 'active' : 'inactive'}`}>
                  {status.label}
                </span>
                <h4>{exam.title}</h4>
                <p>{exam.description || 'No description has been added for this exam yet.'}</p>
                <div className="student-upcoming-meta">
                  <span>{exam.duration} minutes</span>
                  <span>{exam.totalMarks} marks</span>
                </div>
                <div className="student-upcoming-meta">
                  <span>{exam.negativeMarking ? `Negative marking: ${exam.negativeMarkingValue}` : 'Standard scoring'}</span>
                  <span>Pass mark: {exam.passingMarks}</span>
                </div>
                <div className="student-upcoming-meta">
                  <span>{status.message}</span>
                </div>
                {status.code === 'live' ? (
                  <Link to={`/student/exam/${exam._id}`} className="btn btn-primary">Take Exam</Link>
                ) : (
                  <button type="button" className="btn btn-secondary" disabled>
                    {status.code === 'scheduled' ? 'Waiting for start time' : 'Unavailable'}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ExamList;
