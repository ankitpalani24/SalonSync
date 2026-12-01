// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import {
  RevenueExpenseChart,
  MonthlyProfitChart,
  AppointmentTrendChart,
  CustomerGrowthChart,
  PopularServicesDonut
} from '../components/DashboardCharts';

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
