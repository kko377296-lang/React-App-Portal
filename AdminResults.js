import React, { useEffect, useState } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  CategoryScale,
  Legend,
  LinearScale,
  Title,
  Tooltip
} from 'chart.js';
import api from '../../services/api';
import { formatScheduleDateTime, toDateTimeLocalValue } from '../../utils/helpers';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, ArcElement);

const AdminResults = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [publishingId, setPublishingId] = useState('');
  const [releaseTimes, setReleaseTimes] = useState({});
  const [schedulingExamId, setSchedulingExamId] = useState('');

  useEffect(() => {
    const fetchResultsInsights = async () => {
      try {
        const response = await api.get('/admin/results-insights');
        setData(response.data);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load admin results data.');
      } finally {
        setLoading(false);
      }
    };

    fetchResultsInsights();
    const intervalId = setInterval(fetchResultsInsights, 20000);

    return () => clearInterval(intervalId);
  }, []);

  const handlePublish = async (resultId) => {
    try {
      setError('');
      setPublishingId(resultId);
      await api.patch(`/admin/results/${resultId}/publish`);
      const response = await api.get('/admin/results-insights');
      setData(response.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to publish result.');
    } finally {
      setPublishingId('');
    }
  };

  const handleScheduleRelease = async (examId, releaseAt) => {
    try {
      setError('');
      setSchedulingExamId(examId);
      await api.patch(`/admin/exams/${examId}/results-release`, {
        releaseAt: releaseAt ? new Date(releaseAt).toISOString() : null
      });
      setReleaseTimes((current) => ({ ...current, [examId]: releaseAt || '' }));
      const response = await api.get('/admin/results-insights');
      setData(response.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to schedule result release.');
    } finally {
      setSchedulingExamId('');
    }
  };

  if (loading) {
    return <div className="loading">Loading results and analytics...</div>;
  }

  if (error && !data) {
    return <div className="error-message">{error}</div>;
  }

  if (!data) {
    return <div className="empty-state">No result data is available yet.</div>;
  }

  const scoreDistributionData = {
    labels: Object.keys(data.charts.scoreDistribution),
    datasets: [
      {
        label: 'Students',
        data: Object.values(data.charts.scoreDistribution),
        backgroundColor: ['#ff6b6b', '#feca57', '#48dbfb', '#1dd1a1'],
        borderWidth: 0
      }
    ]
  };

  const examPerformanceData = {
    labels: data.charts.examPerformance.map((item) => item.examTitle),
    datasets: [
      {
        label: 'Attempts',
        data: data.charts.examPerformance.map((item) => item.attempts),
        backgroundColor: 'rgba(0, 180, 216, 0.7)',
        borderRadius: 10
      },
      {
        label: 'Average %',
        data: data.charts.examPerformance.map((item) => item.averagePercentage),
        backgroundColor: 'rgba(138, 43, 226, 0.7)',
        borderRadius: 10
      }
    ]
  };

  return (
    <div className="admin-results-page">
      {error ? <div className="error-message" role="alert">{error}</div> : null}

      <div className="admin-panel-grid stats">
        <div className="admin-insight-card">
          <span className="admin-insight-label">Total Results</span>
          <strong>{data.summary.totalResults}</strong>
        </div>
        <div className="admin-insight-card">
          <span className="admin-insight-label">Average Score</span>
          <strong>{data.summary.averagePercentage}%</strong>
        </div>
        <div className="admin-insight-card">
          <span className="admin-insight-label">Pass Rate</span>
          <strong>{data.summary.passPercentage}%</strong>
        </div>
        <div className="admin-insight-card">
          <span className="admin-insight-label">Students</span>
          <strong>{data.summary.totalStudents}</strong>
        </div>
        <div className="admin-insight-card">
          <span className="admin-insight-label">Pending Results</span>
          <strong>{data.summary.pendingResults}</strong>
        </div>
      </div>

      <div className="admin-panel-grid charts">
        <section className="admin-data-panel">
          <h3>Score Distribution</h3>
          <div className="admin-chart-wrap">
            <Doughnut data={scoreDistributionData} />
          </div>
        </section>

        <section className="admin-data-panel">
          <h3>Top Exam Activity</h3>
          <div className="admin-chart-wrap">
            <Bar
              data={examPerformanceData}
              options={{
                responsive: true,
                plugins: {
                  legend: {
                    position: 'bottom'
                  }
                }
              }}
            />
          </div>
        </section>
      </div>

      <section className="admin-data-panel">
        <div className="admin-section-header">
          <div>
            <h3>Scheduled result releases</h3>
            <p>Choose one release time per exam; all submitted pending results will publish together.</p>
          </div>
        </div>
        {data.releaseSchedules.length === 0 ? (
          <div className="empty-state">There are no pending results to schedule.</div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-data-table">
              <thead>
                <tr>
                  <th>Exam</th>
                  <th>Pending students</th>
                  <th>Release date and time</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.releaseSchedules.map((schedule) => {
                  const releaseTime = releaseTimes[schedule.examId]
                    ?? toDateTimeLocalValue(schedule.resultReleaseAt);
                  const released = Boolean(schedule.resultReleasedAt);

                  return (
                    <tr key={schedule.examId}>
                      <td>{schedule.examTitle}</td>
                      <td>{schedule.pendingResults}</td>
                      <td>
                        {released ? (
                          `Published ${formatScheduleDateTime(schedule.resultReleasedAt)}`
                        ) : (
                          <input
                            type="datetime-local"
                            value={releaseTime}
                            min={toDateTimeLocalValue(new Date())}
                            onChange={(event) => setReleaseTimes((current) => ({
                              ...current,
                              [schedule.examId]: event.target.value
                            }))}
                            aria-label={`Result release date and time for ${schedule.examTitle}`}
                          />
                        )}
                      </td>
                      <td>
                        {released ? (
                          'Released'
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary"
                              onClick={() => handleScheduleRelease(schedule.examId, releaseTime)}
                              disabled={!releaseTime || schedulingExamId === schedule.examId}
                            >
                              {schedulingExamId === schedule.examId
                                ? 'Saving...'
                                : schedule.resultReleaseAt
                                  ? 'Update schedule'
                                  : 'Schedule all results'}
                            </button>
                            {schedule.resultReleaseAt ? (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => handleScheduleRelease(schedule.examId, '')}
                                disabled={schedulingExamId === schedule.examId}
                              >
                                Cancel
                              </button>
                            ) : null}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="admin-data-panel">
        <div className="admin-section-header">
          <h3>Recent Results</h3>
          <span>{data.summary.totalExams} exams tracked</span>
        </div>

        <div className="admin-table-wrap">
          <table className="admin-data-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Exam</th>
                <th>Category</th>
                <th>Score</th>
                <th>Status</th>
                <th>Submitted</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {data.recentResults.map((result) => (
                <tr key={result.id}>
                  <td>
                    <div className="admin-table-primary">{result.studentName}</div>
                    <div className="admin-table-secondary">{result.studentEmail}</div>
                  </td>
                  <td>{result.examTitle}</td>
                  <td>{result.category}</td>
                  <td>{result.declarationStatus !== 'pending' ? `${result.score}/${result.totalMarks} (${result.percentage}%)` : 'Pending declaration'}</td>
                  <td>
                    <span className={`admin-status-pill ${result.status === 'Passed' ? 'pass' : result.status === 'Failed' ? 'fail' : ''}`}>
                      {result.status}
                    </span>
                  </td>
                  <td>{new Date(result.submittedAt).toLocaleString()}</td>
                  <td>
                    {result.declarationStatus !== 'pending' ? (
                      'Published'
                    ) : data.releaseSchedules.some((schedule) => (
                      String(schedule.examId) === String(result.examId) &&
                      schedule.resultReleaseAt &&
                      !schedule.resultReleasedAt
                    )) ? (
                      'Scheduled'
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => handlePublish(result.id)}
                        disabled={publishingId === result.id}
                      >
                        {publishingId === result.id ? 'Publishing...' : 'Publish'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default AdminResults;
