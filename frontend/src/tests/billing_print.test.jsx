// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, afterEach, vi, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const mockSave = vi.fn().mockResolvedValue(undefined);
const mockFrom = vi.fn(() => ({ save: mockSave }));
const mockSet = vi.fn(() => ({ from: mockFrom }));
const mockHtml2Pdf = vi.fn(() => ({ set: mockSet }));

vi.mock('html2pdf.js', () => ({
  default: mockHtml2Pdf
}));

const mockCreateInvoice = vi.fn();
const mockRefundInvoice = vi.fn();
const mockUpdateAppointmentStatus = vi.fn();
const mockAddNotification = vi.fn();
const mockAddToast = vi.fn();

const defaultInvoices = [
  {
    _id: 'inv1',
    invoiceNumber: 'INV-2026-0101',
    customerId: 'c1',
    staffId: 'st1',
    branchId: 'b1',
    services: [{ serviceId: 'srv1', name: 'Keratin Spa', category: 'Hair', price: 2500, quantity: 1 }],
    products: [{ productId: 'prod1', name: 'Argan Serum', price: 800, quantity: 2 }],
    tax: 18,
    discount: 300,
    loyaltyPointsRedeemed: 100,
    finalAmount: 4438,
    paymentMethod: 'UPI',
    paymentStatus: 'Paid',
    createdAt: '2026-12-01T10:30:00.000Z'
  }
];

const mockDb = {
  customers: [
    { _id: 'c1', name: 'Ananya Verma', phone: '9876501122', email: 'ananya@example.com', loyaltyPoints: 200 }
  ],
  staff: [
    { _id: 'st1', name: 'Rohan Stylist', branchId: 'b1', status: 'Active' }
  ],
  services: [
    { _id: 'srv1', name: 'Keratin Spa', category: 'Hair', price: 2500 }
  ],
  products: [
    { _id: 'prod1', name: 'Argan Serum', sku: 'ARG-01', sellingPrice: 800, quantity: 10 }
  ],
  branches: [
    { _id: 'b1', name: 'Bandra Flagship' }
  ],
  invoices: [...defaultInvoices]
};

vi.mock('../context/AppContext', () => ({
  useApp: () => ({
    currentSalon: {
      _id: 'salon1',
      name: 'Luxe & Gold Salon',
      businessType: 'Premium Salon & Spa',
      address: 'Bandra West, Mumbai',
      phone: '+91 9876543210',
      gstNumber: '27AABCU9603R1ZM',
      logoUrl: '/salonsync-icon.png'
    },
    currentBranch: { _id: 'b1', name: 'Bandra Flagship', address: 'Hill Road', city: 'Mumbai' },
    currentUser: { _id: 'u1', name: 'Alex Owner', role: 'SALON_OWNER', salonId: 'salon1' },
    tenantFilter: (arr) => arr || [],
    createInvoice: mockCreateInvoice,
    refundInvoice: mockRefundInvoice,
    updateAppointmentStatus: mockUpdateAppointmentStatus,
    addNotification: mockAddNotification,
    addToast: mockAddToast,
    hasPermission: () => true,
    PERMISSIONS: {
      BILLING_VIEW: 'billing.view',
      BILLING_CREATE: 'billing.create',
      BILLING_REFUND: 'billing.refund'
    },
    db: mockDb
  })
}));

import Billing, { InvoiceTemplate } from '../pages/Billing';
import AuthPages from '../pages/Auth/AuthPages';

beforeEach(() => {
  vi.clearAllMocks();
  mockDb.branches = [{ _id: 'b1', name: 'Bandra Flagship' }];
  mockDb.invoices = [...defaultInvoices];
  window.print = vi.fn();
  window.confirm = vi.fn(() => true);
});

afterEach(() => {
  document.body.classList.remove('has-invoice-print');
  cleanup();
});

