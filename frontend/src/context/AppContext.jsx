import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import * as mockData from '../data/mockData';
import { API_URL } from '../config/api';
import { hasPlanFeature, PLAN_LIMITS } from '../config/subscriptions';

const AppContext = createContext();

export const AppProvider = ({ children }) => {
  const skipNextAutoSyncRef = useRef(false);
  const syncInFlightRef = useRef(null);
  const handleSessionExpiredRef = useRef(null);
  const [workspaceReady, setWorkspaceReady] = useState(() => !Boolean(localStorage.getItem('token') && localStorage.getItem('user')));
  const safeParse = (str, fallback = null) => {
    if (!str || str === 'undefined') return fallback;
    try {
      return JSON.parse(str);
    } catch (e) {
      console.error('Error parsing JSON from localStorage:', e);
      return fallback;
    }
  };

  // Theme state (Locked to Dark Mode)
  const darkMode = true;
  const setDarkMode = () => {};

  // Demo Mode state
  const demoMode = false;
  const setDemoMode = () => {};

  // Active tenant states
  const [currentUser, setCurrentUser] = useState(() => {
    return safeParse(localStorage.getItem('user'));
  });

  const [currentSalon, setCurrentSalon] = useState(() => {
    return safeParse(localStorage.getItem('salon'));
  });

  const [currentBranch, setCurrentBranch] = useState(() => {
    return safeParse(localStorage.getItem('branch'));
  });

  // DB collections state (never seed authenticated sessions with fake mock data)
  const [db, setDb] = useState(() => {
    const hasSession = Boolean(localStorage.getItem('token'));
    const getLocal = (key, defaultVal) => {
      const emptyFallback = Array.isArray(defaultVal) ? [] : {};
      return safeParse(localStorage.getItem(key), hasSession ? emptyFallback : defaultVal);
    };
    return {
      salons: getLocal('sf_salons', mockData.mockSalons),
      branches: getLocal('sf_branches', mockData.mockBranches),
      users: getLocal('sf_users', mockData.mockUsers),
      customers: getLocal('sf_customers', mockData.mockCustomers),
      services: getLocal('sf_services', mockData.mockServices),
      packages: getLocal('sf_packages', mockData.mockPackages),
      memberships: getLocal('sf_memberships', mockData.mockMemberships),
      staff: getLocal('sf_staff', mockData.mockStaff),
      products: getLocal('sf_products', mockData.mockProducts),
      suppliers: getLocal('sf_suppliers', mockData.mockSuppliers),
      expenses: getLocal('sf_expenses', mockData.mockExpenses),
      appointments: getLocal('sf_appointments', mockData.mockAppointments),
      invoices: getLocal('sf_invoices', mockData.mockInvoices),
      attendance: getLocal('sf_attendance', mockData.mockAttendance),
      commissions: getLocal('sf_commissions', mockData.mockCommissions),
      notifications: getLocal('sf_notifications', mockData.mockNotifications),
      reviews: getLocal('sf_reviews', mockData.mockReviews),
      loyaltyRewards: getLocal('sf_loyalty_rewards', mockData.mockLoyaltyRewards),
      loyaltyRules: getLocal('sf_loyalty_rules', mockData.mockLoyaltyRules),
      loyaltyTransactions: getLocal('sf_loyalty_transactions', mockData.mockLoyaltyTransactions),
      customerMemberships: getLocal('sf_customer_memberships', mockData.mockCustomerMemberships),
      whatsAppConfig: getLocal('sf_whatsapp_config', mockData.mockWhatsAppConfig),
      whatsAppTemplates: getLocal('sf_whatsapp_templates', mockData.mockWhatsAppTemplates),
      notificationPrefs: getLocal('sf_notification_prefs', mockData.mockNotificationPrefs),
      auditLogs: getLocal('sf_audit_logs', mockData.mockAuditLogs),
      subscription: getLocal('sf_subscription', mockData.mockSubscription),
    };
  });

  // ── Toast Notification System ──
  const [toasts, setToasts] = useState([]);

  const addToast = (message, type = 'info', duration = 4000) => {
    const id = Date.now() + Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);
    if (duration > 0) {
      setTimeout(() => {
        removeToast(id);
      }, duration);
    }
  };

  const removeToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const toast = {
    success: (msg, duration) => addToast(msg, 'success', duration),
    error: (msg, duration) => addToast(msg, 'error', duration),
    warning: (msg, duration) => addToast(msg, 'warning', duration),
    info: (msg, duration) => addToast(msg, 'info', duration)
  };

  // Always enforce dark mode theme
  useEffect(() => {
    document.documentElement.classList.remove('light-mode');
    localStorage.setItem('theme', 'dark');
  }, []);

  // Fetch public data for unauthenticated guests
  const syncPublicData = async () => {
    try {
      const [salonsRes, servicesRes] = await Promise.allSettled([
        fetch(`${API_URL}/salons`),
        fetch(`${API_URL}/public/services`)
      ]);
      
      let fetchedSalons = null;
      let fetchedServices = null;

      if (salonsRes.status === 'fulfilled') {
        const data = await salonsRes.value.json();
        if (data.success && Array.isArray(data.data)) fetchedSalons = data.data;
      }
      if (servicesRes.status === 'fulfilled') {
        const data = await servicesRes.value.json();
        if (data.success && Array.isArray(data.data)) fetchedServices = data.data;
      }

      if (fetchedSalons || fetchedServices) {
        setDb(prev => {
          const updated = {
            ...prev,
            salons: fetchedSalons || prev.salons,
            services: fetchedServices || prev.services
          };
          if (fetchedSalons) localStorage.setItem('sf_salons', JSON.stringify(fetchedSalons));
          if (fetchedServices) localStorage.setItem('sf_services', JSON.stringify(fetchedServices));
          return updated;
        });
      }
    } catch (err) {
      console.error('Failed to sync public backend data:', err);
    }
  };

  // Helper to check role permission for an arbitrary user object (used during sync)
  const roleCanAccess = (role, permission) => {
    if (!permission) return true;
    if (!role) return false;
    const perms = ROLE_PERMISSIONS[role] || [];
    return perms.includes('*') || perms.includes(permission);
  };

  // Clear local auth & cached data when backend rejects an expired/invalid JWT (HTTP 401)
  const handleSessionExpired = (message = 'Your session has expired. Please sign in again.') => {
    setWorkspaceReady(false);
    setCurrentUser(null);
    setCurrentSalon(null);
    setCurrentBranch(null);
    localStorage.removeItem('user');
    localStorage.removeItem('salon');
    localStorage.removeItem('branch');
    localStorage.removeItem('token');
    localStorage.removeItem('salonsync_active_page');
    [
      'sf_salons', 'sf_branches', 'sf_users', 'sf_customers',
      'sf_services', 'sf_packages', 'sf_memberships', 'sf_staff',
      'sf_products', 'sf_suppliers', 'sf_expenses', 'sf_appointments',
      'sf_invoices', 'sf_attendance', 'sf_commissions', 'sf_notifications',
      'sf_reviews', 'sf_loyalty_rewards', 'sf_loyalty_rules',
      'sf_loyalty_transactions', 'sf_customer_memberships', 'sf_whatsapp_config',
      'sf_whatsapp_templates', 'sf_notification_prefs', 'sf_audit_logs', 'sf_subscription'
    ].forEach(k => localStorage.removeItem(k));
    setDb({
      salons: [], branches: [], users: [], customers: [], services: [], packages: [],
      memberships: [], staff: [], products: [], suppliers: [], expenses: [], appointments: [],
      invoices: [], attendance: [], commissions: [], notifications: [], reviews: [],
      loyaltyRewards: [], loyaltyRules: [], loyaltyTransactions: [], customerMemberships: [],
      whatsAppConfig: {}, whatsAppTemplates: {}, notificationPrefs: {}, auditLogs: [], subscription: {}
    });
    addToast(message, 'error');
  };
  handleSessionExpiredRef.current = handleSessionExpired;

  // Sync all collection data from backend DB (deduplicated while in-flight)
  const syncBackendData = async (token = localStorage.getItem('token'), user = currentUser) => {
    if (!token) return;
    if (syncInFlightRef.current && syncInFlightRef.current.token === token) {
      return syncInFlightRef.current.promise;
    }

    let sessionCleared = false;
    const promise = (async () => {
      try {
        const headers = { 'Authorization': `Bearer ${token}` };
        const userRole = user?.role || currentUser?.role;
        
        // Fetch active salon safely
        try {
          const salonRes = await fetch(`${API_URL}/salons/mine`, { headers });
          if (salonRes.status === 401) {
            sessionCleared = true;
            handleSessionExpired();
            return;
          }
          const salonData = await salonRes.json();
          if (salonData.success && salonData.data) {
            localStorage.setItem('salon', JSON.stringify(salonData.data));
            setCurrentSalon(prev => (prev && String(prev._id) === String(salonData.data._id) ? prev : salonData.data));
          }
        } catch (e) {
          console.warn('Could not fetch salon details:', e.message);
        }

        // Fetch branches safely
        let activeBranches = [];
        try {
          const branchRes = await fetch(`${API_URL}/branches`, { headers });
          if (branchRes.status === 401) {
            sessionCleared = true;
            handleSessionExpired();
            return;
          }
          const branchData = await branchRes.json();
          if (branchData.success && Array.isArray(branchData.data)) {
            activeBranches = branchData.data;
            const local = localStorage.getItem('branch');
            let validLocalBranch = null;

            if (local) {
              try {
                const parsed = safeParse(local);
                const userSalonId = user ? (typeof user.salonId === 'object' ? user.salonId?._id : user.salonId) : null;
                const branchSalonId = parsed ? (typeof parsed.salonId === 'object' ? parsed.salonId?._id : parsed.salonId) : null;
                
                if (userSalonId && String(branchSalonId) === String(userSalonId) && activeBranches.some(b => String(b._id) === String(parsed._id))) {
                  validLocalBranch = parsed;
                }
              } catch (e) {
                console.error('Error parsing branch from localStorage:', e);
              }
            }

            let resolvedBranch = null;
            if (validLocalBranch) {
              resolvedBranch = validLocalBranch;
            } else {
              localStorage.removeItem('branch');
              const targetBranchId = user ? (typeof user.branchId === 'object' ? user.branchId?._id : user.branchId) : null;
              const userB = targetBranchId ? activeBranches.find(b => String(b._id) === String(targetBranchId)) : null;

              if (userB) {
                resolvedBranch = userB;
                localStorage.setItem('branch', JSON.stringify(userB));
              } else if (activeBranches.length > 0) {
                resolvedBranch = activeBranches[0];
                localStorage.setItem('branch', JSON.stringify(activeBranches[0]));
              }
            }
            setCurrentBranch(prev => {
              if (!resolvedBranch && !prev) return prev;
              if (resolvedBranch && prev && String(resolvedBranch._id) === String(prev._id)) return prev;
              return resolvedBranch;
            });
          }
        } catch (e) {
          console.warn('Could not fetch branches:', e.message);
        }

        // Only request endpoints permitted for this user's role to avoid avoidable 403 errors
        const endpointKeys = [
          ['customers', 'sf_customers', PERMISSIONS.CUSTOMERS_VIEW],
          ['appointments', 'sf_appointments', PERMISSIONS.APPOINTMENTS_VIEW],
          ['services', 'sf_services', PERMISSIONS.INVENTORY_VIEW],
          ['packages', 'sf_packages', PERMISSIONS.INVENTORY_VIEW],
          ['expenses', 'sf_expenses', PERMISSIONS.REPORTS_VIEW],
          ['invoices', 'sf_invoices', PERMISSIONS.BILLING_VIEW],
          ['products', 'sf_products', PERMISSIONS.INVENTORY_VIEW],
          ['suppliers', 'sf_suppliers', PERMISSIONS.INVENTORY_VIEW],
          ['staff', 'sf_staff', PERMISSIONS.STAFF_VIEW],
          ['attendance', 'sf_attendance', PERMISSIONS.STAFF_VIEW],
          ['commissions', 'sf_commissions', PERMISSIONS.STAFF_VIEW],
          ['salons', 'sf_salons', null],
          ['inventory-consumptions', 'sf_inventory_consumptions', PERMISSIONS.INVENTORY_VIEW, 'inventoryConsumptions'],
          ['inventory/movements', 'sf_inventory_movements', PERMISSIONS.INVENTORY_VIEW, 'inventoryMovements']
        ].filter(([, , reqPerm]) => roleCanAccess(userRole, reqPerm));

        const results = await Promise.allSettled(
          endpointKeys.map(async ([ep]) => {
            const res = await fetch(`${API_URL}/${ep}`, { headers });
            const body = await res.json().catch(() => ({}));
            return { status: res.status, body };
          })
        );

        if (results.some(r => r.status === 'fulfilled' && r.value?.status === 401)) {
          sessionCleared = true;
          handleSessionExpired();
          return;
        }

        const updates = {};
        results.forEach((res, index) => {
          const [epKey, storageKey, , stateKey] = endpointKeys[index];
          if (res.status === 'fulfilled' && res.value?.body?.success && Array.isArray(res.value.body.data)) {
            updates[stateKey || epKey] = res.value.body.data;
            localStorage.setItem(storageKey, JSON.stringify(res.value.body.data));
          }
        });

        if (activeBranches.length > 0) {
          updates['branches'] = activeBranches;
          localStorage.setItem('sf_branches', JSON.stringify(activeBranches));
        }

        setDb(prev => ({
          ...prev,
          ...updates
        }));
      } catch (err) {
        console.error('Failed to sync backend data:', err);
      } finally {
        syncInFlightRef.current = null;
        if (!sessionCleared && localStorage.getItem('token')) {
          setWorkspaceReady(true);
        }
      }
    })();

    syncInFlightRef.current = { token, promise };
    return promise;
  };

  // Sync on startup / mount (deduplicated when login/signup already triggered sync)
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token && currentUser) {
      if (skipNextAutoSyncRef.current) {
        skipNextAutoSyncRef.current = false;
        return;
      }
      syncBackendData(token, currentUser);
    } else {
      setWorkspaceReady(false);
      syncPublicData();
    }
  }, [currentUser]);

  const generateIdempotencyKey = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  };

  // Auth Operations
  const login = async (email, password) => {
    const cleanInput = (email || '').trim().toLowerCase();

    try {
      const res = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanInput, password })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setWorkspaceReady(false);
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        skipNextAutoSyncRef.current = true;
        setCurrentUser(data.user);
        await syncBackendData(data.token, data.user);
        return { success: true, user: data.user };
      }
      return { success: false, message: data.message || 'Invalid email/phone or password.' };
    } catch (err) {
      console.error('Authentication request failed:', err.message);
      return { success: false, message: 'Unable to reach authentication server. Please check your connection and try again.' };
    }
  };

  const signup = async (payload) => {
    try {
      const res = await fetch(`${API_URL}/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setWorkspaceReady(false);
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        skipNextAutoSyncRef.current = true;
        setCurrentUser(data.user);
        await syncBackendData(data.token, data.user);
        return { success: true };
      }
      return { success: false, message: data.message || 'Registration failed.' };
    } catch (err) {
      console.error('Signup request failed:', err.message);
      return { success: false, message: 'Unable to reach registration server. Please try again.' };
    }
  };

  const logout = () => {
    const token = localStorage.getItem('token');
    if (token) {
      fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      }).catch(() => {});
    }

    setWorkspaceReady(false);
    setCurrentUser(null);
    setCurrentSalon(null);
    setCurrentBranch(null);
    localStorage.removeItem('user');
    localStorage.removeItem('salon');
    localStorage.removeItem('branch');
    localStorage.removeItem('token');
    localStorage.removeItem('salonsync_active_page');
    [
      'sf_salons', 'sf_branches', 'sf_users', 'sf_customers', 
      'sf_services', 'sf_packages', 'sf_memberships', 'sf_staff', 
      'sf_products', 'sf_suppliers', 'sf_expenses', 'sf_appointments', 
      'sf_invoices', 'sf_attendance', 'sf_commissions', 'sf_notifications',
      'sf_reviews', 'sf_loyalty_rewards', 'sf_loyalty_rules',
      'sf_loyalty_transactions', 'sf_customer_memberships', 'sf_whatsapp_config',
      'sf_whatsapp_templates', 'sf_notification_prefs', 'sf_audit_logs', 'sf_subscription'
    ].forEach(k => localStorage.removeItem(k));

    // Reset in-memory db collections to prevent cross-session data leakage
    setDb({
      salons: [],
      branches: [],
      users: [],
      customers: [],
      services: [],
      packages: [],
      memberships: [],
      staff: [],
      products: [],
      suppliers: [],
      expenses: [],
      appointments: [],
      invoices: [],
      attendance: [],
      commissions: [],
      notifications: [],
      reviews: [],
      loyaltyRewards: [],
      loyaltyRules: [],
      loyaltyTransactions: [],
      customerMemberships: [],
      whatsAppConfig: {},
      whatsAppTemplates: {},
      notificationPrefs: {},
      auditLogs: [],
      subscription: {}
    });
  };

  // Helper filter by tenant (salonId)
  const tenantFilter = (items) => {
    if (!items) return [];
    if (!currentUser || currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'CLIENT') return items;
    let filtered = items.filter(item => {
      if (!item.salonId) return true; // Don't drop global / unpopulated records
      const itemSalonId = typeof item.salonId === 'object' ? item.salonId?._id : item.salonId;
      const userSalonId = typeof currentUser.salonId === 'object' ? currentUser.salonId?._id : currentUser.salonId;
      return String(itemSalonId) === String(userSalonId);
    });
    if (['SALON_MANAGER', 'STAFF'].includes(currentUser.role) && currentUser.branchId) {
      filtered = filtered.filter(item => {
        if (!item.branchId) return true; // global/salon-wide config
        const itemBranchId = typeof item.branchId === 'object' ? item.branchId?._id : item.branchId;
        const userBranchId = typeof currentUser.branchId === 'object' ? currentUser.branchId?._id : currentUser.branchId;
        return String(itemBranchId) === String(userBranchId);
      });
    }
    return filtered;
  };

  // ----------------------------------------------------
  // ENTITY OPERATIONS (LIVE DATABASE INTEGRATION)
  // ----------------------------------------------------

  const addCustomer = async (customer) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('You must be signed in to add customers.', 'error');
        return null;
      }
      const res = await fetch(`${API_URL}/customers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          ...customer,
          branchId: customer.branchId || (currentBranch ? currentBranch._id : undefined)
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        if (data.clientCredentials) {
          addToast(`Client account created! Email: ${data.clientCredentials.email}`, 'success', 6000);
        } else {
          addToast('Customer added successfully!', 'success');
        }
        return data.data;
      }
      addToast(data.message || 'Failed to add customer.', 'error');
      return null;
    } catch (err) {
      console.error('Error adding customer:', err);
      addToast('Network error while adding customer.', 'error');
      return null;
    }
  };

  const updateCustomer = async (id, updatedFields) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('You must be signed in to update customers.', 'error');
        return null;
      }
      const res = await fetch(`${API_URL}/customers/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updatedFields)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        addToast('Customer updated successfully!', 'success');
        return data.data;
      }
      addToast(data.message || 'Failed to update customer.', 'error');
      return null;
    } catch (err) {
      console.error('Error updating customer:', err);
      addToast('Network error while updating customer.', 'error');
      return null;
    }
  };

  const deleteCustomer = async (id) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('You must be signed in to delete customers.', 'error');
        return false;
      }
      const res = await fetch(`${API_URL}/customers/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        addToast('Customer deleted successfully!', 'info');
        return true;
      }
      addToast(data.message || 'Failed to delete customer.', 'error');
      return false;
    } catch (err) {
      console.error('Error deleting customer:', err);
      addToast('Network error while deleting customer.', 'error');
      return false;
    }
  };

  const addAppointment = async (appt) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        return { success: false, message: 'Please sign in to book an appointment.' };
      }
      const user = currentUser || safeParse(localStorage.getItem('user')) || {};
      const branchIdToUse = appt.branchId || (currentBranch ? currentBranch._id : user?.branchId);

      const res = await fetch(`${API_URL}/appointments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'Idempotency-Key': generateIdempotencyKey()
        },
        body: JSON.stringify({
          ...appt,
          salonId: appt.salonId || user?.salonId,
          branchId: branchIdToUse
        })
      });
      const rawText = await res.text();
      let data = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }
      if (res.ok && data.success) {
        if (data.data) {
          setDb(prev => {
            const exists = (prev.appointments || []).some(a => String(a._id) === String(data.data._id));
            const nextAppts = exists ? prev.appointments : [data.data, ...(prev.appointments || [])];
            localStorage.setItem('sf_appointments', JSON.stringify(nextAppts));
            return { ...prev, appointments: nextAppts };
          });
        }
        await syncBackendData(token);
        return { success: true, data: data.data };
      }
      if (res.status === 401) {
        const msg = 'Your session has expired. Please sign in again.';
        addToast(msg, 'error');
        return { success: false, message: msg };
      }
      const msg = data.message || `Failed to book appointment (HTTP ${res.status}).`;
      addToast(msg, 'error');
      return { success: false, message: msg };
    } catch (err) {
      console.error('Error adding appointment on backend:', err);
      const msg = 'Unable to reach server to book appointment.';
      addToast(msg, 'error');
      return { success: false, message: msg };
    }
  };

  const updateAppointmentStatus = async (id, status, extraFields = {}) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('You must be signed in to update appointments.', 'error');
        return { success: false, message: 'Authentication required' };
      }
      const res = await fetch(`${API_URL}/appointments/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'Idempotency-Key': generateIdempotencyKey()
        },
        body: JSON.stringify({ status, ...extraFields })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        return { success: true, data: data.data };
      }
      const msg = data.message || 'Failed to update appointment status.';
      addToast(msg, 'error');
      return { success: false, message: msg };
    } catch (err) {
      console.error('Error updating appointment status:', err);
      addToast('Network error while updating appointment status.', 'error');
      return { success: false, message: err.message };
    }
  };

  const updateAppointment = async (id, updatedFields) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('You must be signed in to update appointments.', 'error');
        return { success: false, message: 'Authentication required' };
      }
      const res = await fetch(`${API_URL}/appointments/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'Idempotency-Key': generateIdempotencyKey()
        },
        body: JSON.stringify(updatedFields)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        return { success: true, data: data.data };
      }
      const msg = data.message || 'Failed to update appointment.';
      addToast(msg, 'error');
      return { success: false, message: msg };
    } catch (err) {
      console.error('Error updating appointment:', err);
      addToast('Network error while updating appointment.', 'error');
      return { success: false, message: err.message };
    }
  };

  const addService = async (srv) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/services`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(srv)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        return data.data;
      }
      addToast(data.message || 'Failed to add service.', 'error');
      return null;
    } catch (err) {
      console.error('Error adding service:', err);
      addToast('Network error while adding service.', 'error');
      return null;
    }
  };

  const addPackage = async (pkg) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/packages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(pkg)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        return data.data;
      }
      addToast(data.message || 'Failed to add package.', 'error');
      return null;
    } catch (err) {
      console.error('Error adding package:', err);
      return null;
    }
  };

  const addExpense = async (exp) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('You must be signed in to record expenses.', 'error');
        return null;
      }
      const res = await fetch(`${API_URL}/expenses`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          ...exp,
          branchId: exp.branchId || (currentBranch ? currentBranch._id : undefined)
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        addToast('Expense recorded successfully!', 'success');
        return data.data;
      }
      addToast(data.message || 'Failed to record expense.', 'error');
      return null;
    } catch (err) {
      console.error('Error adding expense:', err);
      addToast('Network error while adding expense.', 'error');
      return null;
    }
  };

  const fetchFinancialAnalytics = async (horizon = 'month', branchId = null, startDate = null, endDate = null) => {
    try {
      const token = localStorage.getItem('token');
      if (token) {
        const params = new URLSearchParams({ horizon });
        if (branchId) params.append('branchId', branchId);
        if (startDate) params.append('startDate', startDate);
        if (endDate) params.append('endDate', endDate);

        const res = await fetch(`${API_URL}/analytics/financial-summary?${params.toString()}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.success) {
          return data.data;
        }
      }
    } catch (err) {
      console.warn('Backend analytics API failed:', err.message);
    }
    return null;
  };

  const fetchFinancialReconciliation = async (horizon = 'month', branchId = null, startDate = null, endDate = null) => {
    try {
      const token = localStorage.getItem('token');
      if (token) {
        const params = new URLSearchParams({ horizon });
        if (branchId) params.append('branchId', branchId);
        if (startDate) params.append('startDate', startDate);
        if (endDate) params.append('endDate', endDate);

        const res = await fetch(`${API_URL}/analytics/financial-reconciliation?${params.toString()}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.success) {
          return data.data;
        }
      }
    } catch (err) {
      console.warn('Financial reconciliation API failed:', err.message);
    }
    return null;
  };

  const fetchDashboardStats = useCallback(async (branchId = null) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        return { __error: true, status: 401, message: 'Please sign in to load dashboard statistics.' };
      }
      const query = branchId ? `?branchId=${branchId}` : '';
      const res = await fetch(`${API_URL}/dashboard/stats${query}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        if (handleSessionExpiredRef.current) {
          handleSessionExpiredRef.current(data.message || 'Your session has expired. Please sign in again.');
        }
        return { __error: true, status: 401, message: data.message || 'Session expired. Please sign in again.' };
      }
      if (!res.ok || !data.success) {
        return {
          __error: true,
          status: res.status,
          message: data.message || `Failed to load dashboard statistics (HTTP ${res.status}).`
        };
      }
      return data.data;
    } catch (err) {
      console.warn('Dashboard stats API failed:', err.message);
      return {
        __error: true,
        status: 0,
        message: 'Unable to reach dashboard API server. Verify the backend is running and retry.'
      };
    }
  }, []);

  const fetchFranchiseOverview = async (period = 'month', startDate = null, endDate = null) => {
    try {
      const token = localStorage.getItem('token');
      if (token) {
        const params = new URLSearchParams({ period });
        if (startDate) params.append('startDate', startDate);
        if (endDate) params.append('endDate', endDate);

        const res = await fetch(`${API_URL}/analytics/franchise-overview?${params.toString()}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.success) {
          return data.data;
        }
      }
    } catch (err) {
      console.warn('Franchise overview API failed:', err.message);
    }
    return null;
  };

  const fetchExpensesWithFilters = async (paramsObj = {}) => {
    try {
      const token = localStorage.getItem('token');
      if (token) {
        const params = new URLSearchParams();
        Object.entries(paramsObj).forEach(([k, v]) => {
          if (v !== undefined && v !== null && v !== '' && v !== 'ALL') {
            params.append(k, v);
          }
        });

        const res = await fetch(`${API_URL}/expenses?${params.toString()}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.success) {
          return data;
        }
      }
    } catch (err) {
      console.warn('Expenses filter query failed:', err.message);
    }
    return null;
  };

  const updateExpense = async (id, updatedFields) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return null;
      const res = await fetch(`${API_URL}/expenses/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updatedFields)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        addToast('Expense updated successfully!', 'success');
        return data.data;
      }
      addToast(data.message || 'Failed to update expense.', 'error');
      return null;
    } catch (err) {
      console.error('Error updating expense:', err);
      addToast('Network error while updating expense.', 'error');
      return null;
    }
  };

  const deleteExpense = async (id) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return false;
      const res = await fetch(`${API_URL}/expenses/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        addToast('Expense deleted.', 'info');
        return true;
      }
      addToast(data.message || 'Failed to delete expense.', 'error');
      return false;
    } catch (err) {
      console.error('Error deleting expense:', err);
      addToast('Network error while deleting expense.', 'error');
      return false;
    }
  };

  const addProduct = async (prod) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('Your session is missing. Please log in again.', 'error');
        return null;
      }
      const payload = {
        ...prod,
        branchId: prod.branchId || currentBranch?._id || currentUser?.branchId || undefined
      };
      const res = await fetch(`${API_URL}/products`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.data) {
        setDb(prev => {
          const existing = prev.products || [];
          const nextProducts = [data.data, ...existing.filter(p => String(p._id) !== String(data.data._id))];
          localStorage.setItem('sf_products', JSON.stringify(nextProducts));
          return { ...prev, products: nextProducts };
        });
        await syncBackendData(token);
        addToast('Product added successfully!', 'success');
        return data.data;
      }
      addToast(data.message || 'Failed to add product.', 'error');
      return null;
    } catch (err) {
      console.error('Error adding product:', err);
      addToast('Network error while adding product.', 'error');
      return null;
    }
  };

  const updateProductQuantity = async (productId, delta, reason = 'Manual inventory adjustment', movementType = null) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('Your session is missing. Please log in again.', 'error');
        return null;
      }
      const numDelta = Number(delta);
      if (isNaN(numDelta) || !isFinite(numDelta) || numDelta === 0) {
        addToast('Please enter a valid non-zero adjustment quantity.', 'error');
        return null;
      }
      const resolvedType = movementType || (numDelta > 0 ? 'PURCHASE' : 'ADJUSTMENT');
      const res = await fetch(`${API_URL}/products/${productId}/adjust-stock`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'Idempotency-Key': generateIdempotencyKey()
        },
        body: JSON.stringify({
          delta: numDelta,
          reason: String(reason || '').trim() || 'Manual inventory adjustment',
          type: resolvedType
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.data) {
        setDb(prev => {
          const nextProducts = (prev.products || []).map(p =>
            String(p._id) === String(data.data._id) ? { ...p, ...data.data } : p
          );
          localStorage.setItem('sf_products', JSON.stringify(nextProducts));
          const nextMovements = data.movement
            ? [data.movement, ...(prev.inventoryMovements || [])]
            : (prev.inventoryMovements || []);
          return {
            ...prev,
            products: nextProducts,
            inventoryMovements: nextMovements
          };
        });
        await syncBackendData(token);
        addToast('Inventory stock updated.', 'success');
        return data.data;
      }
      addToast(data.message || 'Failed to adjust stock.', 'error');
      return null;
    } catch (err) {
      console.error('Error updating product stock:', err);
      addToast('Network error while updating stock.', 'error');
      return null;
    }
  };

  const addSupplier = async (supp) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/suppliers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(supp)
      });
      const data = await res.json();
      if (data.success) {
        await syncBackendData(token);
      }
    } catch (err) {
      console.error('Error adding supplier:', err);
    }
  };

  const addStaff = async (member) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('You must be signed in to add staff.', 'error');
        return null;
      }
      const res = await fetch(`${API_URL}/staff`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          ...member,
          branchId: member.branchId || (currentBranch ? currentBranch._id : undefined)
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const creds = data.credentials || { email: member.email || `${member.phone}@salonsync.com`, password: member.password || 'password123' };
        addToast(`Staff registered! Login Email/Phone: ${member.email || member.phone} | Password: ${creds.password}`, 'success', 10000);
        await syncBackendData(token);
        return data;
      }
      addToast(data.message || 'Failed to add staff member.', 'error');
      return null;
    } catch (err) {
      console.error('Error adding staff:', err);
      addToast('Network error while adding staff member.', 'error');
      return null;
    }
  };

  const updateStaff = async (staffId, updatedFields) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) return null;
      const res = await fetch(`${API_URL}/staff/${staffId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updatedFields)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        addToast('Staff profile updated.', 'success');
        return data.data;
      }
      addToast(data.message || 'Failed to update staff member.', 'error');
      return null;
    } catch (err) {
      console.error('Error updating staff:', err);
      addToast('Network error while updating staff.', 'error');
      return null;
    }
  };

  const updateService = async (serviceId, updatedFields) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/services/${serviceId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updatedFields)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        addToast('Service updated.', 'success');
        return data.data;
      }
      addToast(data.message || 'Failed to update service.', 'error');
      return null;
    } catch (err) {
      console.error('Error updating service:', err);
      addToast('Network error while updating service.', 'error');
      return null;
    }
  };

  const updateProduct = async (productId, updatedFields) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('Your session is missing. Please log in again.', 'error');
        return null;
      }
      const res = await fetch(`${API_URL}/products/${productId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updatedFields)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.data) {
        setDb(prev => {
          const nextProducts = (prev.products || []).map(p =>
            String(p._id) === String(data.data._id) ? data.data : p
          );
          localStorage.setItem('sf_products', JSON.stringify(nextProducts));
          return { ...prev, products: nextProducts };
        });
        await syncBackendData(token);
        addToast('Product updated.', 'success');
        return data.data;
      }
      addToast(data.message || 'Failed to update product.', 'error');
      return null;
    } catch (err) {
      console.error('Error updating product:', err);
      addToast('Network error while updating product.', 'error');
      return null;
    }
  };

  const clockInStaff = async (staffId) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/attendance`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          staffId,
          action: 'clockin'
        })
      });
      const data = await res.json();
      if (data.success) {
        await syncBackendData(token);
      }
    } catch (err) {
      console.error('Error clocking in:', err);
    }
  };

  const clockOutStaff = async (staffId) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/attendance`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          staffId,
          action: 'clockout'
        })
      });
      const data = await res.json();
      if (data.success) {
        await syncBackendData(token);
      }
    } catch (err) {
      console.error('Error clocking out:', err);
    }
  };

  const addNotification = (notif) => {
    // Left as client side logger simulator for SMS notification outbox
    const newNotif = {
      _id: `nt_${Date.now()}`,
      salonId: currentUser ? currentUser.salonId : null,
      sentAt: new Date().toISOString(),
      status: 'Sent',
      ...notif
    };
    setDb(prev => {
      const updatedNotifs = [newNotif, ...prev.notifications];
      localStorage.setItem('sf_notifications', JSON.stringify(updatedNotifs));
      return {
        ...prev,
        notifications: updatedNotifs
      };
    });
  };

  const addReview = async (reviewData) => {
    try {
      const newRev = {
        _id: 'rev_' + Date.now() + Math.random().toString(36).substring(2, 6),
        salonId: currentUser?.salonId || 'salon_luxe_123',
        staffId: reviewData.staffId,
        customerId: reviewData.customerId || null,
        customerName: reviewData.customerName || 'Valued Client',
        serviceName: reviewData.serviceName || 'Salon Service',
        rating: Number(reviewData.rating) || 5,
        comment: reviewData.comment || '',
        date: new Date().toISOString().split('T')[0]
      };

      setDb(prev => {
        const updatedReviews = [newRev, ...(prev.reviews || [])];
        localStorage.setItem('sf_reviews', JSON.stringify(updatedReviews));

        // Update staff average rating optimistically
        let updatedStaff = prev.staff;
        if (reviewData.staffId) {
          const staffRevs = updatedReviews.filter(r => String(r.staffId) === String(reviewData.staffId));
          const avg = staffRevs.length > 0
            ? Math.round((staffRevs.reduce((sum, r) => sum + r.rating, 0) / staffRevs.length) * 10) / 10
            : 5.0;
          updatedStaff = (prev.staff || []).map(s => String(s._id) === String(reviewData.staffId) ? { ...s, rating: avg } : s);
          localStorage.setItem('sf_staff', JSON.stringify(updatedStaff));
        }

        return { ...prev, reviews: updatedReviews, staff: updatedStaff };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/reviews`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(reviewData)
        });
      }
      addToast('Customer review submitted successfully!', 'success');
    } catch (err) {
      console.error('Error adding review:', err);
    }
  };

  const canViewStaffSalary = (staffMemberOrId) => {
    if (!currentUser) return false;
    const managerRoles = ['SUPER_ADMIN', 'SALON_OWNER', 'SALON_MANAGER', 'FRANCHISE_OWNER'];
    if (managerRoles.includes(currentUser.role)) return true;

    const staffId = typeof staffMemberOrId === 'object' ? staffMemberOrId?._id : staffMemberOrId;
    const myStaffRecord = (db.staff || []).find(s => 
      String(s.userId) === String(currentUser._id) ||
      (s.phone && currentUser?.phone && s.phone.replace(/[\s+-]/g, '').endsWith(currentUser?.phone.replace(/[\s+-]/g, '').slice(-10))) ||
      (s.email && currentUser?.email && s.email.toLowerCase() === currentUser?.email.toLowerCase()) ||
      (s.name && currentUser?.name && s.name.toLowerCase() === currentUser?.name.toLowerCase())
    );
    return myStaffRecord && String(myStaffRecord._id) === String(staffId);
  };

  const getStaffPerformanceMetrics = (staffId, timeFilter = 'all') => {
    const staffMember = (db.staff || []).find(s => String(s._id) === String(staffId));
    if (!staffMember) return null;

    const now = new Date();
    let startDate = null;
    if (timeFilter === 'this_month') {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (timeFilter === 'last_month') {
      startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    } else if (timeFilter === 'this_year') {
      startDate = new Date(now.getFullYear(), 0, 1);
    }

    const filterByDate = (dateStr) => {
      if (!startDate || !dateStr) return true;
      const d = new Date(dateStr);
      if (timeFilter === 'last_month') {
        const endDate = new Date(now.getFullYear(), now.getMonth(), 0);
        return d >= startDate && d <= endDate;
      }
      return d >= startDate;
    };

    // Completed appointments
    const staffAppts = (db.appointments || []).filter(a => 
      String(a.staffId) === String(staffId) && 
      filterByDate(a.date)
    );
    const completedAppts = staffAppts.filter(a => a.status === 'Completed');
    const servicesCompletedCount = completedAppts.reduce((sum, a) => sum + (a.services?.length || 1), 0);

    // Invoices & Revenue
    const staffInvoices = (db.invoices || []).filter(inv => 
      String(inv.staffId) === String(staffId) && 
      filterByDate(inv.createdAt || inv.date)
    );
    const totalRevenue = staffInvoices.reduce((sum, inv) => sum + (inv.finalAmount || 0), 0);

    // Commissions
    const staffCommissions = (db.commissions || []).filter(c => 
      String(c.staffId) === String(staffId) && 
      filterByDate(c.date || c.createdAt)
    );
    const totalCommission = staffCommissions.reduce((sum, c) => sum + (c.commissionEarned || 0), 0);

    // Customer Retention & Repeat Customers
    const customerApptsMap = {};
    completedAppts.forEach(a => {
      if (a.customerId) {
        customerApptsMap[a.customerId] = (customerApptsMap[a.customerId] || 0) + 1;
      }
    });
    staffInvoices.forEach(inv => {
      if (inv.customerId) {
        const key = typeof inv.customerId === 'object' ? inv.customerId._id : inv.customerId;
        customerApptsMap[key] = (customerApptsMap[key] || 1);
      }
    });

    const uniqueCustomersCount = Object.keys(customerApptsMap).length;
    const repeatCustomersCount = Object.values(customerApptsMap).filter(count => count > 1).length;
    const repeatRate = uniqueCustomersCount > 0 ? Math.round((repeatCustomersCount / uniqueCustomersCount) * 100) : 0;

    // Reviews & Star Rating
    const staffReviews = (db.reviews || []).filter(r => 
      String(r.staffId) === String(staffId) && 
      filterByDate(r.date)
    );
    const avgRating = staffReviews.length > 0
      ? Math.round((staffReviews.reduce((sum, r) => sum + r.rating, 0) / staffReviews.length) * 10) / 10
      : (staffMember.rating || 5.0);

    // Attendance
    const staffAttendance = (db.attendance || []).filter(att => {
      const attStaffId = typeof att.staffId === 'object' ? att.staffId._id : att.staffId;
      return String(attStaffId) === String(staffId) && filterByDate(att.date);
    });
    const totalDaysTracked = Math.max(1, staffAttendance.length);
    const presentDays = staffAttendance.filter(att => att.checkIn).length;
    const attendanceRate = Math.min(100, Math.round((presentDays / totalDaysTracked) * 100));

    // Performance Score (0-100)
    const ratingScore = (avgRating / 5) * 100;
    const volumeScore = Math.min(100, (servicesCompletedCount / 5) * 100);
    const performanceScore = Math.min(100, Math.round(
      (ratingScore * 0.35) + 
      (attendanceRate * 0.25) + 
      (repeatRate * 0.20) + 
      (volumeScore * 0.20)
    ));

    return {
      staffMember,
      totalRevenue,
      servicesCompletedCount,
      uniqueCustomersCount,
      repeatCustomersCount,
      repeatRate,
      avgRating,
      reviewCount: staffReviews.length,
      totalCommission,
      attendanceRate,
      presentDays,
      totalDaysTracked,
      performanceScore,
      appointments: staffAppts,
      invoices: staffInvoices,
      reviews: staffReviews
    };
  };

  // ── Loyalty Rewards System ──
  const updateLoyaltyRules = async (newRules) => {
    try {
      setDb(prev => {
        const updatedRules = { ...(prev.loyaltyRules || mockData.mockLoyaltyRules), ...newRules };
        localStorage.setItem('sf_loyalty_rules', JSON.stringify(updatedRules));
        return { ...prev, loyaltyRules: updatedRules };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/loyalty/rules`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(newRules)
        });
      }
      addToast('Loyalty earning & redemption rules updated!', 'success');
    } catch (err) {
      console.error('Error updating loyalty rules:', err);
    }
  };

  const addLoyaltyReward = async (rewardData) => {
    try {
      const newRwd = {
        _id: 'rwd_' + Date.now() + Math.random().toString(36).substring(2, 6),
        salonId: currentUser?.salonId || 'salon_luxe_123',
        name: rewardData.name,
        type: rewardData.type || 'Discount',
        pointsCost: Number(rewardData.pointsCost) || 200,
        discountValue: Number(rewardData.discountValue) || 0,
        description: rewardData.description || '',
        expiryDays: Number(rewardData.expiryDays) || 30,
        active: true
      };

      setDb(prev => {
        const updatedRwds = [newRwd, ...(prev.loyaltyRewards || [])];
        localStorage.setItem('sf_loyalty_rewards', JSON.stringify(updatedRwds));
        return { ...prev, loyaltyRewards: updatedRwds };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/loyalty/rewards`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(rewardData)
        });
      }
      addToast('New loyalty reward option added to catalogue!', 'success');
    } catch (err) {
      console.error('Error adding loyalty reward:', err);
    }
  };

  const updateLoyaltyReward = async (id, updatedFields) => {
    try {
      setDb(prev => {
        const updatedRwds = (prev.loyaltyRewards || []).map(r => String(r._id) === String(id) ? { ...r, ...updatedFields } : r);
        localStorage.setItem('sf_loyalty_rewards', JSON.stringify(updatedRwds));
        return { ...prev, loyaltyRewards: updatedRwds };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/loyalty/rewards/${id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(updatedFields)
        });
      }
      addToast('Loyalty reward item updated!', 'info');
    } catch (err) {
      console.error('Error updating loyalty reward:', err);
    }
  };

  const deleteLoyaltyReward = async (id) => {
    try {
      setDb(prev => {
        const updatedRwds = (prev.loyaltyRewards || []).filter(r => String(r._id) !== String(id));
        localStorage.setItem('sf_loyalty_rewards', JSON.stringify(updatedRwds));
        return { ...prev, loyaltyRewards: updatedRwds };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/loyalty/rewards/${id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }
      addToast('Loyalty reward option removed.', 'info');
    } catch (err) {
      console.error('Error deleting loyalty reward:', err);
    }
  };

  const redeemLoyaltyReward = async ({ customerId, rewardId, pointsToRedeem, idempotencyKey }) => {
    try {
      const customer = (db.customers || []).find(c => String(c._id) === String(customerId));
      if (!customer) {
        addToast('Customer record not found!', 'error');
        return { success: false, message: 'Customer record not found!' };
      }

      const reward = rewardId ? (db.loyaltyRewards || []).find(r => String(r._id) === String(rewardId)) : null;
      const requiredPts = reward ? reward.pointsCost : Math.max(1, Number(pointsToRedeem) || 0);
      const rewardName = reward ? reward.name : 'Points Redemption';

      // Anti-fraud balance check
      if ((customer.loyaltyPoints || 0) < requiredPts) {
        addToast(`Insufficient point balance! Customer has ${customer.loyaltyPoints || 0} pts, but redemption requires ${requiredPts} pts.`, 'error');
        return { success: false, message: 'Insufficient points balance' };
      }

      const key = idempotencyKey || `redeem_${customerId}_${Date.now()}`;
      const existingTx = (db.loyaltyTransactions || []).find(t => t.idempotencyKey === key);
      if (existingTx) {
        addToast('This redemption transaction has already been processed.', 'warning');
        return { success: false, message: 'Duplicate redemption' };
      }

      const newBal = (customer.loyaltyPoints || 0) - requiredPts;
      const newTx = {
        _id: 'tx_' + Date.now() + Math.random().toString(36).substring(2, 6),
        salonId: currentUser?.salonId || 'salon_luxe_123',
        customerId: customer._id,
        type: 'Redeemed',
        points: -requiredPts,
        pointsRedeemed: requiredPts,
        balanceAfter: newBal,
        rewardId: reward ? reward._id : null,
        description: `Redeemed reward "${rewardName}" (-${requiredPts} pts)`,
        idempotencyKey: key,
        date: new Date().toISOString()
      };

      setDb(prev => {
        const updatedCusts = (prev.customers || []).map(c => 
          String(c._id) === String(customerId)
            ? { 
                ...c, 
                loyaltyPoints: newBal,
                totalPointsRedeemed: (c.totalPointsRedeemed || 0) + requiredPts 
              }
            : c
        );
        const updatedTxs = [newTx, ...(prev.loyaltyTransactions || [])];

        localStorage.setItem('sf_customers', JSON.stringify(updatedCusts));
        localStorage.setItem('sf_loyalty_transactions', JSON.stringify(updatedTxs));

        return {
          ...prev,
          customers: updatedCusts,
          loyaltyTransactions: updatedTxs
        };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/loyalty/redeem`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ customerId, rewardId, pointsToRedeem, idempotencyKey: key })
        });
      }

      addToast(`🎉 Reward "${rewardName}" redeemed successfully! Balance: ${newBal} pts`, 'success');
      return { success: true, remainingPoints: newBal, reward };
    } catch (err) {
      console.error('Error redeeming loyalty reward:', err);
      return { success: false, message: err.message };
    }
  };

  const getLoyaltySummary = (customerId) => {
    const customer = (db.customers || []).find(c => String(c._id) === String(customerId));
    if (!customer) return null;

    const custTxs = (db.loyaltyTransactions || []).filter(t => {
      const cid = typeof t.customerId === 'object' ? t.customerId._id : t.customerId;
      return String(cid) === String(customerId);
    });

    const activeRewards = (db.loyaltyRewards || []).filter(r => r.active);
    const balance = customer.loyaltyPoints || 0;
    const totalEarned = custTxs.filter(t => t.type === 'Earned').reduce((sum, t) => sum + (t.pointsEarned || t.points || 0), 0);
    const totalRedeemed = custTxs.filter(t => t.type === 'Redeemed').reduce((sum, t) => sum + Math.abs(t.pointsRedeemed || t.points || 0), 0);
    const totalExpired = custTxs.filter(t => t.type === 'Expired').reduce((sum, t) => sum + Math.abs(t.points || 0), 0);

    // Find next available reward target
    const sortedRewards = [...activeRewards].sort((a, b) => a.pointsCost - b.pointsCost);
    const nextReward = sortedRewards.find(r => r.pointsCost > balance) || sortedRewards[sortedRewards.length - 1];
    const targetPoints = nextReward ? nextReward.pointsCost : 500;
    const progressPercent = Math.min(100, Math.round((balance / targetPoints) * 100));

    return {
      customer,
      balance,
      totalEarned,
      totalRedeemed,
      totalExpired,
      nextReward,
      targetPoints,
      progressPercent,
      transactions: custTxs,
      availableRewards: activeRewards
    };
  };

  // ── Salon Membership System ──
  const addMembershipPlan = async (planData) => {
    try {
      const newPlan = {
        _id: 'm_' + Date.now() + Math.random().toString(36).substring(2, 6),
        salonId: currentUser?.salonId || 'salon_luxe_123',
        name: planData.name,
        tier: planData.tier || 'Gold',
        discountPercentage: Number(planData.discountPercentage) || 15,
        price: Number(planData.price) || 10000,
        validityMonths: Number(planData.validityMonths) || 12,
        includedServices: planData.includedServices || [],
        priorityBooking: planData.priorityBooking !== false,
        loyaltyMultiplier: Number(planData.loyaltyMultiplier) || 1.5,
        specialOffers: planData.specialOffers || [],
        description: planData.description || '',
        active: true
      };

      setDb(prev => {
        const updatedPlans = [newPlan, ...(prev.memberships || [])];
        localStorage.setItem('sf_memberships', JSON.stringify(updatedPlans));
        return { ...prev, memberships: updatedPlans };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/memberships`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(planData)
        });
      }
      addToast(`New Membership Plan "${planData.name}" created!`, 'success');
    } catch (err) {
      console.error('Error adding membership plan:', err);
    }
  };

  const updateMembershipPlan = async (id, updatedFields) => {
    try {
      setDb(prev => {
        const updatedPlans = (prev.memberships || []).map(p => String(p._id) === String(id) ? { ...p, ...updatedFields } : p);
        localStorage.setItem('sf_memberships', JSON.stringify(updatedPlans));
        return { ...prev, memberships: updatedPlans };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/memberships/${id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(updatedFields)
        });
      }
      addToast('Membership plan updated!', 'info');
    } catch (err) {
      console.error('Error updating membership plan:', err);
    }
  };

  const deleteMembershipPlan = async (id) => {
    try {
      setDb(prev => {
        const updatedPlans = (prev.memberships || []).filter(p => String(p._id) !== String(id));
        localStorage.setItem('sf_memberships', JSON.stringify(updatedPlans));
        return { ...prev, memberships: updatedPlans };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/memberships/${id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }
      addToast('Membership plan removed.', 'info');
    } catch (err) {
      console.error('Error deleting membership plan:', err);
    }
  };

  const subscribeCustomerMembership = async ({ customerId, membershipPlanId, startDate }) => {
    try {
      const plan = (db.memberships || []).find(m => String(m._id) === String(membershipPlanId));
      if (!plan) {
        addToast('Selected membership plan not found.', 'error');
        return { success: false };
      }

      const start = startDate ? new Date(startDate) : new Date();
      const expiry = new Date(start);
      expiry.setMonth(expiry.getMonth() + (plan.validityMonths || 12));

      const benefits = (plan.includedServices || []).map(srv => ({
        serviceId: srv.serviceId,
        serviceName: srv.name,
        sessionsUsed: 0,
        totalSessions: srv.sessionsCount || 1
      }));

      const newSub = {
        _id: 'csub_' + Date.now() + Math.random().toString(36).substring(2, 6),
        salonId: currentUser?.salonId || 'salon_luxe_123',
        customerId,
        membershipPlanId: plan._id,
        tier: plan.tier || plan.name,
        startDate: start.toISOString().split('T')[0],
        expiryDate: expiry.toISOString().split('T')[0],
        status: 'Active',
        pricePaid: plan.price,
        discountPercentage: plan.discountPercentage,
        benefitsUsed: benefits,
        history: [
          { date: new Date().toISOString().split('T')[0], action: 'Subscribed', details: `Subscribed to ${plan.name} for ₹${plan.price}` }
        ],
        expiryNotified: false
      };

      setDb(prev => {
        const updatedSubs = [newSub, ...(prev.customerMemberships || [])];
        const updatedCusts = (prev.customers || []).map(c => String(c._id) === String(customerId) ? { ...c, membershipLevel: plan.tier || plan.name } : c);

        localStorage.setItem('sf_customer_memberships', JSON.stringify(updatedSubs));
        localStorage.setItem('sf_customers', JSON.stringify(updatedCusts));

        return {
          ...prev,
          customerMemberships: updatedSubs,
          customers: updatedCusts
        };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/customer-memberships`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ customerId, membershipPlanId, startDate })
        });
      }

      addToast(`🎉 Customer subscribed to ${plan.name}! Valid until ${expiry.toISOString().split('T')[0]}`, 'success');
      return { success: true, subscription: newSub };
    } catch (err) {
      console.error('Error subscribing customer membership:', err);
      return { success: false, message: err.message };
    }
  };

  const redeemMembershipBenefit = async ({ subscriptionId, serviceId }) => {
    try {
      const sub = (db.customerMemberships || []).find(s => String(s._id) === String(subscriptionId));
      if (!sub) return { success: false, message: 'Subscription not found' };

      const benefitIndex = (sub.benefitsUsed || []).findIndex(b => String(b.serviceId) === String(serviceId));
      if (benefitIndex === -1) {
        addToast('Selected service benefit is not included in this plan.', 'error');
        return { success: false };
      }

      const benefit = sub.benefitsUsed[benefitIndex];
      if (benefit.sessionsUsed >= benefit.totalSessions) {
        addToast(`All ${benefit.totalSessions} sessions of ${benefit.serviceName} have already been used.`, 'warning');
        return { success: false };
      }

      const updatedBenefits = [...sub.benefitsUsed];
      updatedBenefits[benefitIndex] = {
        ...benefit,
        sessionsUsed: benefit.sessionsUsed + 1
      };

      const updatedHistory = [
        ...(sub.history || []),
        { date: new Date().toISOString().split('T')[0], action: 'Benefit Used', details: `Redeemed 1 session of ${benefit.serviceName} (${benefit.sessionsUsed + 1}/${benefit.totalSessions} used)` }
      ];

      setDb(prev => {
        const updatedSubs = (prev.customerMemberships || []).map(s => String(s._id) === String(subscriptionId) ? { ...s, benefitsUsed: updatedBenefits, history: updatedHistory } : s);
        localStorage.setItem('sf_customer_memberships', JSON.stringify(updatedSubs));
        return { ...prev, customerMemberships: updatedSubs };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/customer-memberships/${subscriptionId}/redeem-benefit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ serviceId })
        });
      }

      addToast(`Redeemed 1 session of ${benefit.serviceName}! Remaining: ${benefit.totalSessions - (benefit.sessionsUsed + 1)}`, 'success');
      return { success: true };
    } catch (err) {
      console.error('Error redeeming membership benefit:', err);
      return { success: false, message: err.message };
    }
  };

  const triggerMembershipExpiryNotifications = async () => {
    try {
      const now = new Date();
      const thirtyDaysLater = new Date();
      thirtyDaysLater.setDate(now.getDate() + 30);

      const expiringSubs = (db.customerMemberships || []).filter(sub => {
        if (sub.status === 'Cancelled' || sub.expiryNotified) return false;
        const exp = new Date(sub.expiryDate);
        return exp <= thirtyDaysLater;
      });

      const newNotifs = [];
      const updatedSubIds = [];

      expiringSubs.forEach(sub => {
        const cust = (db.customers || []).find(c => String(c._id) === String(sub.customerId));
        if (cust) {
          newNotifs.push({
            _id: 'nt_' + Date.now() + Math.random().toString(36).substring(2, 6),
            salonId: currentUser?.salonId || 'salon_luxe_123',
            customerId: cust._id,
            type: 'WhatsApp',
            message: `Dear ${cust.name}, your SalonSync ${sub.tier} Membership expires on ${sub.expiryDate}. Renew today to keep enjoying ${sub.discountPercentage}% discounts!`,
            status: 'Sent',
            sentAt: new Date().toISOString()
          });
          updatedSubIds.push(sub._id);
        }
      });

      if (newNotifs.length > 0) {
        setDb(prev => {
          const updatedNotifsList = [...newNotifs, ...(prev.notifications || [])];
          const updatedSubsList = (prev.customerMemberships || []).map(s => updatedSubIds.includes(s._id) ? { ...s, status: 'Expiring Soon', expiryNotified: true } : s);
          localStorage.setItem('sf_notifications', JSON.stringify(updatedNotifsList));
          localStorage.setItem('sf_customer_memberships', JSON.stringify(updatedSubsList));
          return { ...prev, notifications: updatedNotifsList, customerMemberships: updatedSubsList };
        });

        addToast(`📢 Sent expiry reminder notifications to ${newNotifs.length} member(s)!`, 'success');
      } else {
        addToast('No memberships expiring within the next 30 days requiring notification.', 'info');
      }

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/customer-memberships/check-expiries`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }
    } catch (err) {
      console.error('Error triggering expiry notifications:', err);
    }
  };

  const getCustomerMembershipSummary = (customerId) => {
    const customer = (db.customers || []).find(c => String(c._id) === String(customerId));
    if (!customer) return null;

    const subscription = (db.customerMemberships || []).find(sub => {
      const cid = typeof sub.customerId === 'object' ? sub.customerId._id : sub.customerId;
      return String(cid) === String(customerId) && (sub.status === 'Active' || sub.status === 'Expiring Soon');
    }) || (db.customerMemberships || []).find(sub => {
      const cid = typeof sub.customerId === 'object' ? sub.customerId._id : sub.customerId;
      return String(cid) === String(customerId);
    });

    const activePlan = subscription ? (db.memberships || []).find(m => String(m._id) === String(subscription.membershipPlanId)) : null;

    return {
      customer,
      subscription,
      activePlan,
      tier: subscription ? subscription.tier : 'None',
      discountPercentage: subscription ? subscription.discountPercentage : 0,
      expiryDate: subscription ? subscription.expiryDate : null,
      startDate: subscription ? subscription.startDate : null,
      benefitsUsed: subscription ? subscription.benefitsUsed || [] : [],
      history: subscription ? subscription.history || [] : []
    };
  };

  const getPublicSalonProfile = (identifier = 'luxe-salon-spa-mumbai') => {
    const salon = (db.salons || mockData.mockSalons).find(s => s.slug === identifier || String(s._id) === String(identifier)) || (db.salons || mockData.mockSalons)[0];
    const services = (db.services || mockData.mockServices).filter(s => String(s.salonId) === String(salon._id) || !s.salonId);
    
    // Privacy: sanitize staff (NO salary, NO phone, NO email)
    const staff = (db.staff || mockData.mockStaff)
      .filter(st => String(st.salonId) === String(salon._id) || !st.salonId)
      .map(st => ({
        _id: st._id,
        name: st.name,
        specializations: st.specializations || [st.role],
        experience: st.experience || '5+ Years',
        rating: st.rating || 4.9,
        avatar: st.avatar,
        bio: st.bio
      }));

    // Privacy: sanitize reviews (NO customer phone/email)
    const reviews = (db.reviews || mockData.mockReviews)
      .filter(r => String(r.salonId) === String(salon._id) || !r.salonId)
      .map(r => ({
        _id: r._id,
        customerName: r.customerName,
        rating: r.rating,
        comment: r.comment,
        date: r.date,
        serviceName: r.serviceName
      }));

    const packages = (db.packages || mockData.mockPackages).filter(pkg => String(pkg.salonId) === String(salon._id) || !pkg.salonId);

    return {
      salon,
      services,
      staff,
      reviews,
      packages
    };
  };

  const discoverSalons = ({ search = '', city = 'ALL', serviceCategory = 'ALL', minRating = 0, maxPrice = 10000, openOnly = false, sortBy = 'rating' }) => {
    let salons = [...(db.salons || mockData.mockSalons)];

    if (city && city !== 'ALL') {
      salons = salons.filter(s => (s.city || '').toLowerCase().includes(city.toLowerCase()));
    }

    if (search && search.trim()) {
      const q = search.toLowerCase().trim();
      salons = salons.filter(s => 
        (s.name || '').toLowerCase().includes(q) ||
        (s.locality || '').toLowerCase().includes(q) ||
        (s.city || '').toLowerCase().includes(q) ||
        (s.address || '').toLowerCase().includes(q) ||
        (s.popularServices || []).some(srv => srv.toLowerCase().includes(q))
      );
    }

    if (minRating > 0) {
      salons = salons.filter(s => (s.rating || 0) >= Number(minRating));
    }

    if (maxPrice > 0) {
      salons = salons.filter(s => (s.startingPrice || 0) <= Number(maxPrice));
    }

    if (sortBy === 'rating') {
      salons.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else if (sortBy === 'price_asc') {
      salons.sort((a, b) => (a.startingPrice || 0) - (b.startingPrice || 0));
    } else if (sortBy === 'price_desc') {
      salons.sort((a, b) => (b.startingPrice || 0) - (a.startingPrice || 0));
    } else if (sortBy === 'reviews') {
      salons.sort((a, b) => (b.totalReviews || 0) - (a.totalReviews || 0));
    }

    return salons;
  };

  const calculateSalonHealthScore = () => {
    const invoices = tenantFilter(db.invoices || []);
    const expenses = tenantFilter(db.expenses || []);
    const customers = tenantFilter(db.customers || []);
    const staffList = tenantFilter(db.staff || []);
    const reviewsList = tenantFilter(db.reviews || []);
    const productsList = tenantFilter(db.products || []);
    const appointmentsList = tenantFilter(db.appointments || []);

    const totalRevenue = invoices.reduce((sum, inv) => sum + (inv.finalAmount || 0), 0);
    const totalExpenses = expenses.reduce((sum, exp) => sum + (exp.amount || 0), 0);
    const netProfit = totalRevenue - totalExpenses;
    const profitMarginPercent = totalRevenue > 0 ? Math.max(0, Math.round((netProfit / totalRevenue) * 100)) : 35;

    const totalCustomers = customers.length;
    const repeatCustomersCount = customers.filter(c => (c.totalAppointments || 0) > 1 || (c.totalSpent || 0) > 3000 || c.membershipLevel !== 'None').length;
    const retentionPercent = totalCustomers > 0 ? Math.round((repeatCustomersCount / totalCustomers) * 100) : 68;

    const totalReviews = reviewsList.length;
    const avgRating = totalReviews > 0 
      ? (reviewsList.reduce((sum, r) => sum + (r.rating || 5), 0) / totalReviews).toFixed(1) 
      : '4.9';

    const lowStockProducts = productsList.filter(p => p.quantity <= (p.lowStockThreshold || 5));
    const inventoryHealthPercent = productsList.length > 0 
      ? Math.round(((productsList.length - lowStockProducts.length) / productsList.length) * 100) 
      : 85;

    const totalAppts = appointmentsList.length;
    const completedAppts = appointmentsList.filter(a => a.status === 'Completed' || a.status === 'Confirmed' || a.status === 'In Progress').length;
    const utilizationPercent = totalAppts > 0 ? Math.round((completedAppts / totalAppts) * 100) : 92;

    // Sub-scores (0-100 scale)
    const revGrowthScore = totalRevenue > 10000 ? 88 : 75;
    const profitScore = Math.min(100, Math.max(50, Math.round(profitMarginPercent * 2.2)));
    const retentionScore = Math.min(100, Math.max(50, Math.round(retentionPercent * 1.25)));
    const repeatScore = Math.min(100, Math.max(50, Math.round(retentionPercent * 1.3)));
    const staffScore = Math.min(100, Math.round(Number(avgRating) * 20));
    const ratingScore = Math.min(100, Math.round(Number(avgRating) * 20));
    const inventoryScore = inventoryHealthPercent;
    const utilizationScore = utilizationPercent;

    const overallHealthScore = Math.round(
      (revGrowthScore * 0.15) +
      (profitScore * 0.15) +
      (retentionScore * 0.15) +
      (repeatScore * 0.10) +
      (staffScore * 0.10) +
      (ratingScore * 0.10) +
      (inventoryScore * 0.10) +
      (utilizationScore * 0.15)
    );

    // Dynamic Actionable Insights Array
    const insights = [];

    if (lowStockProducts.length > 0) {
      const names = lowStockProducts.slice(0, 3).map(p => p.name).join(', ');
      insights.push({
        severity: 'warning',
        category: 'Inventory Health',
        message: `${lowStockProducts.length} product(s) are below reorder level (${names}). Reorder to prevent stockouts.`
      });
    } else {
      insights.push({
        severity: 'positive',
        category: 'Inventory Health',
        message: '100% of product inventory is at healthy stock levels.'
      });
    }

    if (retentionPercent < 60) {
      insights.push({
        severity: 'alert',
        category: 'Customer Retention',
        message: `Customer retention is at ${retentionPercent}%. Consider launching a loyalty points promo.`
      });
    } else {
      insights.push({
        severity: 'positive',
        category: 'Customer Retention',
        message: `Customer retention is strong at ${retentionPercent}% with ${repeatCustomersCount} repeat guests.`
      });
    }

    if (utilizationPercent >= 85) {
      insights.push({
        severity: 'opportunity',
        category: 'Appointment Utilization',
        message: `Saturday appointments are ${utilizationPercent}% utilized. Consider opening 2 additional evening slots.`
      });
    }

    insights.push({
      severity: 'positive',
      category: 'Financial Margins',
      message: `Net profit margin is ${profitMarginPercent}% with ₹${totalRevenue.toLocaleString()} in billed revenue.`
    });

    return {
      overallHealthScore,
      healthGrade: overallHealthScore >= 80 ? 'EXCELLENT HEALTH' : overallHealthScore >= 60 ? 'GOOD HEALTH' : 'NEEDS ATTENTION',
      metrics: {
        totalRevenue,
        netProfit,
        profitMarginPercent,
        totalCustomers,
        repeatCustomersCount,
        retentionPercent,
        avgRating,
        totalReviews,
        lowStockCount: lowStockProducts.length,
        inventoryHealthPercent,
        utilizationPercent
      },
      categoryScores: {
        revenueGrowth: revGrowthScore,
        profitMargin: profitScore,
        customerRetention: retentionScore,
        repeatCustomers: repeatScore,
        staffPerformance: staffScore,
        customerRatings: ratingScore,
        inventoryHealth: inventoryScore,
        appointmentUtilization: utilizationScore
      },
      insights
    };
  };

  // ── WhatsApp Communication System ──
  const updateWhatsAppConfig = async (configData) => {
    try {
      setDb(prev => {
        const updatedConfig = { ...(prev.whatsAppConfig || mockData.mockWhatsAppConfig), ...configData };
        localStorage.setItem('sf_whatsapp_config', JSON.stringify(updatedConfig));
        return { ...prev, whatsAppConfig: updatedConfig };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/whatsapp/config`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(configData)
        });
      }
      addToast('WhatsApp Provider API settings saved!', 'success');
    } catch (err) {
      console.error('Error updating WhatsApp config:', err);
    }
  };

  const updateWhatsAppTemplates = async (templatesData) => {
    try {
      setDb(prev => {
        const updatedTemplates = { ...(prev.whatsAppTemplates || mockData.mockWhatsAppTemplates), ...templatesData };
        localStorage.setItem('sf_whatsapp_templates', JSON.stringify(updatedTemplates));
        return { ...prev, whatsAppTemplates: updatedTemplates };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/whatsapp/templates`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ customTemplates: templatesData })
        });
      }
      addToast('Custom WhatsApp message templates saved!', 'success');
    } catch (err) {
      console.error('Error updating WhatsApp templates:', err);
    }
  };

  const toggleWhatsAppTrigger = async (triggerKey, enabled) => {
    try {
      const currentConfig = db.whatsAppConfig || mockData.mockWhatsAppConfig;
      const updatedTriggers = { ...(currentConfig.enabledTriggers || {}), [triggerKey]: enabled };
      await updateWhatsAppConfig({ enabledTriggers: updatedTriggers });
    } catch (err) {
      console.error('Error toggling WhatsApp trigger:', err);
    }
  };

  const dispatchWhatsAppMessage = async ({ customerId, phone, customerName, triggerType = 'General', variables = {}, rawMessage = null }) => {
    try {
      const config = db.whatsAppConfig || mockData.mockWhatsAppConfig;
      const templates = db.whatsAppTemplates || mockData.mockWhatsAppTemplates;

      // Check trigger enabled status
      if (config.enabledTriggers && config.enabledTriggers[triggerType] === false) {
        addToast(`Notification trigger "${triggerType}" is currently disabled in salon settings.`, 'warning');
        return { success: false, status: 'Disabled' };
      }

      let messageText = rawMessage;
      if (!messageText) {
        let templateStr = templates[triggerType] || templates.Confirmation;
        messageText = templateStr;

        const vars = {
          customerName: customerName || 'Valued Client',
          salonName: currentSalon?.name || 'SalonSync Luxe Spa',
          appointmentDate: variables.date || new Date().toLocaleDateString(),
          appointmentTime: variables.time || '10:30 AM',
          serviceName: variables.service || 'Signature Treatment',
          staffName: variables.staff || 'Senior Stylist',
          invoiceNumber: variables.invoiceNumber || 'INV-2026-0001',
          invoiceAmount: variables.amount ? `₹${variables.amount}` : '₹1,500',
          amountPaid: variables.amount ? `₹${variables.amount}` : '₹1,500',
          paymentMethod: variables.paymentMethod || 'UPI',
          loyaltyPoints: variables.points || '250',
          pointsEarned: variables.pointsEarned || '50',
          membershipTier: variables.tier || 'Gold Pass',
          discountPercentage: variables.discount || '15',
          expiryDate: variables.expiryDate || '2026-12-31',
          ...variables
        };

        Object.keys(vars).forEach(key => {
          const regex = new RegExp(`{{\\s*${key}\\s*}}`, 'g');
          messageText = messageText.replace(regex, vars[key]);
        });
      }

      const isConfigured = config.provider !== 'Unconfigured' && config.apiKey && config.apiKey.trim().length > 5;
      const status = isConfigured ? 'Sent' : 'Provider Required';

      const newNotification = {
        _id: 'nt_wa_' + Date.now() + Math.random().toString(36).substring(2, 6),
        salonId: currentUser?.salonId || 'salon_luxe_123',
        customerId: customerId || null,
        customerName: customerName || 'Valued Client',
        customerPhone: phone || '+91 98765 43210',
        type: 'WhatsApp',
        triggerType,
        message: messageText,
        status,
        providerUsed: isConfigured ? config.provider : 'Unconfigured (API Credentials Required)',
        sentAt: new Date().toISOString()
      };

      setDb(prev => {
        const updatedNotifs = [newNotification, ...(prev.notifications || [])];
        localStorage.setItem('sf_notifications', JSON.stringify(updatedNotifs));
        return { ...prev, notifications: updatedNotifs };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/whatsapp/dispatch`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
            'Idempotency-Key': generateIdempotencyKey()
          },
          body: JSON.stringify({
            customerId,
            phone,
            customerName,
            triggerType,
            message: messageText
          })
        });
      }

      if (isConfigured) {
        addToast(`🎉 WhatsApp ${triggerType} message dispatched via ${config.provider}!`, 'success');
      } else {
        addToast(`Logged message in outbox with status "Provider Required" (API Key required).`, 'info');
      }

      return { success: true, status, notification: newNotification };
    } catch (err) {
      console.error('Error dispatching WhatsApp message:', err);
      return { success: false, message: err.message };
    }
  };

  // ── Centralized Notification Center Actions ──
  const markNotificationAsRead = async (id) => {
    try {
      setDb(prev => {
        const updated = (prev.notifications || []).map(n => String(n._id) === String(id) ? { ...n, read: true } : n);
        localStorage.setItem('sf_notifications', JSON.stringify(updated));
        return { ...prev, notifications: updated };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/notifications/${id}/read`, {
          method: 'PUT',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }
    } catch (err) {
      console.error('Error marking notification as read:', err);
    }
  };

  const markAllNotificationsAsRead = async () => {
    try {
      setDb(prev => {
        const updated = (prev.notifications || []).map(n => ({ ...n, read: true }));
        localStorage.setItem('sf_notifications', JSON.stringify(updated));
        return { ...prev, notifications: updated };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/notifications/read-all`, {
          method: 'PUT',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }
      addToast('All notifications marked as read!', 'info');
    } catch (err) {
      console.error('Error marking all notifications as read:', err);
    }
  };

  const deleteNotification = async (id) => {
    try {
      setDb(prev => {
        const updated = (prev.notifications || []).filter(n => String(n._id) !== String(id));
        localStorage.setItem('sf_notifications', JSON.stringify(updated));
        return { ...prev, notifications: updated };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/notifications/${id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }
      addToast('Notification removed.', 'info');
    } catch (err) {
      console.error('Error deleting notification:', err);
    }
  };

  const addRealEventNotification = async ({ targetRole = 'Customer', category = 'Appointment', title, message, recipientId = null, recipientName = '', type = 'InApp' }) => {
    try {
      const newNotif = {
        _id: 'nt_' + Date.now() + Math.random().toString(36).substring(2, 6),
        salonId: currentUser?.salonId || 'salon_luxe_123',
        targetRole,
        category,
        type,
        title,
        message,
        recipientId,
        recipientName,
        read: false,
        status: 'Sent',
        providerUsed: 'Internal',
        sentAt: new Date().toISOString()
      };

      setDb(prev => {
        const updated = [newNotif, ...(prev.notifications || [])];
        localStorage.setItem('sf_notifications', JSON.stringify(updated));
        return { ...prev, notifications: updated };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/notifications`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(newNotif)
        });
      }

      return newNotif;
    } catch (err) {
      console.error('Error adding real event notification:', err);
    }
  };

  const updateNotificationPreferences = async (prefData) => {
    try {
      setDb(prev => {
        const updated = { ...(prev.notificationPrefs || mockData.mockNotificationPrefs), ...prefData };
        localStorage.setItem('sf_notification_prefs', JSON.stringify(updated));
        return { ...prev, notificationPrefs: updated };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/notifications/preferences`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(prefData)
        });
      }
      addToast('Notification channel preferences updated!', 'success');
    } catch (err) {
      console.error('Error updating notification preferences:', err);
    }
  };

  // ── Immutable Audit Logging System ──
  const logAuditEvent = async ({ action, entity, entityId = '', entityName = '', previousValue = null, newValue = null }) => {
    try {
      const newLog = {
        _id: 'log_' + Date.now() + Math.random().toString(36).substring(2, 6),
        salonId: currentUser?.salonId || 'salon_luxe_123',
        branchId: currentBranch?._id || 'branch_mumbai_1',
        branchName: currentBranch?.name || 'Bandra Flagship',
        userId: currentUser?.id || currentUser?._id || 'usr_owner_1',
        userName: currentUser?.name || 'Alexander Wright',
        userRole: currentUser?.role || 'SALON_OWNER',
        action,
        entity,
        entityId,
        entityName,
        previousValue,
        newValue,
        timestamp: new Date().toISOString()
      };

      setDb(prev => {
        const updated = [newLog, ...(prev.auditLogs || [])];
        localStorage.setItem('sf_audit_logs', JSON.stringify(updated));
        return { ...prev, auditLogs: updated };
      });

      const token = localStorage.getItem('token');
      if (token) {
        await fetch(`${API_URL}/audit-logs`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(newLog)
        });
      }

      return newLog;
    } catch (err) {
      console.error('Error logging audit event:', err);
    }
  };
  const createInvoice = async (invoiceData) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('You must be signed in to generate invoices.', 'error');
        return null;
      }
      const res = await fetch(`${API_URL}/invoices`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'Idempotency-Key': generateIdempotencyKey()
        },
        body: JSON.stringify(invoiceData)
      });
      const rawText = await res.text();
      let data = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }
      if (res.ok && data.success) {
        if (data.data) {
          setDb(prev => {
            const exists = (prev.invoices || []).some(i => String(i._id) === String(data.data._id));
            const nextInvs = exists ? prev.invoices : [data.data, ...(prev.invoices || [])];
            localStorage.setItem('sf_invoices', JSON.stringify(nextInvs));
            return { ...prev, invoices: nextInvs };
          });
        }
        await syncBackendData(token);
        return data.data;
      }
      if (res.status === 401) {
        addToast('Your session has expired. Please sign in again.', 'error');
        return null;
      }
      addToast(data.message || `Failed to create invoice (HTTP ${res.status}).`, 'error');
      return null;
    } catch (err) {
      console.error('Error creating invoice on backend:', err);
      addToast('Network error while generating invoice.', 'error');
      return null;
    }
  };

  const refundInvoice = async (invoiceId) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('You must be signed in to refund invoices.', 'error');
        return null;
      }
      const res = await fetch(`${API_URL}/invoices/${invoiceId}/refund`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'Idempotency-Key': generateIdempotencyKey()
        }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await syncBackendData(token);
        addToast(data.message || 'Invoice refunded and stock restored.', 'success');
        return data.data;
      }
      addToast(data.message || 'Failed to refund invoice.', 'error');
      return null;
    } catch (err) {
      console.error('Error refunding invoice:', err);
      addToast('Network error while refunding invoice.', 'error');
      return null;
    }
  };

  // Change Salon details (Owner Profile settings)
  const updateSalonDetails = async (updatedFields) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/salons/mine`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updatedFields)
      });
      const data = await res.json();
      if (data.success) {
        await syncBackendData(token);
      }
    } catch (err) {
      console.error('Error updating salon details:', err);
    }
  };

  // Change active branch
  const switchBranch = (branchId) => {
    const branch = db.branches.find(b => b._id === branchId);
    if (branch) {
      setCurrentBranch(branch);
      localStorage.setItem('branch', JSON.stringify(branch));
    }
  };

  // Super Admin: Update subscription
  const updateSalonSubscription = async (param1, plan, status) => {
    try {
      let newPlan = param1;
      let targetSalonId = currentUser?.salonId;

      if (plan) {
        // Called from SuperAdmin: updateSalonSubscription(salonId, plan, status)
        targetSalonId = param1;
        newPlan = plan;
      }

      const updatedSub = {
        ...(db.subscription || mockData.mockSubscription),
        plan: newPlan,
        status: status || 'Active',
        renewalDate: '2026-12-31'
      };

      setDb(prev => {
        const updated = { ...prev, subscription: updatedSub };
        localStorage.setItem('sf_subscription', JSON.stringify(updatedSub));
        return updated;
      });

      const token = localStorage.getItem('token');
      if (token) {
        if (plan) {
          await fetch(`${API_URL}/superadmin/salons/${targetSalonId}/subscription`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ plan, status })
          });
        } else {
          await fetch(`${API_URL}/subscription`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ subscriptionPlan: newPlan })
          });
        }
      }

      addToast(`Subscription updated to ${newPlan} Plan!`, 'success');
      return updatedSub;
    } catch (err) {
      console.error('Error updating subscription:', err);
    }
  };

  const deleteAppointment = async (id) => {
    try {
      // Optimistic local update: soft-cancel so historical view retains it while active list removes it
      setDb(prev => {
        const updatedAppts = (prev.appointments || []).map(a =>
          String(a._id) === String(id) ? { ...a, status: 'Cancelled' } : a
        );
        localStorage.setItem('sf_appointments', JSON.stringify(updatedAppts));
        return { ...prev, appointments: updatedAppts };
      });

      const token = localStorage.getItem('token');
      if (token) {
        const res = await fetch(`${API_URL}/appointments/${id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.success) {
          await syncBackendData(token);
          addToast('Appointment cancelled successfully!', 'info');
        }
      } else {
        addToast('Appointment cancelled successfully!', 'info');
      }
    } catch (err) {
      console.error('Error deleting appointment:', err);
    }
  };

  const deleteService = async (id) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/services/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        await syncBackendData(token);
        addToast('Service deleted successfully!', 'info');
      }
    } catch (err) {
      console.error('Error deleting service:', err);
    }
  };

  const deleteProduct = async (id) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        addToast('Your session is missing. Please log in again.', 'error');
        return null;
      }
      const res = await fetch(`${API_URL}/products/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setDb(prev => {
          const nextProducts = (prev.products || []).filter(p => String(p._id) !== String(id));
          localStorage.setItem('sf_products', JSON.stringify(nextProducts));
          return { ...prev, products: nextProducts };
        });
        await syncBackendData(token);
        addToast(data.message || (data.archived ? 'Product safely archived.' : 'Product deleted successfully!'), 'info');
        return data;
      }
      addToast(data.message || 'Failed to delete product.', 'error');
      return null;
    } catch (err) {
      console.error('Error deleting product:', err);
      addToast('Network error while deleting product.', 'error');
      return null;
    }
  };



  const deleteStaff = async (id) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/staff/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        await syncBackendData(token);
        addToast('Staff member removed successfully!', 'info');
      }
    } catch (err) {
      console.error('Error deleting staff:', err);
    }
  };

  const addBranch = async (branchData) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/branches`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(branchData)
      });
      const data = await res.json();
      if (data.success) {
        await syncBackendData(token);
        addToast('New branch added successfully!', 'success');
      }
    } catch (err) {
      console.error('Error adding branch:', err);
    }
  };

  const updateBranch = async (id, updatedFields) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/branches/${id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updatedFields)
      });
      const data = await res.json();
      if (data.success) {
        await syncBackendData(token);
        addToast('Branch updated successfully!', 'success');
      }
    } catch (err) {
      console.error('Error updating branch:', err);
    }
  };

  const deleteBranch = async (id) => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/branches/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        await syncBackendData(token);
        addToast('Branch removed successfully!', 'info');
      }
    } catch (err) {
      console.error('Error deleting branch:', err);
    }
  };

  const changePassword = async (currentPassword, newPassword) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        return { success: false, message: 'You must be signed in to change your password.' };
      }
      const res = await fetch(`${API_URL}/auth/change-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ currentPassword, newPassword })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.token) localStorage.setItem('token', data.token);
        addToast('Password updated successfully!', 'success');
        return { success: true, message: data.message };
      }
      return { success: false, message: data.message || 'Failed to update password.' };
    } catch (err) {
      console.error('Error changing password:', err);
      return { success: false, message: 'Network error while updating password.' };
    }
  };

  const hasPermission = (permission) => {
    if (!currentUser || !currentUser.role) return false;
    const userPerms = ROLE_PERMISSIONS[currentUser.role] || [];
    if (userPerms.includes('*')) return true;
    return userPerms.includes(permission);
  };

  // ── SaaS Subscription & Feature-Access System ──
  const hasFeature = (featureKey) => {
    const plan = db.subscription?.plan || 'PROFESSIONAL';
    return hasPlanFeature(plan, featureKey);
  };

  const checkPlanLimit = (limitKey, currentCount = 0) => {
    const plan = db.subscription?.plan || 'PROFESSIONAL';
    const limitObj = PLAN_LIMITS[plan] || PLAN_LIMITS.PROFESSIONAL;
    const maxVal = limitObj[limitKey] || 999;
    return {
      allowed: currentCount < maxVal,
      current: currentCount,
      max: maxVal,
      plan
    };
  };

  return (
    <AppContext.Provider value={{
      darkMode, setDarkMode,
      demoMode, setDemoMode,
      currentUser, setCurrentUser,
      currentSalon, setCurrentSalon,
      currentBranch, setCurrentBranch,
      workspaceReady,
      db, setDb,
      login, signup, logout, changePassword,
      tenantFilter,
      hasPermission,
      PERMISSIONS,
      
      // CRM
      addCustomer, updateCustomer, deleteCustomer,
      // Bookings
      addAppointment, updateAppointmentStatus, updateAppointment, deleteAppointment,
      // Services & packages
      addService, updateService, deleteService, addPackage,
      // Finance & Inventory
      addExpense, updateExpense, deleteExpense, fetchFinancialAnalytics, fetchFinancialReconciliation, fetchDashboardStats, fetchFranchiseOverview, fetchExpensesWithFilters, syncBackendData, addProduct, updateProduct, updateProductQuantity, deleteProduct, addSupplier, createInvoice, refundInvoice,
      // HR & Performance
      addStaff, updateStaff, deleteStaff, clockInStaff, clockOutStaff,
      addReview, canViewStaffSalary, getStaffPerformanceMetrics,
      // Loyalty Rewards System
      updateLoyaltyRules, addLoyaltyReward, updateLoyaltyReward, deleteLoyaltyReward, redeemLoyaltyReward, getLoyaltySummary,
      // Salon Membership System
      addMembershipPlan, updateMembershipPlan, deleteMembershipPlan, subscribeCustomerMembership, redeemMembershipBenefit, triggerMembershipExpiryNotifications, getCustomerMembershipSummary,
      // Public Salon Showcase & Discovery & Health Score & WhatsApp & Notifications & Audit Logs & Subscription
      getPublicSalonProfile, discoverSalons, calculateSalonHealthScore,
      updateWhatsAppConfig, updateWhatsAppTemplates, toggleWhatsAppTrigger, dispatchWhatsAppMessage,
      markNotificationAsRead, markAllNotificationsAsRead, deleteNotification, addRealEventNotification, updateNotificationPreferences,
      logAuditEvent,
      hasFeature, checkPlanLimit, updateSalonSubscription,
      // Configurations
      updateSalonDetails, switchBranch, addBranch, updateBranch, deleteBranch,
      // Marketing
      addNotification,
      // Toast
      addToast
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const PERMISSIONS = {
  CUSTOMERS_VIEW: 'customers.view',
  CUSTOMERS_CREATE: 'customers.create',
  CUSTOMERS_EDIT: 'customers.edit',
  CUSTOMERS_DELETE: 'customers.delete',

  APPOINTMENTS_VIEW: 'appointments.view',
  APPOINTMENTS_CREATE: 'appointments.create',
  APPOINTMENTS_EDIT: 'appointments.edit',
  APPOINTMENTS_CANCEL: 'appointments.cancel',

  BILLING_VIEW: 'billing.view',
  BILLING_CREATE: 'billing.create',
  BILLING_REFUND: 'billing.refund',

  INVENTORY_VIEW: 'inventory.view',
  INVENTORY_EDIT: 'inventory.edit',

  STAFF_VIEW: 'staff.view',
  STAFF_MANAGE: 'staff.manage',

  REPORTS_VIEW: 'reports.view'
};

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

export const ROLE_PERMISSIONS = {
  SUPER_ADMIN: ['*'],
  FRANCHISE_OWNER: [...ALL_PERMISSIONS],
  SALON_OWNER: [...ALL_PERMISSIONS],
  SALON_MANAGER: [
    PERMISSIONS.CUSTOMERS_VIEW, PERMISSIONS.CUSTOMERS_CREATE, PERMISSIONS.CUSTOMERS_EDIT,
    PERMISSIONS.APPOINTMENTS_VIEW, PERMISSIONS.APPOINTMENTS_CREATE, PERMISSIONS.APPOINTMENTS_EDIT, PERMISSIONS.APPOINTMENTS_CANCEL,
    PERMISSIONS.BILLING_VIEW, PERMISSIONS.BILLING_CREATE,
    PERMISSIONS.INVENTORY_VIEW, PERMISSIONS.INVENTORY_EDIT,
    PERMISSIONS.STAFF_VIEW, PERMISSIONS.STAFF_MANAGE,
    PERMISSIONS.REPORTS_VIEW
  ],
  STAFF: [
    PERMISSIONS.CUSTOMERS_VIEW, PERMISSIONS.CUSTOMERS_CREATE,
    PERMISSIONS.APPOINTMENTS_VIEW, PERMISSIONS.APPOINTMENTS_CREATE, PERMISSIONS.APPOINTMENTS_EDIT, PERMISSIONS.APPOINTMENTS_CANCEL,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.STAFF_VIEW
  ],
  CLIENT: [
    PERMISSIONS.CUSTOMERS_VIEW,
    PERMISSIONS.APPOINTMENTS_VIEW, PERMISSIONS.APPOINTMENTS_CREATE, PERMISSIONS.APPOINTMENTS_CANCEL,
    PERMISSIONS.BILLING_VIEW
  ]
};

export const useApp = () => useContext(AppContext);
export default AppContext;
