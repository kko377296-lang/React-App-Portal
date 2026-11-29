import React, { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import api from '../../services/api';

const ProtectedRoute = ({ allowedRoles }) => {
  const token = localStorage.getItem('token');
  const storedRole = localStorage.getItem('role');
  const storedUser = localStorage.getItem('user');
  let parsedUser = null;

  try {
    parsedUser = storedUser ? JSON.parse(storedUser) : null;
  } catch (error) {
    parsedUser = null;
  }

  const fallbackRole = storedRole || parsedUser?.role;
  const [verifiedRole, setVerifiedRole] = useState(fallbackRole);
  const [checkingAccess, setCheckingAccess] = useState(Boolean(token));

  useEffect(() => {
    let isMounted = true;

    const verifySession = async () => {
      if (!token) {
        setCheckingAccess(false);
        return;
      }

      try {
        const response = await api.get('/users/profile');
        const backendRole = response.data?.user?.role;

        if (!isMounted) {
          return;
        }

        if (backendRole) {
          setVerifiedRole(backendRole);

          if (storedUser) {
            const updatedUser = {
              ...parsedUser,
              role: backendRole
            };
            localStorage.setItem('user', JSON.stringify(updatedUser));
          }

          localStorage.setItem('role', backendRole);
        } else {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          localStorage.removeItem('role');
        }
      } catch (error) {
        if (!isMounted) {
          return;
        }

        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('role');
        setVerifiedRole(null);
      } finally {
        if (isMounted) {
          setCheckingAccess(false);
        }
      }
    };

    verifySession();

    return () => {
      isMounted = false;
    };
  }, [token, storedUser]);

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  if (checkingAccess) {
    return <div className="loading">Checking access...</div>;
  }

  if (allowedRoles && !allowedRoles.includes(verifiedRole)) {
    // Redirect to a 'not authorized' page or student dashboard
    return <Navigate to="/student/dashboard" replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
