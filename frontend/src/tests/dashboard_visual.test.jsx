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

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    currentUser: { _id: 'u1', name: 'Alexander Wright', role: 'SALON_OWNER', salonId: 's1' },
    currentBranch: { _id: 'b1', name: 'Bandra Flagship' },
    tenantFilter: (arr) => arr || [],
    fetchDashboardStats: vi.fn().mockResolvedValue(null),
    updateAppointmentStatus: vi.fn(),
    addAppointment: vi.fn(),
    addNotification: vi.fn(),
    addToast: vi.fn(),
    db: {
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
    }
  })
}));

import Dashboard from '../pages/Dashboard';

afterEach(() => {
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
});
