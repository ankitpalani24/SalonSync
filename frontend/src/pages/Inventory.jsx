import React, { useState } from 'react';
import {
  Plus, Package, Truck, AlertTriangle, Edit, Trash2, X,
  History
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { EmptyState, DataGridHeader } from '../components/UIComponents';

const ADJUSTMENT_REASONS = [
  { value: 'Purchase', label: 'Purchase / Restock', defaultDir: 'in', movementType: 'PURCHASE' },
  { value: 'Damaged', label: 'Damaged / Expired', defaultDir: 'out', movementType: 'DAMAGE' },
  { value: 'Returned', label: 'Returned', defaultDir: 'in', movementType: 'REFUND' },
  { value: 'Correction', label: 'Stock Correction', defaultDir: 'in', movementType: 'MANUAL_CORRECTION' },
  { value: 'Other', label: 'Other', defaultDir: 'in', movementType: 'ADJUSTMENT' }
];

const Inventory = () => {
  const {
    tenantFilter,
    currentBranch,
    db,
    addProduct,
    updateProduct,
    updateProductQuantity,
    deleteProduct,
    addSupplier,
    addToast,
    hasPermission,
    PERMISSIONS
  } = useApp();
  const [editingProduct, setEditingProduct] = useState(null);

  const canEditInventory = hasPermission(PERMISSIONS.INVENTORY_EDIT);
  const salonProducts = tenantFilter(db.products || []).filter(p => !p.isArchived);
  const products = salonProducts.filter(p => {
    if (!currentBranch?._id || !p.branchId) return true;
    const bid = typeof p.branchId === 'object' ? p.branchId?._id : p.branchId;
    return String(bid) === String(currentBranch._id);
  });
  const suppliers = tenantFilter(db.suppliers || []);
  const consumptionLogs = tenantFilter(db.inventoryConsumptions || []);
  const movementLogs = tenantFilter(db.inventoryMovements || []);
  const lowStockProducts = products.filter(p => p.quantity <= (p.reorderLevel || p.lowStockThreshold || 5));

  const [activePane, setActivePane] = useState('stock'); // 'stock', 'audit', 'suppliers'
  const [searchTerm, setSearchTerm] = useState('');

  // Modals
  const [showProdModal, setShowProdModal] = useState(false);
  const [showSuppModal, setShowSuppModal] = useState(false);
  const [showStockAdjustModal, setShowStockAdjustModal] = useState(false);
  const [selectedProd, setSelectedProd] = useState(null);
  const [deleteTargetProd, setDeleteTargetProd] = useState(null);
  const [isSubmittingProduct, setIsSubmittingProduct] = useState(false);
  const [isAdjustingStock, setIsAdjustingStock] = useState(false);
  const [isDeletingProd, setIsDeletingProd] = useState(false);

  // Form states - Product
  const [prodName, setProdName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCat, setProdCat] = useState('Hair Care');
  const [prodQty, setProdQty] = useState(0);
  const [prodUnit, setProdUnit] = useState('units');
  const [prodMinStock, setProdMinStock] = useState(5);
  const [prodReorderLevel, setProdReorderLevel] = useState(10);
  const [prodBuyPrice, setProdBuyPrice] = useState(0);
  const [prodSellPrice, setProdSellPrice] = useState(0);
  const [prodSuppId, setProdSuppId] = useState('');
  const [prodExpiryDate, setProdExpiryDate] = useState('');
  const [prodFormError, setProdFormError] = useState('');

  // Form states - Supplier
  const [suppName, setSuppName] = useState('');
  const [suppPhone, setSuppPhone] = useState('');
  const [suppEmail, setSuppEmail] = useState('');
  const [suppAddress, setSuppAddress] = useState('');

  // Form states - Stock Adjust
  const [adjustQty, setAdjustQty] = useState(1);
  const [adjustAction, setAdjustAction] = useState('in'); // 'in' or 'out'
  const [adjustReason, setAdjustReason] = useState('Purchase');
  const [adjustNotes, setAdjustNotes] = useState('');
  const [adjustError, setAdjustError] = useState('');

  // Filtered Products
  const filteredProducts = products.filter(p =>
    (p.name && p.name.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (p.sku && p.sku.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (p.category && p.category.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  // Filtered Stock Movements & Audit Consumption Logs
  const filteredMovementLogs = movementLogs.filter(m =>
    (m.productName && m.productName.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (m.sku && m.sku.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (m.type && m.type.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (m.reason && m.reason.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (m.userName && m.userName.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const filteredAuditLogs = consumptionLogs.filter(log =>
    (log.productName && log.productName.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (log.serviceName && log.serviceName.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (log.customerName && log.customerName.toLowerCase().includes(searchTerm.toLowerCase())) ||
    (log.staffName && log.staffName.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const handleProductSubmit = async (e) => {
    e.preventDefault();
    if (isSubmittingProduct) return;

    const cleanName = prodName.trim();
    const cleanSku = prodSku.trim();
    const qtyNum = Number(prodQty);
    const minNum = Number(prodMinStock);
    const reorderNum = Number(prodReorderLevel);
    const buyNum = Number(prodBuyPrice);
    const sellNum = Number(prodSellPrice);

    if (!cleanName) {
      setProdFormError('Product name is required.');
      return;
    }
    if (!cleanSku) {
      setProdFormError('SKU code is required.');
      return;
    }
    if (isNaN(qtyNum) || qtyNum < 0 || isNaN(buyNum) || buyNum < 0 || isNaN(sellNum) || sellNum < 0) {
      setProdFormError('Stock quantity, buy price, and retail price must be valid non-negative numbers.');
      return;
    }
    if (isNaN(minNum) || minNum < 0 || isNaN(reorderNum) || reorderNum < 0) {
      setProdFormError('Min stock and reorder thresholds must be zero or positive.');
      return;
    }

    setProdFormError('');
    setIsSubmittingProduct(true);
    try {
      const payload = {
        name: cleanName,
        sku: cleanSku,
        category: prodCat,
        quantity: qtyNum,
        unit: prodUnit || 'units',
        minStock: minNum,
        reorderLevel: reorderNum,
        lowStockThreshold: minNum,
        purchasePrice: buyNum,
        sellingPrice: sellNum,
        supplierId: prodSuppId || null,
        expiryDate: prodExpiryDate || null,
        branchId: currentBranch?._id || undefined
      };

      const res = editingProduct
        ? await updateProduct(editingProduct._id, payload)
        : await addProduct(payload);

      if (res) {
        setShowProdModal(false);
        setEditingProduct(null);
        resetProductForm();
      }
    } finally {
      setIsSubmittingProduct(false);
    }
  };

  const resetProductForm = () => {
    setProdName('');
    setProdSku('');
    setProdCat('Hair Care');
    setProdQty(0);
    setProdUnit('units');
    setProdMinStock(5);
    setProdReorderLevel(10);
    setProdBuyPrice(0);
    setProdSellPrice(0);
    setProdSuppId('');
    setProdExpiryDate('');
    setProdFormError('');
  };

  const handleOpenEdit = (p) => {
    setEditingProduct(p);
    setProdName(p.name || '');
    setProdSku(p.sku || '');
    setProdCat(p.category || 'Hair Care');
    setProdQty(p.quantity ?? 0);
    setProdUnit(p.unit || 'units');
    setProdMinStock(p.minStock !== undefined ? p.minStock : 5);
    setProdReorderLevel(p.reorderLevel !== undefined ? p.reorderLevel : 10);
    setProdBuyPrice(p.purchasePrice ?? 0);
    setProdSellPrice(p.sellingPrice ?? 0);
    const sid = typeof p.supplierId === 'object' ? (p.supplierId?._id || '') : (p.supplierId || '');
    setProdSuppId(sid);
    setProdExpiryDate(p.expiryDate ? new Date(p.expiryDate).toISOString().split('T')[0] : '');
    setProdFormError('');
    setShowProdModal(true);
  };

  const handleSupplierSubmit = async (e) => {
    e.preventDefault();
    await addSupplier({
      name: suppName,
      phone: suppPhone,
      email: suppEmail,
      address: suppAddress
    });
    setShowSuppModal(false);

    setSuppName('');
    setSuppPhone('');
    setSuppEmail('');
    setSuppAddress('');
  };

  const handleOpenStockAdjust = (prod) => {
    setSelectedProd(prod);
    setAdjustQty(1);
    setAdjustAction('in');
    setAdjustReason('Purchase');
    setAdjustNotes('');
    setAdjustError('');
    setShowStockAdjustModal(true);
  };

  const handleAdjustActionChange = (dir) => {
    setAdjustAction(dir);
    setAdjustError('');
    if (dir === 'out' && adjustReason === 'Purchase') {
      setAdjustReason('Damaged');
    } else if (dir === 'in' && adjustReason === 'Damaged') {
      setAdjustReason('Purchase');
    }
  };

  const parsedAdjustQty = Number(adjustQty);
  const currentSelectedStock = Number(selectedProd?.quantity || 0);
  const effectiveDelta = !isNaN(parsedAdjustQty) && parsedAdjustQty > 0
    ? (adjustAction === 'in' ? parsedAdjustQty : -parsedAdjustQty)
    : 0;
  const previewUpdatedStock = currentSelectedStock + effectiveDelta;

  const handleStockAdjustSubmit = async (e) => {
    e.preventDefault();
    if (!selectedProd || isAdjustingStock) return;

    const qty = Number(adjustQty);
    if (isNaN(qty) || !isFinite(qty) || qty <= 0) {
      setAdjustError('Adjustment quantity must be greater than 0.');
      return;
    }

    const delta = adjustAction === 'in' ? qty : -qty;
    if (currentSelectedStock + delta < 0) {
      setAdjustError(`Cannot decrease stock below 0 (Available: ${currentSelectedStock} ${selectedProd.unit || 'units'}).`);
      return;
    }

    const reasonCfg = ADJUSTMENT_REASONS.find(r => r.value === adjustReason);
    const fullReason = adjustNotes.trim()
      ? `${adjustReason}: ${adjustNotes.trim()}`
      : adjustReason;
    const movementType = reasonCfg?.movementType || (delta > 0 ? 'PURCHASE' : 'ADJUSTMENT');

    setAdjustError('');
    setIsAdjustingStock(true);
    try {
      const res = await updateProductQuantity(selectedProd._id, delta, fullReason, movementType);
      if (res) {
        setShowStockAdjustModal(false);
        setSelectedProd(null);
      }
    } finally {
      setIsAdjustingStock(false);
    }
  };

  const handleConfirmDeleteProduct = async () => {
    if (!deleteTargetProd || isDeletingProd) return;
    setIsDeletingProd(true);
    try {
      const res = await deleteProduct(deleteTargetProd._id);
      if (res && res.success) {
        setDeleteTargetProd(null);
      } else if (addToast && !res) {
        // Error toast already emitted by AppContext
      }
    } finally {
      setIsDeletingProd(false);
    }
  };

  return (
    <div className="page-container animated-fade-in">
      {/* Header */}
      <div className="page-header" style={{ marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '1.85rem', color: 'var(--text-primary)' }}>Service-Linked Inventory System</h1>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Real-time consumable product tracking, automated service completion stock deduction, and consumption audit trails.
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid-3-cols" style={{ marginBottom: '1.5rem' }}>
        <div className="glass-card">
          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Total Inventory Items</span>
          <h3 style={{ fontSize: '1.5rem', color: 'var(--text-primary)', marginTop: '0.25rem' }}>{products.length} Products</h3>
        </div>
        <div className="glass-card" style={{ borderLeft: lowStockProducts.length > 0 ? '3px solid var(--accent-red)' : '3px solid #2ecc71' }}>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Reorder & Stock Alerts</span>
          <h3 style={{ fontSize: '1.5rem', color: lowStockProducts.length > 0 ? 'var(--accent-red)' : '#2ecc71', marginTop: '0.25rem' }}>
            {lowStockProducts.length} Alert Items
          </h3>
        </div>
        <div className="glass-card">
          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Completed Service Consumptions</span>
          <h3 style={{ fontSize: '1.5rem', color: 'var(--gold-primary)', marginTop: '0.25rem' }}>{consumptionLogs.length} Deductions Logged</h3>
        </div>
      </div>

      {/* Pane Navigation Toggles */}
      <div className="crm-workspace-tabs" style={{ marginBottom: '1.5rem' }}>
        <button
          className={`crm-tab-btn ${activePane === 'stock' ? 'active' : ''}`}
          onClick={() => setActivePane('stock')}
        >
          <Package size={15} />
          <span>Stock Catalog ({products.length})</span>
        </button>
        <button
          className={`crm-tab-btn ${activePane === 'audit' ? 'active' : ''}`}
          onClick={() => setActivePane('audit')}
        >
          <History size={15} />
          <span>Stock Movements & Audit History ({movementLogs.length + consumptionLogs.length})</span>
        </button>
        <button
          className={`crm-tab-btn ${activePane === 'suppliers' ? 'active' : ''}`}
          onClick={() => setActivePane('suppliers')}
        >
          <Truck size={15} />
          <span>Suppliers & Vendors ({suppliers.length})</span>
        </button>
      </div>

      {/* ════════════════════════════════════════════════════════════════════
         PANE 1: STOCK CATALOG & REORDER LEVELS
         ════════════════════════════════════════════════════════════════════ */}
      {activePane === 'stock' && (
        <div className="glass-card">
          <DataGridHeader
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            searchPlaceholder="Search product name, SKU, category..."
            actionButtonLabel={hasPermission(PERMISSIONS.INVENTORY_EDIT) ? "Add Product SKU" : null}
            onActionButtonClick={() => { resetProductForm(); setShowProdModal(true); }}
            actionButtonIcon={Plus}
          />

          {filteredProducts.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No Products Found"
              description="There are no inventory items matching your search. Create a new product SKU to get started."
              actionLabel="Add Product SKU"
              onAction={() => { resetProductForm(); setShowProdModal(true); }}
            />
          ) : (
            <div className="table-responsive">
              <table className="premium-table">
                <thead>
                  <tr>
                    <th>Product & SKU</th>
                    <th>Current Stock</th>
                    <th>Min / Reorder Threshold</th>
                    <th>Expiry Date</th>
                    <th>Pricing (Cost / Retail)</th>
                    <th>Supplier</th>
                    <th style={{ textAlign: 'center' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map(p => {
                    const minStk = p.minStock !== undefined ? p.minStock : 5;
                    const reorderLvl = p.reorderLevel !== undefined ? p.reorderLevel : 10;
                    const isLow = p.quantity <= reorderLvl;
                    const isCritical = p.quantity <= minStk;
                    const sidVal = typeof p.supplierId === 'object' ? p.supplierId?._id : p.supplierId;
                    const supp = (typeof p.supplierId === 'object' && p.supplierId?.name)
                      ? p.supplierId
                      : suppliers.find(s => String(s._id) === String(sidVal));
                    const expStr = p.expiryDate ? new Date(p.expiryDate).toLocaleDateString() : 'N/A';

                    return (
                      <tr key={p._id} style={{ borderLeft: isCritical ? '3px solid var(--accent-red)' : isLow ? '3px solid #e67e22' : '3px solid transparent' }}>
                        <td>
                          <div>
                            <span style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{p.name}</span>
                            <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.15rem' }}>
                              <span className="gcal-tag">{p.sku}</span>
                              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{p.category}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div>
                            <strong style={{ color: isCritical ? 'var(--accent-red)' : isLow ? '#e67e22' : '#fff', fontSize: '0.95rem' }}>
                              {p.quantity} {p.unit || 'units'}
                            </strong>
                            {isLow && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', fontSize: '0.65rem', color: isCritical ? 'var(--accent-red)' : '#e67e22', marginTop: '0.15rem' }}>
                                <AlertTriangle size={10} /> {isCritical ? 'CRITICAL LOW STOCK' : 'Reorder Needed'}
                              </div>
                            )}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                            <div>Min: {minStk} {p.unit || 'units'}</div>
                            <div>Reorder: {reorderLvl} {p.unit || 'units'}</div>
                          </div>
                        </td>
                        <td>
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{expStr}</span>
                        </td>
                        <td>
                          <div>
                            <strong style={{ fontSize: '0.88rem', color: 'var(--gold-primary)' }}>₹{p.sellingPrice}</strong>
                            <p style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>Cost: ₹{p.purchasePrice}</p>
                          </div>
                        </td>
                        <td>{supp ? supp.name : 'Direct Vendor'}</td>
                        <td style={{ textAlign: 'center' }}>
                          {canEditInventory ? (
                            <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                              <button
                                onClick={() => handleOpenStockAdjust(p)}
                                className="outline-btn"
                                style={{ padding: '0.25rem 0.5rem', fontSize: '0.7rem' }}
                              >
                                Adjust Stock
                              </button>
                              <button
                                onClick={() => handleOpenEdit(p)}
                                className="outline-btn"
                                style={{ padding: '0.25rem 0.5rem', fontSize: '0.7rem', borderColor: 'var(--gold-primary)', color: 'var(--gold-primary)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                              >
                                <Edit size={11} /> Edit
                              </button>
                              <button
                                onClick={() => setDeleteTargetProd(p)}
                                className="outline-btn"
                                style={{ padding: '0.25rem 0.5rem', fontSize: '0.7rem', borderColor: 'rgba(231, 76, 60, 0.45)', color: 'var(--accent-red)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                              >
                                <Trash2 size={11} /> Delete
                              </button>
                            </div>
                          ) : (
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>View Only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}


      {/* ════════════════════════════════════════════════════════════════════
         PANE 2: INVENTORY MOVEMENTS & SERVICE CONSUMPTION AUDIT TRAIL
         ════════════════════════════════════════════════════════════════════ */}
      {activePane === 'audit' && (
        <div className="glass-card">
          <div className="flex-between-responsive" style={{ marginBottom: '1.25rem' }}>
            <div>
              <h3 style={{ fontSize: '1.1rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <History size={18} style={{ color: 'var(--gold-primary)' }} /> Inventory Movement & Consumption Ledger
              </h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Complete ledger of manual stock adjustments, purchases, retail sales, refunds, and service completions.
              </p>
            </div>
          </div>

          <DataGridHeader
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            searchPlaceholder="Search product, SKU, reason, service, staff..."
          />

          <h4 style={{ fontSize: '0.9rem', color: 'var(--text-primary)', marginBottom: '0.75rem' }}>
            Stock Movement Ledger ({filteredMovementLogs.length})
          </h4>
          {filteredMovementLogs.length === 0 ? (
            <div style={{ marginBottom: '1.5rem' }}>
              <EmptyState
                icon={History}
                title="No Stock Movements Logged Yet"
                description="Manual stock increases/decreases, POS retail sales, and refunds are recorded here automatically."
              />
            </div>
          ) : (
            <div className="table-responsive" style={{ marginBottom: '2rem' }}>
              <table className="premium-table">
                <thead>
                  <tr>
                    <th>Date & Time</th>
                    <th>Product & SKU</th>
                    <th>Type</th>
                    <th>Change</th>
                    <th>Stock Level</th>
                    <th>Reason</th>
                    <th>Updated By</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMovementLogs.map(m => {
                    const isPositive = Number(m.changeQuantity) > 0;
                    const prodName = m.productName || m.productId?.name || 'Product';
                    const prodSkuText = m.sku || m.productId?.sku || '';
                    return (
                      <tr key={m._id}>
                        <td>
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            {m.timestamp ? new Date(m.timestamp).toLocaleString() : 'N/A'}
                          </span>
                        </td>
                        <td>
                          <strong style={{ color: 'var(--text-primary)' }}>{prodName}</strong>
                          {prodSkuText && <div className="gcal-tag" style={{ display: 'inline-block', marginLeft: '0.4rem' }}>{prodSkuText}</div>}
                        </td>
                        <td>
                          <span className="gcal-tag">{m.type}</span>
                        </td>
                        <td>
                          <strong style={{ color: isPositive ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                            {isPositive ? `+${m.changeQuantity}` : m.changeQuantity}
                          </strong>
                        </td>
                        <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          {m.previousQuantity} → <strong style={{ color: 'var(--text-primary)' }}>{m.newQuantity}</strong>
                        </td>
                        <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{m.reason || 'Adjustment'}</td>
                        <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{m.userName || 'System'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <h4 style={{ fontSize: '0.9rem', color: 'var(--text-primary)', marginBottom: '0.75rem' }}>
            Service Consumption Audit Trail ({filteredAuditLogs.length})
          </h4>

          {filteredAuditLogs.length === 0 ? (
            <EmptyState
              icon={History}
              title="No Consumption Records Logged"
              description="Inventory consumption records will automatically generate whenever an appointment status transitions to Completed."
            />
          ) : (
            <div className="table-responsive">
              <table className="premium-table">
                <thead>
                  <tr>
                    <th>Date & Time</th>
                    <th>Consumable Product</th>
                    <th>Quantity Consumed</th>
                    <th>Triggering Service</th>
                    <th>Client Customer</th>
                    <th>Assigned Stylist</th>
                    <th>Appointment ID</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAuditLogs.map(log => (
                    <tr key={log._id}>
                      <td>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {log.date ? new Date(log.date).toLocaleString() : 'N/A'}
                        </span>
                      </td>
                      <td>
                        <strong style={{ color: 'var(--gold-primary)' }}>{log.productName}</strong>
                      </td>
                      <td>
                        <strong style={{ color: 'var(--accent-red)' }}>−{log.quantityConsumed} {log.unit || 'units'}</strong>
                      </td>
                      <td>
                        <span className="gcal-tag">{log.serviceName || 'Service'}</span>
                      </td>
                      <td>
                        <span style={{ color: 'var(--text-primary)', fontWeight: '600' }}>{log.customerName || 'Client'}</span>
                      </td>
                      <td>
                        <span style={{ color: 'var(--text-secondary)' }}>{log.staffName || 'Staff'}</span>
                      </td>
                      <td>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>#{String(log.appointmentId || log._id).slice(-6)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}


      {/* ════════════════════════════════════════════════════════════════════
         PANE 3: SUPPLIERS & VENDORS
         ════════════════════════════════════════════════════════════════════ */}
      {activePane === 'suppliers' && (
        <div className="glass-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
            <h3 style={{ fontSize: '1rem', color: 'var(--text-primary)' }}>Vendor Supplier Ledger</h3>
            <button onClick={() => setShowSuppModal(true)} className="gold-btn" style={{ padding: '0.45rem 1rem', fontSize: '0.8rem' }}>
              <Truck size={15} /> Add Supplier
            </button>
          </div>

          {suppliers.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No Suppliers Registered"
              description="Keep track of wholesale beauty vendors, distributors, and purchase orders by adding your first supplier."
              actionLabel="Add Supplier"
              onAction={() => setShowSuppModal(true)}
            />
          ) : (
            <div className="table-responsive">
              <table className="premium-table">
                <thead>
                  <tr>
                    <th>Vendor Name</th>
                    <th>Contact</th>
                    <th>Email</th>
                    <th>Address</th>
                    <th>Outstanding Dues</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map(supp => (
                    <tr key={supp._id}>
                      <td>
                        <span style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{supp.name}</span>
                      </td>
                      <td>{supp.phone || 'N/A'}</td>
                      <td>{supp.email || 'N/A'}</td>
                      <td>{supp.address || 'N/A'}</td>
                      <td>
                        <span style={{ color: 'var(--gold-primary)', fontWeight: 'bold' }}>₹{(supp.outstandingDues || 0).toLocaleString()}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}


      {/* Add / Edit Product Modal */}
      {showProdModal && (
        <div onClick={(e) => { if (e.target === e.currentTarget) { setShowProdModal(false); setEditingProduct(null); } }} className="modal-backdrop-overlay">
          <div className="modal-scrollable-content" style={{ maxWidth: '520px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
              <h3 style={{ color: 'var(--text-primary)' }}>{editingProduct ? 'Edit Catalog Product' : 'Register Inventory Product'}</h3>
              <button onClick={() => { setShowProdModal(false); setEditingProduct(null); }} style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)' }}><X size={18} /></button>
            </div>
            <form onSubmit={handleProductSubmit}>
              {prodFormError && (
                <div style={{ marginBottom: '1rem', padding: '0.65rem 0.85rem', borderRadius: '8px', background: 'rgba(231, 76, 60, 0.12)', border: '1px solid rgba(231, 76, 60, 0.35)', color: 'var(--accent-red)', fontSize: '0.8rem' }}>
                  {prodFormError}
                </div>
              )}
              <div className="form-group">
                <label>Product Name *</label>
                <input type="text" required placeholder="L'Oreal Hair Color Shade #5" className="form-control" value={prodName} onChange={(e) => setProdName(e.target.value)} />
              </div>

              <div className="grid-3-cols">
                <div className="form-group">
                  <label>SKU Code *</label>
                  <input type="text" required placeholder="CLR-LUR-05" className="form-control" value={prodSku} onChange={(e) => setProdSku(e.target.value)} />
                </div>
                <div className="form-group">
                  <label>Category</label>
                  <select className="form-control" value={prodCat} onChange={(e) => setProdCat(e.target.value)}>
                    <option>Hair Care</option>
                    <option>Skin Care</option>
                    <option>Spa Cosmetics</option>
                    <option>Salon Tooling</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Measurement Unit</label>
                  <select className="form-control" value={prodUnit} onChange={(e) => setProdUnit(e.target.value)}>
                    <option value="units">units</option>
                    <option value="g">g (grams)</option>
                    <option value="ml">ml (milliliters)</option>
                    <option value="bottles">bottles</option>
                    <option value="pcs">pcs</option>
                  </select>
                </div>
              </div>

              <div className="grid-3-cols">
                <div className="form-group">
                  <label>Current Stock</label>
                  <input type="number" required min="0" step="1" className="form-control" value={prodQty} onChange={(e) => setProdQty(e.target.value)} />
                </div>
                <div className="form-group">
                  <label>Min Stock Level</label>
                  <input type="number" min="0" step="1" className="form-control" value={prodMinStock} onChange={(e) => setProdMinStock(e.target.value)} />
                </div>
                <div className="form-group">
                  <label>Reorder Alert Level</label>
                  <input type="number" min="0" step="1" className="form-control" value={prodReorderLevel} onChange={(e) => setProdReorderLevel(e.target.value)} />
                </div>
              </div>

              <div className="grid-3-cols">
                <div className="form-group">
                  <label>Buy Price (₹) *</label>
                  <input type="number" required min="0" step="0.01" placeholder="400" className="form-control" value={prodBuyPrice} onChange={(e) => setProdBuyPrice(e.target.value)} />
                </div>
                <div className="form-group">
                  <label>Retail Price (₹) *</label>
                  <input type="number" required min="0" step="0.01" placeholder="750" className="form-control" value={prodSellPrice} onChange={(e) => setProdSellPrice(e.target.value)} />
                </div>
                <div className="form-group">
                  <label>Expiry Date</label>
                  <input type="date" className="form-control" value={prodExpiryDate} onChange={(e) => setProdExpiryDate(e.target.value)} />
                </div>
              </div>

              <div className="form-group">
                <label>Supplier Vendor</label>
                <select className="form-control" value={prodSuppId} onChange={(e) => setProdSuppId(e.target.value)}>
                  <option value="">-- Direct / No Supplier --</option>
                  {suppliers.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
                </select>
              </div>

              <button type="submit" disabled={isSubmittingProduct} className="gold-btn" style={{ width: '100%', justifyContent: 'center', opacity: isSubmittingProduct ? 0.65 : 1 }}>
                {isSubmittingProduct ? 'Saving...' : (editingProduct ? 'Update Product SKU' : 'Save Product SKU')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Supplier Modal */}
      {showSuppModal && (
        <div onClick={(e) => { if (e.target === e.currentTarget) setShowSuppModal(false); }} className="modal-backdrop-overlay">
          <div className="modal-scrollable-content" style={{ maxWidth: '400px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
              <h3 style={{ color: 'var(--text-primary)' }}>Add New Supplier</h3>
              <button onClick={() => setShowSuppModal(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)' }}><X size={18} /></button>
            </div>
            <form onSubmit={handleSupplierSubmit}>
              <div className="form-group">
                <label>Supplier / Company Name *</label>
                <input type="text" required placeholder="L'Oreal Ind. Private Ltd" className="form-control" value={suppName} onChange={(e) => setSuppName(e.target.value)} />
              </div>
              <div className="form-group">
                <label>Contact Number</label>
                <input type="text" placeholder="1800-22-3000" className="form-control" value={suppPhone} onChange={(e) => setSuppPhone(e.target.value)} />
              </div>
              <div className="form-group">
                <label>Email Address</label>
                <input type="email" placeholder="orders@loreal.in" className="form-control" value={suppEmail} onChange={(e) => setSuppEmail(e.target.value)} />
              </div>
              <div className="form-group">
                <label>Office Address</label>
                <input type="text" placeholder="Goregaon East Hub, Mumbai" className="form-control" value={suppAddress} onChange={(e) => setSuppAddress(e.target.value)} />
              </div>
              <button type="submit" className="gold-btn" style={{ width: '100%', justifyContent: 'center' }}>Save Vendor</button>
            </form>
          </div>
        </div>
      )}

      {/* Stock Adjust Modal */}
      {showStockAdjustModal && selectedProd && (
        <div onClick={(e) => { if (e.target === e.currentTarget && !isAdjustingStock) setShowStockAdjustModal(false); }} className="modal-backdrop-overlay">
          <div className="modal-scrollable-content" style={{ maxWidth: '420px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
              <h3 style={{ color: 'var(--text-primary)' }}>Adjust Stock Level</h3>
              <button disabled={isAdjustingStock} onClick={() => setShowStockAdjustModal(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)' }}><X size={18} /></button>
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '1rem', padding: '0.75rem', borderRadius: '8px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-light)' }}>
              <p><strong>Item:</strong> {selectedProd.name}</p>
              <p><strong>SKU:</strong> {selectedProd.sku}</p>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid var(--border-light)' }}>
                <span><strong>Current Stock:</strong> {currentSelectedStock} {selectedProd.unit || 'units'}</span>
                <span>
                  <strong>Updated Stock:</strong>{' '}
                  <strong style={{ color: previewUpdatedStock < 0 ? 'var(--accent-red)' : 'var(--gold-primary)' }}>
                    {previewUpdatedStock} {selectedProd.unit || 'units'}
                  </strong>
                </span>
              </div>
            </div>
            <form onSubmit={handleStockAdjustSubmit}>
              {adjustError && (
                <div style={{ marginBottom: '0.85rem', padding: '0.6rem 0.75rem', borderRadius: '6px', background: 'rgba(231, 76, 60, 0.12)', border: '1px solid rgba(231, 76, 60, 0.35)', color: 'var(--accent-red)', fontSize: '0.78rem' }}>
                  {adjustError}
                </div>
              )}
              <div className="form-group">
                <label>Adjustment Direction</label>
                <div className="grid-2-cols">
                  <button
                    type="button"
                    onClick={() => handleAdjustActionChange('in')}
                    style={{
                      background: adjustAction === 'in' ? 'var(--gold-primary)' : 'rgba(255,255,255,0.03)',
                      color: adjustAction === 'in' ? '#000' : 'var(--text-secondary)',
                      border: '1px solid var(--border-light)',
                      borderRadius: '6px',
                      padding: '0.55rem',
                      fontSize: '0.78rem',
                      fontWeight: '600'
                    }}
                  >
                    + Increase Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustActionChange('out')}
                    style={{
                      background: adjustAction === 'out' ? 'var(--accent-red)' : 'rgba(255,255,255,0.03)',
                      color: adjustAction === 'out' ? '#fff' : 'var(--text-secondary)',
                      border: '1px solid var(--border-light)',
                      borderRadius: '6px',
                      padding: '0.55rem',
                      fontSize: '0.78rem',
                      fontWeight: '600'
                    }}
                  >
                    − Decrease Stock
                  </button>
                </div>
              </div>
              <div className="form-group">
                <label>Reason *</label>
                <select
                  className="form-control"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                >
                  {ADJUSTMENT_REASONS.map(r => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Adjustment Quantity ({selectedProd.unit || 'units'}) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  step="1"
                  className="form-control"
                  value={adjustQty}
                  onChange={(e) => { setAdjustQty(e.target.value); setAdjustError(''); }}
                />
              </div>
              <div className="form-group">
                <label>Reference Note (Optional)</label>
                <input
                  type="text"
                  placeholder="Invoice/challan ref or damage details..."
                  className="form-control"
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                />
              </div>
              <button
                type="submit"
                disabled={isAdjustingStock || previewUpdatedStock < 0 || !parsedAdjustQty || parsedAdjustQty <= 0}
                className="gold-btn"
                style={{ width: '100%', justifyContent: 'center', opacity: (isAdjustingStock || previewUpdatedStock < 0) ? 0.6 : 1 }}
              >
                {isAdjustingStock ? 'Updating Stock...' : 'Confirm Stock Adjustment'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Delete / Archive Confirmation Modal */}
      {deleteTargetProd && (
        <div onClick={(e) => { if (e.target === e.currentTarget && !isDeletingProd) setDeleteTargetProd(null); }} className="modal-backdrop-overlay">
          <div className="modal-scrollable-content" style={{ maxWidth: '420px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem' }}>
              <h3 style={{ color: 'var(--text-primary)' }}>Delete Product</h3>
              <button disabled={isDeletingProd} onClick={() => setDeleteTargetProd(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)' }}><X size={18} /></button>
            </div>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '1rem' }}>
              Are you sure you want to remove <strong style={{ color: 'var(--text-primary)' }}>{deleteTargetProd.name}</strong> ({deleteTargetProd.sku})?
            </p>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: '0.75rem', borderRadius: '8px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-light)', marginBottom: '1.25rem' }}>
              If this product has existing invoice sales, stock movement logs, or service consumption history, it will be safely <strong>archived</strong> instead of permanently deleted so historical financial and stock reports stay intact.
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button type="button" disabled={isDeletingProd} onClick={() => setDeleteTargetProd(null)} className="outline-btn">
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingProd}
                onClick={handleConfirmDeleteProduct}
                className="gold-btn"
                style={{ background: 'var(--accent-red)', color: '#fff', borderColor: 'var(--accent-red)' }}
              >
                {isDeletingProd ? 'Removing...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default Inventory;
