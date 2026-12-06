import { useParams, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { AppointmentList } from './appointments/AppointmentList';
import { AppointmentDetail } from './appointments/AppointmentDetail';
import { ScheduleFollowUp } from './appointments/ScheduleFollowUp';

export const Appointments = () => {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();
  const { user } = useAuth();
  
  const isDoctor = user?.role === 'DOCTOR';

  if (location.pathname.endsWith('/follow-up') && id) {
    return <ScheduleFollowUp isDoctor={isDoctor} />;
  }

  if (id) {
    return <AppointmentDetail isDoctor={isDoctor} />;
  }

  return <AppointmentList isDoctor={isDoctor} />;
};
