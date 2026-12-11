import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { SkeletonCard, ErrorState } from '../components/UIComponents';
import {
  TrendingUp, Users, Calendar, AlertTriangle,
  CreditCard, Sparkles, UserPlus, FileText, ArrowUpRight,
  MapPin, Phone, Star, X, Clock, ChevronLeft,
  DollarSign, ShoppingBag, Activity, BarChart3,
  Zap, PlusCircle, Receipt, UserCheck, Package,
  ArrowUp, ArrowDown, Minus, Bell, CheckCircle2, XCircle,
  ClipboardList, RefreshCw
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  RevenueExpenseChart,
  MonthlyProfitChart,
  AppointmentTrendChart,
  CustomerGrowthChart,
  PopularServicesDonut
} from '../components/DashboardCharts';
import StaffDashboard from '../components/StaffDashboard';
import AnimatedNumber from '../components/AnimatedNumber';
import { formatCurrency, formatPercent, formatNumber } from '../utils/formatters';
import { getTodayDateStr, isPastDateTime } from '../utils/dateValidation';

// ─── KPI CARD COMPONENT ──────────────────────────────────────────────────────
const KpiCard = ({
  title,
  value,
  subtitle,
  icon: Icon,
  iconColor = 'var(--text-muted)',
  valueColor,
  comparison,
  statusTag,
  variant = 'standard',
  semanticState = 'default',
  delay = 0
}) => {
  const cardClasses = [
    'dash-kpi-card',
    variant === 'featured' ? 'dash-kpi-card--featured' : '',
    semanticState === 'warn' ? 'dash-kpi-card--warn' : '',
    semanticState === 'danger' ? 'dash-kpi-card--danger' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={cardClasses} style={{ animationDelay: `${delay}ms` }}>
      <div className="dash-kpi-header">
        <span className="dash-kpi-title">{title}</span>
        {Icon && <Icon size={15} className="dash-kpi-icon-inline" style={{ color: iconColor }} aria-hidden="true" />}
      </div>

      <div className="dash-kpi-value" style={valueColor ? { color: valueColor } : undefined}>
        {value}
      </div>

      <div className="dash-kpi-meta">
        {comparison && (
          <div className={`dash-kpi-comparison ${comparison.direction || 'neutral'}`}>
            {comparison.direction === 'up' && <ArrowUp size={12} aria-hidden="true" />}
            {comparison.direction === 'down' && <ArrowDown size={12} aria-hidden="true" />}
            <span>{comparison.label}</span>
          </div>
        )}
        {statusTag && (
          <div className={`dash-kpi-status ${statusTag.tone || 'neutral'}`}>
            <span>{statusTag.label}</span>
          </div>
        )}
        {subtitle && <div className="dash-kpi-subtitle">{subtitle}</div>}
      </div>
    </div>
  );
};

