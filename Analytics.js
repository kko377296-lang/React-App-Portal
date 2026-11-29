import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Bar } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend } from 'chart.js';
import api from '../../services/api';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const Analytics = () => {
  const { examId } = useParams();
  const navigate = useNavigate();
  const [exam, setExam] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchAnalytics = async () => {
      try {
        const [examRes, analyticsRes] = await Promise.all([
          api.get(`/exams/${examId}`),
          api.get(`/exams/${examId}/analytics`)
        ]);

        setExam(examRes.data);
        setAnalytics(analyticsRes.data);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to fetch analytics data.');
      } finally {
        setLoading(false);
      }
    };

    fetchAnalytics();
    const intervalId = setInterval(fetchAnalytics, 20000);

    return () => clearInterval(intervalId);
  }, [examId]);

  if (loading) return <div className="loading">Loading exam analytics...</div>;
  if (error) return <div className="error-message">{error}</div>;
  if (!analytics || !exam) return <div className="admin-dashboard-empty">No analytics data available for this exam.</div>;

  const chartData = {
    labels: Object.keys(analytics.scoreDistribution),
    datasets: [
      {
        label: 'Students',
        data: Object.values(analytics.scoreDistribution),
        backgroundColor: ['#38bdf8', '#f59e0b', '#8b5cf6', '#10b981'],
        borderRadius: 12
      }
    ]
  };

  return (
    <div className="admin-analytics-page">
      <section className="admin-task-hero">
        <div>
          <span className="admin-dashboard-kicker">Exam analytics</span>
          <h2>{exam.title}</h2>
          <p>Understand participation, pass rate, and score spread for this specific assessment.</p>
        </div>
        <div className="admin-dashboard-hero-actions">
          <button onClick={() => navigate('/admin/results')} className="btn btn-secondary">Back to Results</button>
          <button onClick={() => navigate(`/admin/exam/${examId}/edit`)} className="btn btn-primary">Edit Exam</button>
        </div>
      </section>

      <section className="admin-dashboard-stats">
        <article className="admin-dashboard-stat-card cyan">
          <span className="admin-stat-label">Participants</span>
          <strong>{analytics.totalParticipants}</strong>
          <p>Total students who submitted this exam.</p>
        </article>
        <article className="admin-dashboard-stat-card amber">
          <span className="admin-stat-label">Average Score</span>
          <strong>{Number(analytics.averageScore).toFixed(1)}</strong>
          <p>Mean score across all participants.</p>
        </article>
        <article className="admin-dashboard-stat-card emerald">
          <span className="admin-stat-label">Students Passed</span>
          <strong>{analytics.passCount}</strong>
          <p>Total submissions that cleared the pass mark.</p>
        </article>
        <article className="admin-dashboard-stat-card violet">
          <span className="admin-stat-label">Pass Percentage</span>
          <strong>{Number(analytics.passPercentage).toFixed(1)}%</strong>
          <p>Success rate for this exam attempt set.</p>
        </article>
      </section>

      <section className="admin-dashboard-panel">
        <div className="admin-panel-heading">
          <div>
            <h3>Score Distribution</h3>
            <p>See how students are spread across the main performance bands.</p>
          </div>
        </div>
        <div className="admin-dashboard-chart light-panel">
          <Bar
            data={chartData}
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
                  ticks: {
                    color: '#64748b'
                  },
                  grid: {
                    color: 'rgba(148, 163, 184, 0.14)'
                  }
                },
                x: {
                  ticks: {
                    color: '#64748b'
                  },
                  grid: {
                    color: 'rgba(148, 163, 184, 0.1)'
                  }
                }
              }
            }}
          />
        </div>
      </section>
    </div>
  );
};

export default Analytics;
