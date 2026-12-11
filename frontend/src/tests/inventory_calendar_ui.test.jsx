// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const mockAddProduct = vi.fn();
const mockUpdateProduct = vi.fn();
const mockUpdateProductQuantity = vi.fn();
const mockDeleteProduct = vi.fn();
const mockAddSupplier = vi.fn();
const mockAddAppointment = vi.fn();
const mockUpdateAppointment = vi.fn();
const mockUpdateAppointmentStatus = vi.fn();
const mockAddCustomer = vi.fn();
const mockAddNotification = vi.fn();
const mockAddToast = vi.fn();

const mockState = {
  currentUser: { _id: 'u1', name: 'Owner Test', role: 'SALON_OWNER', salonId: 's1', branchId: 'b1' },
  currentBranch: { _id: 'b1', name: 'Main Studio' },
  db: {
    products: [
      {
        _id: 'prod1',
        salonId: 's1',
        branchId: 'b1',
        name: 'Moroccan Argan Oil',
        sku: 'MAO-01',
        category: 'Hair Care',
        quantity: 10,
        unit: 'bottles',
        minStock: 3,
        reorderLevel: 5,
        purchasePrice: 400,
        sellingPrice: 850
      },
      {
        _id: 'prodArchived',
        salonId: 's1',
        branchId: 'b1',
        name: 'Legacy Archived Spray',
        sku: 'OLD-99',
        category: 'Hair Care',
        quantity: 0,
        isArchived: true,
        status: 'Archived',
        purchasePrice: 100,
        sellingPrice: 200
      }
    ],
    suppliers: [{ _id: 'sup1', salonId: 's1', name: 'Luxe Beauty Supply' }],
    inventoryConsumptions: [],
    inventoryMovements: [
      {
        _id: 'mov1',
        salonId: 's1',
        productId: 'prod1',
        productName: 'Moroccan Argan Oil',
        sku: 'MAO-01',
        type: 'PURCHASE',
        previousQuantity: 5,
        changeQuantity: 5,
        newQuantity: 10,
        reason: 'Purchase: Initial batch',
        userName: 'Owner Test',
        timestamp: new Date().toISOString()
      }
    ],
    appointments: [],
    customers: [{ _id: 'c1', salonId: 's1', name: 'Aarav', phone: '9999988888' }],
    services: [{ _id: 'srv1', salonId: 's1', name: 'Signature Haircut', price: 800, duration: 30 }],
    staff: [{ _id: 'st1', salonId: 's1', branchId: 'b1', name: 'Meera', status: 'Active' }],
    branches: [{ _id: 'b1', salonId: 's1', name: 'Main Studio' }],
    invoices: []
  }
};

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    currentUser: mockState.currentUser,
    currentBranch: mockState.currentBranch,
    tenantFilter: (arr) => arr || [],
    db: mockState.db,
    addProduct: mockAddProduct,
    updateProduct: mockUpdateProduct,
    updateProductQuantity: mockUpdateProductQuantity,
    deleteProduct: mockDeleteProduct,
    addSupplier: mockAddSupplier,
    addAppointment: mockAddAppointment,
    updateAppointment: mockUpdateAppointment,
    updateAppointmentStatus: mockUpdateAppointmentStatus,
    addCustomer: mockAddCustomer,
    addNotification: mockAddNotification,
    addToast: mockAddToast,
    hasPermission: () => true,
    PERMISSIONS: {
      INVENTORY_EDIT: 'inventory.edit',
      APPOINTMENTS_CREATE: 'appointments.create',
      BILLING_CREATE: 'billing.create'
    }
  })
}));

import Inventory from '../pages/Inventory';
import Appointments from '../pages/Appointments';

afterEach(() => {
  vi.clearAllMocks();
  cleanup();
});