// ─── SECTION HEADER ──────────────────────────────────────────────────────────
const SectionHeader = ({ icon: Icon, title, action, actionLabel, actionIcon: ActionIcon, as: Tag = 'h2' }) => (
  <div className="dash-section-header">
    <div className="dash-section-title">
      {Icon && <Icon size={18} aria-hidden="true" style={{ color: 'var(--gold-primary)' }} />}
      <Tag className="dash-section-heading">{title}</Tag>
    </div>
    {action && (
      <button 
        type="button" 
        className="dash-section-action" 
        onClick={action}
        aria-label={`${actionLabel} for ${title}`}
      >
        {actionLabel} {ActionIcon && <ActionIcon size={12} aria-hidden="true" />}
      </button>
    )}
  </div>
);

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN DASHBOARD COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════
const Dashboard = ({ setActivePage }) => {
  const {
    currentUser, currentBranch, tenantFilter, db,
    updateAppointmentStatus, addAppointment, addNotification, addToast,
    fetchDashboardStats, hasPermission, PERMISSIONS, workspaceReady = true
  } = useApp();

  // Exploration / Client States
  const [activeTab, setActiveTab] = useState('my-desk');
  const [selectedSalon, setSelectedSalon] = useState(null);
  const [selectedService, setSelectedService] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showBookingModal, setShowBookingModal] = useState(false);

  // Live Backend Stats State
  const [backendStats, setBackendStats] = useState(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState(null);
  const lastBranchIdRef = useRef(currentBranch?._id || null);
  const requestSeqRef = useRef(0);
  const inFlightStatsRef = useRef({ key: null, promise: null });
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const canViewDashboardStats = Boolean(
    currentUser &&
    !['CLIENT', 'STAFF', 'SUPER_ADMIN'].includes(currentUser.role) &&
    (typeof hasPermission !== 'function' || hasPermission(PERMISSIONS?.REPORTS_VIEW))
  );

  // Booking Form States
  const [bookingBranchId, setBookingBranchId] = useState('');
  const [bookingStaffId, setBookingStaffId] = useState('');
  const [bookingDate, setBookingDate] = useState('');
  const [bookingTime, setBookingTime] = useState('10:00');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState('');

  const loadStats = useCallback(async (isManual = false) => {
    if (!canViewDashboardStats || !fetchDashboardStats) {
      if (mountedRef.current) {
        setLoadingStats(false);
        setStatsError(null);
      }
      return;
    }

    // Wait for workspace initialization (auth + active branch resolution) before firing initial stats request
    if (!workspaceReady) {
      if (mountedRef.current) {
        setLoadingStats(true);
      }
      return;
    }

    const nextBranchId = currentBranch?._id || null;
    const branchKey = nextBranchId ? String(nextBranchId) : 'all';

    // Deduplicate identical requests already in-flight (different branch requests still proceed cleanly)
    if (!isManual && inFlightStatsRef.current.key === branchKey && inFlightStatsRef.current.promise) {
      return inFlightStatsRef.current.promise;
    }

    if (lastBranchIdRef.current !== nextBranchId) {
      lastBranchIdRef.current = nextBranchId;
      if (mountedRef.current) {
        setBackendStats(null);
        setStatsError(null);
      }
    } else if (isManual && mountedRef.current) {
      setStatsError(null);
    }

    const reqId = ++requestSeqRef.current;
    if (mountedRef.current) setLoadingStats(true);

    const reqPromise = (async () => {
      try {
        const res = await fetchDashboardStats(nextBranchId);
        // Ignore stale responses if a newer branch switch or manual refresh was dispatched
        if (!mountedRef.current || reqId !== requestSeqRef.current) return;

        if (res && res.__error) {
          setStatsError(res.message || 'Failed to load dashboard statistics.');
          setBackendStats(null);
        } else if (res) {
          setBackendStats(res);
          setStatsError(null);
        } else {
          setBackendStats(null);
          setStatsError(null);
        }
      } finally {
        if (inFlightStatsRef.current.key === branchKey && reqId === requestSeqRef.current) {
          inFlightStatsRef.current = { key: null, promise: null };
        }
        if (mountedRef.current && reqId === requestSeqRef.current) {
          setLoadingStats(false);
        }
      }
    })();

    inFlightStatsRef.current = { key: branchKey, promise: reqPromise };
    return reqPromise;
  }, [workspaceReady, canViewDashboardStats, currentBranch?._id, fetchDashboardStats]);

  // Fetch live stats ONLY after workspace init or when active branch changes
  useEffect(() => {
    loadStats(false);
  }, [loadStats]);

  // Filter entities by tenant (salonId) and active branch
  const salonInvoices = tenantFilter(db.invoices || []);
  const salonAppointments = tenantFilter(db.appointments || []);
  const salonExpenses = tenantFilter(db.expenses || []);
  const salonCustomers = tenantFilter(db.customers || []);
  const salonProducts = tenantFilter(db.products || []).filter(p => !p.isArchived);
  const salonStaff = tenantFilter(db.staff || []);
  const salonBranches = tenantFilter(db.branches || []);

  // Branch filter helper: strict branch match when multi-branch, allow shared records without branchId (e.g. products)
  const matchBranch = (itemBranchId, { allowSharedWithoutBranch = false } = {}) => {
    if (!currentBranch?._id) return true;
    if (!itemBranchId) return allowSharedWithoutBranch || salonBranches.length <= 1;
    const a = typeof itemBranchId === 'object' ? itemBranchId?._id : itemBranchId;
    return String(a) === String(currentBranch._id);
  };
  const branchInvoices = salonInvoices.filter(i => matchBranch(i.branchId));
  const branchAppointments = salonAppointments.filter(a => matchBranch(a.branchId));
  const branchExpenses = salonExpenses.filter(e => matchBranch(e.branchId));
  const branchStaff = salonStaff.filter(s => matchBranch(s.branchId));
  const branchProducts = salonProducts.filter(p => matchBranch(p.branchId, { allowSharedWithoutBranch: true }));

  // Date ranges (preserving UTC-midnight calendar dates stored as YYYY-MM-DDT00:00:00.000Z)
  const now = new Date();
  const currentMonthName = now.toLocaleString('default', { month: 'long' });
  const toLocalYmd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const getCalendarYmd = (dateVal) => {
    if (!dateVal) return null;
    if (typeof dateVal === 'string') {
      const trimmed = dateVal.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
      if (/^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z?$/i.test(trimmed)) return trimmed.slice(0, 10);
    }
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return null;
    if (d.toISOString().endsWith('T00:00:00.000Z')) return d.toISOString().slice(0, 10);
    return toLocalYmd(d);
  };
  const todayYmd = toLocalYmd(now);
  const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayYmd = toLocalYmd(yesterdayDate);
  const thisMonthPrefix = todayYmd.slice(0, 7);
  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthPrefix = `${lastMonthDate.getFullYear()}-${String(lastMonthDate.getMonth() + 1).padStart(2, '0')}`;

  const isToday = (dateVal) => getCalendarYmd(dateVal) === todayYmd;
  const isYesterday = (dateVal) => getCalendarYmd(dateVal) === yesterdayYmd;
  const isThisMonth = (dateVal) => {
    const ymd = getCalendarYmd(dateVal);
    return Boolean(ymd && ymd.startsWith(thisMonthPrefix));
  };
  const isLastMonth = (dateVal) => {
    const ymd = getCalendarYmd(dateVal);
    return Boolean(ymd && ymd.startsWith(lastMonthPrefix));
  };

  // ────────────────────────────────────────────────────────────────────────────
  // CALCULATIONS (AUTHORITATIVE P&L WITH LIVE BACKEND PARITY)
  // ────────────────────────────────────────────────────────────────────────────
  // Helper to compute utility & material expenses used in services and retail products
  const getInvoiceMaterialAndProductCosts = (invList) => {
    let cost = 0;
    (invList || []).forEach(inv => {
      if (inv.paymentStatus !== 'Refunded' && inv.status !== 'Cancelled') {
        (inv.services || []).forEach(item => {
          const srv = (db.services || []).find(s => String(s._id) === String(item.serviceId) || s.name === item.name);
          if (srv) {
            let srvCost = Number(srv.materialCost) || 0;
            if (srvCost === 0 && Array.isArray(srv.requiredProducts) && srv.requiredProducts.length > 0) {
              srv.requiredProducts.forEach(rp => {
                const p = (db.products || []).find(prod => String(prod._id) === String(rp.productId) || prod.name === rp.productName);
                if (p) srvCost += (Number(p.purchasePrice) || 0) * (Number(rp.quantity) || 1);
              });
            }
            cost += srvCost * (Number(item.quantity) || 1);
          }
        });
        (inv.products || []).forEach(item => {
          const prod = (db.products || []).find(p => String(p._id) === String(item.productId) || p.name === item.name);
          if (prod) {
            cost += (Number(prod.purchasePrice) || 0) * (Number(item.quantity) || 1);
          }
        });
      }
    });
    return cost;
  };

  // Helper to match backend net sales revenue formula (item gross - discount; excl. GST) and billed tax
  const getInvoiceItemGross = (inv) => {
    let gross = 0;
    (inv.services || []).forEach(s => { gross += (Number(s.price) || 0) * (Number(s.quantity) || 1); });
    (inv.products || []).forEach(p => { gross += (Number(p.price) || 0) * (Number(p.quantity) || 1); });
    return gross;
  };
  const getInvoiceNetSales = (inv) => {
    const itemGross = getInvoiceItemGross(inv);
    const gross = itemGross || Number(inv.finalAmount) || 0;
    return Math.max(0, gross - (Number(inv.discount) || 0));
  };
  const getInvoiceTaxAmount = (inv) => {
    const itemGross = getInvoiceItemGross(inv);
    return itemGross > 0 && Number(inv.tax) > 0 ? Math.round(itemGross * (Number(inv.tax) / 100)) : 0;
  };
  const getInvoiceStaffCommission = (inv) => {
    if (!inv?.staffId) return 0;
    const sid = typeof inv.staffId === 'object' ? inv.staffId?._id : inv.staffId;
    const stMember = salonStaff.find(s => String(s._id) === String(sid));
    const commPct = stMember ? (Number(stMember.commissionPercentage) || 10) : 10;
    const srvRev = (inv.services || []).reduce((s, i) => s + ((Number(i.price) || 0) * (Number(i.quantity) || 1)), 0);
    return (srvRev * commPct) / 100;
  };

  const todayInvoices = branchInvoices.filter(i => isToday(i.createdAt || i.date) && i.paymentStatus !== 'Refunded' && i.status !== 'Cancelled');
  const todayRefundTotal = branchInvoices
    .filter(i => isToday(i.createdAt || i.date) && (i.paymentStatus === 'Refunded' || i.status === 'Cancelled'))
    .reduce((sum, i) => sum + (Number(i.finalAmount) || 0), 0);
  const localTodayNetSales = Math.max(0, todayInvoices.reduce((sum, i) => sum + getInvoiceNetSales(i), 0) - todayRefundTotal);
  const localTodayBilled = todayInvoices.reduce((sum, i) => sum + (Number(i.finalAmount) || 0), 0);
  const localTodayTax = todayInvoices.reduce((sum, i) => sum + getInvoiceTaxAmount(i), 0);
  const localTodayCommissions = Math.round(todayInvoices.reduce((sum, i) => sum + getInvoiceStaffCommission(i), 0));

  const monthlyInvoices = branchInvoices.filter(i => isThisMonth(i.createdAt || i.date) && i.paymentStatus !== 'Refunded' && i.status !== 'Cancelled');
  const monthlyRefundTotal = branchInvoices
    .filter(i => isThisMonth(i.createdAt || i.date) && (i.paymentStatus === 'Refunded' || i.status === 'Cancelled'))
    .reduce((sum, i) => sum + (Number(i.finalAmount) || 0), 0);
  const localMonthlyNetSales = Math.max(0, monthlyInvoices.reduce((sum, i) => sum + getInvoiceNetSales(i), 0) - monthlyRefundTotal);
  const localMonthlyBilled = monthlyInvoices.reduce((sum, i) => sum + (Number(i.finalAmount) || 0), 0);

  const todayRevenue = backendStats?.todayRevenue !== undefined ? backendStats.todayRevenue : localTodayNetSales;
  const todayBilledRevenue = backendStats?.todayBilledRevenue !== undefined ? backendStats.todayBilledRevenue : localTodayBilled;
  const todayTax = backendStats?.todayTax !== undefined ? backendStats.todayTax : localTodayTax;
  const todayPaidInvoicesCount = backendStats?.todayInvoices !== undefined ? backendStats.todayInvoices : todayInvoices.length;

  const monthlyRevenue = backendStats?.monthlyRevenue !== undefined ? backendStats.monthlyRevenue : localMonthlyNetSales;
  const monthlyBilledRevenue = backendStats?.monthlyBilledRevenue !== undefined ? backendStats.monthlyBilledRevenue : localMonthlyBilled;

  const todayMaterialCost = backendStats?.todayMaterialCost !== undefined
    ? backendStats.todayMaterialCost
    : getInvoiceMaterialAndProductCosts(todayInvoices);

  const localTodayOperatingExpenses = branchExpenses.filter(e => isToday(e.date || e.createdAt)).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const todayOperatingExpenses = backendStats?.todayOperatingExpenses !== undefined
    ? backendStats.todayOperatingExpenses
    : localTodayOperatingExpenses;

  const todayExpenses = backendStats?.todayExpenses !== undefined
    ? backendStats.todayExpenses
    : (todayOperatingExpenses + todayMaterialCost);

  const todayCommissions = backendStats?.todayCommissions !== undefined
    ? backendStats.todayCommissions
    : localTodayCommissions;

  const monthlyMaterialCost = backendStats?.monthlyMaterialCost !== undefined
    ? backendStats.monthlyMaterialCost
    : getInvoiceMaterialAndProductCosts(monthlyInvoices);

  const localMonthlyOperatingExpenses = branchExpenses.filter(e => isThisMonth(e.date || e.createdAt)).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const monthlyOperatingExpenses = backendStats?.monthlyOperatingExpenses !== undefined
    ? backendStats.monthlyOperatingExpenses
    : localMonthlyOperatingExpenses;

  const monthlyExpenses = backendStats?.monthlyExpenses !== undefined
    ? backendStats.monthlyExpenses
    : (monthlyOperatingExpenses + monthlyMaterialCost);

  const todayProfit = backendStats?.todayProfit !== undefined
    ? backendStats.todayProfit
    : (todayRevenue - todayExpenses - todayCommissions);

  const netProfit = backendStats?.netProfit !== undefined
    ? backendStats.netProfit
    : (monthlyRevenue - monthlyExpenses);

  const profitMargin = backendStats?.profitMargin !== undefined
    ? backendStats.profitMargin
    : (monthlyRevenue > 0 ? Number(((netProfit / monthlyRevenue) * 100).toFixed(1)) : 0);

  // Today's Appointments (valid scheduled for today excluding Cancelled), Completed today, and Upcoming
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const parseLocalApptMinutes = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string') return null;
    const m24 = timeStr.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (m24) return Number(m24[1]) * 60 + Number(m24[2]);
    return null;
  };
  const todayValidAppointments = branchAppointments.filter(a => {
    if (!isToday(a.date)) return false;
    return String(a.status || '').trim().toLowerCase() !== 'cancelled';
  });
  const localTodayCompletedCount = todayValidAppointments.filter(a => String(a.status || '').trim().toLowerCase() === 'completed').length;
  const localUpcomingCount = branchAppointments.filter(a => {
    const st = String(a.status || '').trim().toLowerCase();
    if (st === 'cancelled' || st === 'completed') return false;
    const ymd = getCalendarYmd(a.date);
    if (!ymd) return false;
    if (ymd > todayYmd) return true;
    if (ymd === todayYmd) {
      const mins = parseLocalApptMinutes(a.time);
      return mins === null || mins >= nowMinutes;
    }
    return false;
  }).length;
  const todayAppointmentCount = backendStats?.todayAppointments !== undefined ? backendStats.todayAppointments : todayValidAppointments.length;
  const todayCompletedCount = backendStats?.todayCompletedAppointments !== undefined ? backendStats.todayCompletedAppointments : localTodayCompletedCount;
  const upcomingAppointmentCount = backendStats?.upcomingAppointments !== undefined ? backendStats.upcomingAppointments : localUpcomingCount;

  // Total Customers
  const totalCustomers = backendStats?.totalCustomers !== undefined ? backendStats.totalCustomers : salonCustomers.length;

  // New Customers (this month)
  const localNewCustomersThisMonth = salonCustomers.filter(c => isThisMonth(c.createdAt)).length;
  const newCustomersThisMonth = backendStats?.newCustomersThisMonth !== undefined
    ? backendStats.newCustomersThisMonth
    : localNewCustomersThisMonth;

  // Active Staff
  const scopedStaffRosterCount = branchStaff.length;
  const activeStaffCount = backendStats?.activeStaffCount !== undefined
    ? backendStats.activeStaffCount
    : branchStaff.filter(s => s.status === 'Active' || !s.status).length;

  // Stock Warnings (branch-aware while preserving salon-wide shared inventory)
  const lowStockAlerts = branchProducts.filter(p => p.quantity <= (p.lowStockThreshold || 5));
  const lowStockAlertCount = backendStats?.lowStockAlerts !== undefined ? backendStats.lowStockAlerts : lowStockAlerts.length;

  // Active Memberships
  const localActiveMemberships = salonCustomers.filter(c => c.membershipLevel && c.membershipLevel !== 'None').length;
  const activeMembershipsCount = backendStats?.activeMemberships !== undefined
    ? backendStats.activeMemberships
    : localActiveMemberships;

  // Authentic Comparison Contexts (prefer live MongoDB backendStats, fallback to local state when offline-mocked in tests)
  const yesterdayPaid = branchInvoices.filter(i => isYesterday(i.createdAt || i.date) && i.paymentStatus !== 'Refunded' && i.status !== 'Cancelled');
  const yesterdayRefunds = branchInvoices
    .filter(i => isYesterday(i.createdAt || i.date) && (i.paymentStatus === 'Refunded' || i.status === 'Cancelled'))
    .reduce((sum, i) => sum + (Number(i.finalAmount) || 0), 0);
  const localYesterdayRevenue = Math.max(0, yesterdayPaid.reduce((sum, i) => sum + getInvoiceNetSales(i), 0) - yesterdayRefunds);
  const yesterdayRevenue = backendStats?.yesterdayRevenue !== undefined
    ? backendStats.yesterdayRevenue
    : localYesterdayRevenue;
  const revenueDeltaPct = yesterdayRevenue > 0
    ? Number((((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100).toFixed(1))
    : null;
  const todayProfitMargin = todayRevenue > 0
    ? Number(((todayProfit / todayRevenue) * 100).toFixed(1))
    : null;
  const localLastMonthNewCustomers = salonCustomers.filter(c => isLastMonth(c.createdAt)).length;
  const lastMonthNewCustomers = backendStats?.lastMonthNewCustomers !== undefined
    ? backendStats.lastMonthNewCustomers
    : localLastMonthNewCustomers;
  const newCustomersDeltaPct = lastMonthNewCustomers > 0
    ? Number((((newCustomersThisMonth - lastMonthNewCustomers) / lastMonthNewCustomers) * 100).toFixed(1))
    : null;
  const outOfStockAlertsCount = lowStockAlerts.filter(p => p.quantity === 0).length;
  const hasExpenseDeficit = todayExpenses > 0 && todayExpenses > todayRevenue;

  // Chart datasets from backend trends or dynamic local aggregates
  const trends = useMemo(() => {
    // If backendStats provided full trends with non-empty months, use it
    if (backendStats?.trends?.monthLabels && backendStats.trends.monthLabels.length > 0) {
      return backendStats.trends;
    }

    // Dynamic calculation from loaded tenant collections
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const currentYear = now.getFullYear();
    const currentMonthIdx = now.getMonth();

    const mLabels = [];
    const mRevenues = [];
    const mExpenses = [];
    const mProfits = [];
    const mCustGrowth = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(currentYear, currentMonthIdx - i, 1);
      const mIdx = d.getMonth();
      const yr = d.getFullYear();
      const mLabel = monthNames[mIdx];
      mLabels.push(mLabel);

      const mInvs = branchInvoices.filter(inv => {
        const idate = new Date(inv.createdAt || inv.date);
        return !isNaN(idate.getTime()) && idate.getFullYear() === yr && idate.getMonth() === mIdx && inv.paymentStatus !== 'Refunded' && inv.status !== 'Cancelled';
      });
      const mExps = branchExpenses.filter(exp => {
        const edate = new Date(exp.date || exp.createdAt);
        return !isNaN(edate.getTime()) && edate.getFullYear() === yr && edate.getMonth() === mIdx;
      });

      const rev = mInvs.reduce((sum, inv) => sum + (Number(inv.finalAmount) || 0), 0);
      const mProductCosts = getInvoiceMaterialAndProductCosts(mInvs);
      const opExp = mExps.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      const exp = opExp + mProductCosts;
      const prof = rev - exp;

      mRevenues.push(rev);
      mExpenses.push(exp);
      mProfits.push(prof);

      const custsUpToMonth = salonCustomers.filter(c => {
        const cdate = new Date(c.createdAt || c.date || 0);
        return isNaN(cdate.getTime()) || cdate <= new Date(yr, mIdx + 1, 0, 23, 59, 59);
      }).length;
      mCustGrowth.push(custsUpToMonth || salonCustomers.length);
    }

    // Weekly day-of-week appointment distribution
    const targetDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const dayNameMap = { 0: 'Sun', 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat' };
    const dayCounts = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };

    branchAppointments.forEach(appt => {
      if (appt.status !== 'Cancelled') {
        const adate = new Date(appt.date || appt.createdAt);
        if (!isNaN(adate.getTime())) {
          const day = dayNameMap[adate.getDay()];
          if (dayCounts[day] !== undefined) dayCounts[day] += 1;
        }
      }
    });
    const apptTrend = targetDays.map(d => dayCounts[d]);

    // Popular services
    const sMap = {};
    branchInvoices.forEach(inv => {
      if (inv.paymentStatus !== 'Refunded' && inv.status !== 'Cancelled') {
        (inv.services || []).forEach(s => {
          const name = s.name || 'Service';
          sMap[name] = (sMap[name] || 0) + (Number(s.quantity) || 1);
        });
      }
    });
    branchAppointments.forEach(appt => {
      if (appt.status !== 'Cancelled') {
        (appt.services || []).forEach(s => {
          const name = s.name || 'Service';
          sMap[name] = (sMap[name] || 0) + 1;
        });
      }
    });
    const topServices = Object.entries(sMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const pLabels = topServices.length > 0 ? topServices.map(s => s[0]) : (db.services || []).slice(0, 5).map(s => s.name);
    const pValues = topServices.length > 0 ? topServices.map(s => s[1]) : (db.services || []).slice(0, 5).map(() => 0);

    return {
      monthLabels: mLabels,
      revenueExpenseChartData: { months: mLabels, revenues: mRevenues, expenses: mExpenses },
      monthlyProfitChartData: { months: mLabels, profits: mProfits },
      appointmentTrendChartData: { days: targetDays, appointments: apptTrend },
      customerGrowthChartData: { months: mLabels, customers: mCustGrowth },
      popularServicesData: { labels: pLabels, values: pValues }
    };
  }, [backendStats, branchInvoices, branchExpenses, branchAppointments, salonCustomers, db.services, db.products]);

  // Widget Lists
  const upcomingAppointments = branchAppointments
    .filter(a => ['Scheduled', 'Confirmed', 'In Progress'].includes(a.status))
    .slice(0, 6);

  const recentPayments = branchInvoices.slice(-5).reverse();
  const lowStockProductsList = lowStockAlerts.slice(0, 5);

  // Recent Activities (generated from recent invoices & appointments)
  const recentActivities = React.useMemo(() => {
    const activities = [];

    // From recent invoices
    branchInvoices.slice(-4).reverse().forEach(inv => {
      const client = (() => {
        if (inv.customerId && typeof inv.customerId === 'object') return inv.customerId;
        return db.customers.find(c => String(c._id) === String(inv.customerId));
      })();
      activities.push({
        id: `inv-${inv._id}`,
        type: 'payment',
        icon: CreditCard,
        color: 'var(--gold-primary)',
        title: `Payment received from ${client ? client.name : 'Walk-in'}`,
        detail: `₹${inv.finalAmount.toLocaleString()} via ${inv.paymentMethod || 'Cash'}`,
        time: inv.createdAt ? new Date(inv.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Today',
      });
    });

    // From recent appointments
    branchAppointments.slice(-3).reverse().forEach(appt => {
      const customer = (() => {
        if (appt.customerId && typeof appt.customerId === 'object') return appt.customerId;
        return db.customers.find(c => String(c._id) === String(appt.customerId));
      })();
      const iconMap = {
        Completed: CheckCircle2,
        Cancelled: XCircle,
        Scheduled: Calendar,
        'In Progress': Activity,
      };
      const colorMap = {
        Completed: 'var(--accent-green)',
        Cancelled: 'var(--accent-red)',
        Scheduled: 'var(--olive-light)',
        'In Progress': 'var(--gold-accent)',
      };
      activities.push({
        id: `appt-${appt._id}`,
        type: 'appointment',
        icon: iconMap[appt.status] || Calendar,
        color: colorMap[appt.status] || 'var(--olive-light)',
        title: `${appt.status} – ${appt.services.map(s => s.name).join(', ')}`,
        detail: customer ? customer.name : 'Walk-in client',
        time: appt.time || 'Scheduled',
      });
    });

    return activities.slice(0, 6);
  }, [branchInvoices, branchAppointments, db.customers]);


  // ════════════════════════════════════════════════════════════════════════════
  // CLIENT DASHBOARD
  // ════════════════════════════════════════════════════════════════════════════
  if (currentUser.role === 'CLIENT') {
    const myCustomerProfiles = db.customers.filter(c => c.email === currentUser.email || (c.phone && c.phone === currentUser.phone));
    const totalLoyaltyPoints = myCustomerProfiles.reduce((sum, c) => sum + (c.loyaltyPoints || 0), 0);

    const customerProfile = {
      _id: myCustomerProfiles.length > 0 ? myCustomerProfiles[0]._id : 'guest_cust',
      loyaltyPoints: totalLoyaltyPoints,
      membershipLevel: myCustomerProfiles.map(c => c.membershipLevel).includes('Platinum') ? 'Platinum'
        : (myCustomerProfiles.map(c => c.membershipLevel).includes('Gold') ? 'Gold'
        : (myCustomerProfiles.map(c => c.membershipLevel).includes('Silver') ? 'Silver' : 'None')),
      name: currentUser.name
    };

    const matchesCustomer = (apptCustomerId) => {
      if (!apptCustomerId) return false;
      const targetId = typeof apptCustomerId === 'object' && apptCustomerId !== null
        ? String(apptCustomerId._id)
        : String(apptCustomerId);

      const myCustomerIds = myCustomerProfiles.map(c => String(c._id));
      if (myCustomerIds.includes(targetId)) return true;

      if (typeof apptCustomerId === 'object' && apptCustomerId !== null) {
        if (apptCustomerId.email === currentUser.email) return true;
        if (apptCustomerId.phone && apptCustomerId.phone === currentUser.phone) return true;
      }
      return false;
    };

    const myAppointments = db.appointments.filter(a => matchesCustomer(a.customerId));
    const myInvoices = db.invoices.filter(i => matchesCustomer(i.customerId));
    const myTotalSpending = myInvoices.reduce((sum, inv) => sum + inv.finalAmount, 0);

    const upcomingMyAppts = myAppointments.filter(a => ['Scheduled', 'Confirmed', 'In Progress'].includes(a.status));
    const pastMyAppts = myAppointments.filter(a => ['Completed', 'Cancelled'].includes(a.status));

    const myStaffIds = pastMyAppts.map(a => (typeof a.staffId === 'object' ? a.staffId?._id : a.staffId)).filter(Boolean);
    const favStaffId = myStaffIds.sort((a, b) =>
      myStaffIds.filter(v => String(v) === String(a)).length - myStaffIds.filter(v => String(v) === String(b)).length
    ).pop();
    const favStaff = db.staff.find(s => String(s._id) === String(favStaffId)) || db.staff[0];

    const salonsList = db.salons || [];
    const filteredSalons = salonsList.filter(s =>
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (s.city && s.city.toLowerCase().includes(searchQuery.toLowerCase()))
    );

    const handleSelectSalon = (salon) => {
      setSelectedSalon(salon);
      setSelectedService(null);
      setShowBookingModal(false);
      const salonBranches = db.branches.filter(b => b.salonId === salon._id);
      if (salonBranches.length > 0) {
        setBookingBranchId(salonBranches[0]._id);
      } else {
        setBookingBranchId('');
      }
      const salonStaff = db.staff.filter(st => st.salonId === salon._id);
      if (salonStaff.length > 0) {
        setBookingStaffId(salonStaff[0]._id);
      } else {
        setBookingStaffId('');
      }
      setBookingDate(new Date().toLocaleDateString('en-CA'));
      setBookingTime('10:00');
      setBookingSuccess('');
    };

    const handleOpenBookingModal = (srv) => {
      setSelectedService(srv);
      setBookingSuccess('');
      setShowBookingModal(true);
    };

    const handleCloseBookingModal = () => {
      setShowBookingModal(false);
      setSelectedService(null);
      setBookingSuccess('');
    };

    const handleBookingSubmit = async (e) => {
      e.preventDefault();
      if (!selectedSalon || !selectedService || !bookingBranchId || !bookingStaffId || !bookingDate || !bookingTime) {
        addToast('Please fill out all booking fields', 'warning');
        return;
      }
      if (isPastDateTime(bookingDate, bookingTime)) {
        addToast('Cannot book an appointment for a past date or time.', 'error');
        return;
      }

      setBookingLoading(true);
      try {
        const payload = {
          salonId: selectedSalon._id,
          branchId: bookingBranchId,
          staffId: bookingStaffId,
          date: bookingDate,
          time: bookingTime,
          services: [{
            serviceId: selectedService._id,
            name: selectedService.name,
            price: selectedService.price
          }],
          status: 'Scheduled'
        };

        const result = await addAppointment(payload);
        if (result && result.success === false) {
          addToast(`Booking failed: ${result.message}`, 'error');
          setBookingLoading(false);
          return;
        }

        addNotification({
          salonId: selectedSalon._id,
          customerId: null,
          type: 'Appointment',
          message: `New booking: Client ${currentUser.name} booked ${selectedService.name} on ${bookingDate} at ${bookingTime}.`,
          status: 'Sent'
        });

        const clientProfile = db.customers.find(c => c.email === currentUser.email || (c.phone && c.phone === currentUser.phone));
        if (clientProfile) {
          addNotification({
            customerId: clientProfile._id,
            salonId: null,
            type: 'Appointment',
            message: `Your booking for ${selectedService.name} at ${selectedSalon.name} is confirmed for ${bookingDate} at ${bookingTime}.`,
            status: 'Sent'
          });
        }

        setBookingSuccess('Session booked successfully! You can view it in My Desk.');
        addToast('Session booked successfully!', 'success');
        setTimeout(() => {
          handleCloseBookingModal();
          setSelectedSalon(null);
          setActiveTab('my-desk');
        }, 2500);
      } catch (err) {
        console.error(err);
        addToast('Booking failed. Please try again.', 'error');
      } finally {
        setBookingLoading(false);
      }
    };

    return (
      <div className="page-container animated-fade-in">
        {/* Header */}
        <div className="page-header">
          <div>
            <h1 style={{ fontSize: '1.85rem', color: 'var(--text-primary)' }}>Welcome back, {currentUser.name}!</h1>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Track your beauty loyalty status, check-in history, and book upcoming slots.
            </p>
          </div>

          {/* Dashboard Tab Switcher */}
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              onClick={() => { setActiveTab('my-desk'); setSelectedSalon(null); }}
              className={activeTab === 'my-desk' ? 'gold-btn' : 'outline-btn'}
              style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }}
            >
              My Desk & Bookings
            </button>
            <button
              onClick={() => setActiveTab('explore')}
              className={activeTab === 'explore' ? 'gold-btn' : 'outline-btn'}
              style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }}
            >
              Explore Salons
            </button>
          </div>
        </div>

        {/* VIEW 1: MY DESK */}
        {activeTab === 'my-desk' && (
          <>
            {/* Client KPI Grid */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
              gap: '1.25rem',
              marginBottom: '2rem'
            }}>
              <div className="glass-card">
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Loyalty Balance</span>
                <h3 style={{ fontSize: '1.65rem', color: 'var(--gold-primary)', marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Sparkles size={20} /> <AnimatedNumber value={customerProfile.loyaltyPoints} type="number" /> Points
                </h3>
                <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>1 point per ₹100 spent</p>
              </div>

              <div className="glass-card gold-border" style={{ background: 'var(--gold-bg)' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--gold-primary)' }}>Membership Status</span>
                <h3 style={{ fontSize: '1.65rem', color: 'var(--gold-primary)', marginTop: '0.5rem' }}>
                  {customerProfile.membershipLevel} Club
                </h3>
                <p style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>Exclusive treatment tier benefits</p>
              </div>

              <div className="glass-card">
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Total Spending</span>
                <h3 style={{ fontSize: '1.65rem', color: 'var(--text-primary)', marginTop: '0.5rem' }}>
                  <AnimatedNumber value={myTotalSpending} type="currency" />
                </h3>
                <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>Accumulated checkouts</p>
              </div>
            </div>

            {/* Client Roster and Recommendations Split */}
            <div className="grid-split-2-1" style={{ marginBottom: '2rem' }}>
              {/* Left panel: Bookings */}
              <div className="glass-card">
                <h3 style={{ fontSize: '1rem', color: 'var(--text-primary)', marginBottom: '1.25rem' }}>Upcoming Reserved Slots</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {upcomingMyAppts.length === 0 ? (
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', padding: '2rem' }}>
                      No upcoming reservations. Click "Explore Salons" to book a session.
                    </p>
                  ) : (
                    upcomingMyAppts.map(appt => {
                      const staffId = typeof appt.staffId === 'object' ? appt.staffId?._id : appt.staffId;
                      const salonId = typeof appt.salonId === 'object' ? appt.salonId?._id : appt.salonId;
                      const staff = db.staff.find(s => String(s._id) === String(staffId));
                      const salon = db.salons.find(s => String(s._id) === String(salonId));
                      return (
                        <div key={appt._id} style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '1rem',
                          background: 'rgba(255,255,255,0.02)',
                          border: '1px solid var(--border-light)',
                          borderRadius: '6px'
                        }}>
                          <div>
                            <strong>{appt.services.map(s => s.name).join(', ')}</strong>
                            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                              Salon: {salon ? salon.name : 'SalonSync'} • Stylist: {staff ? staff.name : 'Any'} • Date: {new Date(appt.date).toLocaleDateString()} at {appt.time}
                            </p>
                          </div>
                          <span className={`badge ${appt.status.toLowerCase().replace(' ', '')}`}>{appt.status}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right panel: Recommendations */}
              <div className="glass-card">
                <h3 style={{ fontSize: '1rem', color: 'var(--text-primary)', marginBottom: '1.25rem' }}>Recommended Services</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {[
                    { name: 'Gold Facial Cleanse', price: '₹1,500', time: '60 mins', benefit: 'Skin rejuvenation' },
                    { name: 'Bridal/Party Makeover', price: '₹15,000', time: '180 mins', benefit: 'Luxury grooming' },
                    { name: 'Deep Conditioning Treatment', price: '₹1,200', time: '45 mins', benefit: 'Hair health' }
                  ].map((rec, rIdx) => (
                    <div key={rIdx} style={{
                      padding: '0.75rem',
                      border: '1px solid var(--border-light)',
                      borderRadius: '6px',
                      background: 'rgba(255,255,255,0.01)'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '600', fontSize: '0.8rem', color: 'var(--gold-primary)' }}>
                        <span>{rec.name}</span>
                        <span>{rec.price}</span>
                      </div>
                      <p style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                        {rec.time} • {rec.benefit}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {/* VIEW 2: EXPLORE SALONS LIST */}
        {activeTab === 'explore' && !selectedSalon && (
          <div style={{ marginBottom: '2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
              <h2 style={{ fontSize: '1.2rem', color: 'var(--text-primary)' }}>Partner Salons & Spas</h2>
              <input
                type="text"
                className="form-control"
                placeholder="🔍 Search by salon name or city..."
                style={{ maxWidth: '320px' }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {filteredSalons.length === 0 ? (
              <div className="glass-card" style={{ textAlign: 'center', padding: '4rem 2rem' }}>
                <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>No salons found matching your search.</p>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.5rem' }}>
                {filteredSalons.map(salon => {
                  const salonServices = db.services.filter(s => s.salonId === salon._id);
                  const salonStaffList = db.staff.filter(st => st.salonId === salon._id);
                  const salonBranchesList = db.branches.filter(b => b.salonId === salon._id);
                  return (
                    <div
                      key={salon._id}
                      onClick={() => handleSelectSalon(salon)}
                      style={{
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border-light)',
                        borderRadius: '12px',
                        overflow: 'hidden',
                        cursor: 'pointer',
                        transition: 'var(--transition-smooth)',
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.borderColor = 'var(--gold-primary)';
                        e.currentTarget.style.transform = 'translateY(-3px)';
                        e.currentTarget.style.boxShadow = 'var(--shadow-premium)';
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.borderColor = 'var(--border-light)';
                        e.currentTarget.style.transform = 'none';
                        e.currentTarget.style.boxShadow = 'none';
                      }}
                    >
                      <div style={{ height: '6px', background: 'linear-gradient(90deg, var(--gold-primary) 0%, #b38f20 100%)' }} />

                      <div style={{ padding: '1.25rem', flex: 1, display: 'flex', flexDirection: 'column' }}>
                        <div style={{ marginBottom: '0.75rem' }}>
                          <h4 style={{ color: 'var(--gold-primary)', fontSize: '1.1rem', marginBottom: '0.25rem' }}>{salon.name}</h4>
                          <span style={{
                            display: 'inline-block',
                            fontSize: '0.65rem',
                            padding: '0.2rem 0.6rem',
                            borderRadius: '20px',
                            background: 'var(--gold-bg)',
                            color: 'var(--gold-primary)',
                            fontWeight: '600',
                            letterSpacing: '0.3px',
                            textTransform: 'uppercase'
                          }}>
                            {salon.businessType || 'Beauty Salon'}
                          </span>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginBottom: '1rem' }}>
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.4rem', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                            <MapPin size={13} style={{ marginTop: '2px', flexShrink: 0, color: 'var(--gold-primary)' }} />
                            <span>{[salon.address, salon.city, salon.state].filter(Boolean).join(', ')}</span>
                          </div>
                          {salon.phone && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                              <Phone size={12} style={{ flexShrink: 0, color: 'var(--gold-primary)' }} />
                              <span>{salon.phone}</span>
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
                          {[
                            { label: 'Services', value: salonServices.length },
                            { label: 'Stylists', value: salonStaffList.length },
                            { label: 'Branches', value: salonBranchesList.length },
                          ].map(stat => (
                            <div key={stat.label} style={{ textAlign: 'center', flex: 1, minWidth: '60px', padding: '0.5rem', background: 'rgba(255,255,255,0.03)', borderRadius: '6px', border: '1px solid var(--border-light)' }}>
                              <div style={{ fontSize: '1.1rem', fontWeight: '700', color: 'var(--gold-primary)' }}>{stat.value}</div>
                              <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>{stat.label}</div>
                            </div>
                          ))}
                        </div>

                        <div
                          style={{
                            marginTop: 'auto',
                            padding: '0.6rem 1rem',
                            background: 'linear-gradient(135deg, var(--gold-primary) 0%, #b38f20 100%)',
                            borderRadius: '8px',
                            textAlign: 'center',
                            fontSize: '0.8rem',
                            fontWeight: '600',
                            color: '#000'
                          }}
                        >
                          View Full Details & Book →
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* VIEW 3: SALON DETAIL */}
        {activeTab === 'explore' && selectedSalon && (() => {
          const salonServices = db.services.filter(s => s.salonId === selectedSalon._id);
          const salonCats = [...new Set(salonServices.map(s => s.category))];
          const salonBranchesList = db.branches.filter(b => b.salonId === selectedSalon._id);
          const salonStaffList = db.staff.filter(st => st.salonId === selectedSalon._id);

          return (
            <div style={{ marginBottom: '2rem' }}>
              <button
                onClick={() => { setSelectedSalon(null); setSelectedService(null); }}
                style={{
                  display: 'flex', alignItems: 'center', gap: '0.4rem',
                  background: 'none', border: 'none', color: 'var(--gold-primary)',
                  fontSize: '0.85rem', fontWeight: '600', cursor: 'pointer',
                  marginBottom: '1.25rem', padding: 0
                }}
              >
                <ChevronLeft size={16} /> Back to All Salons
              </button>

              <div className="glass-card gold-border" style={{ marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                  <div style={{ flex: 1, minWidth: '200px' }}>
                    <h2 style={{ fontSize: '1.5rem', color: 'var(--text-primary)', marginBottom: '0.3rem' }}>{selectedSalon.name}</h2>
                    <span style={{
                      display: 'inline-block', fontSize: '0.7rem', padding: '0.2rem 0.7rem',
                      borderRadius: '20px', background: 'var(--gold-bg)', color: 'var(--gold-primary)',
                      fontWeight: '600', letterSpacing: '0.3px', textTransform: 'uppercase', marginBottom: '0.75rem'
                    }}>
                      {selectedSalon.businessType || 'Beauty Salon'}
                    </span>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        <MapPin size={14} style={{ marginTop: '2px', flexShrink: 0, color: 'var(--gold-primary)' }} />
                        <span>{[selectedSalon.address, selectedSalon.city, selectedSalon.state].filter(Boolean).join(', ')}</span>
                      </div>
                      {selectedSalon.phone && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                          <Phone size={13} style={{ color: 'var(--gold-primary)' }} />
                          <span>{selectedSalon.phone}</span>
                        </div>
                      )}
                      {selectedSalon.email && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                          <span>✉</span>
                          <span>{selectedSalon.email}</span>
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                    {[
                      { label: 'Services', value: salonServices.length },
                      { label: 'Stylists', value: salonStaffList.length },
                      { label: 'Branches', value: salonBranchesList.length },
                    ].map(stat => (
                      <div key={stat.label} style={{
                        textAlign: 'center', minWidth: '70px',
                        padding: '0.75rem 1rem',
                        background: 'var(--gold-bg)',
                        border: '1px solid rgba(112,130,56,0.3)',
                        borderRadius: '10px'
                      }}>
                        <div style={{ fontSize: '1.4rem', fontWeight: '700', color: 'var(--gold-primary)' }}>{stat.value}</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{stat.label}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {salonBranchesList.length > 0 && (
                <div className="glass-card" style={{ marginBottom: '1.5rem' }}>
                  <h3 style={{ fontSize: '1rem', color: 'var(--gold-primary)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <MapPin size={16} /> Branches & Locations
                  </h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '0.85rem' }}>
                    {salonBranchesList.map(branch => (
                      <div key={branch._id} style={{
                        padding: '0.85rem 1rem',
                        background: 'rgba(255,255,255,0.02)',
                        border: '1px solid var(--border-light)',
                        borderRadius: '8px'
                      }}>
                        <div style={{ fontWeight: '600', fontSize: '0.9rem', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>{branch.name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{[branch.address, branch.city, branch.state].filter(Boolean).join(', ')}</div>
                        {branch.phone && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>📞 {branch.phone}</div>}
                        <span style={{
                          display: 'inline-block', marginTop: '0.4rem',
                          fontSize: '0.65rem', padding: '0.15rem 0.5rem',
                          borderRadius: '20px',
                          background: branch.status === 'Active' ? 'rgba(46,204,113,0.1)' : 'rgba(231,76,60,0.1)',
                          color: branch.status === 'Active' ? 'var(--accent-green)' : 'var(--accent-red)',
                          fontWeight: '600'
                        }}>{branch.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {salonStaffList.length > 0 && (
                <div className="glass-card" style={{ marginBottom: '1.5rem' }}>
                  <h3 style={{ fontSize: '1rem', color: 'var(--gold-primary)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Users size={16} /> Our Team
                  </h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '0.85rem' }}>
                    {salonStaffList.map(member => (
                      <div key={member._id} style={{
                        padding: '1rem',
                        background: 'rgba(255,255,255,0.02)',
                        border: '1px solid var(--border-light)',
                        borderRadius: '10px',
                        textAlign: 'center'
                      }}>
                        <div style={{
                          width: '48px', height: '48px', borderRadius: '50%',
                          background: 'linear-gradient(135deg, var(--gold-primary) 0%, #b38f20 100%)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          margin: '0 auto 0.6rem auto',
                          fontSize: '1.1rem', fontWeight: '700', color: '#000'
                        }}>
                          {member.name.charAt(0)}
                        </div>
                        <div style={{ fontWeight: '600', fontSize: '0.88rem', color: 'var(--text-primary)' }}>{member.name}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--gold-primary)', marginTop: '0.2rem' }}>{member.role}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="glass-card">
                <h3 style={{ fontSize: '1rem', color: 'var(--gold-primary)', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Sparkles size={16} /> Services & Treatments
                </h3>
                {salonServices.length === 0 ? (
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', textAlign: 'center', padding: '2rem' }}>No services listed yet.</p>
                ) : (
                  salonCats.map(cat => (
                    <div key={cat} style={{ marginBottom: '1.5rem' }}>
                      <h4 style={{
                        fontSize: '0.78rem', color: 'var(--gold-primary)',
                        textTransform: 'uppercase', letterSpacing: '0.6px',
                        marginBottom: '0.75rem',
                        paddingBottom: '0.4rem',
                        borderBottom: '1px solid var(--border-light)'
                      }}>{cat}</h4>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        {salonServices.filter(s => s.category === cat).map(srv => (
                          <div
                            key={srv._id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              padding: '0.9rem 1rem',
                              background: 'rgba(255,255,255,0.02)',
                              border: '1px solid var(--border-light)',
                              borderRadius: '8px',
                              transition: 'var(--transition-smooth)'
                            }}
                          >
                            <div style={{ flex: 1 }}>
                              <strong style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>{srv.name}</strong>
                              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.2rem' }}>
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                                  <Clock size={11} /> {srv.duration || 30} mins
                                </span>
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                              <span style={{ fontWeight: '700', color: 'var(--gold-primary)', fontSize: '0.95rem' }}>₹{srv.price}</span>
                              <button
                                onClick={() => handleOpenBookingModal(srv)}
                                style={{
                                  padding: '0.4rem 0.85rem',
                                  background: 'linear-gradient(135deg, var(--gold-primary) 0%, #b38f20 100%)',
                                  color: '#000',
                                  border: 'none',
                                  borderRadius: '6px',
                                  fontSize: '0.75rem',
                                  fontWeight: '600',
                                  cursor: 'pointer',
                                  whiteSpace: 'nowrap',
                                  transition: 'var(--transition-smooth)'
                                }}
                              >
                                Book Now
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })()}

        {/* BOOKING MODAL */}
        {showBookingModal && selectedService && selectedSalon && (
          <div
            className="modal-backdrop-overlay"
            onClick={handleCloseBookingModal}
            style={{
              position: 'fixed', inset: 0,
              background: 'rgba(0,0,0,0.75)',
              zIndex: 9000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem'
            }}
          >
            <div
              onClick={e => e.stopPropagation()}
              style={{
                background: 'var(--bg-secondary)',
                border: '1px solid var(--gold-primary)',
                borderRadius: '14px',
                padding: '2rem',
                width: '100%',
                maxWidth: '480px',
                maxHeight: '90vh',
                overflowY: 'auto',
                position: 'relative'
              }}
            >
              <button
                onClick={handleCloseBookingModal}
                style={{
                  position: 'absolute', top: '1rem', right: '1rem',
                  background: 'rgba(255,255,255,0.07)', border: '1px solid var(--border-light)',
                  borderRadius: '50%', width: '32px', height: '32px',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  cursor: 'pointer', color: 'var(--text-secondary)'
                }}
              >
                <X size={16} />
              </button>

              <h3 style={{ fontSize: '1.1rem', color: 'var(--text-primary)', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Calendar size={18} style={{ color: 'var(--gold-primary)' }} /> Book Your Session
              </h3>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>{selectedSalon.name}</p>

              {bookingSuccess ? (
                <div style={{
                  textAlign: 'center', padding: '2rem 1rem',
                  background: 'rgba(46,204,113,0.07)',
                  border: '1px solid rgba(46,204,113,0.3)',
                  borderRadius: '10px'
                }}>
                  <div style={{ fontSize: '2rem', marginBottom: '0.75rem' }}>✅</div>
                  <p style={{ color: 'var(--accent-green)', fontWeight: '600', fontSize: '0.9rem' }}>{bookingSuccess}</p>
                </div>
              ) : (
                <form onSubmit={handleBookingSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div style={{
                    padding: '0.85rem 1rem',
                    background: 'var(--gold-bg)',
                    border: '1px solid rgba(112,130,56,0.3)',
                    borderRadius: '8px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}>
                    <div>
                      <div style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--text-primary)' }}>{selectedService.name}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.15rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                        <Clock size={11} /> {selectedService.duration || 30} mins
                      </div>
                    </div>
                    <span style={{ fontWeight: '700', fontSize: '1.05rem', color: 'var(--gold-primary)' }}>₹{selectedService.price}</span>
                  </div>

                  <div className="form-group">
                    <label>Select Branch</label>
                    <select className="form-control" required value={bookingBranchId} onChange={e => setBookingBranchId(e.target.value)}>
                      {db.branches.filter(b => b.salonId === selectedSalon._id).map(b => (
                        <option key={b._id} value={b._id}>{b.name}{b.city ? ` — ${b.city}` : ''}</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label>Select Stylist</label>
                    <select className="form-control" required value={bookingStaffId} onChange={e => setBookingStaffId(e.target.value)}>
                      {db.staff.filter(st => st.salonId === selectedSalon._id && st.status !== 'Inactive').map(st => (
                        <option key={st._id} value={st._id}>{st.name} ({st.role})</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label>Appointment Date</label>
                    <input
                      type="date"
                      className="form-control"
                      required
                      min={getTodayDateStr()}
                      value={bookingDate}
                      onChange={e => setBookingDate(e.target.value)}
                    />
                  </div>

                  <div className="form-group">
                    <label>Preferred Time Slot</label>
                    <select className="form-control" required value={bookingTime} onChange={e => setBookingTime(e.target.value)}>
                      {['10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00','18:00','19:00'].map(t => {
                        const h = parseInt(t);
                        const label = h > 12 ? `${h - 12}:00 PM` : (h === 12 ? '12:00 PM' : `${t} AM`);
                        return <option key={t} value={t}>{label}</option>;
                      })}
                    </select>
                  </div>

                  <button
                    type="submit"
                    className="gold-btn"
                    disabled={bookingLoading}
                    style={{ width: '100%', justifyContent: 'center', padding: '0.75rem', fontSize: '0.9rem', marginTop: '0.25rem' }}
                  >
                    {bookingLoading ? 'Confirming...' : `✓ Confirm Appointment — ₹${selectedService.price}`}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ════════════════════════════════════════════════════════════════════════════
  // STAFF DASHBOARD
  // ════════════════════════════════════════════════════════════════════════════
  if (currentUser.role === 'STAFF') {
    return <StaffDashboard setActivePage={setActivePage} />;
  }


  // ════════════════════════════════════════════════════════════════════════════
  // OWNER / MANAGER PREMIUM SAAS DASHBOARD
  // ════════════════════════════════════════════════════════════════════════════
  return (
    <div className="page-container animated-fade-in dash-premium">

      {/* ─── HEADER ───────────────────────────────────────────────────────── */}
      <div className="dash-hero-header">
        <div className="dash-hero-left">
          <div className="dash-hero-greeting">
            <h1>Dashboard</h1>
            <p>Real-time business analytics & operational insights</p>
          </div>
          <div className="dash-hero-date">
            <Clock size={14} />
            <span>{new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</span>
          </div>
        </div>
        <div className="dash-hero-actions">
          <button
            type="button"
            onClick={() => loadStats(true)}
            disabled={loadingStats}
            className="outline-btn hide-mobile"
            aria-label="Refresh dashboard statistics"
            title="Refresh live database statistics"
          >
            <RefreshCw size={14} className={loadingStats ? 'spin' : ''} aria-hidden="true" />
            <span>{loadingStats ? 'Syncing...' : 'Refresh'}</span>
          </button>

          {/* 1. Primary Action: POS Invoice */}
          <button onClick={() => setActivePage('billing')} className="gold-btn">
            <CreditCard size={15} aria-hidden="true" />
            <span>POS Invoice</span>
          </button>

          {/* 2. Elevated Booking Action */}
          <button onClick={() => setActivePage('appointments')} className="btn-highlight-booking">
            <Calendar size={15} aria-hidden="true" />
            <span>Book Appt</span>
          </button>

          {/* 3. Administrative Actions */}
          {['SALON_OWNER', 'FRANCHISE_OWNER', 'SALON_MANAGER'].includes(currentUser.role) && (
            <>
              <button onClick={() => setActivePage('customers')} className="outline-btn">
                <Users size={15} aria-hidden="true" />
                <span>+ Client</span>
              </button>
              <button onClick={() => setActivePage('inventory')} className="outline-btn hide-mobile">
                <Package size={15} aria-hidden="true" />
                <span>+ Product</span>
              </button>
            </>
          )}
        </div>
      </div>


      {/* ─── KPI CARDS GRID ───────────────────────────────────────────────── */}
      {statsError ? (
        <ErrorState
          title="Unable to Load Live Dashboard Statistics"
          message={statsError}
          onRetry={() => loadStats(true)}
        />
      ) : ((!workspaceReady || loadingStats) && !backendStats && branchInvoices.length === 0 && salonCustomers.length === 0) ? (
        <SkeletonCard count={4} />
      ) : (
      <div className="dash-kpi-grid">
        <KpiCard
          variant="featured"
          title="Today's Revenue"
          value={<AnimatedNumber value={todayRevenue} type="currency" triggerKey={currentBranch?._id || 'all'} />}
          icon={TrendingUp}
          iconColor="var(--gold-accent)"
          comparison={
            revenueDeltaPct !== null
              ? {
                  direction: revenueDeltaPct > 0 ? 'up' : (revenueDeltaPct < 0 ? 'down' : 'neutral'),
                  label: `${revenueDeltaPct > 0 ? '+' : ''}${revenueDeltaPct}% vs yesterday`
                }
              : undefined
          }
          subtitle={
            todayPaidInvoicesCount > 0
              ? (todayTax > 0 && todayBilledRevenue !== todayRevenue
                  ? `${todayPaidInvoicesCount} paid bill${todayPaidInvoicesCount === 1 ? '' : 's'} · ${formatCurrency(todayBilledRevenue)} billed incl. GST`
                  : `${todayPaidInvoicesCount} paid bill${todayPaidInvoicesCount === 1 ? '' : 's'} · ${formatCurrency(monthlyRevenue)} this month`)
              : (monthlyBilledRevenue > monthlyRevenue && monthlyRevenue > 0
                  ? `${formatCurrency(monthlyRevenue)} net (${formatCurrency(monthlyBilledRevenue)} billed) this month`
                  : `${formatCurrency(monthlyRevenue)} revenue this month`)
          }
          delay={0}
        />
        <KpiCard
          variant="featured"
          title="Today's Profit"
          value={<AnimatedNumber value={todayProfit} type="currency" triggerKey={currentBranch?._id || 'all'} />}
          valueColor={todayProfit > 0 ? 'var(--accent-green)' : (todayProfit < 0 ? 'var(--accent-red)' : undefined)}
          icon={DollarSign}
          iconColor={todayProfit < 0 ? 'var(--accent-red)' : (todayProfit > 0 ? 'var(--accent-green)' : 'var(--olive-light)')}
          semanticState={todayProfit < 0 ? 'danger' : 'default'}
          comparison={
            todayProfitMargin !== null
              ? {
                  direction: todayProfitMargin > 0 ? 'up' : (todayProfitMargin < 0 ? 'down' : 'neutral'),
                  label: `${todayProfitMargin}% margin today`
                }
              : undefined
          }
          subtitle={
            todayCommissions > 0
              ? `After ${formatCurrency(todayExpenses)} expenses & ${formatCurrency(todayCommissions)} comm.`
              : `Net after ${formatCurrency(todayExpenses)} expenses`
          }
          delay={35}
        />
        <KpiCard
          title="Today's Expenses"
          value={<AnimatedNumber value={todayExpenses} type="currency" triggerKey={currentBranch?._id || 'all'} />}
          icon={Receipt}
          iconColor={hasExpenseDeficit ? 'var(--accent-red)' : 'var(--text-muted)'}
          semanticState={hasExpenseDeficit ? 'danger' : 'default'}
          statusTag={hasExpenseDeficit ? { label: 'Exceeds today revenue', tone: 'danger' } : undefined}
          subtitle={
            todayMaterialCost > 0
              ? `${formatCurrency(todayOperatingExpenses)} operating · ${formatCurrency(todayMaterialCost)} materials`
              : (todayExpenses > 0 ? 'Operating expenses today' : 'No expenses logged today')
          }
          delay={70}
        />
        <KpiCard
          title="Today's Appointments"
          value={<AnimatedNumber value={todayAppointmentCount} type="number" triggerKey={currentBranch?._id || 'all'} />}
          icon={Calendar}
          iconColor="var(--olive-light)"
          subtitle={
            todayCompletedCount > 0 || todayAppointmentCount > 0 || upcomingAppointmentCount > 0
              ? `${todayCompletedCount} completed · ${upcomingAppointmentCount} upcoming`
              : 'No appointments scheduled today'
          }
          delay={105}
        />
        <KpiCard
          title="Total Customers"
          value={<AnimatedNumber value={totalCustomers} type="number" triggerKey={currentBranch?._id || 'all'} />}
          icon={Users}
          iconColor="var(--text-muted)"
          subtitle={
            activeMembershipsCount > 0
              ? `${newCustomersThisMonth} new this month · ${activeMembershipsCount} members`
              : `${newCustomersThisMonth} new this month`
          }
          delay={140}
        />
        <KpiCard
          title="New Customers"
          value={<AnimatedNumber value={newCustomersThisMonth} type="number" triggerKey={currentBranch?._id || 'all'} />}
          icon={UserPlus}
          iconColor="var(--olive-light)"
          comparison={
            newCustomersDeltaPct !== null
              ? {
                  direction: newCustomersDeltaPct > 0 ? 'up' : (newCustomersDeltaPct < 0 ? 'down' : 'neutral'),
                  label: `${newCustomersDeltaPct > 0 ? '+' : ''}${newCustomersDeltaPct}% vs last month`
                }
              : undefined
          }
          subtitle={`Acquired in ${currentMonthName}`}
          delay={175}
        />
        <KpiCard
          title="Active Staff"
          value={<AnimatedNumber value={activeStaffCount} type="number" triggerKey={currentBranch?._id || 'all'} />}
          icon={UserCheck}
          iconColor="var(--olive-light)"
          subtitle={
            Math.max(scopedStaffRosterCount, activeStaffCount) > 0
              ? `${activeStaffCount} currently active · ${Math.max(scopedStaffRosterCount, activeStaffCount)} on roster`
              : 'No staff profiles configured'
          }
          delay={210}
        />
        <KpiCard
          title="Inventory Alerts"
          value={<AnimatedNumber value={lowStockAlertCount} type="number" triggerKey={currentBranch?._id || 'all'} />}
          valueColor={
            outOfStockAlertsCount > 0
              ? 'var(--accent-red)'
              : (lowStockAlertCount > 0 ? 'var(--accent-orange)' : undefined)
          }
          icon={Package}
          iconColor={
            outOfStockAlertsCount > 0
              ? 'var(--accent-red)'
              : (lowStockAlertCount > 0 ? 'var(--accent-orange)' : 'var(--olive-light)')
          }
          semanticState={
            outOfStockAlertsCount > 0
              ? 'danger'
              : (lowStockAlertCount > 0 ? 'warn' : 'default')
          }
          statusTag={
            lowStockAlertCount > 0
              ? {
                  label: outOfStockAlertsCount > 0
                    ? `${outOfStockAlertsCount} out of stock · needs attention`
                    : 'Items need attention',
                  tone: outOfStockAlertsCount > 0 ? 'danger' : 'warn'
                }
              : undefined
          }
          subtitle={
            lowStockAlertCount > 0
              ? `${lowStockAlertCount} item${lowStockAlertCount === 1 ? '' : 's'} below reorder threshold`
              : (branchProducts.length > 0 ? `All ${branchProducts.length} products stocked` : 'All catalog products stocked')
          }
          delay={245}
        />
      </div>
      )}


      {/* ─── CHARTS ROW 1: Revenue vs Expenses + Monthly Profit ──────── */}
      <div className="dash-charts-row">
        <div className="dash-chart-card dash-chart-wide">
          <SectionHeader icon={BarChart3} title="Revenue vs Expenses" action={() => setActivePage('analytics')} actionLabel="View Analytics" actionIcon={ArrowUpRight} />
          <RevenueExpenseChart
            months={trends.revenueExpenseChartData?.months}
            revenues={trends.revenueExpenseChartData?.revenues}
            expenses={trends.revenueExpenseChartData?.expenses}
          />
        </div>
        <div className="dash-chart-card">
          <SectionHeader icon={TrendingUp} title="Monthly Profit" />
          <MonthlyProfitChart
            months={trends.monthlyProfitChartData?.months}
            profits={trends.monthlyProfitChartData?.profits}
          />
        </div>
      </div>


      {/* ─── CHARTS ROW 2: Appointment Trend + Customer Growth + Services */}
      <div className="dash-charts-row-3">
        <div className="dash-chart-card">
          <SectionHeader icon={Calendar} title="Appointment Trend" action={() => setActivePage('appointments')} actionLabel="Schedule" actionIcon={ArrowUpRight} />
          <AppointmentTrendChart
            days={trends.appointmentTrendChartData?.days}
            appointments={trends.appointmentTrendChartData?.appointments}
          />
        </div>
        <div className="dash-chart-card">
          <SectionHeader icon={Users} title="Customer Growth" action={() => setActivePage('customers')} actionLabel="View All" actionIcon={ArrowUpRight} />
          <CustomerGrowthChart
            months={trends.customerGrowthChartData?.months}
            customers={trends.customerGrowthChartData?.customers}
          />
        </div>
        <div className="dash-chart-card">
          <SectionHeader icon={Sparkles} title="Popular Services" />
          <PopularServicesDonut
            labels={trends.popularServicesData?.labels}
            values={trends.popularServicesData?.values}
          />
        </div>
      </div>


      {/* ─── BOTTOM PANELS ────────────────────────────────────────────── */}
      <div className="dash-bottom-grid">

        {/* Recent Activities */}
        <div className="dash-panel-card">
          <SectionHeader icon={Activity} title="Recent Activities" />
          <div className="dash-activity-list">
            {recentActivities.length === 0 ? (
              <p className="dash-empty-state">No recent activities to display.</p>
            ) : (
              recentActivities.map((act) => (
                <div key={act.id} className="dash-activity-item">
                  <div className="dash-activity-icon" style={{ background: 'rgba(255,255,255,0.04)', color: act.color, border: '1px solid rgba(255,255,255,0.06)' }}>
                    <act.icon size={15} />
                  </div>
                  <div className="dash-activity-content">
                    <div className="dash-activity-title">{act.title}</div>
                    <div className="dash-activity-detail">{act.detail}</div>
                  </div>
                  <div className="dash-activity-time">{act.time}</div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Upcoming Appointments */}
        <div className="dash-panel-card">
          <SectionHeader icon={Calendar} title="Upcoming Appointments" action={() => setActivePage('appointments')} actionLabel="View All" actionIcon={ArrowUpRight} />
          <div className="dash-upcoming-list">
            {upcomingAppointments.length === 0 ? (
              <p className="dash-empty-state">No upcoming appointments.</p>
            ) : (
              upcomingAppointments.map((appt) => {
                const customer = (() => {
                  if (appt.customerId && typeof appt.customerId === 'object') return appt.customerId;
                  return db.customers.find(c => String(c._id) === String(appt.customerId));
                })();
                const staffObj = (() => {
                  const sid = typeof appt.staffId === 'object' ? appt.staffId?._id : appt.staffId;
                  return db.staff.find(s => String(s._id) === String(sid));
                })();
                return (
                  <div key={appt._id} className="dash-upcoming-item">
                    <div className="dash-upcoming-avatar">
                      {customer ? customer.name.charAt(0) : 'W'}
                    </div>
                    <div className="dash-upcoming-info">
                      <div className="dash-upcoming-name">{customer ? customer.name : 'Walk-in Client'}</div>
                      <div className="dash-upcoming-service">
                        {appt.services.map(s => s.name).join(', ')} • {staffObj ? staffObj.name : 'Any'}
                      </div>
                    </div>
                    <div className="dash-upcoming-meta">
                      <div className="dash-upcoming-time">{appt.time}</div>
                      <span className={`badge ${appt.status.toLowerCase().replace(' ', '')}`}>{appt.status}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Quick Actions + Inventory Alerts */}
        <div className="dash-side-stack">
          {/* Quick Actions */}
          <div className="dash-panel-card">
            <SectionHeader icon={Zap} title="Quick Actions" />
            <div className="dash-quick-actions">
              <button className="dash-quick-btn" onClick={() => setActivePage('billing')}>
                <div className="dash-quick-icon" style={{ background: 'var(--gold-bg)', color: 'var(--gold-accent)' }}>
                  <CreditCard size={17} aria-hidden="true" />
                </div>
                <span>POS Invoice</span>
              </button>
              <button className="dash-quick-btn" onClick={() => setActivePage('appointments')}>
                <div className="dash-quick-icon" style={{ background: 'var(--olive-bg)', color: 'var(--olive-light)' }}>
                  <Calendar size={17} aria-hidden="true" />
                </div>
                <span>Book Appt</span>
              </button>
              <button className="dash-quick-btn" onClick={() => setActivePage('customers')}>
                <div className="dash-quick-icon" style={{ background: 'var(--olive-bg)', color: 'var(--olive-light)' }}>
                  <Users size={17} aria-hidden="true" />
                </div>
                <span>Add Client</span>
              </button>
              <button className="dash-quick-btn" onClick={() => setActivePage('inventory')}>
                <div className="dash-quick-icon" style={{ background: 'var(--olive-bg)', color: 'var(--olive-light)' }}>
                  <Package size={17} aria-hidden="true" />
                </div>
                <span>Add Product</span>
              </button>
              <button className="dash-quick-btn" onClick={() => setActivePage('staff')}>
                <div className="dash-quick-icon" style={{ background: 'var(--olive-bg)', color: 'var(--olive-light)' }}>
                  <UserCheck size={17} aria-hidden="true" />
                </div>
                <span>Manage Staff</span>
              </button>
              <button className="dash-quick-btn" onClick={() => setActivePage('analytics')}>
                <div className="dash-quick-icon" style={{ background: 'var(--gold-bg)', color: 'var(--gold-accent)' }}>
                  <BarChart3 size={17} aria-hidden="true" />
                </div>
                <span>BI Analytics</span>
              </button>
            </div>
          </div>

          {/* Inventory Alerts */}
          <div className="dash-panel-card">
            <SectionHeader icon={AlertTriangle} title="Inventory Alerts" action={() => setActivePage('inventory')} actionLabel="Manage" actionIcon={ArrowUpRight} />
            <div className="dash-inventory-list">
              {lowStockProductsList.length === 0 ? (
                <div className="dash-empty-state" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', padding: '1.5rem' }}>
                  <CheckCircle2 size={24} style={{ color: 'var(--accent-green)' }} />
                  <span>All products fully stocked</span>
                </div>
              ) : (
                lowStockProductsList.map((prod) => (
                  <div key={prod._id} className="dash-inventory-item">
                    <div className="dash-inventory-info">
                      <div className="dash-inventory-name">{prod.name}</div>
                      <div className="dash-inventory-sku">SKU: {prod.sku}</div>
                    </div>
                    <div className="dash-inventory-stock">
                      <span className="dash-inventory-qty" style={{ color: prod.quantity === 0 ? 'var(--accent-red)' : 'var(--accent-orange)' }}>
                        {prod.quantity} left
                      </span>
                      <div className="dash-inventory-bar">
                        <div
                          className="dash-inventory-bar-fill"
                          style={{
                            width: `${Math.min((prod.quantity / (prod.lowStockThreshold * 2)) * 100, 100)}%`,
                            background: prod.quantity === 0 ? 'var(--accent-red)' : 'var(--accent-orange)'
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
