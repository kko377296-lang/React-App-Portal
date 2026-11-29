import React, { useEffect, useState } from 'react';
import { Line } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend } from 'chart.js';
import api from '../../services/api';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend);

const Performance = () => {
  const [performanceData, setPerformanceData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchPerformanceData = async () => {
      try {
        const res = await api.get('/results');
        setError(null);
        const results = res.data.filter((result) => result.declarationStatus !== 'pending');

        if (results.length === 0) {
          setPerformanceData(null);
          return;
        }

        results.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

        const labels = results.map((result) => new Date(result.createdAt).toLocaleDateString());
        const scores = results.map((result) => (result.score / result.totalMarks) * 100);

        setPerformanceData({
          chartData: {
            labels,
            datasets: [
              {
                label: 'Score (%)',
                data: scores,
                borderColor: '#0ea5e9',
                backgroundColor: 'rgba(14, 165, 233, 0.12)',
                fill: true,
                tension: 0.35
              }
            ]
          },
          stats: {
            totalExams: results.length,
            averageScore: (scores.reduce((sum, score) => sum + score, 0) / results.length).toFixed(1),
            highestScore: Math.max(...scores).toFixed(1),
            lowestScore: Math.min(...scores).toFixed(1)
          }
        });
      } catch (err) {
        setError('Failed to load performance data.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchPerformanceData();
    const intervalId = setInterval(fetchPerformanceData, 15000);

    return () => clearInterval(intervalId);
  }, []);

  if (loading) {
    return <div className="loading">Loading performance data...</div>;
  }

  if (error) {
    return <div className="error-message">{error}</div>;
  }

  return (
    <div className="student-performance-page">
      <section className="student-section-hero">
        <div>
          <span className="student-dashboard-kicker">Performance lab</span>
          <h1>Track your learning progress</h1>
          <p>Review your exam trend, identify highs and lows, and build consistency over time.</p>
        </div>
      </section>

      {!performanceData ? (
        <div className="student-dashboard-empty">No performance data available yet. Take an exam to unlock your analytics.</div>
      ) : (
        <>
          <section className="student-dashboard-stats">
            <article className="student-dashboard-stat-card sky">
              <span className="student-dashboard-stat-label">Total Exams</span>
              <strong>{performanceData.stats.totalExams}</strong>
              <p>Your completed assessments so far.</p>
            </article>
            <article className="student-dashboard-stat-card mint">
              <span className="student-dashboard-stat-label">Average Score</span>
              <strong>{performanceData.stats.averageScore}%</strong>
              <p>Average percentage across all attempts.</p>
            </article>
            <article className="student-dashboard-stat-card amber">
              <span className="student-dashboard-stat-label">Highest Score</span>
              <strong>{performanceData.stats.highestScore}%</strong>
              <p>Your best recorded exam performance.</p>
            </article>
            <article className="student-dashboard-stat-card violet">
              <span className="student-dashboard-stat-label">Lowest Score</span>
              <strong>{performanceData.stats.lowestScore}%</strong>
              <p>Your current floor and next growth target.</p>
            </article>
          </section>

          <section className="student-dashboard-panel">
            <div className="student-panel-heading">
              <div>
                <h3>Score Trend</h3>
                <p>Each point shows how your percentage changed from one exam to the next.</p>
              </div>
            </div>
            <div className="student-dashboard-chart light">
              <Line
                data={performanceData.chartData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: {
                      labels: {
                        color: '#475569'
                      }
                    }
                  },
                  scales: {
                    y: {
                      beginAtZero: true,
                      max: 100,
                      grid: {
                        color: 'rgba(148, 163, 184, 0.16)'
                      },
                      ticks: {
                        color: '#64748b'
                      }
                    },
                    x: {
                      grid: {
                        color: 'rgba(148, 163, 184, 0.12)'
                      },
                      ticks: {
                        color: '#64748b'
                      }
                    }
                  }
                }}
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
};

export default Performance;
