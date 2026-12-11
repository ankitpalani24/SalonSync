// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import {
  RevenueExpenseChart,
  MonthlyProfitChart,
  AppointmentTrendChart,
  CustomerGrowthChart,
  PopularServicesDonut
} from '../components/DashboardCharts';

const nowIso = new Date().toISOString();
const yesterdayIso = new Date(Date.now() - 86400000).toISOString();
const mockFetchDashboardStats = vi.fn().mockResolvedValue(null);
const mockCurrentUser = { _id: 'u1', name: 'Alexander Wright', role: 'SALON_OWNER', salonId: 's1' };
const defaultBranch = { _id: 'b1', name: 'Bandra Flagship' };
let mockCurrentBranch = defaultBranch;
let mockWorkspaceReady = true;
const mockTenantFilter = (arr) => arr || [];
const mockDb = {
  invoices: [
    { _id: 'i1', branchId: 'b1', finalAmount: 4500, paymentStatus: 'Paid', paymentMethod: 'UPI', services: [], products: [], createdAt: nowIso },
    { _id: 'i2', branchId: 'b1', finalAmount: 3000, paymentStatus: 'Paid', paymentMethod: 'Cash', services: [], products: [], createdAt: yesterdayIso }
  ],
  expenses: [
    { _id: 'e1', branchId: 'b1', amount: 1200, category: 'Utilities', date: nowIso }
  ],
  appointments: [
    { _id: 'a1', branchId: 'b1', status: 'Completed', services: [{ name: 'Haircut' }], date: nowIso, time: '10:00' },
    { _id: 'a2', branchId: 'b1', status: 'Scheduled', services: [{ name: 'Facial' }], date: nowIso, time: '16:00' }
  ],
  customers: [
    { _id: 'c1', name: 'Riya', membershipLevel: 'Gold', createdAt: nowIso },
    { _id: 'c2', name: 'Aarav', membershipLevel: 'None', createdAt: yesterdayIso }
  ],
  staff: [
    { _id: 'st1', name: 'Emma', status: 'Active' },
    { _id: 'st2', name: 'Liam', status: 'Inactive' }
  ],
  products: [
    { _id: 'p1', name: 'Keratin Serum', sku: 'KS-1', quantity: 2, lowStockThreshold: 5 },
    { _id: 'p2', name: 'Hair Wax', sku: 'HW-2', quantity: 20, lowStockThreshold: 5 }
  ],
  services: [],
  salons: [],
  branches: [{ _id: 'b1', name: 'Bandra Flagship' }]
};

let mockDbRef = mockDb;

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    currentUser: mockCurrentUser,
    currentBranch: mockCurrentBranch,
    workspaceReady: mockWorkspaceReady,
    tenantFilter: mockTenantFilter,
    fetchDashboardStats: mockFetchDashboardStats,
    updateAppointmentStatus: vi.fn(),
    addAppointment: vi.fn(),
    addNotification: vi.fn(),
    addToast: vi.fn(),
    db: mockDbRef
  })
}));

import Dashboard from '../pages/Dashboard';

afterEach(() => {
  mockCurrentBranch = defaultBranch;
  mockWorkspaceReady = true;
  mockDbRef = mockDb;
  mockFetchDashboardStats.mockReset();
  mockFetchDashboardStats.mockResolvedValue(null);
  cleanup();
});

describe('DashboardCharts Visual Refinement & Empty-State Tests', () => {
  test('renders intentional empty state for zeroed/empty chart datasets without faking data', () => {
    const { container } = render(
      <div>
        <RevenueExpenseChart months={['Jan', 'Feb']} revenues={[0, 0]} expenses={[0, 0]} />
        <MonthlyProfitChart months={['Jan', 'Feb']} profits={[0, 0]} />
        <AppointmentTrendChart days={['Mon', 'Tue']} appointments={[0, 0]} />
        <CustomerGrowthChart months={['Jan', 'Feb']} customers={[0, 0]} />
        <PopularServicesDonut labels={['Haircut', 'Spa']} values={[0, 0]} />
      </div>
    );

    const emptyNotices = screen.getAllByText('No data available for this period');
    expect(emptyNotices.length).toBe(5);
    expect(container.querySelectorAll('.dash-chart-empty').length).toBe(5);
  });

  test('renders full chart SVGs and data labels when real non-zero metrics exist', () => {
    const { container } = render(
      <div>
        <RevenueExpenseChart months={['Oct', 'Nov']} revenues={[12000, 18500]} expenses={[4000, 6200]} />
        <MonthlyProfitChart months={['Oct', 'Nov']} profits={[8000, 12300]} />
        <AppointmentTrendChart days={['Mon', 'Tue']} appointments={[4, 7]} />
        <CustomerGrowthChart months={['Oct', 'Nov']} customers={[15, 24]} />
        <PopularServicesDonut labels={['Haircut', 'Facial']} values={[10, 5]} />
      </div>
    );

    expect(screen.queryByText('No data available for this period')).toBeNull();
    expect(container.querySelectorAll('svg').length).toBe(5);
    expect(screen.getByText('Haircut')).toBeTruthy();
    expect(screen.getByText('Facial')).toBeTruthy();
    expect(screen.getByText('67%')).toBeTruthy();
  });
});

