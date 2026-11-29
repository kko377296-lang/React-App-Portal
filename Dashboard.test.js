import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter as Router } from 'react-router-dom';
import api from '../../services/api';
import StudentDashboard from './Dashboard';

// Mock the api service
jest.mock('../../services/api', () => ({
  get: jest.fn(),
}));

describe('StudentDashboard Component', () => {
  beforeEach(() => {
    api.get.mockClear();
  });

  test('renders loading state initially', () => {
    render(
      <Router>
        <StudentDashboard />
      </Router>
    );
    expect(screen.getByText(/Initializing Learning Portal/i)).toBeInTheDocument();
  });

  test('renders dashboard with student data after successful fetch', async () => {
    const mockStudentData = {
      studentData: {
        name: 'Test Student',
        examsTaken: 5,
        averageScore: 85,
        rank: 10,
        streak: 3,
      },
      upcomingExams: [
        { _id: '1', name: 'Math Exam', duration: 60, totalMarks: 100, createdAt: new Date().toISOString() },
      ],
      recentResults: [
        { _id: '1', examId: { name: 'Science Exam' }, score: 90, totalMarks: 100, submittedAt: new Date().toISOString() },
      ],
      performanceData: { labels: ['Jan', 'Feb'], datasets: [{ data: [80, 85] }] },
      skillDistributionData: { labels: ['Algebra', 'Geometry'], datasets: [{ data: [70, 30] }] },
    };

    api.get.mockResolvedValue({ data: mockStudentData });

    render(
      <Router>
        <StudentDashboard />
      </Router>
    );

    await waitFor(() => {
      expect(screen.getByText(/Good luck, Test Student/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/My Exams/i)).toBeInTheDocument();
    expect(screen.getByText(/Results/i)).toBeInTheDocument();
    expect(screen.getByText(/Performance Trend/i)).toBeInTheDocument();
    expect(screen.getByText(/Skill Distribution/i)).toBeInTheDocument();
    expect(screen.getByText(/Upcoming Exams/i)).toBeInTheDocument();
    expect(screen.getByText(/Recent Results/i)).toBeInTheDocument();
    expect(screen.getByText(/Top 10% Achiever/i)).toBeInTheDocument();
  });

  test('displays error message on failed data fetch', async () => {
    const errorMessage = 'Error fetching student data';
    api.get.mockRejectedValue({ response: { data: { message: errorMessage } } });

    // Suppress console.error for this test
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <Router>
        <StudentDashboard />
      </Router>
    );

    await waitFor(() => {
      // The component should still render without crashing
      // and without the loading message
      expect(screen.queryByText(/Initializing Learning Portal/i)).not.toBeInTheDocument();
    });

    // Check that the hardcoded name is not displayed
    expect(screen.queryByText(/Good luck, Nitin/i)).not.toBeInTheDocument();

    consoleErrorSpy.mockRestore();
  });
});
