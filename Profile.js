import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import Card from './Card';
import './Card.css';
import { getInitials, getMediaUrl } from '../../utils/helpers';
import { updateStoredUser } from '../../services/auth';
import Countdown from 'react-countdown';

const formatDuration = (seconds = 0) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs}s`;
};

const Profile = () => {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({ name: '', email: '', phone: '', dateOfBirth: '' });
  const [profilePicture, setProfilePicture] = useState(null);
  const [preview, setPreview] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const res = await api.get('/users/profile');
        setProfile(res.data);
        setFormData({
          name: res.data.user.name,
          email: res.data.user.email,
          phone: res.data.user.phone || '',
          dateOfBirth: res.data.user.dateOfBirth ? new Date(res.data.user.dateOfBirth).toISOString().split('T')[0] : ''
        });
        setPreview(res.data.user.profilePicture);
      } catch (err) {
        console.error('Error fetching profile:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, []);

  useEffect(() => {
    const refreshResults = async () => {
      try {
        const response = await api.get('/users/profile');
        setProfile((current) => current
          ? { ...current, results: response.data.results }
          : current);
      } catch (error) {
        console.error('Error refreshing profile results:', error);
      }
    };

    const intervalId = setInterval(refreshResults, 15000);
    return () => clearInterval(intervalId);
  }, []);

  const handleFileChange = (event) => {
    const file = event.target.files[0];
    if (!file) return;

    setProfilePicture(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleProfileUpdate = async (event) => {
    event.preventDefault();
    setSaving(true);

    const updatedProfile = new FormData();
    updatedProfile.append('name', formData.name);
    updatedProfile.append('email', formData.email);
    updatedProfile.append('phone', formData.phone);
    updatedProfile.append('dateOfBirth', formData.dateOfBirth);

    if (profilePicture) {
      updatedProfile.append('profilePicture', profilePicture);
    }

    try {
      const res = await api.put('/users/profile', updatedProfile, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      setProfile(res.data);
      setPreview(res.data.user.profilePicture);
      setProfilePicture(null);
      updateStoredUser({
        _id: res.data.user._id,
        studentId: res.data.user.studentId,
        name: res.data.user.name,
        email: res.data.user.email,
        role: res.data.user.role,
        profilePicture: res.data.user.profilePicture
      });
      setIsEditing(false);
      alert('Profile updated successfully.');
    } catch (err) {
      console.error('Error updating profile:', err);
      alert(err.response?.data?.message || 'Failed to update profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="dashboard">
        <div className="loading">
          <div className="spinner"></div>
        </div>
      </div>
    );
  }

  if (!profile || !profile.user) {
    return (
      <div className="dashboard">
        <div className="exam-card" style={{ textAlign: 'center', padding: '40px' }}>
          <h3>Could not load profile</h3>
          <p>Please try again later.</p>
        </div>
      </div>
    );
  }

  const { user, results } = profile;
  const profileImage = getMediaUrl(user.profilePicture);
  const previewImage = getMediaUrl(preview);
  const publishedResults = results.filter((result) => result.declarationStatus !== 'pending');
  const passedResults = publishedResults.filter((result) => result.score >= result.examId.passingMarks).length;
  const averagePercentage = publishedResults.length > 0
    ? (
      publishedResults.reduce((total, result) => total + ((result.score / result.examId.totalMarks) * 100), 0) / publishedResults.length
    ).toFixed(1)
    : '0.0';
  const latestResult = results[0] || null;

  return (
    <div className="student-profile-page profile-experience-page">
      <section className="student-profile-hero student-profile-hero-rich">
        <div className="student-profile-hero-copy">
          <span className="student-dashboard-kicker">Profile hub</span>
          <h1>{user.name}</h1>
          <p>Keep your account details updated, track your exam outcomes, and jump back into your recent performance story.</p>
        </div>

        <div className="student-profile-hero-actions">
          <button onClick={() => setIsEditing(!isEditing)} className="btn btn-primary">
            {isEditing ? 'Cancel Editing' : 'Edit Profile'}
          </button>
          <Link to="/student/performance" className="btn btn-secondary">Performance View</Link>
        </div>
      </section>

      <section className="student-profile-overview-grid">
        <Card className="student-profile-card-shell student-profile-identity-card">
          <div className="student-profile-identity-top">
            {profileImage && !isEditing ? (
              <img src={profileImage} alt="Profile" className="student-profile-avatar" />
            ) : preview ? (
              <img src={previewImage} alt="Preview" className="student-profile-avatar" />
            ) : (
              <div className="student-profile-avatar avatar-fallback">{getInitials(user.name)}</div>
            )}

            <div className="student-profile-identity-copy">
              <span className="student-profile-chip">Student account</span>
              <h2>{user.name}</h2>
              <p>{user.email}</p>
            </div>
          </div>

          <div className="student-profile-meta-grid">
            <div className="student-profile-meta-item">
              <span>Student ID</span>
              <strong>{user.studentId || 'Not assigned yet'}</strong>
            </div>
            <div className="student-profile-meta-item">
              <span>Phone</span>
              <strong>{user.phone || 'Not added yet'}</strong>
            </div>
            <div className="student-profile-meta-item">
              <span>Date of Birth</span>
              <strong>{user.dateOfBirth ? new Date(user.dateOfBirth).toLocaleDateString() : 'Not added yet'}</strong>
            </div>
            <div className="student-profile-meta-item">
              <span>Latest Result</span>
              <strong>{latestResult ? latestResult.examId.title : 'No exams yet'}</strong>
            </div>
            <div className="student-profile-meta-item">
              <span>Pass Rate</span>
              <strong>{publishedResults.length > 0 ? `${Math.round((passedResults / publishedResults.length) * 100)}%` : '0%'}</strong>
            </div>
          </div>
        </Card>

        <div className="student-profile-stats-stack">
          <article className="student-profile-stat-card">
            <span>Exams Attempted</span>
            <strong>{results.length}</strong>
            <p>Total submitted assessments available in your history.</p>
          </article>

          <article className="student-profile-stat-card">
            <span>Average Score</span>
            <strong>{averagePercentage}%</strong>
            <p>Your average percentage across all completed exams.</p>
          </article>

          <article className="student-profile-stat-card">
            <span>Passed Exams</span>
            <strong>{passedResults}</strong>
            <p>Published assessments where you cleared the passing threshold.</p>
          </article>
        </div>
      </section>

      {isEditing ? (
        <Card className="student-profile-card-shell student-profile-editor-card">
          <div className="student-profile-editor-top">
            <div>
              <h2>Edit Profile</h2>
              <p>Refresh your account details and preview the photo before saving it live.</p>
            </div>
          </div>

          <form onSubmit={handleProfileUpdate} className="student-profile-form-grid">
            <div className="student-profile-photo-editor">
              <label className="student-profile-upload-label">
                <span>Profile Picture</span>
                <input type="file" onChange={handleFileChange} accept="image/*" />
              </label>
              {preview ? (
                <img src={previewImage} alt="Preview" className="student-profile-avatar-preview" />
              ) : (
                <div className="student-profile-avatar-preview avatar-fallback">{getInitials(user.name)}</div>
              )}
            </div>

            <div className="student-profile-form-fields">
              <label className="form-group">
                <span>Name</span>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(event) => setFormData({ ...formData, name: event.target.value })}
                />
              </label>

              <label className="form-group">
                <span>Email</span>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(event) => setFormData({ ...formData, email: event.target.value })}
                />
              </label>

              <label className="form-group">
                <span>Phone</span>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={(event) => setFormData({ ...formData, phone: event.target.value })}
                />
              </label>

              <label className="form-group">
                <span>Date of Birth</span>
                <input
                  type="date"
                  value={formData.dateOfBirth}
                  onChange={(event) => setFormData({ ...formData, dateOfBirth: event.target.value })}
                />
              </label>
            </div>

            <div className="student-profile-form-actions">
              <button type="submit" className="btn btn-success" disabled={saving}>
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </Card>
      ) : null}

      <section className="student-profile-history-shell">
        <div className="student-profile-history-header">
          <div>
            <h2 className="student-profile-section-title">Exam History</h2>
            <p>Open any result to revisit your detailed analysis and score breakdown.</p>
          </div>
          <span className="student-profile-history-pill">{results.length} records</span>
        </div>

        {results.length === 0 ? (
          <div className="student-dashboard-empty">No exams taken yet.</div>
        ) : (
          <div className="student-profile-history-grid">
            {results.map((result) => {
              const isPublished = result.declarationStatus !== 'pending';
              const hasPassed = isPublished && result.score >= result.examId.passingMarks;
              const percentage = isPublished && result.examId.totalMarks > 0
                ? ((result.score / result.examId.totalMarks) * 100).toFixed(1)
                : '0.0';

              return (
                <Link to={`/student/result/${result._id}`} key={result._id} className="student-profile-history-link">
                  <Card className="student-profile-history-card">
                    <div className="student-profile-history-top">
                      <div>
                        <h3>{result.examId.title}</h3>
                        <p>{new Date(result.createdAt || result.submittedAt).toLocaleDateString()}</p>
                      </div>
                      <span className={`student-profile-result-badge ${isPublished ? (hasPassed ? 'pass' : 'fail') : 'pending'}`}>
                        {isPublished ? (hasPassed ? 'Passed' : 'Failed') : 'Pending'}
                      </span>
                    </div>

                    <div className="student-profile-history-score">
                      <strong>{isPublished ? `${result.score}/${result.examId.totalMarks}` : 'Result not declared'}</strong>
                      <span>{isPublished ? `${percentage}%` : 'Pending'}</span>
                    </div>

                    <div className="student-result-bar">
                      <div className="student-result-fill" style={{ width: `${isPublished ? percentage : 0}%` }}></div>
                    </div>

                    <div className="student-profile-history-meta">
                      <span>Time: {formatDuration(result.timeTaken)}</span>
                      <span>{isPublished ? `Pass mark: ${result.examId.passingMarks}` : 'Awaiting declaration'}</span>
                    </div>
                    {!isPublished && result.examId.resultReleaseAt ? (
                      <div className="student-profile-history-meta">
                        <span>
                          {new Date(result.examId.resultReleaseAt) > new Date()
                            ? <>Results in <Countdown date={result.examId.resultReleaseAt} /></>
                            : 'Result release is processing'}
                        </span>
                      </div>
                    ) : null}
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export default Profile;
