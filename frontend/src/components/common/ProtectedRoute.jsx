import { ShieldAlert } from 'lucide-react';
import { Navigate, useLocation } from 'react-router-dom';
import { CardSkeleton, EmptyState } from '../ui/States';
import { useAuth } from '../../context/AuthContext';

export function ProtectedRoute({ children, requiredRole = null }) {
  const { user, isAuthenticated, checkingAuth } = useAuth();
  const location = useLocation();

  if (checkingAuth) {
    return (
      <div className="mx-auto max-w-4xl p-8">
        <div className="grid gap-4 sm:grid-cols-2">
          <CardSkeleton lines={3} />
          <CardSkeleton lines={3} />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requiredRole && user?.role !== requiredRole) {
    return (
      <div className="mx-auto max-w-xl p-8">
        <EmptyState
          icon={ShieldAlert}
          title="Access Restricted"
          description={`This view requires ${requiredRole} privileges.`}
        />
      </div>
    );
  }

  return children;
}
