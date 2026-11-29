import React, { useEffect, useState } from 'react';
import api from '../../services/api';

const StudentManagement = () => {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activityFilter, setActivityFilter] = useState('all');
  const [sortBy, setSortBy] = useState('recent');

  const handleDelete = async (studentId) => {
    if (window.confirm('Are you sure you want to delete this student? This will delete all their results.')) {
      try {
        await api.delete(`/users/${studentId}`);
        setStudents((currentStudents) => currentStudents.filter((student) => student._id !== studentId));
      } catch (error) {
        console.error('Error deleting student:', error);
        alert('Failed to delete student. Please try again.');
      }
    }
  };

  const handleViewProfile = (student) => {
    const joinedDate = student.createdAt ? new Date(student.createdAt).toLocaleDateString() : 'Unknown';
    alert(
      `Student: ${student.name}\nStudent ID: ${student.studentId || 'Not assigned'}\nEmail: ${student.email}\nPhone: ${student.phone || 'Not added'}\nExams Taken: ${student.examsTaken}\nJoined: ${joinedDate}`
    );
  };

  const handleEditStudent = (student) => {
    alert(`Edit flow can be connected next for ${student.name}.`);
  };

  const handleAddStudent = () => {
    alert('Add student flow can be connected to registration or an admin create form next.');
  };

  useEffect(() => {
    const fetchStudents = async () => {
      try {
        const response = await api.get('/users');
        setStudents(response.data.filter((user) => user.role === 'student'));
      } catch (error) {
        console.error('Error fetching students:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchStudents();
    const intervalId = setInterval(fetchStudents, 20000);

    return () => clearInterval(intervalId);
  }, []);

  const filteredStudents = students
    .filter((student) => {
      const query = searchTerm.trim().toLowerCase();
      const matchesSearch =
        !query ||
        student.name.toLowerCase().includes(query) ||
        (student.studentId || '').toLowerCase().includes(query) ||
        student.email.toLowerCase().includes(query) ||
        (student.phone || '').toLowerCase().includes(query);

      const examsTaken = Number(student.examsTaken || 0);
      const matchesActivity =
        activityFilter === 'all' ||
        (activityFilter === 'active' && examsTaken > 0) ||
        (activityFilter === 'new' && examsTaken === 0) ||
        (activityFilter === 'power' && examsTaken >= 5);

      return matchesSearch && matchesActivity;
    })
    .sort((firstStudent, secondStudent) => {
      if (sortBy === 'name') {
        return firstStudent.name.localeCompare(secondStudent.name);
      }

      if (sortBy === 'exams') {
        return Number(secondStudent.examsTaken || 0) - Number(firstStudent.examsTaken || 0);
      }

      return new Date(secondStudent.createdAt || 0) - new Date(firstStudent.createdAt || 0);
    });

  const totalStudents = students.length;
  const activeStudents = students.filter((student) => Number(student.examsTaken || 0) > 0).length;
  const newStudents = students.filter((student) => Number(student.examsTaken || 0) === 0).length;
  const totalExamAttempts = students.reduce((sum, student) => sum + Number(student.examsTaken || 0), 0);

  if (loading) {
    return <div className="loading">Loading student workspace...</div>;
  }

  return (
    <div className="student-management-page">
      <section className="student-hero-panel">
        <div>
          <span className="student-hero-kicker">Admin workspace</span>
          <h2>Student management built for growth</h2>
          <p>
            Track enrollment, identify inactive learners, and keep the student database organized as the portal scales.
          </p>
        </div>

        <div className="student-hero-actions">
          <button className="btn btn-primary" onClick={handleAddStudent}>
            Add Student
          </button>
        </div>
      </section>

      <section className="student-stats-grid">
        <article className="student-stat-card">
          <span className="student-stat-label">Total Students</span>
          <strong>{totalStudents}</strong>
          <p>All registered learner accounts in the portal.</p>
        </article>

        <article className="student-stat-card">
          <span className="student-stat-label">Active Learners</span>
          <strong>{activeStudents}</strong>
          <p>Students who have completed at least one exam.</p>
        </article>

        <article className="student-stat-card">
          <span className="student-stat-label">New Joiners</span>
          <strong>{newStudents}</strong>
          <p>Students who still need their first assessment.</p>
        </article>

        <article className="student-stat-card">
          <span className="student-stat-label">Exam Attempts</span>
          <strong>{totalExamAttempts}</strong>
          <p>Total completed exams across all student accounts.</p>
        </article>
      </section>

      <section className="student-toolbar-panel">
        <div className="student-search-box">
          <label htmlFor="student-search">Search students</label>
          <input
            id="student-search"
            type="text"
            placeholder="Search by name, ID, email, or phone"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </div>

        <div className="student-toolbar-controls">
          <label className="student-select-field">
            <span>Activity</span>
            <select value={activityFilter} onChange={(event) => setActivityFilter(event.target.value)}>
              <option value="all">All students</option>
              <option value="active">Active</option>
              <option value="new">New</option>
              <option value="power">Power users</option>
            </select>
          </label>

          <label className="student-select-field">
            <span>Sort by</span>
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
              <option value="recent">Recently joined</option>
              <option value="name">Name</option>
              <option value="exams">Exam attempts</option>
            </select>
          </label>
        </div>
      </section>

      <section className="student-directory-panel">
        <div className="student-directory-header">
          <div>
            <h3>Student Directory</h3>
            <p>{filteredStudents.length} students match the current filters.</p>
          </div>
        </div>

        {filteredStudents.length === 0 ? (
          <div className="student-empty-state">
            <h4>No students found</h4>
            <p>Try changing the search or filter settings to widen the results.</p>
          </div>
        ) : (
          <>
            <div className="student-table-wrap">
              <table className="student-directory-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>ID</th>
                    <th>Contact</th>
                    <th>Exam Activity</th>
                    <th>Joined</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.map((student) => {
                    const examsTaken = Number(student.examsTaken || 0);
                    const joinedDate = student.createdAt ? new Date(student.createdAt).toLocaleDateString() : 'Unknown';
                    const activityTone =
                      examsTaken >= 5 ? 'power' : examsTaken > 0 ? 'active' : 'new';

                    return (
                      <tr key={student._id}>
                        <td>
                          <div className="student-cell-primary">{student.name}</div>
                          <div className="student-cell-secondary">{student.role}</div>
                        </td>
                        <td>
                          <div className="student-cell-primary">{student.studentId || 'Not assigned'}</div>
                        </td>
                        <td>
                          <div className="student-cell-primary">{student.email}</div>
                          <div className="student-cell-secondary">{student.phone || 'No phone added'}</div>
                        </td>
                        <td>
                          <div className="student-activity-stack">
                            <span className={`student-activity-pill ${activityTone}`}>
                              {examsTaken === 0 ? 'New' : examsTaken >= 5 ? 'Power user' : 'Active'}
                            </span>
                            <span className="student-cell-secondary">{examsTaken} exams taken</span>
                          </div>
                        </td>
                        <td>{joinedDate}</td>
                        <td>
                          <div className="student-action-row">
                            <button className="btn btn-secondary" onClick={() => handleViewProfile(student)}>
                              View
                            </button>
                            <button className="btn btn-primary" onClick={() => handleEditStudent(student)}>
                              Edit
                            </button>
                            <button className="btn btn-danger" onClick={() => handleDelete(student._id)}>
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

            <div className="student-card-list">
              {filteredStudents.map((student) => {
                const examsTaken = Number(student.examsTaken || 0);
                const joinedDate = student.createdAt ? new Date(student.createdAt).toLocaleDateString() : 'Unknown';
                const activityTone =
                  examsTaken >= 5 ? 'power' : examsTaken > 0 ? 'active' : 'new';

                return (
                  <article key={student._id} className="student-profile-card">
                    <div className="student-profile-top">
                      <div>
                        <h4>{student.name}</h4>
                        <p>{student.email}</p>
                      </div>
                      <span className={`student-activity-pill ${activityTone}`}>
                        {examsTaken === 0 ? 'New' : examsTaken >= 5 ? 'Power user' : 'Active'}
                      </span>
                    </div>

                    <div className="student-profile-meta">
                      <div>
                        <span className="student-meta-label">Phone</span>
                        <strong>{student.phone || 'No phone added'}</strong>
                      </div>
                      <div>
                        <span className="student-meta-label">Student ID</span>
                        <strong>{student.studentId || 'Not assigned'}</strong>
                      </div>
                      <div>
                        <span className="student-meta-label">Exams Taken</span>
                        <strong>{examsTaken}</strong>
                      </div>
                      <div>
                        <span className="student-meta-label">Joined</span>
                        <strong>{joinedDate}</strong>
                      </div>
                    </div>

                    <div className="student-action-row">
                      <button className="btn btn-secondary" onClick={() => handleViewProfile(student)}>
                        View
                      </button>
                      <button className="btn btn-primary" onClick={() => handleEditStudent(student)}>
                        Edit
                      </button>
                      <button className="btn btn-danger" onClick={() => handleDelete(student._id)}>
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

export default StudentManagement;
