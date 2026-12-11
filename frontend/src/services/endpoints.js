import api, { clean } from './api';

const get = (url, params) => api.get(url, { params: clean(params) }).then((r) => r.data);
const post = (url, body) => api.post(url, body).then((r) => r.data);
const put = (url, body) => api.put(url, body).then((r) => r.data);
const patch = (url, body) => api.patch(url, body).then((r) => r.data);

export const authApi = {
  login: (username, password) => post('/auth/login', { username, password }),
  me: () => get('/auth/me'),
  logout: () => post('/auth/logout'),
  changePassword: (body) => post('/auth/change-password', body),
};

export const usersApi = {
  list: () => get('/users'),
  create: (b) => post('/users', b),
  update: (id, b) => put(`/users/${id}`, b),
  setStatus: (id, active) => patch(`/users/${id}/status`, { active }),
  resetPassword: (id, newPassword) => post(`/users/${id}/reset-password`, { newPassword }),
  remove: (id) => api.delete(`/users/${id}`),
  permissions: () => get('/users/permissions'),
  loginHistory: (p) => get('/users/login-history', p),
};

export const categoriesApi = {
  list: (p) => get('/categories', p),
  create: (b) => post('/categories', b),
  update: (id, b) => put(`/categories/${id}`, b),
  setStatus: (id, active) => patch(`/categories/${id}/status`, { active }),
};

export const productsApi = {
  search: (p) => get('/products', p),
  get: (id) => get(`/products/${id}`),
  byCode: (code) => get(`/products/code/${encodeURIComponent(code)}`),
  create: (b) => post('/products', b),
  update: (id, b) => put(`/products/${id}`, b),
  setStatus: (id, active) => patch(`/products/${id}/status`, { active }),
  exportCsv: () => api.get('/products/export', { responseType: 'blob' }).then((r) => r.data),
  importCsv: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post('/products/import', fd).then((r) => r.data);
  },
};

export const customersApi = {
  search: (p) => get('/customers', p),
  get: (id) => get(`/customers/${id}`),
  create: (b) => post('/customers', b),
  update: (id, b) => put(`/customers/${id}`, b),
  setStatus: (id, active) => patch(`/customers/${id}/status`, { active }),
  summary: (id) => get(`/customers/${id}/summary`),
  debts: () => get('/customers/debts'),
};

export const suppliersApi = {
  search: (p) => get('/suppliers', p),
  create: (b) => post('/suppliers', b),
  update: (id, b) => put(`/suppliers/${id}`, b),
  setStatus: (id, active) => patch(`/suppliers/${id}/status`, { active }),
  summary: (id) => get(`/suppliers/${id}/summary`),
  debts: () => get('/suppliers/debts'),
};

export const purchasesApi = {
  search: (p) => get('/purchases', p),
  get: (id) => get(`/purchases/${id}`),
  create: (b) => post('/purchases', b),
  update: (id, b) => put(`/purchases/${id}`, b),
  submit: (id) => post(`/purchases/${id}/submit`),
  validate: (id) => post(`/purchases/${id}/validate`),
  receive: (id, b) => post(`/purchases/${id}/receive`, b),
  cancel: (id, reason) => post(`/purchases/${id}/cancel`, { reason }),
};

export const salesApi = {
  search: (p) => get('/sales', p),
  get: (id) => get(`/sales/${id}`),
  // vendeur : prise de commande
  create: (b) => post('/sales', b),
  update: (id, b) => put(`/sales/${id}`, b),
  submit: (id) => post(`/sales/${id}/submit`),
  // caisse
  queue: () => get('/sales/queue'),
  take: (id, force = false) => api.post(`/sales/${id}/take`, null, { params: { force } }).then((r) => r.data),
  release: (id) => post(`/sales/${id}/release`),
  checkout: (id, b) => post(`/sales/${id}/checkout`, b),
  // annulation / remboursement
  cancel: (id, reason) => post(`/sales/${id}/cancel`, { reason }),
  refund: (id, reason) => post(`/sales/${id}/refund`, { reason }),
  requestCancel: (id, reason) => post(`/sales/${id}/cancel-request`, { reason }),
  rejectCancel: (id, reason) => post(`/sales/${id}/cancel-request/reject`, { reason }),
};

export const stockApi = {
  movements: (p) => get('/stock/movements', p),
  adjust: (b) => post('/stock/adjustments', b),
  inventory: (b) => post('/stock/inventory', b),
  alerts: () => get('/stock/alerts'),
  valuation: () => get('/stock/valuation'),
};

export const paymentsApi = {
  search: (p) => get('/payments', p),
  collect: (saleId, b) => post(`/payments/sales/${saleId}`, b),
  payPurchase: (purchaseId, b) => post(`/payments/purchases/${purchaseId}`, b),
  cancel: (id, reason) => post(`/payments/${id}/cancel`, { reason }),
  receipt: (id) => get(`/payments/${id}/receipt`),
  summary: (p) => get('/payments/summary', p),
  methods: (activeOnly) => get('/payment-methods', { activeOnly }),
  createMethod: (b) => post('/payment-methods', b),
  updateMethod: (id, b) => put(`/payment-methods/${id}`, b),
  setMethodStatus: (id, active) => patch(`/payment-methods/${id}/status`, { active }),
};

export const invoicesApi = {
  search: (p) => get('/invoices', p),
  ticket: (id) => get(`/invoices/${id}/ticket`),
  printed: (id) => post(`/invoices/${id}/printed`),
};

export const reportsApi = {
  adminDashboard: (p) => get('/reports/dashboard/admin', p),
  sellerDashboard: () => get('/reports/dashboard/seller'),
  cashierDashboard: () => get('/reports/dashboard/cashier'),
  sales: (p) => get('/reports/sales', p),
};

export const settingsApi = {
  company: () => get('/settings/company'),
  updateCompany: (b) => put('/settings/company', b),
};

export const auditApi = {
  search: (p) => get('/audit-logs', p),
};
