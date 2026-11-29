import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { requestPasswordReset, resetPassword } from '../../services/auth';

const ForgotPassword = () => {
  const [step, setStep] = useState('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const getError = (err, fallback) => err.response?.data?.message || fallback;

  const sendCode = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    try {
      const response = await requestPasswordReset(email);
      const developmentHint = response.data.developmentCode
        ? ` Local development code: ${response.data.developmentCode}`
        : '';
      setMessage(`${response.data.message}${developmentHint}`);
      setStep('reset');
    } catch (err) {
      setError(getError(err, 'Unable to send a verification code. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    setError('');
    setMessage('');

    try {
      const response = await resetPassword({ email, code, password });
      setMessage(response.data.message);
      setStep('complete');
    } catch (err) {
      setError(getError(err, 'Unable to reset password. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page-shell">
      <section className="auth-visual-panel">
        <span className="auth-kicker">Account recovery</span>
        <h1>Reset your password securely</h1>
        <p>We will verify your email with a one-time, six-digit code before allowing a new password.</p>
      </section>

      <section className="auth-form-panel">
        <div className="auth-form auth-form-modern">
          {step === 'request' ? <>
            <h2>Forgot password?</h2>
            <p className="auth-subtitle">Enter the email address linked to your account.</p>
            {error && <div className="error-message">{error}</div>}
            <form onSubmit={sendCode}>
              <div className="form-group">
                <label htmlFor="reset-email">Email Address</label>
                <input id="reset-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="Enter your email" />
              </div>
              <button type="submit" disabled={loading} className="btn btn-primary">{loading ? 'Sending Code...' : 'Send Verification Code'}</button>
            </form>
          </> : null}

          {step === 'reset' ? <>
            <h2>Check your email</h2>
            <p className="auth-subtitle">Enter the six-digit code and choose a new password.</p>
            {message && <div className="success-message">{message}</div>}
            {error && <div className="error-message">{error}</div>}
            <form onSubmit={changePassword}>
              <div className="form-group">
                <label htmlFor="verification-code">Verification Code</label>
                <input id="verification-code" inputMode="numeric" maxLength="6" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} required placeholder="6-digit code" />
              </div>
              <div className="form-group">
                <label htmlFor="new-password">New Password</label>
                <input id="new-password" type="password" minLength="8" value={password} onChange={(event) => setPassword(event.target.value)} required placeholder="At least 8 characters" />
              </div>
              <div className="form-group">
                <label htmlFor="confirm-password">Confirm New Password</label>
                <input id="confirm-password" type="password" minLength="8" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required placeholder="Repeat your new password" />
              </div>
              <button type="submit" disabled={loading} className="btn btn-primary">{loading ? 'Resetting Password...' : 'Reset Password'}</button>
            </form>
            <button type="button" className="auth-text-button" onClick={() => { setStep('request'); setError(''); setMessage(''); }}>Use a different email or send a new code</button>
          </> : null}

          {step === 'complete' ? <>
            <h2>Password updated</h2>
            <div className="success-message">{message}</div>
            <Link className="btn btn-primary" to="/login">Back to Sign In</Link>
          </> : null}

          {step !== 'complete' && <p className="auth-footer-text">Remembered it? <Link to="/login">Back to sign in</Link></p>}
        </div>
      </section>
    </div>
  );
};

export default ForgotPassword;
