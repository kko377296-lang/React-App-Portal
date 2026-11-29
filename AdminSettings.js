import React, { useEffect, useState } from 'react';
import api from '../../services/api';

const STORAGE_KEY = 'admin-platform-settings';

const defaultPreferences = {
  defaultExamDuration: 60,
  autoPublishResults: true,
  enableNegativeMarking: true,
  maintenanceMode: false
};

const AdminSettings = () => {
  const [summary, setSummary] = useState(null);
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const fetchSettingsSummary = async () => {
      try {
        const response = await api.get('/admin/settings-summary');
        setSummary(response.data);

        const storedSettings = localStorage.getItem(STORAGE_KEY);
        const parsedSettings = storedSettings ? JSON.parse(storedSettings) : {};
        setPreferences({
          ...response.data.defaults,
          ...parsedSettings
        });
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load settings data.');
      } finally {
        setLoading(false);
      }
    };

    fetchSettingsSummary();
    const intervalId = setInterval(fetchSettingsSummary, 30000);

    return () => clearInterval(intervalId);
  }, []);

  const handleChange = ({ target }) => {
    const { name, type, checked, value } = target;
    setPreferences((current) => ({
      ...current,
      [name]: type === 'checkbox' ? checked : Number(value)
    }));
    setMessage('');
  };

  const handleSave = (event) => {
    event.preventDefault();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    setMessage('Settings saved on this browser.');
  };

  const handleReset = () => {
    if (!summary) return;

    localStorage.removeItem(STORAGE_KEY);
    setPreferences(summary.defaults);
    setMessage('Settings reset to default values.');
  };

  if (loading) {
    return <div className="loading">Loading settings...</div>;
  }

  if (error) {
    return <div className="error-message">{error}</div>;
  }

  if (!summary) {
    return <div className="empty-state">Settings are unavailable right now.</div>;
  }

  return (
    <div className="admin-settings-page">
      <div className="admin-panel-grid stats">
        <div className="admin-insight-card">
          <span className="admin-insight-label">Environment</span>
          <strong>{summary.system.environment}</strong>
        </div>
        <div className="admin-insight-card">
          <span className="admin-insight-label">Server Status</span>
          <strong>{summary.system.serverStatus}</strong>
        </div>
        <div className="admin-insight-card">
          <span className="admin-insight-label">Active Exams</span>
          <strong>{summary.usage.activeExamCount}</strong>
        </div>
        <div className="admin-insight-card">
          <span className="admin-insight-label">Last Submission</span>
          <strong>
            {summary.usage.latestSubmissionAt
              ? new Date(summary.usage.latestSubmissionAt).toLocaleDateString()
              : 'No submissions yet'}
          </strong>
        </div>
      </div>

      <div className="admin-panel-grid settings-layout">
        <section className="admin-data-panel">
          <h3>Platform Preferences</h3>
          <form className="admin-settings-form" onSubmit={handleSave}>
            <label className="admin-form-field">
              <span>Default exam duration (minutes)</span>
              <input
                type="number"
                min="5"
                name="defaultExamDuration"
                value={preferences.defaultExamDuration}
                onChange={handleChange}
              />
            </label>

            <label className="admin-toggle-row">
              <input
                type="checkbox"
                name="autoPublishResults"
                checked={preferences.autoPublishResults}
                onChange={handleChange}
              />
              <span>Auto publish results after submission</span>
            </label>

            <label className="admin-toggle-row">
              <input
                type="checkbox"
                name="enableNegativeMarking"
                checked={preferences.enableNegativeMarking}
                onChange={handleChange}
              />
              <span>Enable negative marking by default</span>
            </label>

            <label className="admin-toggle-row">
              <input
                type="checkbox"
                name="maintenanceMode"
                checked={preferences.maintenanceMode}
                onChange={handleChange}
              />
              <span>Maintenance mode</span>
            </label>

            <div className="admin-settings-actions">
              <button type="submit" className="btn btn-primary">Save Settings</button>
              <button type="button" className="btn btn-secondary" onClick={handleReset}>Reset</button>
            </div>

            {message ? <p className="success-message">{message}</p> : null}
          </form>
        </section>

        <section className="admin-data-panel">
          <h3>System Overview</h3>
          <div className="admin-settings-list">
            <div className="admin-settings-item">
              <span>API Target</span>
              <strong>{summary.system.apiBaseUrl}</strong>
            </div>
            <div className="admin-settings-item">
              <span>Total Students</span>
              <strong>{summary.usage.studentCount}</strong>
            </div>
            <div className="admin-settings-item">
              <span>Total Admins</span>
              <strong>{summary.usage.adminCount}</strong>
            </div>
            <div className="admin-settings-item">
              <span>Total Exams</span>
              <strong>{summary.usage.examCount}</strong>
            </div>
            <div className="admin-settings-item">
              <span>Total Results</span>
              <strong>{summary.usage.resultCount}</strong>
            </div>
          </div>

          <h4 className="admin-subheading">Exam Categories</h4>
          <div className="admin-chip-list">
            {summary.categories.length === 0 ? (
              <span className="admin-category-chip">No categories yet</span>
            ) : (
              summary.categories.map((category) => (
                <span key={category.name} className="admin-category-chip">
                  {category.name}: {category.count}
                </span>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default AdminSettings;
