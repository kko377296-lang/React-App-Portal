import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { register } from '../../services/auth';
import { persistAuthSession } from '../../services/auth';

const Register = () => {
  const [formData, setFormData] = useState({ name: '', email: '', password: '' });
  const [profilePicture, setProfilePicture] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const onChange = (event) => {
    if (event.target.name === 'profilePicture') {
      setProfilePicture(event.target.files[0]);
      return;
    }

    setFormData((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    const registrationData = new FormData();
    registrationData.append('name', formData.name);
    registrationData.append('email', formData.email);
    registrationData.append('password', formData.password);
    registrationData.append('role', 'student');
    if (profilePicture) registrationData.append('profilePicture', profilePicture);

    try {
      const res = await register(registrationData);
      persistAuthSession(res.data);
      navigate('/student/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page-shell">
      <section className="auth-visual-panel register">
        <span className="auth-kicker">Student onboarding</span>
        <h1>Create your exam portal identity</h1>
        <p>Join the platform with your profile picture, unlock your dashboard, and start building your exam record from day one.</p>
        <div className="auth-feature-list">
          <div className="auth-feature-item">
            <strong>Personalized profile</strong>
            <span>Add your picture so your student panel feels like your own workspace.</span>
          </div>
          <div className="auth-feature-item">
            <strong>Performance tracking</strong>
            <span>Your exam history and score trends start building immediately.</span>
          </div>
          <div className="auth-feature-item">
            <strong>Ready for growth</strong>
            <span>Move from registration straight into a modern student dashboard.</span>
          </div>
        </div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-form auth-form-modern">
          <h2>Create your account</h2>
          <p className="auth-subtitle">Set up your student access in a few simple steps.</p>

          {error ? <div className="error-message">{error}</div> : null}

          <form onSubmit={onSubmit}>
            <div className="form-group">
              <label>Full Name</label>
              <input type="text" name="name" value={formData.name} onChange={onChange} required placeholder="Enter your full name" />
            </div>

            <div className="form-group">
              <label>Email Address</label>
              <input type="email" name="email" value={formData.email} onChange={onChange} required placeholder="Enter your email" />
            </div>

            <div className="form-group">
              <label>Password</label>
              <input type="password" name="password" value={formData.password} onChange={onChange} required placeholder="Create a password" />
            </div>

            <div className="form-group">
              <label>Profile Picture</label>
              <input type="file" name="profilePicture" onChange={onChange} accept="image/*" />
            </div>

            <button type="submit" disabled={loading} className="btn btn-primary">
              {loading ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>

          <p className="auth-footer-text">
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        </div>
      </section>
    </div>
  );
};

export default Register;
