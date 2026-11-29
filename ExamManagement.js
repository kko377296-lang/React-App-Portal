import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { formatScheduleDateTime } from '../../utils/helpers';

const getScheduleStatus = (exam, currentTime) => {
  const scheduledStart = exam.scheduledStart ? new Date(exam.scheduledStart) : null;
  const scheduledEnd = exam.scheduledEnd ? new Date(exam.scheduledEnd) : null;

  if (!exam.isActive) return 'inactive';
  if (scheduledStart && currentTime < scheduledStart) return 'scheduled';
  if (scheduledEnd && currentTime > scheduledEnd) return 'ended';
  return 'live';
};

const ExamManagement = () => {
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState('recent');
  const [currentTime, setCurrentTime] = useState(() => new Date());

  const handleDelete = async (examId) => {
    if (window.confirm('Are you sure you want to delete this exam? This will delete all associated questions and results.')) {
      try {
        await api.delete(`/exams/${examId}`);
        setExams((currentExams) => currentExams.filter((exam) => exam._id !== examId));
      } catch (error) {
        console.error('Error deleting exam:', error);
        alert('Failed to delete exam. Please try again.');
      }
    }
  };

  useEffect(() => {
    const fetchExams = async () => {
      try {
        const response = await api.get('/exams');
        setExams(response.data);
      } catch (error) {
        console.error('Error fetching exams:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchExams();
    const intervalId = setInterval(fetchExams, 20000);

    return () => clearInterval(intervalId);
  }, []);

  useEffect(() => {
    const intervalId = setInterval(() => {
      setCurrentTime(new Date());
    }, 30000);

    return () => clearInterval(intervalId);
  }, []);

  const categories = Array.from(new Set(exams.map((exam) => exam.category).filter(Boolean))).sort();

  const filteredExams = exams
    .filter((exam) => {
      const query = searchTerm.trim().toLowerCase();
      const matchesSearch =
        !query ||
        exam.title.toLowerCase().includes(query) ||
        exam.category.toLowerCase().includes(query) ||
        (exam.description || '').toLowerCase().includes(query);

      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && exam.isActive) ||
        (statusFilter === 'inactive' && !exam.isActive) ||
        (statusFilter === 'negative' && exam.negativeMarking) ||
        (statusFilter === 'scheduled' && getScheduleStatus(exam, currentTime) === 'scheduled') ||
        (statusFilter === 'live' && getScheduleStatus(exam, currentTime) === 'live');

      const matchesCategory = categoryFilter === 'all' || exam.category === categoryFilter;

      return matchesSearch && matchesStatus && matchesCategory;
    })
    .sort((firstExam, secondExam) => {
      if (sortBy === 'title') {
        return firstExam.title.localeCompare(secondExam.title);
      }

      if (sortBy === 'duration') {
        return Number(secondExam.duration || 0) - Number(firstExam.duration || 0);
      }

      if (sortBy === 'marks') {
        return Number(secondExam.totalMarks || 0) - Number(firstExam.totalMarks || 0);
      }

      return new Date(secondExam.createdAt || 0) - new Date(firstExam.createdAt || 0);
    });

  const totalExams = exams.length;
  const activeExams = exams.filter((exam) => exam.isActive).length;
  const negativeMarkingExams = exams.filter((exam) => exam.negativeMarking).length;
  const averageDuration = totalExams > 0
    ? Math.round(exams.reduce((sum, exam) => sum + Number(exam.duration || 0), 0) / totalExams)
    : 0;

  if (loading) {
    return <div className="loading">Loading exam workspace...</div>;
  }

  return (
    <div className="exam-management-page">
      <section className="exam-hero-panel">
        <div>
          <span className="exam-hero-kicker">Assessment workspace</span>
          <h2>Exam management ready for scale</h2>
          <p>
            Organize assessments, track active exam inventory, and keep creation, editing, analytics, and cleanup in one place.
          </p>
        </div>

        <div className="exam-hero-actions">
          <Link to="/admin/create-exam" className="btn btn-primary">
            Create New Exam
          </Link>
        </div>
      </section>

      <section className="exam-stats-grid">
        <article className="exam-stat-card">
          <span className="exam-stat-label">Total Exams</span>
          <strong>{totalExams}</strong>
          <p>All exams currently stored in the system.</p>
        </article>

        <article className="exam-stat-card">
          <span className="exam-stat-label">Active Exams</span>
          <strong>{activeExams}</strong>
          <p>Exams currently available for students.</p>
        </article>

        <article className="exam-stat-card">
          <span className="exam-stat-label">Avg. Duration</span>
          <strong>{averageDuration} min</strong>
          <p>Average exam length across the platform.</p>
        </article>

        <article className="exam-stat-card">
          <span className="exam-stat-label">Negative Marking</span>
          <strong>{negativeMarkingExams}</strong>
          <p>Exams using penalty scoring for wrong answers.</p>
        </article>
      </section>

      <section className="exam-toolbar-panel">
        <div className="exam-search-box">
          <label htmlFor="exam-search">Search exams</label>
          <input
            id="exam-search"
            type="text"
            placeholder="Search by title, category, or description"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </div>

        <div className="exam-toolbar-controls">
          <label className="exam-select-field">
            <span>Status</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="all">All exams</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="scheduled">Scheduled</option>
              <option value="live">Live now</option>
              <option value="negative">Negative marking</option>
            </select>
          </label>

          <label className="exam-select-field">
            <span>Category</span>
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
              <option value="all">All categories</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>

          <label className="exam-select-field">
            <span>Sort by</span>
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <option value="recent">Recently created</option>
              <option value="title">Title</option>
              <option value="duration">Duration</option>
              <option value="marks">Total marks</option>
            </select>
          </label>
        </div>
      </section>

      <section className="exam-directory-panel">
        <div className="exam-directory-header">
          <div>
            <h3>Exam Directory</h3>
            <p>{filteredExams.length} exams match the current filters.</p>
          </div>
        </div>

        {filteredExams.length === 0 ? (
          <div className="exam-empty-state">
            <h4>No exams found</h4>
            <p>Try changing the search or filters to see more assessments.</p>
          </div>
        ) : (
          <>
            <div className="exam-table-wrap">
              <table className="exam-directory-table">
                <thead>
                  <tr>
                    <th>Exam</th>
                    <th>Configuration</th>
                    <th>Scoring</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredExams.map((exam) => {
                    const createdDate = exam.createdAt ? new Date(exam.createdAt).toLocaleDateString() : 'Unknown';
                    const scheduleStatus = getScheduleStatus(exam, currentTime);
                    const statusTone = scheduleStatus === 'live' ? 'active' : 'inactive';

                    return (
                      <tr key={exam._id}>
                        <td>
                          <div className="exam-cell-primary">{exam.title}</div>
                          <div className="exam-cell-secondary">{exam.category}</div>
                          <div className="exam-cell-muted">
                            {(exam.description || 'No description added').slice(0, 90)}
                          </div>
                        </td>
                        <td>
                          <div className="exam-config-stack">
                            <span>{exam.duration} min duration</span>
                            <span>Created: {createdDate}</span>
                            <span>Start: {formatScheduleDateTime(exam.scheduledStart)}</span>
                            <span>End: {formatScheduleDateTime(exam.scheduledEnd)}</span>
                          </div>
                        </td>
                        <td>
                          <div className="exam-config-stack">
                            <span>{exam.totalMarks} total marks</span>
                            <span>Pass mark: {exam.passingMarks}</span>
                            <span>{exam.negativeMarking ? `Negative marking: ${exam.negativeMarkingValue}` : 'No negative marking'}</span>
                          </div>
                        </td>
                        <td>
                          <div className="exam-status-stack">
                            <span className={`exam-status-pill ${statusTone}`}>
                              {scheduleStatus === 'scheduled'
                                ? 'Scheduled'
                                : scheduleStatus === 'ended'
                                  ? 'Ended'
                                  : exam.isActive
                                    ? 'Live'
                                    : 'Inactive'}
                            </span>
                            {exam.negativeMarking ? (
                              <span className="exam-status-pill scoring">Penalty scoring</span>
                            ) : null}
                          </div>
                        </td>
                        <td>
                          <div className="exam-action-row">
                            <Link to={`/admin/exam/${exam._id}/edit`} className="btn btn-secondary">
                              Edit
                            </Link>
                            <Link to={`/admin/exam/${exam._id}/analytics`} className="btn btn-info">
                              Analytics
                            </Link>
                            <button className="btn btn-danger" onClick={() => handleDelete(exam._id)}>
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="exam-card-list">
              {filteredExams.map((exam) => {
                const createdDate = exam.createdAt ? new Date(exam.createdAt).toLocaleDateString() : 'Unknown';
                const scheduleStatus = getScheduleStatus(exam, currentTime);
                const statusTone = scheduleStatus === 'live' ? 'active' : 'inactive';

                return (
                  <article key={exam._id} className="exam-profile-card">
                    <div className="exam-profile-top">
                      <div>
                        <h4>{exam.title}</h4>
                        <p>{exam.category}</p>
                      </div>
                      <span className={`exam-status-pill ${statusTone}`}>
                        {scheduleStatus === 'scheduled'
                          ? 'Scheduled'
                          : scheduleStatus === 'ended'
                            ? 'Ended'
                            : exam.isActive
                              ? 'Live'
                              : 'Inactive'}
                      </span>
                    </div>

                    <p className="exam-card-description">
                      {exam.description || 'No description added for this exam yet.'}
                    </p>

                    <div className="exam-profile-meta">
                      <div>
                        <span className="exam-meta-label">Duration</span>
                        <strong>{exam.duration} min</strong>
                      </div>
                      <div>
                        <span className="exam-meta-label">Total Marks</span>
                        <strong>{exam.totalMarks}</strong>
                      </div>
                      <div>
                        <span className="exam-meta-label">Passing Marks</span>
                        <strong>{exam.passingMarks}</strong>
                      </div>
                      <div>
                        <span className="exam-meta-label">Created</span>
                        <strong>{createdDate}</strong>
                      </div>
                      <div>
                        <span className="exam-meta-label">Starts</span>
                        <strong>{formatScheduleDateTime(exam.scheduledStart)}</strong>
                      </div>
                      <div>
                        <span className="exam-meta-label">Ends</span>
                        <strong>{formatScheduleDateTime(exam.scheduledEnd)}</strong>
                      </div>
                    </div>

                    <div className="exam-status-stack mobile">
                      {exam.negativeMarking ? (
                        <span className="exam-status-pill scoring">Negative marking: {exam.negativeMarkingValue}</span>
                      ) : (
                        <span className="exam-status-pill neutral">No negative marking</span>
                      )}
                    </div>

                    <div className="exam-action-row">
                      <Link to={`/admin/exam/${exam._id}/edit`} className="btn btn-secondary">
                        Edit
                      </Link>
                      <Link to={`/admin/exam/${exam._id}/analytics`} className="btn btn-info">
                        Analytics
                      </Link>
                      <button className="btn btn-danger" onClick={() => handleDelete(exam._id)}>
                        Delete
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
};

export default ExamManagement;
