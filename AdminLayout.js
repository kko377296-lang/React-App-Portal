import React from 'react';
import { Outlet } from 'react-router-dom';
import FuturisticControlPanel from './Dashboard';

const AdminLayout = () => {
  return (
    <div>
      <FuturisticControlPanel />
      <Outlet />
    </div>
  );
};

export default AdminLayout;