describe('Phase 1 — Invoice Printing & PDF Download QA Tests', () => {
  test('InvoiceTemplate renders complete invoice fields, totals, staffName, status, logo & broken-logo fallback', () => {
    const sampleInvoice = {
      _id: 'inv-full',
      invoiceNumber: 'INV-9001',
      services: [
        { name: 'Signature Haircut', category: 'Styling', price: 1200, quantity: 1 },
        { name: 'Hair Spa', category: 'Treatment', price: 1500, quantity: 2 }
      ],
      products: [
        { name: 'Moroccan Oil', price: 900, quantity: 1 }
      ],
      tax: 18,
      discount: 200,
      loyaltyPointsRedeemed: 50,
      finalAmount: 5768,
      paymentMethod: 'Card',
      paymentStatus: 'Refunded',
      createdAt: '2026-12-01T12:00:00.000Z'
    };

    const { container } = render(
      <InvoiceTemplate
        invoice={sampleInvoice}
        customer={{ name: 'Meera Kapoor', phone: '9988776655', email: 'meera@test.com' }}
        salon={{ name: 'Luxe Studio', businessType: 'Luxury Salon', address: 'MG Road', phone: '022-1234', gstNumber: '27ABCDE1234F1Z5', logoUrl: '/salonsync-icon.png' }}
        branch={{ name: 'Flagship', city: 'Pune' }}
        staffName="Aarav Mehta"
      />
    );

    expect(screen.getAllByText('Luxe Studio').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('#INV-9001')).toBeTruthy();
    expect(screen.getByText('GSTIN: 27ABCDE1234F1Z5')).toBeTruthy();
    expect(screen.getByText('Meera Kapoor')).toBeTruthy();
    expect(screen.getByText(/Aarav Mehta/)).toBeTruthy();
    expect(screen.getByText('Signature Haircut')).toBeTruthy();
    expect(screen.getByText('Moroccan Oil')).toBeTruthy();
    expect(screen.getByText('GST (18%)')).toBeTruthy();
    expect(screen.getByText('Loyalty Redeemed')).toBeTruthy();
    expect(screen.getByText('Refunded')).toBeTruthy();
    expect(screen.getByText(/This is a computer-generated invoice/)).toBeTruthy();

    const logoImg = container.querySelector('img[alt="Luxe Studio logo"]');
    expect(logoImg).toBeTruthy();
    fireEvent.error(logoImg);
    expect(container.querySelector('img[alt="Luxe Studio logo"]')).toBeNull();
    expect(screen.getByText('LU')).toBeTruthy();
  });

  test('renders multi-page invoices cleanly without clipping rows', () => {
    const manyServices = Array.from({ length: 30 }, (_, idx) => ({
      name: `Treatment Item ${idx + 1}`,
      price: 500,
      quantity: 1
    }));
    const multiPageInvoice = {
      _id: 'inv-multi',
      invoiceNumber: 'INV-MULTI-30',
      services: manyServices,
      products: [],
      tax: 0,
      discount: 0,
      finalAmount: 15000,
      paymentMethod: 'UPI',
      paymentStatus: 'Paid',
      createdAt: '2026-12-01T12:00:00.000Z'
    };

    render(<InvoiceTemplate invoice={multiPageInvoice} salon={{ name: 'MultiPage Salon' }} />);
    expect(screen.getByText('Treatment Item 1')).toBeTruthy();
    expect(screen.getByText('Treatment Item 30')).toBeTruthy();
  });

  test('opening existing invoice mounts isolated body.invoice-print-portal, prints via window.print(), exports PDF via html2pdf, and refunds', async () => {
    render(<Billing />);

    fireEvent.click(screen.getByRole('button', { name: /Invoice History/i }));
    fireEvent.click(screen.getByRole('button', { name: /View/i }));

    // Isolated print portal mounted outside .modal-backdrop-overlay directly on document.body
    const printPortal = document.body.querySelector(':scope > .invoice-print-portal');
    expect(printPortal).toBeTruthy();
    expect(document.body.classList.contains('has-invoice-print')).toBe(true);
    expect(printPortal.closest('.modal-backdrop-overlay')).toBeNull();
    expect(printPortal.textContent).toContain('#INV-2026-0101');
    expect(printPortal.textContent).toContain('Ananya Verma');

    // Trigger Print button
    fireEvent.click(screen.getByRole('button', { name: /Print/i }));
    await waitFor(() => {
      expect(window.print).toHaveBeenCalledTimes(1);
    }, { timeout: 2000 });

    // Trigger PDF download button
    fireEvent.click(screen.getByRole('button', { name: /PDF/i }));
    await waitFor(() => {
      expect(mockHtml2Pdf).toHaveBeenCalledTimes(1);
      expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({
        jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' },
        html2canvas: expect.objectContaining({ scrollX: 0, scrollY: 0, useCORS: true })
      }));
      expect(mockSave).toHaveBeenCalledTimes(1);
    });

    // Trigger Refund button inside preview modal
    mockRefundInvoice.mockResolvedValueOnce({
      _id: 'inv1',
      invoiceNumber: 'INV-2026-0101',
      customerId: 'c1',
      staffId: 'st1',
      services: [{ serviceId: 'srv1', name: 'Keratin Spa', price: 2500, quantity: 1 }],
      products: [{ productId: 'prod1', name: 'Argan Serum', price: 800, quantity: 2 }],
      tax: 18,
      discount: 300,
      finalAmount: 4438,
      paymentMethod: 'UPI',
      paymentStatus: 'Refunded',
      createdAt: '2026-12-01T10:30:00.000Z'
    });
    const refundButtons = screen.getAllByRole('button', { name: /Refund/i });
    fireEvent.click(refundButtons[refundButtons.length - 1]);
    await waitFor(() => {
      expect(mockRefundInvoice).toHaveBeenCalledWith('inv1');
    });

    // Close preview -> removes print portal & body class cleanly
    fireEvent.click(screen.getByRole('button', { name: /Close preview/i }));
    expect(document.body.querySelector(':scope > .invoice-print-portal')).toBeNull();
    expect(document.body.classList.contains('has-invoice-print')).toBe(false);
  });

  test('newly created POS invoice opens print-ready preview and guards against double checkout submission', async () => {
    let resolveInvoice;
    mockCreateInvoice.mockImplementation(() => new Promise(res => { resolveInvoice = res; }));

    const { container } = render(<Billing />);
    const form = container.querySelector('form');
    const serviceSelect = form.querySelector('select');
    // Select first service (-- Add Treatment Service --)
    fireEvent.change(serviceSelect, { target: { value: 'srv1' } });
    const addButtons = screen.getAllByRole('button', { name: /^Add$/i });
    fireEvent.click(addButtons[0]);

    fireEvent.submit(form);
    fireEvent.submit(form); // rapid second submit must be blocked

    expect(mockCreateInvoice).toHaveBeenCalledTimes(1);

    resolveInvoice({
      _id: 'inv-new',
      invoiceNumber: 'INV-NEW-777',
      services: [{ serviceId: 'srv1', name: 'Keratin Spa', price: 2500, quantity: 1 }],
      products: [],
      tax: 18,
      discount: 0,
      finalAmount: 2950,
      paymentMethod: 'UPI',
      paymentStatus: 'Paid',
      createdAt: '2026-12-01T15:00:00.000Z'
    });

    await waitFor(() => {
      const printPortal = document.body.querySelector(':scope > .invoice-print-portal');
      expect(printPortal).toBeTruthy();
      expect(printPortal.textContent).toContain('#INV-NEW-777');
    });
  });

  test('AuthPages forgot-password submits to backend API instead of faking an OTP email timeout', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 501,
      json: async () => ({ success: false, message: 'Password reset is not yet implemented', mock: true })
    });

    render(<AuthPages defaultView="login" onAuthSuccess={vi.fn()} onBackToLanding={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Forgot Password\?/i }));

    fireEvent.change(screen.getByPlaceholderText('alex@luxegold.com'), { target: { value: 'owner@salon.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Request Password Reset/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/auth/forgot-password'),
        expect.objectContaining({ method: 'POST' })
      );
      expect(screen.getByText(/Password reset is not yet implemented/i)).toBeTruthy();
    });
    expect(screen.queryByText(/A 6-digit OTP code has been sent/i)).toBeNull();
  });

  test('Billing History KPI cards filter by currentBranch and exclude Refunded & Cancelled bills from revenue', () => {
    const todayIso = new Date().toISOString();
    mockDb.branches = [
      { _id: 'b1', name: 'Bandra Flagship' },
      { _id: 'b2', name: 'Juhu Suite' }
    ];
    mockDb.invoices = [
      {
        _id: 'inv-paid-b1',
        invoiceNumber: 'INV-B1-1',
        branchId: 'b1',
        services: [{ serviceId: 'srv1', name: 'Haircut', price: 1000, quantity: 1 }],
        products: [],
        tax: 18,
        discount: 0,
        finalAmount: 1180,
        paymentMethod: 'UPI',
        paymentStatus: 'Paid',
        createdAt: todayIso
      },
      {
        _id: 'inv-refund-b1',
        invoiceNumber: 'INV-B1-REF',
        branchId: 'b1',
        services: [{ serviceId: 'srv1', name: 'Hair Spa', price: 2000, quantity: 1 }],
        products: [],
        tax: 18,
        discount: 0,
        finalAmount: 2360,
        paymentMethod: 'Cash',
        paymentStatus: 'Refunded',
        createdAt: todayIso
      },
      {
        _id: 'inv-paid-b2',
        invoiceNumber: 'INV-B2-OTHER',
        branchId: 'b2',
        services: [{ serviceId: 'srv1', name: 'Other Branch', price: 5000, quantity: 1 }],
        products: [],
        tax: 0,
        discount: 0,
        finalAmount: 5000,
        paymentMethod: 'Card',
        paymentStatus: 'Paid',
        createdAt: todayIso
      }
    ];

    const { container } = render(<Billing />);
    fireEvent.click(screen.getByRole('button', { name: /Invoice History/i }));

    const kpiValues = Array.from(container.querySelectorAll('.billing-kpi-value')).map(el => el.textContent);
    const kpiLabels = Array.from(container.querySelectorAll('.billing-kpi-label')).map(el => el.textContent);

    // Only 1 Paid invoice in b1; refunded b1 and paid b2 are excluded from revenue & paid counts
    expect(kpiValues[0]).toBe('1');
    expect(kpiLabels[0]).toContain('Paid Invoices (1 refunded)');
    expect(kpiValues[1]).toContain('1,180');
    expect(kpiLabels[1]).toContain('Net ₹1,000');
    expect(kpiValues[2]).toContain('1,180');
    expect(kpiValues[3]).toBe('1');
    expect(kpiLabels[3]).toContain('1,180');
  });
});