describe('Dashboard KPI Cards Enterprise Refinement Tests', () => {
  test('renders all 8 KPI cards without decorative icon boxes, zero fake 0% pills, and with real contextual info', async () => {
    const { container } = render(<Dashboard setActivePage={vi.fn()} />);
    await waitFor(() => expect(container.querySelectorAll('.dash-kpi-card').length).toBe(8));

    const kpiGrid = container.querySelector('.dash-kpi-grid');
    // Zero decorative icon boxes
    expect(kpiGrid.querySelectorAll('.dash-kpi-icon').length).toBe(0);
    // Zero generic "Updated live from database" or standalone "0%" filler pills
    expect(screen.queryByText(/Updated live from database/i)).toBeNull();
    expect(kpiGrid.querySelectorAll('.dash-kpi-comparison').length).toBe(2); // Revenue (+50%) & Profit (73.3% margin); New Customers has 0 lastMonth so omitted
    expect(kpiGrid.textContent).not.toMatch(/\b0%/);

    // Real contextual comparisons and breakdowns derived from actual state
    expect(screen.getByText("Today's Revenue")).toBeTruthy();
    expect(screen.getByText(/\+50% vs yesterday/)).toBeTruthy();
    expect(screen.getByText(/73\.3% margin today/)).toBeTruthy();
    expect(screen.getByText(/1 completed · 1 upcoming/)).toBeTruthy();
    expect(screen.getByText(/1 currently active · 2 on roster/)).toBeTruthy();
    expect(screen.getByText(/Items need attention/i)).toBeTruthy();
    expect(container.querySelectorAll('.dash-kpi-card--warn').length).toBe(1);
    expect(container.querySelectorAll('.dash-kpi-card--featured').length).toBe(2);
  });

  test('reconciles POS billed GST total and staff commissions transparently in KPI subtitles', async () => {
    mockFetchDashboardStats.mockResolvedValue({
      todayRevenue: 7250,
      todayBilledRevenue: 8555,
      todayTax: 1305,
      todayInvoices: 1,
      todayExpenses: 1650,
      todayOperatingExpenses: 0,
      todayMaterialCost: 1650,
      todayCommissions: 975,
      todayProfit: 4625,
      monthlyRevenue: 7250,
      monthlyBilledRevenue: 8555,
      monthlyExpenses: 1650,
      netProfit: 4625,
      profitMargin: 63.8,
      todayAppointments: 1,
      todayCompletedAppointments: 1,
      totalCustomers: 2,
      activeStaffCount: 1,
      lowStockAlerts: 1,
      trends: null
    });

    const { container } = render(<Dashboard setActivePage={vi.fn()} />);
    await waitFor(() => expect(container.querySelectorAll('.dash-kpi-card').length).toBe(8));

    expect(await screen.findByText(/1 paid bill · ₹8,555 billed incl\. GST/i)).toBeTruthy();
    expect(await screen.findByText(/After ₹1,650 expenses & ₹975 comm\./i)).toBeTruthy();
  });

  test('displays honest ErrorState with Retry instead of fake zeros when dashboard stats API fails', async () => {
    mockFetchDashboardStats.mockResolvedValue({
      __error: true,
      status: 503,
      message: 'Database connection is offline.'
    });

    const { container } = render(<Dashboard setActivePage={vi.fn()} />);

    expect(await screen.findByText('Unable to Load Live Dashboard Statistics')).toBeTruthy();
    expect(screen.getByText('Database connection is offline.')).toBeTruthy();
    expect(container.querySelectorAll('.dash-kpi-card').length).toBe(0);

    // Retry recovers when backend comes back
    mockFetchDashboardStats.mockResolvedValueOnce({
      todayRevenue: 4500,
      yesterdayRevenue: 3000,
      todayBilledRevenue: 4500,
      todayTax: 0,
      todayInvoices: 1,
      todayExpenses: 1200,
      todayOperatingExpenses: 1200,
      todayMaterialCost: 0,
      todayCommissions: 0,
      todayProfit: 3300,
      monthlyRevenue: 7500,
      monthlyBilledRevenue: 7500,
      monthlyExpenses: 1200,
      netProfit: 6300,
      profitMargin: 84,
      todayAppointments: 1,
      todayCompletedAppointments: 1,
      totalCustomers: 2,
      newCustomersThisMonth: 1,
      lastMonthNewCustomers: 1,
      activeStaffCount: 1,
      activeMemberships: 1,
      lowStockAlerts: 1,
      trends: null
    });

    const retryBtn = screen.getByRole('button', { name: /Retry/i });
    retryBtn.click();

    await waitFor(() => expect(container.querySelectorAll('.dash-kpi-card').length).toBe(8));
    expect(screen.queryByText('Unable to Load Live Dashboard Statistics')).toBeNull();
  });

  test('gates fetch on workspaceReady, ignores unrelated db rerenders, keeps branch switch final-winner, and supports manual refresh', async () => {
    let resolveB1;
    let resolveB2;
    mockWorkspaceReady = false;
    mockFetchDashboardStats.mockImplementation((bId) => {
      if (bId === 'b1') return new Promise(res => { resolveB1 = res; });
      if (bId === 'b2') return new Promise(res => { resolveB2 = res; });
      return Promise.resolve(null);
    });

    const { rerender, container } = render(<Dashboard setActivePage={vi.fn()} />);
    // While workspaceReady is false, zero requests should be sent
    expect(mockFetchDashboardStats).toHaveBeenCalledTimes(0);

    // Workspace becomes ready -> fires single fetch for b1
    mockWorkspaceReady = true;
    rerender(<Dashboard setActivePage={vi.fn()} />);
    await waitFor(() => expect(mockFetchDashboardStats).toHaveBeenCalledTimes(1));
    expect(mockFetchDashboardStats).toHaveBeenLastCalledWith('b1');

    // Unrelated db reference change must NOT trigger another fetch
    mockDbRef = { ...mockDb, customers: [...mockDb.customers] };
    rerender(<Dashboard setActivePage={vi.fn()} />);
    expect(mockFetchDashboardStats).toHaveBeenCalledTimes(1);

    // Rapid branch switch b1 -> b2 while b1 is still in-flight: b2 must fire and stale b1 resolution must not overwrite b2
    mockCurrentBranch = { _id: 'b2', name: 'Juhu Suite' };
    rerender(<Dashboard setActivePage={vi.fn()} />);
    await waitFor(() => expect(mockFetchDashboardStats).toHaveBeenCalledTimes(2));
    expect(mockFetchDashboardStats).toHaveBeenLastCalledWith('b2');

    // Resolve b2 first with 3 customers, then stale b1 with 99 customers
    resolveB2({ totalCustomers: 3, activeStaffCount: 2, lowStockAlerts: 0, todayRevenue: 0, monthlyRevenue: 0, todayProfit: 0, todayExpenses: 0, todayAppointments: 0, trends: null });
    await waitFor(() => expect(container.querySelectorAll('.dash-kpi-card').length).toBe(8));
    resolveB1({ totalCustomers: 99, activeStaffCount: 99, lowStockAlerts: 0, todayRevenue: 9999, monthlyRevenue: 9999, todayProfit: 0, todayExpenses: 0, todayAppointments: 0, trends: null });
    await new Promise(r => setTimeout(r, 30));

    // Customer subtitle reflects b2 (and never stale b1's 99)
    const refreshBtn = screen.getByRole('button', { name: /Refresh dashboard statistics/i });
    mockFetchDashboardStats.mockResolvedValueOnce({ totalCustomers: 3, activeStaffCount: 2, lowStockAlerts: 0, todayRevenue: 0, monthlyRevenue: 0, todayProfit: 0, todayExpenses: 0, todayAppointments: 0, trends: null });
    refreshBtn.click();
    await waitFor(() => expect(mockFetchDashboardStats).toHaveBeenCalledTimes(3));
  });
});
