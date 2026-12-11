const request = require('supertest');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { setupDB } = require('../setup');
const models = require('../../src/models');
const apiRoutes = require('../../src/routes/api');

const app = express();
app.use(express.json());
app.use('/api', apiRoutes);

setupDB();

const getBusinessTodayStr = (timeZone = process.env.SALON_TIMEZONE || 'Asia/Kolkata') => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
};

const addDaysYmd = (ymd, delta) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta, 12, 0, 0)).toISOString().slice(0, 10);
};

describe('QA Audit — Inventory CRUD/Adjust/Archive, Calendar & Dashboard Appointments Parity', () => {
  let salonA, salonB, branchA1, branchA2, branchB1;
  let ownerA, managerA1, ownerB;
  let tokenOwnerA, tokenManagerA1, tokenOwnerB;
  let staffA1, staffA2, customerA;

  beforeEach(async () => {
    salonA = await models.Salon.create({
      name: 'QA Audit Salon A',
      ownerName: 'Owner A',
      email: 'ownerA@qa-inv.com',
      phone: '9800000001'
    });
    salonB = await models.Salon.create({
      name: 'QA Audit Salon B',
      ownerName: 'Owner B',
      email: 'ownerB@qa-inv.com',
      phone: '9800000002'
    });

    branchA1 = await models.Branch.create({ salonId: salonA._id, name: 'Branch A1', city: 'Pune' });
    branchA2 = await models.Branch.create({ salonId: salonA._id, name: 'Branch A2', city: 'Mumbai' });
    branchB1 = await models.Branch.create({ salonId: salonB._id, name: 'Branch B1', city: 'Delhi' });

    ownerA = await models.User.create({
      name: 'Owner A',
      email: 'ownerA@qa-inv.com',
      phone: '9800000001',
      password: 'hash',
      role: 'SALON_OWNER',
      salonId: salonA._id,
      branchId: branchA1._id
    });
    managerA1 = await models.User.create({
      name: 'Manager A1',
      email: 'mgrA1@qa-inv.com',
      phone: '9800000003',
      password: 'hash',
      role: 'SALON_MANAGER',
      salonId: salonA._id,
      branchId: branchA1._id
    });
    ownerB = await models.User.create({
      name: 'Owner B',
      email: 'ownerB@qa-inv.com',
      phone: '9800000002',
      password: 'hash',
      role: 'SALON_OWNER',
      salonId: salonB._id,
      branchId: branchB1._id
    });

    tokenOwnerA = jwt.sign({ id: ownerA._id, role: 'SALON_OWNER' }, process.env.JWT_SECRET);
    tokenManagerA1 = jwt.sign({ id: managerA1._id, role: 'SALON_MANAGER' }, process.env.JWT_SECRET);
    tokenOwnerB = jwt.sign({ id: ownerB._id, role: 'SALON_OWNER' }, process.env.JWT_SECRET);

    staffA1 = await models.Staff.create({
      salonId: salonA._id,
      branchId: branchA1._id,
      name: 'Stylist One',
      phone: '9800000011'
    });
    staffA2 = await models.Staff.create({
      salonId: salonA._id,
      branchId: branchA2._id,
      name: 'Stylist Two',
      phone: '9800000012'
    });
    customerA = await models.Customer.create({
      salonId: salonA._id,
      branchId: branchA1._id,
      name: 'Client Priya',
      phone: '9800000022'
    });
  });

  describe('TASK 1: Inventory Creation, Stock Adjustment, Concurrency & Safe Archive', () => {
    test('creates a product with empty optional supplierId/expiryDate, rejects invalid/duplicate SKU, and persists in MongoDB', async () => {
      const createRes = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({
          name: '  Argan Oil Serum  ',
          sku: '  ARG-100  ',
          category: 'Hair Care',
          quantity: 12,
          unit: 'bottles',
          minStock: 3,
          reorderLevel: 6,
          purchasePrice: 350,
          sellingPrice: 799,
          supplierId: '',
          expiryDate: ''
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.success).toBe(true);
      expect(createRes.body.data.name).toBe('Argan Oil Serum');
      expect(createRes.body.data.sku).toBe('ARG-100');
      expect(createRes.body.data.isArchived).toBe(false);

      const saved = await models.Product.findById(createRes.body.data._id).lean();
      expect(saved).toBeTruthy();
      expect(saved.quantity).toBe(12);
      expect(String(saved.branchId)).toBe(String(branchA1._id));

      // Reject duplicate SKU (case-insensitive)
      const dupRes = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({
          name: 'Duplicate SKU Serum',
          sku: 'arg-100',
          quantity: 5,
          purchasePrice: 200,
          sellingPrice: 500
        });
      expect(dupRes.status).toBe(409);

      // Reject negative price
      const negRes = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .send({
          name: 'Bad Price Product',
          sku: 'BAD-1',
          quantity: 5,
          purchasePrice: -10,
          sellingPrice: 100
        });
      expect(negRes.status).toBe(400);
    });

    test('increases stock, decreases stock, prevents negative stock, and records InventoryMovement ledger', async () => {
      const product = await models.Product.create({
        salonId: salonA._id,
        branchId: branchA1._id,
        name: 'Keratin Mask',
        sku: 'KER-200',
        quantity: 20,
        purchasePrice: 400,
        sellingPrice: 900,
        lowStockThreshold: 5
      });

      // Increase +15 (Purchase)
      const incRes = await request(app)
        .post(`/api/products/${product._id}/adjust-stock`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('Idempotency-Key', 'qa-inc-1')
        .send({ delta: 15, reason: 'Purchase: Vendor invoice #881', type: 'PURCHASE' });

      expect(incRes.status).toBe(200);
      expect(incRes.body.data.quantity).toBe(35);

      // Decrease -5 (Damaged)
      const decRes = await request(app)
        .post(`/api/products/${product._id}/adjust-stock`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('Idempotency-Key', 'qa-dec-1')
        .send({ delta: -5, reason: 'Damaged: Leaked jar', type: 'DAMAGE' });

      expect(decRes.status).toBe(200);
      expect(decRes.body.data.quantity).toBe(30);

      // Reject excessive decrease (-31 from 30 -> would become -1)
      const overRes = await request(app)
        .post(`/api/products/${product._id}/adjust-stock`)
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('Idempotency-Key', 'qa-over-1')
        .send({ delta: -31, reason: 'Correction: Over-deduct test' });

      expect(overRes.status).toBe(400);
      expect(overRes.body.success).toBe(false);

      const dbProd = await models.Product.findById(product._id).lean();
      expect(dbProd.quantity).toBe(30);

      // Verify ledger via GET /api/inventory/movements
      const movRes = await request(app)
        .get(`/api/inventory/movements?productId=${product._id}`)
        .set('Authorization', `Bearer ${tokenOwnerA}`);

      expect(movRes.status).toBe(200);
      expect(movRes.body.data.length).toBe(2);
      const types = movRes.body.data.map(m => m.type);
      expect(types).toContain('PURCHASE');
      expect(types).toContain('DAMAGE');
    });

    test('preserves atomic stock concurrency on simultaneous adjust-stock deductions', async () => {
      const product = await models.Product.create({
        salonId: salonA._id,
        branchId: branchA1._id,
        name: 'Atomic Tonic',
        sku: 'ATOM-50',
        quantity: 50,
        purchasePrice: 100,
        sellingPrice: 250
      });

      const responses = await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
          request(app)
            .post(`/api/products/${product._id}/adjust-stock`)
            .set('Authorization', `Bearer ${tokenOwnerA}`)
            .set('Idempotency-Key', `atomic-adj-${idx}`)
            .send({ delta: -7, reason: `Concurrent usage #${idx}` })
        )
      );

      const successes = responses.filter(r => r.status === 200);
      const failures = responses.filter(r => r.status === 400);
      expect(successes.length).toBe(7);
      expect(failures.length).toBe(3);

      const finalProd = await models.Product.findById(product._id).lean();
      expect(finalProd.quantity).toBe(1);
    });

    test('permanently deletes unused product, safely archives product with history, preserves reports/refunds, and enforces ownership', async () => {
      // 1. Unused product -> hard delete
      const unused = await models.Product.create({
        salonId: salonA._id,
        branchId: branchA1._id,
        name: 'Temporary Brush',
        sku: 'TMP-BRUSH',
        quantity: 10,
        purchasePrice: 50,
        sellingPrice: 120
      });

      // Cross-tenant delete blocked (404)
      const crossDel = await request(app)
        .delete(`/api/products/${unused._id}`)
        .set('Authorization', `Bearer ${tokenOwnerB}`);
      expect(crossDel.status).toBe(404);

      const delUnused = await request(app)
        .delete(`/api/products/${unused._id}`)
        .set('Authorization', `Bearer ${tokenOwnerA}`);
      expect(delUnused.status).toBe(200);
      expect(delUnused.body.deleted).toBe(true);
      expect(delUnused.body.archived).toBe(false);
      expect(await models.Product.findById(unused._id)).toBeNull();

      // 2. Branch A2 product -> Manager A1 blocked (403)
      const branchA2Prod = await models.Product.create({
        salonId: salonA._id,
        branchId: branchA2._id,
        name: 'Branch A2 Exclusive',
        sku: 'BA2-001',
        quantity: 5,
        purchasePrice: 100,
        sellingPrice: 250
      });
      const mgrCrossBranch = await request(app)
        .delete(`/api/products/${branchA2Prod._id}`)
        .set('Authorization', `Bearer ${tokenManagerA1}`);
      expect(mgrCrossBranch.status).toBe(403);

      // 3. Product with Invoice & InventoryMovement history -> safely soft-archived
      const used = await models.Product.create({
        salonId: salonA._id,
        branchId: branchA1._id,
        name: 'Historical Silk Shampoo',
        sku: 'HIST-SHP',
        quantity: 2,
        purchasePrice: 300,
        sellingPrice: 700,
        lowStockThreshold: 5
      });

      const invRes = await request(app)
        .post('/api/invoices')
        .set('Authorization', `Bearer ${tokenOwnerA}`)
        .set('Idempotency-Key', 'qa-inv-hist-1')
        .send({
          customerId: customerA._id,
          branchId: branchA1._id,
          products: [{ productId: used._id, name: used.name, price: 700, quantity: 1 }],
          paymentMethod: 'Cash',
          finalAmount: 700
        });
      expect(invRes.status).toBe(201);

      const archiveRes = await request(app)
        .delete(`/api/products/${used._id}`)
        .set('Authorization', `Bearer ${tokenOwnerA}`);

      expect(archiveRes.status).toBe(200);
      expect(archiveRes.body.archived).toBe(true);
      expect(archiveRes.body.deleted).toBe(false);

      const dbUsed = await models.Product.findById(used._id).lean();
      expect(dbUsed).toBeTruthy();
      expect(dbUsed.isArchived).toBe(true);
      expect(dbUsed.status).toBe('Archived');

      // Excluded from default GET /api/products
      const listRes = await request(app)
        .get('/api/products')
        .set('Authorization', `Bearer ${tokenOwnerA}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.map(p => String(p._id))).not.toContain(String(used._id));

      // Excluded from dashboard lowStockAlerts even though quantity (1) <= lowStockThreshold (5)
      const dashRes = await request(app)
        .get(`/api/dashboard/stats?branchId=${branchA1._id}`)
        .set('Authorization', `Bearer ${tokenOwnerA}`);
      expect(dashRes.status).toBe(200);
      expect(dashRes.body.data.lowStockAlerts).toBe(0);

      // Historical invoice & movement trail still intact
      const movRes = await request(app)
        .get(`/api/inventory/movements?productId=${used._id}`)
        .set('Authorization', `Bearer ${tokenOwnerA}`);
      expect(movRes.status).toBe(200);
      expect(movRes.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('TASK 3: Dashboard Appointment Statistics Reconciliation & Business Timezone Accuracy', () => {
    test('counts UTC-midnight today appointments, completed today, excludes cancelled, and reconciles upcoming across branches', async () => {
      const todayYmd = getBusinessTodayStr();
      const tomorrowYmd = addDaysYmd(todayYmd, 1);
      const yesterdayYmd = addDaysYmd(todayYmd, -1);

      // Today UTC-midnight Scheduled (Branch A1) -> counts in todayAppointments + upcomingAppointments
      await models.Appointment.create({
        salonId: salonA._id,
        branchId: branchA1._id,
        customerId: customerA._id,
        staffId: staffA1._id,
        date: new Date(`${todayYmd}T00:00:00.000Z`),
        time: '23:55',
        status: 'Scheduled',
        services: [{ name: 'Haircut', price: 500 }]
      });

      // Today UTC-midnight Completed (Branch A1) -> counts in todayAppointments + todayCompletedAppointments, NOT upcoming
      await models.Appointment.create({
        salonId: salonA._id,
        branchId: branchA1._id,
        customerId: customerA._id,
        staffId: staffA1._id,
        date: new Date(`${todayYmd}T00:00:00.000Z`),
        time: '00:05',
        status: 'Completed',
        services: [{ name: 'Facial', price: 1500 }]
      });

      // Today UTC-midnight Cancelled (Branch A1) -> excluded from todayAppointments, completed, and upcoming
      await models.Appointment.create({
        salonId: salonA._id,
        branchId: branchA1._id,
        customerId: customerA._id,
        staffId: staffA1._id,
        date: new Date(`${todayYmd}T00:00:00.000Z`),
        time: '18:00',
        status: 'Cancelled',
        services: [{ name: 'Spa', price: 2000 }]
      });

      // Tomorrow Scheduled (Branch A1) -> counts ONLY in upcomingAppointments, NOT todayAppointments
      await models.Appointment.create({
        salonId: salonA._id,
        branchId: branchA1._id,
        customerId: customerA._id,
        staffId: staffA1._id,
        date: new Date(`${tomorrowYmd}T00:00:00.000Z`),
        time: '11:00',
        status: 'Confirmed',
        services: [{ name: 'Coloring', price: 2500 }]
      });

      // Yesterday Scheduled (Branch A1) -> historical, NOT today and NOT upcoming
      await models.Appointment.create({
        salonId: salonA._id,
        branchId: branchA1._id,
        customerId: customerA._id,
        staffId: staffA1._id,
        date: new Date(`${yesterdayYmd}T00:00:00.000Z`),
        time: '14:00',
        status: 'Scheduled',
        services: [{ name: 'Trim', price: 300 }]
      });

      // Today Scheduled on Branch A2 -> must NOT bleed into Branch A1 stats
      await models.Appointment.create({
        salonId: salonA._id,
        branchId: branchA2._id,
        customerId: customerA._id,
        staffId: staffA2._id,
        date: new Date(`${todayYmd}T00:00:00.000Z`),
        time: '23:50',
        status: 'Scheduled',
        services: [{ name: 'Blowdry', price: 700 }]
      });

      // 1. Branch A1 Dashboard Stats vs MongoDB + GET /api/appointments?branchId=branchA1&date=today
      const [statsA1, apptsTodayA1] = await Promise.all([
        request(app).get(`/api/dashboard/stats?branchId=${branchA1._id}`).set('Authorization', `Bearer ${tokenOwnerA}`),
        request(app).get(`/api/appointments?branchId=${branchA1._id}&date=${todayYmd}`).set('Authorization', `Bearer ${tokenOwnerA}`)
      ]);

      expect(statsA1.status).toBe(200);
      expect(apptsTodayA1.status).toBe(200);
      // 3 stored in Branch A1 for today (Scheduled + Completed + Cancelled)
      expect(apptsTodayA1.body.data.length).toBe(3);

      // Today's Appointments excludes Cancelled -> Scheduled (1) + Completed (1) = 2
      expect(statsA1.body.data.todayAppointments).toBe(2);
      expect(statsA1.body.data.todayCompletedAppointments).toBe(1);
      // Upcoming = today future Scheduled (1) + tomorrow Confirmed (1) = 2
      expect(statsA1.body.data.upcomingAppointments).toBe(2);

      // 2. Branch A2 isolated
      const statsA2 = await request(app)
        .get(`/api/dashboard/stats?branchId=${branchA2._id}`)
        .set('Authorization', `Bearer ${tokenOwnerA}`);
      expect(statsA2.status).toBe(200);
      expect(statsA2.body.data.todayAppointments).toBe(1);
      expect(statsA2.body.data.todayCompletedAppointments).toBe(0);
      expect(statsA2.body.data.upcomingAppointments).toBe(1);

      // 3. Salon B sees zero of Salon A's appointments
      const statsB = await request(app)
        .get('/api/dashboard/stats')
        .set('Authorization', `Bearer ${tokenOwnerB}`);
      expect(statsB.status).toBe(200);
      expect(statsB.body.data.todayAppointments).toBe(0);
      expect(statsB.body.data.upcomingAppointments).toBe(0);
    });
  });
});
