import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import './App.css';
import AdminDashboard from './components/Admin/Dashboard';
import Login from './components/Common/Login';
import ForgotPassword from './components/Common/ForgotPassword';
import Register from './components/Common/Register';
import StudentDashboard from './components/Student/Dashboard';
import CreateExam from './components/Admin/CreateExam';
import EditExam from './components/Admin/EditExam';
import AddQuestions from './components/Admin/AddQuestions';
import QuestionBank from './components/Admin/QuestionBank';
import TakeExam from './components/Student/TakeExam';
import Results from './components/Student/Results';
import Analytics from './components/Admin/Analytics'; // Import Analytics
import AdminResults from './components/Admin/AdminResults';
import AdminSettings from './components/Admin/AdminSettings';
import Profile from './components/Common/Profile';
import ExamManagement from './components/Admin/ExamManagement';
import StudentManagement from './components/Admin/StudentManagement';
import StudentLayout from './components/Student/StudentLayout';
import Performance from './components/Student/Performance';
import Help from './components/Student/Help';
import ProtectedRoute from './components/Common/ProtectedRoute';
import DashboardContent from './components/Admin/DashboardContent';
import QuestionImportCenter from './components/Admin/QuestionImportCenter';

import ExamList from './components/Student/ExamList';
import ResultsHub from './components/Student/ResultsHub';
import { useOutletContext } from 'react-router-dom';

function App() {
  return (
    <Router>
      <div className="App">
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/register" element={<Register />} />

          {/* Admin Routes */}
          <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
            <Route path="/admin" element={<AdminDashboard />}>
              <Route path="dashboard" element={<DashboardContentWrapper />} />
              <Route path="exams" element={<ExamManagement />} />
              <Route path="students" element={<StudentManagement />} />
              <Route path="results" element={<AdminResults />} />
              <Route path="questions" element={<QuestionBank />} />
              <Route path="questions/imports" element={<QuestionImportCenter />} />
              <Route path="settings" element={<AdminSettings />} />
              <Route path="create-exam" element={<CreateExam />} />
              <Route path="exam/:id/edit" element={<EditExam />} />
              <Route path="exam/:examId/questions" element={<AddQuestions />} />
              <Route path="exam/:examId/analytics" element={<Analytics />} />
            </Route>
          </Route>

          {/* Student Routes */}
          <Route path="/student" element={<StudentLayout />}>
            <Route path="dashboard" element={<StudentDashboard />} />
            <Route path="exams" element={<ExamList />} />
            <Route path="results" element={<ResultsHub />} />
            <Route path="exam/:id" element={<TakeExam />} />
            <Route path="result/:id" element={<Results />} />
            <Route path="profile" element={<Profile />} />
            <Route path="performance" element={<Performance />} />
            <Route path="help" element={<Help />} />
          </Route>

          {/* Redirect to login page for now */}
          <Route path="/" element={<Login />} />
        </Routes>
      </div>
    </Router>
  );
}

const DashboardContentWrapper = () => {
  const { stats, performanceData, examTypeData, aiInsights } = useOutletContext();
  return <DashboardContent stats={stats} performanceData={performanceData} examTypeData={examTypeData} aiInsights={aiInsights} />;
}

export default App;
