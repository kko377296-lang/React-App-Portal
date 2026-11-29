import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Doughnut, Line } from 'react-chartjs-2';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Title,
  Tooltip
} from 'chart.js';
import api from '../../services/api';
import { formatScheduleDateTime } from '../../utils/helpers';
import Countdown from 'react-countdown';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, ArcElement, PointElement, LineElement);

const StudentDashboard = () => {
  const [studentData, setStudentData] = useState({
    name: '',
    examsTaken: 0,
    averageScore: 0,
    rank: 0,
    streak: 0
  });
  const [upcomingExams, setUpcomingExams] = useState([]);
  const [recentResults, setRecentResults] = useState([]);
  const [performanceData, setPerformanceData] = useState({ labels: [], datasets: [] });
  const [skillDistributionData, setSkillDistributionData] = useState({ labels: [], datasets: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStudentData = async () => {
      try {
        const res = await api.get('/users/student-dashboard-data');
        const data = res.data;
        setStudentData(data.studentData);
        setUpcomingExams(data.upcomingExams);
        setRecentResults(data.recentResults);
        setPerformanceData(data.performanceData);
        setSkillDistributionData(data.skillDistributionData);
      } catch (error) {
        console.error('Error fetching student data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchStudentData();
    const intervalId = setInterval(fetchStudentData, 15000);

    return () => clearInterval(intervalId);
  }, []);

  if (loading) {
    return <div className="loading">Loading your learning dashboard...</div>;
  }

  const nextExam = upcomingExams[0];
  const nextFocusDescription = nextExam
    ? nextExam.status === 'scheduled'
      ? `Starts ${formatScheduleDateTime(nextExam.scheduledStart)} | ${nextExam.duration} minutes | ${nextExam.totalMarks} marks`
      : `Live now${nextExam.scheduledEnd ? ` until ${formatScheduleDateTime(nextExam.scheduledEnd)}` : ''} | ${nextExam.duration} minutes | ${nextExam.totalMarks} marks`
    : 'You are caught up. Explore new exams to keep the streak going.';

  return (
    <div className="student-dashboard-page">
      <section className="student-dashboard-hero">
        <div className="student-dashboard-copy">
          <span className="student-dashboard-kicker">Learning cockpit</span>
          <h1>Welcome back, {studentData.name}</h1>
          <p>
            Stay on top of upcoming exams, recent results, and growth across the subjects you are practicing.
          </p>

          <div className="student-dashboard-hero-actions">
            <Link to="/student/exams" className="btn btn-primary">Browse Exams</Link>
            <Link to="/student/performance" className="btn btn-secondary">View Performance</Link>
          </div>
        </div>

        <div className="student-dashboard-focus">
          <span className="student-focus-label">Next focus</span>
          <strong>{nextExam ? nextExam.title : 'No exam scheduled yet'}</strong>
          <p>{nextFocusDescription}</p>
          <div className="student-focus-streak">
            <span>Streak</span>
            <strong>{studentData.streak} days</strong>
          </div>
        </div>
      </section>

      <section className="student-dashboard-stats">
        <article className="student-dashboard-stat-card sky">
          <span className="student-dashboard-stat-label">Exams Taken</span>
          <strong>{studentData.examsTaken}</strong>
          <p>Completed assessments in your learning journey so far.</p>
        </article>

        <article className="student-dashboard-stat-card mint">
          <span className="student-dashboard-stat-label">Average Score</span>
          <strong>{studentData.averageScore}%</strong>
          <p>Your current average across submitted exams.</p>
        </article>

        <article className="student-dashboard-stat-card amber">
          <span className="student-dashboard-stat-label">Upcoming Exams</span>
          <strong>{upcomingExams.length}</strong>
          <p>Scheduled and live assessments still available for you.</p>
        </article>

        <article className="student-dashboard-stat-card violet">
          <span className="student-dashboard-stat-label">Current Rank</span>
          <strong>{studentData.rank > 0 ? `#${studentData.rank}` : 'Unranked'}</strong>
          <p>Your current leaderboard position in the portal.</p>
        </article>
      </section>

      <section className="student-dashboard-grid">
        <article className="student-dashboard-panel student-dashboard-panel-wide">
          <div className="student-panel-heading">
            <div>
              <h3>Score Progression</h3>
              <p>See how your performance has moved over recent exam attempts.</p>
            </div>
            <Link to="/student/performance" className="student-text-link">Open analytics</Link>
          </div>

          <div className="student-dashboard-chart">
            <Line
              data={performanceData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: {
                    display: false
                  }
                },
                scales: {
                  y: {
                    beginAtZero: true,
                    grid: {
                      color: 'rgba(148, 163, 184, 0.15)'
                    },
                    ticks: {
                      color: '#64748b'
                    }
                  },
                  x: {
                    grid: {
                      color: 'rgba(148, 163, 184, 0.1)'
                    },
                    ticks: {
                      color: '#64748b'
                    }
                  }
                }
              }}
            />
          </div>
        </article>

        <article className="student-dashboard-panel">
          <div className="student-panel-heading">
            <div>
              <h3>Skill Mix</h3>
              <p>Your current strength distribution by category.</p>
            </div>
          </div>

          <div className="student-dashboard-chart compact light">
            <Doughnut
              data={skillDistributionData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: {
                    position: 'bottom',
                    labels: {
                      color: '#475569'
                    }
                  }
                }
              }}
            />
          </div>
        </article>
      </section>

      <section className="student-dashboard-grid">
        <article className="student-dashboard-panel student-dashboard-panel-wide">
          <div className="student-panel-heading">
            <div>
              <h3>Upcoming Exams</h3>
              <p>Jump directly into the assessments waiting for you.</p>
            </div>
            <Link to="/student/exams" className="student-text-link">See all</Link>
          </div>

          <div className="student-upcoming-grid">
            {upcomingExams.length === 0 ? (
              <div className="student-dashboard-empty">No upcoming exams are available right now.</div>
            ) : (
              upcomingExams.slice(0, 4).map((exam) => (
                <article key={exam._id} className="student-upcoming-card">
                  <span className="student-upcoming-category">{exam.category || 'General'}</span>
                  <span className={`exam-status-pill ${exam.status === 'live' ? 'active' : 'inactive'}`}>
                    {exam.status === 'scheduled' ? 'Scheduled' : 'Live now'}
                  </span>
                  <h4>{exam.title}</h4>
                  <p>{exam.description || 'This exam is ready for your next attempt.'}</p>
                  <div className="student-upcoming-meta">
                    <span>{exam.duration} min</span>
                    <span>{exam.totalMarks} marks</span>
                  </div>
                  <div className="student-upcoming-meta">
                    <span>
                      {exam.status === 'scheduled'
                        ? `Starts ${formatScheduleDateTime(exam.scheduledStart)}`
                        : exam.scheduledEnd
                          ? `Ends ${formatScheduleDateTime(exam.scheduledEnd)}`
                          : 'Available now'}
                    </span>
                  </div>
                  <Link to={`/student/exam/${exam._id}`} className="btn btn-primary">
                    {exam.status === 'scheduled' ? 'View Schedule' : 'Start Exam'}
                  </Link>
                </article>
              ))
            )}
          </div>
        </article>

        <article className="student-dashboard-panel">
          <div className="student-panel-heading">
            <div>
              <h3>Momentum</h3>
              <p>Use these shortcuts to stay in motion.</p>
            </div>
          </div>

          <div className="student-quick-stack">
            <Link to="/student/profile" className="student-quick-tile">
              <strong>Profile & Results</strong>
              <span>Check account details and full exam history.</span>
            </Link>
            <Link to="/student/help" className="student-quick-tile">
              <strong>Help Center</strong>
              <span>Review instructions and get support.</span>
            </Link>
            <Link to="/student/performance" className="student-quick-tile">
              <strong>Performance View</strong>
              <span>Inspect category-level progress and trends.</span>
            </Link>
          </div>
        </article>
      </section>

      <section className="student-dashboard-panel">
        <div className="student-panel-heading">
          <div>
            <h3>Recent Results</h3>
            <p>Your latest submitted assessments and score snapshots.</p>
          </div>
        </div>

        <div className="student-results-grid">
          {recentResults.length === 0 ? (
            <div className="student-dashboard-empty">You have not completed an exam yet.</div>
          ) : (
            recentResults.map((result) => {
              const examTitle = result.examId?.title || 'Exam';
              const isPublished = result.declarationStatus !== 'pending';
              const percentage = isPublished && result.totalMarks > 0 ? ((result.score / result.totalMarks) * 100).toFixed(1) : '0.0';

              return (
                <article key={result._id} className="student-result-summary-card">
                  <div className="student-result-top">
                    <h4>{examTitle}</h4>
                    <span>{isPublished ? `${percentage}%` : 'Pending'}</span>
                  </div>
                  <div className="student-result-bar">
                    <div className="student-result-fill" style={{ width: `${isPublished ? percentage : 0}%` }}></div>
                  </div>
                  <div className="student-result-meta">
                    <span>{isPublished ? `${result.score}/${result.totalMarks}` : 'Result not declared'}</span>
                    <span>{new Date(result.createdAt || result.submittedAt).toLocaleDateString()}</span>
                  </div>
                  {!isPublished && result.examId?.resultReleaseAt ? (
                    <div className="student-result-meta">
                      <span>
                        {new Date(result.examId.resultReleaseAt) > new Date()
                          ? <>Results in <Countdown date={result.examId.resultReleaseAt} /></>
                          : 'Result release is processing'}
                      </span>
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};

export default StudentDashboard;