describe('Task 1 & Task 2 UI Tests — Inventory & Appointments Calendar', () => {
  test('Inventory excludes archived products, submits new product, adjusts stock with reason/preview, and confirms delete', async () => {
    mockAddProduct.mockResolvedValue({ _id: 'prod2', name: 'Silk Mask', sku: 'SLK-02', quantity: 8 });
    mockUpdateProductQuantity.mockResolvedValue({ _id: 'prod1', quantity: 14 });
    mockDeleteProduct.mockResolvedValue({ success: true, archived: true });

    render(<Inventory />);

    // Archived product must be hidden from active catalog
    expect(screen.getByText('Moroccan Argan Oil')).toBeTruthy();
    expect(screen.queryByText('Legacy Archived Spray')).toBeNull();

    // 1. Add Product submission
    fireEvent.click(screen.getByRole('button', { name: /Add Product SKU/i }));
    fireEvent.change(screen.getByPlaceholderText(/Hair Color/i), { target: { value: 'Silk Mask' } });
    fireEvent.change(screen.getByPlaceholderText(/CLR-LUR-05/i), { target: { value: 'SLK-02' } });
    fireEvent.submit(screen.getByRole('button', { name: /Save Product SKU/i }).closest('form'));

    await waitFor(() => expect(mockAddProduct).toHaveBeenCalledTimes(1));
    expect(mockAddProduct.mock.calls[0][0]).toMatchObject({
      name: 'Silk Mask',
      sku: 'SLK-02',
      branchId: 'b1'
    });

    // 2. Stock Adjustment (Increase / Decrease, Reason, Live Updated Stock, Negative Guard)
    fireEvent.click(screen.getByRole('button', { name: /Adjust Stock/i }));
    expect(screen.getByText(/Current Stock:/i)).toBeTruthy();

    // Test Decrease > Current Stock shows error and disables submit
    fireEvent.click(screen.getByRole('button', { name: /Decrease Stock/i }));
    const qtyInput = screen.getByDisplayValue('1');
    fireEvent.change(qtyInput, { target: { value: '15' } }); // 10 - 15 = -5
    const confirmAdjBtn = screen.getByRole('button', { name: /Confirm Stock Adjustment/i });
    expect(confirmAdjBtn.disabled).toBe(true);

    // Valid Increase +4 with Reason = Purchase
    fireEvent.click(screen.getByRole('button', { name: /Increase Stock/i }));
    fireEvent.change(qtyInput, { target: { value: '4' } });
    expect(screen.getByText(/14 bottles/)).toBeTruthy(); // Updated Stock preview = 10 + 4 = 14
    fireEvent.submit(confirmAdjBtn.closest('form'));

    await waitFor(() => expect(mockUpdateProductQuantity).toHaveBeenCalledTimes(1));
    expect(mockUpdateProductQuantity).toHaveBeenCalledWith('prod1', 4, 'Purchase', 'PURCHASE');

    // 3. Delete confirmation modal -> calls deleteProduct
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    expect(screen.getByText(/Delete Product/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Confirm Delete/i }));

    await waitFor(() => expect(mockDeleteProduct).toHaveBeenCalledWith('prod1'));

    // 4. Stock Movements ledger visible in Audit pane
    fireEvent.click(screen.getByRole('button', { name: /Stock Movements & Audit History/i }));
    expect(screen.getByText('Stock Movement Ledger (1)')).toBeTruthy();
    expect(screen.getByText('Purchase: Initial batch')).toBeTruthy();
  });

  test('Appointments opens in Month view by default showing current month and switches between Week, Day, and Month cleanly', () => {
    const { container } = render(<Appointments setActivePage={vi.fn()} setSelectedApptForCheckout={vi.fn()} />);

    const expectedMonthLabel = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    expect(screen.getByText(expectedMonthLabel)).toBeTruthy();

    // Default active button must be Monthly View and render .gcal-month-grid
    const monthlyBtn = screen.getByRole('button', { name: 'Monthly View' });
    expect(monthlyBtn.className).toContain('active');
    expect(container.querySelector('.gcal-month-grid')).toBeTruthy();

    // Switch to Weekly View
    const weeklyBtn = screen.getByRole('button', { name: 'Weekly View' });
    fireEvent.click(weeklyBtn);
    expect(weeklyBtn.className).toContain('active');
    expect(container.querySelector('.gcal-week-body')).toBeTruthy();

    // Switch to Daily View
    const dailyBtn = screen.getByRole('button', { name: 'Daily View' });
    fireEvent.click(dailyBtn);
    expect(dailyBtn.className).toContain('active');
    expect(container.querySelector('.gcal-day-header')).toBeTruthy();

    // Switch back to Monthly View
    fireEvent.click(monthlyBtn);
    expect(monthlyBtn.className).toContain('active');
    expect(container.querySelector('.gcal-month-grid')).toBeTruthy();
  });
});
