import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { usePatientAuth } from '../../context/PatientAuthContext';

interface PatientProtectedRouteProps {
  children: React.ReactNode;
}

export const PatientProtectedRoute: React.FC<PatientProtectedRouteProps> = ({ children }) => {
  const { isAuthenticated, isLoading } = usePatientAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div 
        data-testid="patient-guard-loader"
        className="flex min-h-screen items-center justify-center bg-[#FAF7F2] text-[#141518]"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-3 border-[#DCA51B]/20 border-t-[#DCA51B]" />
          <span className="text-xs font-semibold tracking-wider uppercase text-zinc-400">Verifying session...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const redirectPath = location.pathname === '/book' && !location.search
      ? '/book'
      : `${location.pathname}${location.search}`;

    const redirectQuery = redirectPath === '/book' ? '/book' : encodeURIComponent(redirectPath);

    return (
      <Navigate 
        to={`/?login=true&redirect=${redirectQuery}`} 
        state={{ from: location }} 
        replace 
      />
    );
  }

  return <>{children}</>;
};
