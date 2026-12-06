import React, { useState, useEffect, useCallback } from 'react';
import { 
  Activity, X, RefreshCw, CheckCircle2, AlertCircle, 
  Server, HardDrive, Cpu, ShieldCheck, Database, Zap, Bell, Clock, 
  ChevronDown, ChevronUp, ShieldAlert, Check
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient';

interface ComponentHealth {
  status: 'healthy' | 'degraded' | 'unhealthy';
  latencyMs?: number;
  lastHeartbeat?: string;
  statusCode?: number;
  error?: string;
}

interface ProcessInfo {
  id: number;
  name: string;
  status: string;
  restarts: number;
  uptimeSeconds: number;
  memoryMb: number;
  cpuPercent: number;
}

interface ErrorLogEntry {
  timestamp: string;
  level: string;
  logger: string;
  message: string;
  correlationId?: string;
  statusCode?: number;
  path?: string;
  method?: string;
  exception?: {
    type?: string;
    message?: string;
    stacktrace?: string[];
  };
}

interface MonitoringMetrics {
  status: 'HEALTHY' | 'DEGRADED' | 'OUTAGE';
  timestamp: string;
  components: {
    database?: ComponentHealth;
    redis?: ComponentHealth;
    dispatcher?: ComponentHealth;
    worker?: ComponentHealth;
    frontend?: ComponentHealth;
  };
  resources: {
    disk: {
      totalGb: number;
      usedGb: number;
      freeGb: number;
      percentUsed: number;
      status: 'healthy' | 'warning' | 'critical';
    };
    memory: {
      totalMb: number;
      freeMb: number;
      percentUsed: number;
      status: 'healthy' | 'warning' | 'critical';
    };
    loadAverage: number[];
    cpuCores: number;
  };
  ssl: {
    domain: string;
    issuer: string;
    expiresAt: string;
    daysRemaining: number;
    status: 'valid' | 'expiring_soon' | 'expired' | 'error';
    verifiedVia?: string;
  };
  processes: ProcessInfo[];
  jobMetrics: {
    outbox: {
      pending: number;
      dispatching: number;
      dispatched: number;
      completed: number;
      failed: number;
    };
    scheduledBlogs: {
      scheduledCount: number;
    };
  };
  recentErrors: ErrorLogEntry[];
  environment: string;
}

interface SystemHealthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SystemHealthModal: React.FC<SystemHealthModalProps> = ({ isOpen, onClose }) => {
  const [metrics, setMetrics] = useState<MonitoringMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isTestingAlert, setIsTestingAlert] = useState(false);
  const [testAlertResult, setTestAlertResult] = useState<string | null>(null);
  const [expandedErrorIndex, setExpandedErrorIndex] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'processes' | 'logs'>('overview');

  const fetchMetrics = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await apiClient<MonitoringMetrics>('/api/v1/dashboard/system-status');
      setMetrics(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch monitoring telemetry.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      fetchMetrics();
      const interval = setInterval(fetchMetrics, 30000);
      return () => clearInterval(interval);
    }
  }, [isOpen, fetchMetrics]);

  // Handle ESC key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleTriggerTestAlert = async () => {
    setIsTestingAlert(true);
    setTestAlertResult(null);
    try {
      await apiClient('/api/v1/dashboard/alerts/test', { method: 'POST' });
      setTestAlertResult('Test alert logged to alerts.log audit file and webhook successfully.');
      setTimeout(() => setTestAlertResult(null), 6000);
    } catch (err: any) {
      setTestAlertResult(`Failed to trigger alert: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsTestingAlert(false);
    }
  };

  if (!isOpen) return null;

  const formatUptime = (seconds: number) => {
    if (!seconds) return '0s';
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m ${seconds % 60}s`;
  };

  const getStatusColor = (status?: string) => {
    switch (status) {
      case 'healthy':
      case 'HEALTHY':
      case 'valid':
      case 'online':
        return 'text-emerald-700 bg-emerald-50 border-emerald-300';
      case 'warning':
      case 'expiring_soon':
      case 'degraded':
      case 'DEGRADED':
        return 'text-amber-700 bg-amber-50 border-amber-300';
      case 'critical':
      case 'expired':
      case 'unhealthy':
      case 'OUTAGE':
      case 'stopped':
      case 'errored':
        return 'text-rose-700 bg-rose-50 border-rose-300';
      default:
        return 'text-slate-700 bg-slate-50 border-slate-300';
    }
  };

  const renderBadge = (status?: string, label?: string) => (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${getStatusColor(status)}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${
        status === 'healthy' || status === 'HEALTHY' || status === 'valid' || status === 'online'
          ? 'bg-emerald-500 animate-pulse'
          : status === 'warning' || status === 'expiring_soon' || status === 'degraded' || status === 'DEGRADED'
          ? 'bg-amber-500'
          : 'bg-rose-500'
      }`} />
      {label || status || 'Unknown'}
    </span>
  );

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-health-modal-title"
    >
      <div className="relative w-full max-w-5xl max-h-[92vh] flex flex-col bg-[#FAF7F2] rounded-3xl shadow-[8px_8px_24px_#C8C2B7,-8px_-8px_24px_#FFFFFF] border border-white/80 overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5DFD3]/80 bg-[#FAF7F2]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#FAF7F2] shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] border border-white/70">
              <Activity className="w-5 h-5 text-[#DC95FF]" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 id="system-health-modal-title" className="text-lg font-extrabold text-slate-900">
                  System Health & Telemetry
                </h2>
                {metrics && renderBadge(metrics.status)}
              </div>
              <p className="text-xs text-slate-500 font-medium">
                Live multi-tier monitoring: VPS infrastructure, database, queues & SSL certificate
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchMetrics}
              disabled={isLoading}
              title="Refresh telemetry"
              className="p-2 rounded-xl bg-[#FAF7F2] text-slate-700 shadow-[3px_3px_6px_#E5DFD3,-3px_-3px_6px_#FFFFFF] hover:shadow-[4px_4px_8px_#E5DFD3,-4px_-4px_8px_#FFFFFF] active:shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#DC95FF]' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close modal (Esc)"
              className="p-2 rounded-xl bg-[#FAF7F2] text-slate-700 shadow-[3px_3px_6px_#E5DFD3,-3px_-3px_6px_#FFFFFF] hover:shadow-[4px_4px_8px_#E5DFD3,-4px_-4px_8px_#FFFFFF] active:shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] transition-all"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 px-6 pt-3 pb-1 border-b border-[#E5DFD3]/60 bg-[#FAF7F2]">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'overview'
                ? 'bg-[#FAF7F2] text-slate-900 shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] border border-white/60'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Subsystems & Telemetry
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('processes')}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'processes'
                ? 'bg-[#FAF7F2] text-slate-900 shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] border border-white/60'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            PM2 Services ({metrics?.processes?.length || 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'logs'
                ? 'bg-[#FAF7F2] text-slate-900 shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] border border-white/60'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Error Logs ({metrics?.recentErrors?.length || 0})
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {testAlertResult && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>{testAlertResult}</span>
              </div>
              <button
                type="button"
                onClick={() => setTestAlertResult(null)}
                className="text-emerald-700 font-bold hover:text-emerald-900"
              >
                ×
              </button>
            </div>
          )}

          {activeTab === 'overview' && metrics && (
            <>
              {/* Top Subsystem Status Grid */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                  Core Subsystems & Probes
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  
                  {/* Database */}
                  <div className="p-4 rounded-2xl bg-[#FAF7F2] shadow-[4px_4px_10px_#E5DFD3,-4px_-4px_10px_#FFFFFF] border border-white/80">
                    <div className="flex items-center justify-between mb-2">
                      <div className="p-2 rounded-xl bg-[#FAF7F2] shadow-[inset_1.5px_1.5px_3px_#E5DFD3,inset_-1.5px_-1.5px_3px_#FFFFFF]">
                        <Database className="w-4 h-4 text-blue-600" />
                      </div>
                      {renderBadge(metrics.components.database?.status)}
                    </div>
                    <div className="text-sm font-extrabold text-slate-800">PostgreSQL</div>
                    <div className="text-xs text-slate-500 mt-1">
                      Latency: <span className="font-bold text-slate-700">{metrics.components.database?.latencyMs ?? '—'} ms</span>
                    </div>
                  </div>

                  {/* Redis */}
                  <div className="p-4 rounded-2xl bg-[#FAF7F2] shadow-[4px_4px_10px_#E5DFD3,-4px_-4px_10px_#FFFFFF] border border-white/80">
                    <div className="flex items-center justify-between mb-2">
                      <div className="p-2 rounded-xl bg-[#FAF7F2] shadow-[inset_1.5px_1.5px_3px_#E5DFD3,inset_-1.5px_-1.5px_3px_#FFFFFF]">
                        <Zap className="w-4 h-4 text-rose-500" />
                      </div>
                      {renderBadge(metrics.components.redis?.status)}
                    </div>
                    <div className="text-sm font-extrabold text-slate-800">Redis Cache</div>
                    <div className="text-xs text-slate-500 mt-1">
                      Latency: <span className="font-bold text-slate-700">{metrics.components.redis?.latencyMs ?? '—'} ms</span>
                    </div>
                  </div>

                  {/* Dispatcher */}
                  <div className="p-4 rounded-2xl bg-[#FAF7F2] shadow-[4px_4px_10px_#E5DFD3,-4px_-4px_10px_#FFFFFF] border border-white/80">
                    <div className="flex items-center justify-between mb-2">
                      <div className="p-2 rounded-xl bg-[#FAF7F2] shadow-[inset_1.5px_1.5px_3px_#E5DFD3,inset_-1.5px_-1.5px_3px_#FFFFFF]">
                        <Clock className="w-4 h-4 text-purple-600" />
                      </div>
                      {renderBadge(metrics.components.dispatcher?.status)}
                    </div>
                    <div className="text-sm font-extrabold text-slate-800">Dispatcher</div>
                    <div className="text-xs text-slate-500 mt-1">
                      Heartbeat: <span className="font-bold text-slate-700">Active (5s)</span>
                    </div>
                  </div>

                  {/* Background Worker */}
                  <div className="p-4 rounded-2xl bg-[#FAF7F2] shadow-[4px_4px_10px_#E5DFD3,-4px_-4px_10px_#FFFFFF] border border-white/80">
                    <div className="flex items-center justify-between mb-2">
                      <div className="p-2 rounded-xl bg-[#FAF7F2] shadow-[inset_1.5px_1.5px_3px_#E5DFD3,inset_-1.5px_-1.5px_3px_#FFFFFF]">
                        <Server className="w-4 h-4 text-emerald-600" />
                      </div>
                      {renderBadge(metrics.components.worker?.status)}
                    </div>
                    <div className="text-sm font-extrabold text-slate-800">Celery Worker</div>
                    <div className="text-xs text-slate-500 mt-1">
                      Heartbeat: <span className="font-bold text-slate-700">Active (5s)</span>
                    </div>
                  </div>

                  {/* Frontend */}
                  <div className="p-4 rounded-2xl bg-[#FAF7F2] shadow-[4px_4px_10px_#E5DFD3,-4px_-4px_10px_#FFFFFF] border border-white/80">
                    <div className="flex items-center justify-between mb-2">
                      <div className="p-2 rounded-xl bg-[#FAF7F2] shadow-[inset_1.5px_1.5px_3px_#E5DFD3,inset_-1.5px_-1.5px_3px_#FFFFFF]">
                        <HardDrive className="w-4 h-4 text-amber-600" />
                      </div>
                      {renderBadge(metrics.components.frontend?.status)}
                    </div>
                    <div className="text-sm font-extrabold text-slate-800">React SSR/SPA</div>
                    <div className="text-xs text-slate-500 mt-1">
                      Latency: <span className="font-bold text-slate-700">{metrics.components.frontend?.latencyMs ?? '—'} ms</span>
                    </div>
                  </div>

                </div>
              </div>

              {/* Infrastructure Resources & SSL Row */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                
                {/* Disk Storage */}
                <div className="p-5 rounded-3xl bg-[#FAF7F2] shadow-[5px_5px_12px_#E5DFD3,-5px_-5px_12px_#FFFFFF] border border-white/80">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-slate-700" />
                      <span className="text-xs font-bold text-slate-700">Disk Storage</span>
                    </div>
                    {renderBadge(metrics.resources.disk.status)}
                  </div>
                  <div className="text-2xl font-black text-slate-900 mb-1">
                    {metrics.resources.disk.percentUsed}%
                  </div>
                  <div className="text-xs text-slate-500 mb-3">
                    Used: {metrics.resources.disk.usedGb} GB / Free: {metrics.resources.disk.freeGb} GB (Total: {metrics.resources.disk.totalGb} GB)
                  </div>
                  <div className="w-full bg-[#E5DFD3] rounded-full h-2.5 overflow-hidden shadow-inner">
                    <div 
                      className={`h-2.5 rounded-full transition-all duration-500 ${
                        metrics.resources.disk.percentUsed > 85 ? 'bg-rose-500' : 'bg-[#DC95FF]'
                      }`}
                      style={{ width: `${Math.min(100, metrics.resources.disk.percentUsed)}%` }}
                    />
                  </div>
                </div>

                {/* System Memory */}
                <div className="p-5 rounded-3xl bg-[#FAF7F2] shadow-[5px_5px_12px_#E5DFD3,-5px_-5px_12px_#FFFFFF] border border-white/80">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-slate-700" />
                      <span className="text-xs font-bold text-slate-700">System Memory</span>
                    </div>
                    {renderBadge(metrics.resources.memory.status)}
                  </div>
                  <div className="text-2xl font-black text-slate-900 mb-1">
                    {metrics.resources.memory.percentUsed}%
                  </div>
                  <div className="text-xs text-slate-500 mb-3">
                    Free: {metrics.resources.memory.freeMb} MB / Total: {metrics.resources.memory.totalMb} MB
                  </div>
                  <div className="w-full bg-[#E5DFD3] rounded-full h-2.5 overflow-hidden shadow-inner">
                    <div 
                      className={`h-2.5 rounded-full transition-all duration-500 ${
                        metrics.resources.memory.percentUsed > 85 ? 'bg-rose-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, metrics.resources.memory.percentUsed)}%` }}
                    />
                  </div>
                </div>

                {/* SSL Certificate */}
                <div className="p-5 rounded-3xl bg-[#FAF7F2] shadow-[5px_5px_12px_#E5DFD3,-5px_-5px_12px_#FFFFFF] border border-white/80">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-slate-700" />
                      <span className="text-xs font-bold text-slate-700">SSL Certificate</span>
                    </div>
                    {renderBadge(metrics.ssl.status, `${metrics.ssl.daysRemaining} days left`)}
                  </div>
                  <div className="text-lg font-bold text-slate-900 truncate">
                    {metrics.ssl.domain}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Issuer: <span className="font-semibold text-slate-700">{metrics.ssl.issuer}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Expires: <span className="font-semibold text-slate-700">{new Date(metrics.ssl.expiresAt).toLocaleDateString()}</span>
                  </div>
                </div>

              </div>

              {/* Watchdog & Alert Drill Action Card */}
              <div className="p-5 rounded-3xl bg-[#FAF7F2] shadow-[5px_5px_12px_#E5DFD3,-5px_-5px_12px_#FFFFFF] border border-white/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-2xl bg-[#FAF7F2] shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF]">
                    <Bell className="w-5 h-5 text-amber-500" />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900">
                      External Watchdog & Alert Pipeline
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Independent probe active on Oracle Cloud VPS (129.225.86.100). Test notification delivery to audit logs and webhook.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleTriggerTestAlert}
                  disabled={isTestingAlert}
                  className="px-4 py-2.5 rounded-2xl bg-[#FAF7F2] text-xs font-bold text-slate-800 shadow-[4px_4px_8px_#E5DFD3,-4px_-4px_8px_#FFFFFF] hover:shadow-[6px_6px_12px_#E5DFD3,-6px_-6px_12px_#FFFFFF] active:shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 shrink-0"
                >
                  {isTestingAlert ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#DC95FF]" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                  )}
                  <span>Test Alert Pipeline</span>
                </button>
              </div>
            </>
          )}

          {activeTab === 'processes' && metrics && (
            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                PM2 Supervised Production Processes
              </h3>
              <div className="rounded-2xl border border-[#E5DFD3] bg-[#FAF7F2] overflow-x-auto shadow-sm">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5DFD3] bg-slate-100/60 text-slate-700 font-bold">
                      <th className="py-2.5 px-3">PID</th>
                      <th className="py-2.5 px-3">Process Name</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Uptime</th>
                      <th className="py-2.5 px-3">Restarts</th>
                      <th className="py-2.5 px-3">Memory</th>
                      <th className="py-2.5 px-3">CPU</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFD3]">
                    {metrics.processes.map((proc) => (
                      <tr key={proc.name} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-2.5 px-3 font-mono text-slate-500">#{proc.id}</td>
                        <td className="py-2.5 px-3 font-bold text-slate-800">{proc.name}</td>
                        <td className="py-2.5 px-3">{renderBadge(proc.status)}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-600">{formatUptime(proc.uptimeSeconds)}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-700">{proc.restarts}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-600">{proc.memoryMb} MB</td>
                        <td className="py-2.5 px-3 font-medium text-slate-600">{proc.cpuPercent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'logs' && metrics && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Recent Error Log Audit (logs/error.log)
                </h3>
                <span className="text-xs text-slate-500 font-medium">
                  {metrics.recentErrors.length === 0 ? 'No active errors reported' : `${metrics.recentErrors.length} recent error events`}
                </span>
              </div>

              {metrics.recentErrors.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#FAF7F2] shadow-[inset_2px_2px_4px_#E5DFD3,inset_-2px_-2px_4px_#FFFFFF] border border-white/60 text-center">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                  <p className="text-sm font-bold text-slate-800">Clean Application Logs</p>
                  <p className="text-xs text-slate-500 mt-1">
                    No uncaught exceptions or error events in recent application cycles.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {metrics.recentErrors.map((log, idx) => {
                    const isExpanded = expandedErrorIndex === idx;
                    return (
                      <div 
                        key={idx}
                        className="rounded-2xl border border-rose-200 bg-white p-3.5 shadow-sm text-xs font-mono space-y-1.5"
                      >
                        <div 
                          className="flex items-center justify-between cursor-pointer select-none"
                          onClick={() => setExpandedErrorIndex(isExpanded ? null : idx)}
                        >
                          <div className="flex items-center gap-2 overflow-hidden">
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800">
                              {log.level}
                            </span>
                            <span className="text-slate-400 text-[11px] truncate">
                              {log.timestamp}
                            </span>
                            <span className="font-bold text-slate-800 truncate">
                              {log.message}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {log.correlationId && (
                              <span className="text-[10px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-600 font-mono">
                                id:{log.correlationId.slice(0, 8)}
                              </span>
                            )}
                            {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] space-y-1 text-slate-600">
                            <div><strong className="text-slate-800">Logger:</strong> {log.logger}</div>
                            {log.path && <div><strong className="text-slate-800">Route:</strong> {log.method} {log.path} ({log.statusCode})</div>}
                            {log.correlationId && <div><strong className="text-slate-800">Correlation ID:</strong> {log.correlationId}</div>}
                            {log.exception?.stacktrace && (
                              <div className="mt-2">
                                <strong className="text-slate-800">Stack Trace:</strong>
                                <pre className="p-2.5 mt-1 rounded-xl bg-slate-900 text-slate-200 text-[10px] overflow-x-auto whitespace-pre leading-relaxed">
                                  {log.exception.stacktrace.join('\n')}
                                </pre>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-[#E5DFD3]/80 bg-[#FAF7F2] flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Host: 3.109.122.74 (Production) | Watchdog: 129.225.86.100 (Oracle)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-[#FAF7F2] font-bold text-slate-700 shadow-[2px_2px_4px_#E5DFD3,-2px_-2px_4px_#FFFFFF] hover:text-slate-900"
          >
            Dismiss
          </button>
        </div>

      </div>
    </div>
  );
};
export default SystemHealthModal;
