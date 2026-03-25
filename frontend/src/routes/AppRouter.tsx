import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

// Lazy-loaded pages will be added in Phase 6
const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { isAuthenticated } = useAuthStore();
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />;
};

// Placeholder pages — replaced in Phase 5
const LoginPage    = () => <div className="min-h-screen flex items-center justify-center text-slate-100">Login — Phase 5</div>;
const RegisterPage = () => <div className="min-h-screen flex items-center justify-center text-slate-100">Register — Phase 5</div>;
const Dashboard    = () => <div className="min-h-screen flex items-center justify-center text-slate-100">Dashboard — Phase 5</div>;

function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login"    element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default AppRouter;
