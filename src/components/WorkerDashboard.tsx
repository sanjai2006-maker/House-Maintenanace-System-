import React, { useState, useEffect } from 'react';
import { api } from '../api';
import { MaintenanceTask } from '../types';
import { 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  Calendar as CalendarIcon,
  Search,
  Wrench,
  Zap,
  Droplets,
  Brush,
  ShieldCheck,
  Settings,
  MapPin,
  Phone,
  Timer,
  FileText
} from 'lucide-react';
import { format, addDays, addWeeks, addMonths, addYears } from 'date-fns';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';

import { CertificateManager } from './CertificateManager';
import { UserProfile } from '../types';

interface WorkerDashboardProps {
  user: UserProfile;
  onUserUpdate: (user: UserProfile) => void;
}

export const WorkerDashboard: React.FC<WorkerDashboardProps> = ({ user, onUserUpdate }) => {
  const [tasks, setTasks] = useState<MaintenanceTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [workerLocation, setWorkerLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [filterByDistance, setFilterByDistance] = useState(false);
  const [showCertificates, setShowCertificates] = useState(user.verificationStatus !== 'verified');

  const isVerified = user.verificationStatus === 'verified';

  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371; // Radius of the earth in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = 
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const d = R * c; // Distance in km
    return d;
  };

  useEffect(() => {
    setLoading(true);
    const unsubscribe = api.tasks.list((data) => {
      // Only show pending or urgent tasks to workers
      setTasks(data.filter(t => t.status !== 'completed'));
      setLoading(false);
    });

    // Get worker location if supported
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setWorkerLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude
          });
        },
        (error) => {
          console.error("Error getting location:", error);
        }
      );
    }

    return () => unsubscribe?.();
  }, []);

  const toggleExpand = (taskId: string) => {
    setExpandedTaskId(expandedTaskId === taskId ? null : taskId);
  };

  const filteredTasks = tasks.filter(t => {
    const matchesSearch = t.title.toLowerCase().includes(search.toLowerCase()) || 
                         t.category.toLowerCase().includes(search.toLowerCase()) ||
                         (t.address?.toLowerCase() || '').includes(search.toLowerCase());
    
    if (!matchesSearch) return false;

    if (filterByDistance && workerLocation) {
      if (t.latitude && t.longitude) {
        const distance = calculateDistance(
          workerLocation.lat, 
          workerLocation.lng, 
          t.latitude, 
          t.longitude
        );
        return distance <= 20;
      }
      return false; // Hide tasks without coordinates if filtering by distance
    }

    return true;
  });

  const handleComplete = async (task: MaintenanceTask) => {
    if (!task.id) return;

    const now = new Date();
    let nextDue = new Date(task.nextDue);

    // Calculate next due date based on frequency
    switch (task.frequency) {
      case 'daily': nextDue = addDays(now, 1); break;
      case 'weekly': nextDue = addWeeks(now, 1); break;
      case 'monthly': nextDue = addMonths(now, 1); break;
      case 'yearly': nextDue = addYears(now, 1); break;
      case 'one-time': 
        await api.tasks.update(task.id, { status: 'completed' });
        break;
    }

    try {
      if (task.frequency !== 'one-time') {
        await api.tasks.update(task.id, {
          lastDone: now.toISOString(),
          nextDue: nextDue.toISOString(),
          status: 'pending'
        });
      }

      // Add to history
      await api.history.create({
        taskId: task.id,
        taskTitle: task.title,
        completedAt: now.toISOString(),
        notes: `Completed by verified staff member: ${user.displayName || user.email}`
      });
      
      toast.success(`"${task.title}" marked as completed!`);
      setExpandedTaskId(null);
    } catch (error: any) {
      toast.error(error.message);
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'structural': return <Wrench className="w-4 h-4" />;
      case 'electrical': return <Zap className="w-4 h-4" />;
      case 'plumbing': return <Droplets className="w-4 h-4" />;
      case 'cleaning': return <Brush className="w-4 h-4" />;
      case 'safety': return <ShieldCheck className="w-4 h-4" />;
      default: return <Settings className="w-4 h-4" />;
    }
  };

  if (loading) return <div className="p-8 text-center text-zinc-500">Loading assigned tasks...</div>;

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-4xl mx-auto">
      {isVerified && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-zinc-900">Worker Dashboard</h2>
            <p className="text-zinc-500 text-sm">View and complete maintenance tasks.</p>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setShowCertificates(!showCertificates)}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all border",
                showCertificates 
                  ? "bg-zinc-100 text-zinc-900 border-zinc-200" 
                  : "bg-white text-zinc-600 border-zinc-200 hover:border-zinc-900"
              )}
            >
              <FileText className="w-3.5 h-3.5" />
              {showCertificates ? "Hide Certificates" : "My Certificates"}
            </button>
            {workerLocation && (
              <button
                onClick={() => setFilterByDistance(!filterByDistance)}
                className={cn(
                  "flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all border",
                  filterByDistance 
                    ? "bg-zinc-900 text-white border-zinc-900" 
                    : "bg-white text-zinc-600 border-zinc-200 hover:border-zinc-900"
                )}
              >
                <MapPin className="w-3.5 h-3.5" />
                {filterByDistance ? "Showing < 20km" : "Filter by Distance"}
              </button>
            )}
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
              <input
                type="text"
                placeholder="Search tasks or address..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-white border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 transition-all"
              />
            </div>
          </div>
        </div>
      )}

      {!isVerified && (
        <div className="text-center space-y-2 mb-8">
          <h2 className="text-3xl font-black text-zinc-900">Worker Verification</h2>
          <p className="text-zinc-500">Complete your professional profile to start receiving tasks.</p>
        </div>
      )}

      <AnimatePresence>
        {showCertificates && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <CertificateManager user={user} onUpdate={onUserUpdate} />
          </motion.div>
        )}
      </AnimatePresence>

      {isVerified ? (
        <div className="grid gap-4">
          <AnimatePresence mode="popLayout">
            {filteredTasks.map((task) => (
              <motion.div
                key={task.id}
                layout
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                onClick={() => task.id && toggleExpand(task.id)}
                className={cn(
                  "group p-5 bg-white border border-zinc-200 rounded-3xl shadow-sm hover:shadow-md transition-all cursor-pointer",
                  expandedTaskId === task.id && "ring-2 ring-zinc-900 border-transparent"
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-4 flex-1">
                    <div className={cn(
                      "p-3.5 rounded-2xl shrink-0",
                      task.status === 'urgent' ? "bg-red-50 text-red-600" : "bg-zinc-50 text-zinc-500"
                    )}>
                      {getCategoryIcon(task.category)}
                    </div>
                    <div className="space-y-1 flex-1">
                      <div className="flex items-center justify-between">
                        <h3 className="font-bold text-zinc-900 text-lg">{task.title}</h3>
                        <span className={cn(
                          "px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5",
                          task.status === 'urgent' ? "bg-red-100 text-red-700" : "bg-zinc-100 text-zinc-600"
                        )}>
                          {task.status === 'urgent' && <AlertCircle className="w-3 h-3" />}
                          {task.status === 'pending' && <Clock className="w-3 h-3" />}
                          {task.status}
                        </span>
                      </div>
                      {task.description && <p className="text-sm text-zinc-500">{task.description}</p>}
                      
                      <div className="flex flex-wrap items-center gap-4 mt-2">
                        <span className="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
                          <CalendarIcon className="w-3.5 h-3.5" />
                          Due: {format(new Date(task.nextDue), 'MMM d, yyyy')}
                        </span>
                        {task.expiryTime && (
                          <span className="text-xs font-medium text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md flex items-center gap-1.5">
                            <Timer className="w-3.5 h-3.5" />
                            Expires: {task.expiryTime}
                          </span>
                        )}
                        {workerLocation && task.latitude && task.longitude && (
                          <span className="text-xs font-medium text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5" />
                            {calculateDistance(workerLocation.lat, workerLocation.lng, task.latitude, task.longitude).toFixed(1)} km away
                          </span>
                        )}
                      </div>

                      <AnimatePresence>
                        {expandedTaskId === task.id && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="overflow-hidden pt-4 mt-4 border-t border-zinc-100"
                          >
                            <div className="grid sm:grid-cols-2 gap-4">
                              {task.address && (
                                <div className="space-y-1.5">
                                  <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Address</p>
                                  <div className="flex items-start gap-2 text-sm text-zinc-900 font-medium">
                                    <MapPin className="w-4 h-4 text-zinc-400 mt-0.5" />
                                    {task.address}
                                  </div>
                                </div>
                              )}
                              {task.contactDetails && (
                                <div className="space-y-1.5">
                                  <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Contact Details</p>
                                  <div className="flex items-start gap-2 text-sm text-zinc-900 font-medium">
                                    <Phone className="w-4 h-4 text-zinc-400 mt-0.5" />
                                    {task.contactDetails}
                                  </div>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleComplete(task);
                      }}
                      className="flex items-center justify-center gap-2 px-6 py-3 bg-emerald-600 text-white rounded-2xl hover:bg-emerald-700 transition-all text-sm font-bold shadow-lg shadow-emerald-600/20"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Mark Done
                    </button>
                    <button
                      className={cn(
                        "flex items-center justify-center gap-2 px-6 py-3 rounded-2xl transition-all text-sm font-bold",
                        expandedTaskId === task.id 
                          ? "bg-zinc-100 text-zinc-900" 
                          : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                      )}
                    >
                      {expandedTaskId === task.id ? 'Hide Details' : 'View Details'}
                    </button>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {filteredTasks.length === 0 && (
            <div className="p-12 border-2 border-dashed border-zinc-200 rounded-3xl text-center">
              <div className="inline-flex p-4 bg-zinc-50 rounded-full mb-4">
                <CheckCircle2 className="w-8 h-8 text-zinc-300" />
              </div>
              <h3 className="text-lg font-bold text-zinc-900">All caught up!</h3>
              <p className="text-zinc-500 text-sm mt-1">There are no pending tasks at the moment.</p>
            </div>
          )}
        </div>
      ) : (
        <div className="p-12 bg-white border border-zinc-200 rounded-[40px] text-center space-y-4">
          <div className="inline-flex p-6 bg-amber-50 rounded-full">
            <ShieldCheck className="w-12 h-12 text-amber-600" />
          </div>
          <div className="space-y-2">
            <h3 className="text-2xl font-black text-zinc-900">Verification Required</h3>
            <p className="text-zinc-500 max-w-sm mx-auto">
              To maintain platform security, all workers must have their credentials verified by our AI system before accessing tasks.
            </p>
          </div>
          <button
            onClick={() => setShowCertificates(true)}
            className="px-8 py-4 bg-zinc-900 text-white rounded-2xl font-bold hover:bg-zinc-800 transition-all shadow-lg shadow-zinc-900/20"
          >
            Complete Verification
          </button>
        </div>
      )}
    </div>
  );
};
