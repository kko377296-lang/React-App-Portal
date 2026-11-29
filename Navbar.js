import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getCurrentUser, isAuthenticated, logout } from '../../services/auth';
import { getInitials, getMediaUrl } from '../../utils/helpers';

const Navbar = () => {
  const [user, setUser] = useState(() => getCurrentUser());
  const navigate = useNavigate();

  useEffect(() => {
    const handleUserUpdated = (event) => {
      setUser(event.detail);
    };

    window.addEventListener('auth:user-updated', handleUserUpdated);
    return () => window.removeEventListener('auth:user-updated', handleUserUpdated);
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  if (!isAuthenticated()) {
    return null; // Don't show navbar for unauthenticated users
  }

  return (
    <nav className="navbar">
      <div className="nav-container">
        <Link to="/" className="nav-brand">
          🎓 ExamPortal
        </Link>
        
        <div className="nav-menu">
          <div className="nav-user">
            <div className="user-avatar">
              {user.profilePicture ? (
                <img src={getMediaUrl(user.profilePicture)} alt="Avatar" />
              ) : (
                getInitials(user?.name)
              )}
            </div>
            <span>Welcome, {user?.name} ({user?.role})</span>
          </div>
          
          {user?.role === 'admin' ? (
            <Link to="/admin/dashboard" className="btn btn-primary">
              Admin Dashboard
            </Link>
          ) : (
            <Link to="/student/dashboard" className="btn btn-primary">
              Student Dashboard
            </Link>
          )}
          
          <Link to="/profile" className="btn btn-info">
            Profile
          </Link>

          <button onClick={handleLogout} className="btn btn-secondary">
            Logout
          </button>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
