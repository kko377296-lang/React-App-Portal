import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { login } from '../../services/auth';
import { persistAuthSession } from '../../services/auth';
import { API_URL } from '../../services/api';

const Login = () => {
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const onChange = (event) => {
    setFormData((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      const res = await login(formData);
      persistAuthSession(res.data);

      if (res.data.role === 'admin') navigate('/admin/dashboard', { replace: true });
      else navigate('/student/dashboard', { replace: true });
    } catch (err) {
      console.error('Login error:', err);
      if (err.code === 'ECONNABORTED' || !err.response) {
        setError(`Unable to reach the server at ${API_URL}. Please check that the backend is running and accessible.`);
      } else {
        setError(err.response?.data?.message || 'Login failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page-shell">
      <section className="auth-visual-panel">
        <span className="auth-kicker">Exam Portal</span>
        <h1>Step into a smarter exam workspace</h1>
        <p>Access student progress, assessments, analytics, and your personalized exam journey from one polished platform.</p>
        <div className="auth-feature-list">
          <div className="auth-feature-item">
            <strong>Fast dashboard access</strong>
            <span>Jump directly to student or admin workflows after login.</span>
          </div>
          <div className="auth-feature-item">
            <strong>Live assessment flow</strong>
            <span>Manage exams, results, and learning progress in one place.</span>
          </div>
          <div className="auth-feature-item">
            <strong>Profile-driven experience</strong>
            <span>Keep your identity and performance history connected.</span>
          </div>
        </div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-form auth-form-modern">
          <h2>Welcome back</h2>
          <p className="auth-subtitle">Sign in to continue your exam portal experience.</p>

          {error ? <div className="error-message">{error}</div> : null}

          <form onSubmit={onSubmit}>
            <div className="form-group">
              <label>Email Address</label>
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={onChange}
                required
                placeholder="Enter your email"
              />
            </div>

            <div className="form-group">
              <label>Password</label>
              <input
                type="password"
                name="password"
                value={formData.password}
                onChange={onChange}
                required
                placeholder="Enter your password"
              />
            </div>

            <button type="submit" disabled={loading} className="btn btn-primary">
              {loading ? 'Signing In...' : 'Sign In'}
            </button>
          </form>

          <p className="auth-footer-text auth-forgot-password">
            <Link to="/forgot-password">Forgot your password?</Link>
          </p>

          <p className="auth-footer-text">
            Don&apos;t have an account? <Link to="/register">Create one here</Link>
          </p>
        </div>
      </section>
    </div>
  );
};

export default Login;
