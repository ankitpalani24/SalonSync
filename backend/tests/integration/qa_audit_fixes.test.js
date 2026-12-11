const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const { setupDB } = require('../setup');
const models = require('../../src/models');
const apiRoutes = require('../../src/routes/api');

const app = express();
app.use(express.json());
app.use('/api', apiRoutes);

setupDB();

const getBusinessDateOffset = (daysDelta = 0, timeZone = process.env.SALON_TIMEZONE || 'Asia/Kolkata') => {
  const target = new Date(Date.now() + daysDelta * 86400000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(target);
};

const getBusinessCurrentHHMM = (offsetMinutes = 0, timeZone = process.env.SALON_TIMEZONE || 'Asia/Kolkata') => {
  const target = new Date(Date.now() + offsetMinutes * 60000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(target);
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${map.hour}:${map.minute}`;
};

describe('QA Audit Regression Suite — Dates, Customers, Staff, Lifecycle & Financial Integrity', () => {
  let salonA, salonB, branchA;
  let ownerA, ownerB, ownerAToken, ownerBToken;
  let activeStaff, inactiveStaff, customerA, serviceA;

  beforeEach(async () => {
    salonA = await models.Salon.create({
      name: 'Salon QA Alpha',
      ownerName: 'Owner Alpha',
      email: 'qa-alpha@test.com',
      phone: '9111111111'
    });
    salonB = await models.Salon.create({
      name: 'Salon QA Beta',
      ownerName: 'Owner Beta',
      email: 'qa-beta@test.com',
      phone: '9222222222'
    });
    branchA = await models.Branch.create({
      salonId: salonA._id,
      name: 'Alpha Main Branch',
      city: 'Mumbai'
    });
    ownerA = await models.User.create({
      name: 'Owner Alpha',
      email: 'qa-alpha@test.com',
      phone: '9111111111',
      password: 'hash',
      role: 'SALON_OWNER',
      salonId: salonA._id,
      branchId: branchA._id
    });
    ownerB = await models.User.create({
      name: 'Owner Beta',
      email: 'qa-beta@test.com',
      phone: '9222222222',
      password: 'hash',
      role: 'SALON_OWNER',
      salonId: salonB._id
    });
    ownerAToken = jwt.sign({ id: ownerA._id }, process.env.JWT_SECRET);
    ownerBToken = jwt.sign({ id: ownerB._id }, process.env.JWT_SECRET);

    activeStaff = await models.Staff.create({
      salonId: salonA._id,
      branchId: branchA._id,
      name: 'Active Stylist',
      phone: '9333333331',
      status: 'Active',
      commissionPercentage: 10
    });
    inactiveStaff = await models.Staff.create({
      salonId: salonA._id,
      branchId: branchA._id,
      name: 'Inactive Stylist',
      phone: '9333333332',
      status: 'Inactive'
    });
    customerA = await models.Customer.create({
      salonId: salonA._id,
      branchId: branchA._id,
      name: 'Meera Kapoor',
      phone: '9444444441',
      email: 'meera@example.com'
    });
    serviceA = await models.Service.create({
      salonId: salonA._id,
      name: 'Keratin Spa',
      category: 'Spa',
      duration: 60,
      price: 2000,
      materialCost: 200
    });
  });

  // 1. PAST DATE & SAME-DAY TIME VALIDATION
  test('rejects appointment creation on yesterday and same-day past time, accepts future date & future time', async () => {
    const yesterday = getBusinessDateOffset(-1);
    const tomorrow = getBusinessDateOffset(1);
    const today = getBusinessDateOffset(0);

    // Past calendar date
    const pastDateRes = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        customerId: customerA._id,
        staffId: activeStaff._id,
        branchId: branchA._id,
        date: yesterday,
        time: '19:00',
        duration: 30
      });
    expect(pastDateRes.status).toBe(400);
    expect(pastDateRes.body.success).toBe(false);
    expect(pastDateRes.body.message).toMatch(/past date/i);

    // Same-day past time (if current business time >= 00:15 so -15 min stays today)
    const nowHHMM = getBusinessCurrentHHMM(0);
    if (nowHHMM >= '00:15') {
      const pastTodayTime = getBusinessCurrentHHMM(-15);
      const pastTimeRes = await request(app)
        .post('/api/appointments')
        .set('Authorization', `Bearer ${ownerAToken}`)
        .send({
          customerId: customerA._id,
          staffId: activeStaff._id,
          branchId: branchA._id,
          date: today,
          time: pastTodayTime,
          duration: 30
        });
      expect(pastTimeRes.status).toBe(400);
      expect(pastTimeRes.body.message).toMatch(/already passed/i);
    }

    // Future date accepted
    const futureRes = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        customerId: customerA._id,
        staffId: activeStaff._id,
        branchId: branchA._id,
        date: tomorrow,
        time: '11:00',
        duration: 60,
        services: [{ serviceId: serviceA._id, name: serviceA.name, price: serviceA.price, duration: 60 }]
      });
    expect(futureRes.status).toBe(201);
    expect(futureRes.body.success).toBe(true);
  });

  test('rejects rescheduling active appointment to past date via PUT, but allows completing an earlier-today appointment', async () => {
    const tomorrow = getBusinessDateOffset(1);
    const yesterday = getBusinessDateOffset(-1);

    const createRes = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        customerId: customerA._id,
        staffId: activeStaff._id,
        date: tomorrow,
        time: '12:00',
        duration: 30
      });
    expect(createRes.status).toBe(201);
    const apptId = createRes.body.data._id;

    // Reschedule to past date rejected
    const badResched = await request(app)
      .put(`/api/appointments/${apptId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ date: yesterday, time: '14:00' });
    expect(badResched.status).toBe(400);

    // Completing an earlier historical/today active record succeeds without blocking status update
    const pastSeedAppt = await models.Appointment.create({
      salonId: salonA._id,
      branchId: branchA._id,
      customerId: customerA._id,
      staffId: activeStaff._id,
      date: new Date(yesterday),
      time: '10:00',
      status: 'In Progress'
    });
    const completeRes = await request(app)
      .put(`/api/appointments/${pastSeedAppt._id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ status: 'Completed' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.status).toBe('Completed');
  });

  // 2. INACTIVE STAFF PROTECTION
  test('rejects assigning appointments to an inactive staff member', async () => {
    const tomorrow = getBusinessDateOffset(1);
    const res = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        customerId: customerA._id,
        staffId: inactiveStaff._id,
        date: tomorrow,
        time: '15:00'
      });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/inactive staff/i);
  });

  // 3. CANCELLATION METADATA & LIFECYCLE PRESERVATION
  test('cancellation preserves cancellation metadata in MongoDB, releases slot, and hides from active list', async () => {
    const tomorrow = getBusinessDateOffset(2);
    const createRes = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        customerId: customerA._id,
        staffId: activeStaff._id,
        date: tomorrow,
        time: '15:00',
        duration: 60
      });
    expect(createRes.status).toBe(201);
    const apptId = createRes.body.data._id;

    const cancelRes = await request(app)
      .delete(`/api/appointments/${apptId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ cancellationReason: 'Client requested reschedule' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('Cancelled');
    expect(cancelRes.body.data.cancelledAt).toBeDefined();
    expect(cancelRes.body.data.cancellationReason).toBe('Client requested reschedule');

    const activeList = await request(app)
      .get('/api/appointments?scope=active')
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(activeList.body.data.map(a => String(a._id))).not.toContain(String(apptId));

    const historyList = await request(app)
      .get('/api/appointments?scope=history')
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(historyList.body.data.map(a => String(a._id))).toContain(String(apptId));

    // Rebook exact released slot
    const rebookRes = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        customerId: customerA._id,
        staffId: activeStaff._id,
        date: tomorrow,
        time: '15:00',
        duration: 60
      });
    expect(rebookRes.status).toBe(201);
  });

  // 4. CUSTOMER CREATION VALIDATION, DUPLICATES, PERSISTENCE & TENANT ISOLATION
  test('validates required fields, blocks duplicate phone/email within salon, allows cross-salon, and persists to GET', async () => {
    // Missing required fields
    const missingRes = await request(app)
      .post('/api/customers')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: '   ', phone: '' });
    expect(missingRes.status).toBe(400);

    // Valid creation
    const createRes = await request(app)
      .post('/api/customers')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        name: '  Riya Sharma  ',
        phone: '9555555555',
        email: 'RIYA@example.com',
        membershipLevel: 'Gold'
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.name).toBe('Riya Sharma');
    expect(createRes.body.data.email).toBe('riya@example.com');

    // Duplicate phone in same salon rejected with 409
    const dupPhoneRes = await request(app)
      .post('/api/customers')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Duplicate Phone', phone: '9555555555' });
    expect(dupPhoneRes.status).toBe(409);

    // Duplicate email in same salon rejected with 409
    const dupEmailRes = await request(app)
      .post('/api/customers')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Duplicate Email', phone: '9555555559', email: 'riya@example.com' });
    expect(dupEmailRes.status).toBe(409);

    // Same phone in Salon B is allowed (tenant isolation)
    const salonBCustRes = await request(app)
      .post('/api/customers')
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ name: 'Riya Beta', phone: '9555555555' });
    expect(salonBCustRes.status).toBe(201);

    // Salon A query returns Riya Sharma but never Riya Beta
    const listARes = await request(app)
      .get('/api/customers?search=Riya')
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(listARes.status).toBe(200);
    expect(listARes.body.data.some(c => c.name === 'Riya Sharma')).toBe(true);
    expect(listARes.body.data.some(c => c.name === 'Riya Beta')).toBe(false);
  });

  // 5. HISTORICAL INVOICE INTEGRITY WHEN SERVICE PRICE CHANGES
  test('changing service catalog price preserves historical invoice charged amount', async () => {
    const invRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('Idempotency-Key', 'qa-hist-price-inv-1')
      .send({
        customerId: customerA._id,
        staffId: activeStaff._id,
        branchId: branchA._id,
        services: [{ serviceId: serviceA._id, name: serviceA.name, price: 2000, quantity: 1 }],
        paymentMethod: 'Card',
        paymentStatus: 'Paid'
      });
    expect(invRes.status).toBe(201);
    const invId = invRes.body.data._id;
    expect(invRes.body.data.finalAmount).toBe(2000);

    // Update catalog service price from 2000 to 3500
    const updSrvRes = await request(app)
      .put(`/api/services/${serviceA._id}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ price: 3500 });
    expect(updSrvRes.status).toBe(200);
    expect(updSrvRes.body.data.price).toBe(3500);

    // Historical invoice must remain untouched at 2000
    const histInv = await models.Invoice.findById(invId);
    expect(histInv.finalAmount).toBe(2000);
    expect(histInv.services[0].price).toBe(2000);
  });

  // 6. INVOICE REFUND RESTORES PRODUCT STOCK ONCE (IDEMPOTENT) & EXCLUDES REFUND FROM P&L REVENUE
  test('refunding invoice restores product inventory once and marks invoice Refunded', async () => {
    const product = await models.Product.create({
      salonId: salonA._id,
      name: 'QA Serum',
      sku: 'QA-SRM-1',
      quantity: 10,
      purchasePrice: 300,
      sellingPrice: 600
    });

    const invRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('Idempotency-Key', 'qa-refund-inv-1')
      .send({
        customerId: customerA._id,
        staffId: activeStaff._id,
        branchId: branchA._id,
        products: [{ productId: product._id, quantity: 3 }],
        tax: 0,
        discount: 0,
        paymentMethod: 'UPI'
      });
    expect(invRes.status).toBe(201);
    const invId = invRes.body.data._id;

    let prodCheck = await models.Product.findById(product._id);
    expect(prodCheck.quantity).toBe(7);

    // First refund restores +3 stock -> back to 10
    const refundRes1 = await request(app)
      .post(`/api/invoices/${invId}/refund`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('Idempotency-Key', 'qa-refund-op-1');
    expect(refundRes1.status).toBe(200);
    expect(refundRes1.body.data.paymentStatus).toBe('Refunded');

    prodCheck = await models.Product.findById(product._id);
    expect(prodCheck.quantity).toBe(10);

    // Second refund attempt must NOT double-restore stock
    const refundRes2 = await request(app)
      .post(`/api/invoices/${invId}/refund`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('Idempotency-Key', 'qa-refund-op-2');
    expect(refundRes2.status).toBe(200);
    prodCheck = await models.Product.findById(product._id);
    expect(prodCheck.quantity).toBe(10);

    const movements = await models.InventoryMovement.find({ referenceId: invId, type: 'REFUND' });
    expect(movements.length).toBe(1);
    expect(movements[0].changeQuantity).toBe(3);

    // Dashboard P&L stats exclude refunded invoice revenue
    const pnlRes = await request(app)
      .get('/api/dashboard/stats')
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(pnlRes.status).toBe(200);
    expect(pnlRes.body.data.todayRevenue).toBe(0);
  });

  // 7. PASSWORD CHANGE ENDPOINT HASHES PASSWORD & ROTATES TOKEN VERSION
  test('POST /api/auth/change-password validates current password, enforces length, updates hash and rotates tokenVersion', async () => {
    const bcrypt = require('bcryptjs');
    const hashed = await bcrypt.hash('OldPass123!', 10);
    await models.User.findByIdAndUpdate(ownerA._id, { password: hashed, tokenVersion: 1 });

    // Wrong current password rejected
    const badRes = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ currentPassword: 'WrongPassword!', newPassword: 'NewPassword123!' });
    expect(badRes.status).toBe(401);

    // Too-short new password rejected
    const shortRes = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ currentPassword: 'OldPass123!', newPassword: 'short' });
    expect(shortRes.status).toBe(400);

    // Valid password update rotates tokenVersion and returns new token
    const okRes = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ currentPassword: 'OldPass123!', newPassword: 'NewStrongPass99!' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.token).toBeTruthy();

    const updatedUser = await models.User.findById(ownerA._id);
    expect(updatedUser.tokenVersion).toBe(2);
    expect(await bcrypt.compare('NewStrongPass99!', updatedUser.password)).toBe(true);
  });

  // 8. WALK-IN APPOINTMENT CREATION WITH CUSTOMERNAME/PHONE + EXISTING PHONE REUSE
  test('walk-in appointment preserves customerName/phone and reuses existing customer when phone matches', async () => {
    const tomorrow = getBusinessDateOffset(1);
    const res1 = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('Idempotency-Key', 'qa-walkin-1')
      .send({
        customerName: 'Neha Walkin (Walk-in)',
        customerPhone: '9777712345',
        staffId: activeStaff._id,
        branchId: branchA._id,
        services: [{ serviceId: serviceA._id, name: serviceA.name, price: serviceA.price }],
        date: tomorrow,
        time: '11:00'
      });
    expect(res1.status).toBe(201);
    const walkinCust = await models.Customer.findById(res1.body.data.customerId);
    expect(walkinCust).toBeTruthy();
    expect(walkinCust.name).toBe('Neha Walkin (Walk-in)');
    expect(walkinCust.phone).toBe('9777712345');

    // Second booking with same phone at another time reuses walkinCust instead of failing 409
    const res2 = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('Idempotency-Key', 'qa-walkin-2')
      .send({
        customerName: 'Neha Repeat',
        customerPhone: '9777712345',
        staffId: activeStaff._id,
        branchId: branchA._id,
        services: [{ serviceId: serviceA._id, name: serviceA.name, price: serviceA.price }],
        date: tomorrow,
        time: '14:00'
      });
    expect(res2.status).toBe(201);
    expect(String(res2.body.data.customerId)).toBe(String(walkinCust._id));
  });

  // 9. DASHBOARD STATS RECONCILIATION WITH POS BILLING (TAX, BILLED TOTAL, SHARED STOCK)
  test('dashboard/stats exposes billedRevenue, taxCollected, commissions, and shared lowStockAlerts per branch', async () => {
    await models.Product.create({
      salonId: salonA._id,
      name: 'Shared Low Stock Oil',
      sku: 'SHARED-LOW-1',
      category: 'Hair Care',
      purchasePrice: 200,
      sellingPrice: 500,
      quantity: 2,
      lowStockThreshold: 5
    });

    const invRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', `Bearer ${ownerAToken}`)
      .set('Idempotency-Key', 'qa-dash-reconcile-1')
      .send({
        customerId: customerA._id,
        staffId: activeStaff._id,
        branchId: branchA._id,
        services: [{ serviceId: serviceA._id, name: serviceA.name, price: 2000, quantity: 1 }],
        tax: 18,
        discount: 0,
        paymentMethod: 'Cash',
        paymentStatus: 'Paid'
      });
    expect(invRes.status).toBe(201);
    expect(invRes.body.data.finalAmount).toBe(2360);

    const statsRes = await request(app)
      .get(`/api/dashboard/stats?branchId=${branchA._id}`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.todayBilledRevenue).toBeGreaterThanOrEqual(2360);
    expect(statsRes.body.data.todayTax).toBeGreaterThanOrEqual(360);
    expect(statsRes.body.data.todayRevenue).toBeGreaterThanOrEqual(2000);
    expect(statsRes.body.data.lowStockAlerts).toBeGreaterThanOrEqual(1);
    expect(typeof statsRes.body.data.yesterdayRevenue).toBe('number');
    expect(typeof statsRes.body.data.newCustomersThisMonth).toBe('number');
    expect(typeof statsRes.body.data.lastMonthNewCustomers).toBe('number');

    // Cross-salon branchId & malformed branchId rejected
    const badBranchRes = await request(app)
      .get('/api/dashboard/stats?branchId=not-an-object-id')
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(badBranchRes.status).toBe(400);

    const branchB = await models.Branch.create({
      salonId: salonB._id,
      name: 'Beta Main Branch',
      city: 'Pune'
    });
    const otherSalonBranchRes = await request(app)
      .get(`/api/dashboard/stats?branchId=${branchB._id}`)
      .set('Authorization', `Bearer ${ownerAToken}`);
    expect(otherSalonBranchRes.status).toBe(404);
  });
});
