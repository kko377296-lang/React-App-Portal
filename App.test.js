
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

// Mock the components that are rendered by the routes
jest.mock('./components/Common/Login', () => () => <div>Login Page</div>);
jest.mock('./components/Common/Register', () => () => <div>Register Page</div>);
jest.mock('./components/Admin/Dashboard', () => () => <div>Admin Dashboard</div>);
jest.mock('./components/Student/StudentLayout', () => () => <div>Student Layout</div>);


describe('App component routing', () => {
  test('renders Login page for the root route', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );
    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });

  test('renders Login page for the /login route', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <App />
      </MemoryRouter>
    );
    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });

  test('renders Register page for the /register route', () => {
    render(
      <MemoryRouter initialEntries={['/register']}>
        <App />
      </MemoryRouter>
    );
    expect(screen.getByText('Register Page')).toBeInTheDocument();
  });

  test('renders Admin Dashboard page for the /admin/dashboard route', () => {
    render(
      <MemoryRouter initialEntries={['/admin/dashboard']}>
        <App />
      </MemoryRouter>
    );
    expect(screen.getByText('Admin Dashboard')).toBeInTheDocument();
  });

  test('renders Student Layout for the /student/dashboard route', () => {
    render(
      <MemoryRouter initialEntries={['/student/dashboard']}>
        <App />
      </MemoryRouter>
    );
    expect(screen.getByText('Student Layout')).toBeInTheDocument();
  });
});
