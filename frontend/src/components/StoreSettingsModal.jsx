import React, { useState, useEffect } from 'react';
import api from '../api';
import Modal from './ui/Modal';
import Button, { INPUT_FIELD_CLASS } from './ui/Button';
import Badge from './ui/Badge';
import { Skeleton } from './ui/Skeleton';
import { extractApiError } from '../utils/apiError';
import {
  Building2,
  QrCode,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Users,
  UserPlus,
  Globe,
} from 'lucide-react';

const CURRENCY_PRESETS = [
  { country: 'IN', code: 'INR', symbol: '₹', taxLabel: 'GST', taxRate: '5.00', label: 'India (INR ₹ • GST)' },
  { country: 'US', code: 'USD', symbol: '$', taxLabel: 'Sales Tax', taxRate: '0.00', label: 'United States (USD $)' },
  { country: 'GB', code: 'GBP', symbol: '£', taxLabel: 'VAT', taxRate: '0.00', label: 'United Kingdom (GBP £)' },
  { country: 'AE', code: 'AED', symbol: 'AED ', taxLabel: 'VAT', taxRate: '5.00', label: 'UAE (AED • VAT)' },
  { country: 'EU', code: 'EUR', symbol: '€', taxLabel: 'VAT', taxRate: '7.00', label: 'European Union (EUR €)' },
  { country: 'KE', code: 'KES', symbol: 'KSh ', taxLabel: 'VAT', taxRate: '0.00', label: 'Kenya (KES)' },
];

function StoreSettingsContent({ onClose, onSaved }) {
  const [activeTab, setActiveTab] = useState('store');
  const [form, setForm] = useState({
    store_name: '',
    drug_license_number: '',
    gstin: '',
    phone: '',
    address: '',
    country_code: 'IN',
    currency_code: 'INR',
    currency_symbol: '₹',
    tax_label: 'GST',
    tax_rate: '5.00',
    merchant_upi_vpa: '',
    upi_payee_name: '',
  });
  const [staffList, setStaffList] = useState([]);
  const [newStaff, setNewStaff] = useState({
    username: '',
    email: '',
    password: '',
    role: 'COUNTER_STAFF',
    phone_number: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get('/accounts/store-profile/'),
      api.get('/accounts/staff/').catch(() => ({ data: [] })),
    ])
      .then(([profileRes, staffRes]) => {
        if (!active) return;
        setForm(profileRes.data);
        setStaffList(staffRes.data || []);
      })
      .catch(() => {
        if (active) setError('Unable to load store profile.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const trimmedVpa = (form.merchant_upi_vpa || '').trim();
  const vpaValid =
    !trimmedVpa || /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(trimmedVpa);

  const previewQrUrl =
    trimmedVpa && vpaValid
      ? `https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(
          `upi://pay?pa=${trimmedVpa}&pn=${encodeURIComponent(
            form.upi_payee_name || form.store_name || 'Pharmacy'
          )}&am=1.00&cu=INR&tn=${encodeURIComponent('Batchwise Test')}`
        )}`
      : null;

  const handlePresetChange = (countryCode) => {
    const preset = CURRENCY_PRESETS.find((c) => c.country === countryCode);
    if (!preset) return;
    setForm((prev) => ({
      ...prev,
      country_code: preset.country,
      currency_code: preset.code,
      currency_symbol: preset.symbol,
      tax_label: preset.taxLabel,
      tax_rate: preset.taxRate,
    }));
  };

  const handleSaveStore = async (e) => {
    e.preventDefault();
    if (!vpaValid) {
      setError('Invalid UPI ID format. Example: yourpharmacy@okicici');
      return;
    }
    setSaving(true);
    setError('');
    setSavedNotice('');
    try {
      const payload = { ...form, merchant_upi_vpa: trimmedVpa };
      const res = await api.put('/accounts/store-profile/', payload);
      setForm(res.data);
      setSavedNotice('Store, localization & settlement settings saved!');
      if (onSaved) onSaved(res.data);
    } catch (err) {
      setError(extractApiError(err, 'Failed to save store settings.'));
    } finally {
      setSaving(false);
    }
  };

  const handleAddStaff = async (e) => {
    e.preventDefault();
    if (newStaff.password.length < 12) {
      setError('Staff password must be at least 12 characters long.');
      return;
    }
    setSaving(true);
    setError('');
    setSavedNotice('');
    try {
      const res = await api.post('/accounts/staff/', newStaff);
      setStaffList((prev) => [...prev, res.data]);
      setNewStaff({
        username: '',
        email: '',
        password: '',
        role: 'COUNTER_STAFF',
        phone_number: '',
      });
      setSavedNotice(`Staff member "${res.data.username}" created for this workspace.`);
    } catch (err) {
      setError(extractApiError(err, 'Could not create staff user.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStaffActive = async (member) => {
    setError('');
    try {
      const res = await api.patch(`/accounts/staff/${member.id}/`, {
        is_active: !member.is_active,
      });
      setStaffList((prev) => prev.map((s) => (s.id === member.id ? res.data : s)));
    } catch (err) {
      setError(err.response?.data?.error || 'Could not update staff status.');
    }
  };

  return (
    <>
      {/* Tabs */}
      <div className="px-6 pt-3 border-b border-border flex gap-2 bg-surface">
        <button
          type="button"
          onClick={() => {
            setActiveTab('store');
            setError('');
            setSavedNotice('');
          }}
          className={`px-4 py-2.5 min-h-[44px] text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'store'
              ? 'border-brand text-brand'
              : 'border-transparent text-ink-muted hover:text-ink'
          }`}
        >
          <Globe className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Store, Tax &amp; Bank UPI</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('staff');
            setError('');
            setSavedNotice('');
          }}
          className={`px-4 py-2.5 min-h-[44px] text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'staff'
              ? 'border-brand text-brand'
              : 'border-transparent text-ink-muted hover:text-ink'
          }`}
        >
          <Users className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Team &amp; Staff ({staffList.length})</span>
        </button>
      </div>

      <div className="p-6 overflow-y-auto space-y-4 text-xs flex-1">
        {loading ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-danger" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
            {savedNotice && (
              <div
                role="status"
                className="p-3 bg-surface-tint border border-emerald-200 text-emerald-900 rounded-xl flex items-center gap-2 font-semibold"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 text-brand" aria-hidden="true" />
                <span>{savedNotice}</span>
              </div>
            )}

            {activeTab === 'store' ? (
              <form onSubmit={handleSaveStore} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="store-name" className="font-bold text-ink-muted block mb-1">
                      Pharmacy Store Name
                    </label>
                    <input
                      id="store-name"
                      type="text"
                      required
                      value={form.store_name || ''}
                      onChange={(e) => setForm({ ...form, store_name: e.target.value })}
                      className={INPUT_FIELD_CLASS}
                    />
                  </div>
                  <div>
                    <label htmlFor="store-license" className="font-bold text-ink-muted block mb-1">
                      Drug License / Registration #
                    </label>
                    <input
                      id="store-license"
                      type="text"
                      required
                      value={form.drug_license_number || ''}
                      onChange={(e) => setForm({ ...form, drug_license_number: e.target.value })}
                      className={`${INPUT_FIELD_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label htmlFor="store-gstin" className="font-bold text-ink-muted block mb-1">
                      GSTIN / Tax Registration ID
                    </label>
                    <input
                      id="store-gstin"
                      type="text"
                      value={form.gstin || ''}
                      onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                      placeholder="32AABCU9603R1ZM"
                      className={`${INPUT_FIELD_CLASS} font-mono`}
                    />
                  </div>
                  <div>
                    <label htmlFor="store-phone" className="font-bold text-ink-muted block mb-1">
                      Store Phone
                    </label>
                    <input
                      id="store-phone"
                      type="text"
                      value={form.phone || ''}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className={INPUT_FIELD_CLASS}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="store-address" className="font-bold text-ink-muted block mb-1">
                    Store Address (Printed on Invoices)
                  </label>
                  <input
                    id="store-address"
                    type="text"
                    value={form.address || ''}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="MG Road, Ernakulam, Kerala 682016"
                    className={INPUT_FIELD_CLASS}
                  />
                </div>

                <div className="p-4 rounded-2xl bg-surface-subtle border border-border space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-ink flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-brand" aria-hidden="true" />
                      Regional Currency &amp; Tax Profile
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="col-span-2 sm:col-span-1">
                      <label htmlFor="store-country-preset" className="font-bold text-ink-muted block mb-1">
                        Region Preset
                      </label>
                      <select
                        id="store-country-preset"
                        value={form.country_code || 'IN'}
                        onChange={(e) => handlePresetChange(e.target.value)}
                        className={`${INPUT_FIELD_CLASS} bg-surface font-semibold`}
                      >
                        {CURRENCY_PRESETS.map((c) => (
                          <option key={c.country} value={c.country}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="store-currency-symbol" className="font-bold text-ink-muted block mb-1">
                        Currency Symbol
                      </label>
                      <input
                        id="store-currency-symbol"
                        type="text"
                        value={form.currency_symbol || ''}
                        onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })}
                        className={`${INPUT_FIELD_CLASS} bg-surface font-mono`}
                      />
                    </div>
                    <div>
                      <label htmlFor="store-tax-label" className="font-bold text-ink-muted block mb-1">
                        Tax Label
                      </label>
                      <input
                        id="store-tax-label"
                        type="text"
                        value={form.tax_label || ''}
                        onChange={(e) => setForm({ ...form, tax_label: e.target.value })}
                        className={`${INPUT_FIELD_CLASS} bg-surface`}
                      />
                    </div>
                    <div>
                      <label htmlFor="store-tax-rate" className="font-bold text-ink-muted block mb-1">
                        Tax Rate (%)
                      </label>
                      <input
                        id="store-tax-rate"
                        type="number"
                        step="0.01"
                        value={form.tax_rate || '0.00'}
                        onChange={(e) => setForm({ ...form, tax_rate: e.target.value })}
                        className={`${INPUT_FIELD_CLASS} bg-surface font-mono`}
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-surface-tint/70 border border-emerald-200 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                  <div className="sm:col-span-8 space-y-3">
                    <div className="flex items-center gap-1.5 text-emerald-900 font-bold">
                      <ShieldCheck className="w-4 h-4 text-brand" aria-hidden="true" />
                      <span>Direct Bank UPI Settlement (INR Stores)</span>
                    </div>
                    <div>
                      <label htmlFor="store-upi-vpa" className="font-bold text-ink block mb-1">
                        Merchant UPI VPA (Owner Bank Account)
                      </label>
                      <input
                        id="store-upi-vpa"
                        type="text"
                        value={form.merchant_upi_vpa || ''}
                        onChange={(e) => setForm({ ...form, merchant_upi_vpa: e.target.value })}
                        placeholder="yourpharmacy@okicici"
                        className={`${INPUT_FIELD_CLASS} bg-surface font-mono ${
                          vpaValid ? 'border-emerald-300' : 'border-rose-400 focus:border-rose-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label htmlFor="store-upi-name" className="font-bold text-ink block mb-1">
                        UPI Payee Display Name
                      </label>
                      <input
                        id="store-upi-name"
                        type="text"
                        value={form.upi_payee_name || ''}
                        onChange={(e) => setForm({ ...form, upi_payee_name: e.target.value })}
                        placeholder="Sri Lakshmi Medicals"
                        className={`${INPUT_FIELD_CLASS} bg-surface border-emerald-200`}
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-4 text-center space-y-1.5">
                    {previewQrUrl ? (
                      <>
                        <img
                          src={previewQrUrl}
                          alt="Live Verification UPI QR"
                          width="112"
                          height="112"
                          loading="lazy"
                          className="w-28 h-28 mx-auto rounded-xl border border-emerald-200 bg-surface p-1"
                        />
                        <span className="text-[10px] font-semibold text-emerald-900 block">
                          ₹1.00 Live Verification QR
                        </span>
                      </>
                    ) : (
                      <div className="p-4 rounded-xl bg-surface/80 border border-dashed border-emerald-300 text-ink-subtle">
                        <QrCode className="w-8 h-8 mx-auto mb-1" aria-hidden="true" />
                        <span className="text-[10px] block">Enter VPA to preview QR</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="secondary" size="md" onClick={onClose}>
                    Close
                  </Button>
                  <Button type="submit" variant="primary" size="md" disabled={saving || !vpaValid}>
                    {saving ? 'Saving...' : 'Save Workspace Settings'}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddStaff}
                  className="p-4 rounded-2xl bg-surface-subtle border border-border space-y-3"
                >
                  <span className="font-bold text-ink flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-brand" aria-hidden="true" />
                    Add Staff Member to Workspace
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      required
                      aria-label="Staff Username"
                      placeholder="Username (e.g. cashier_anu)"
                      value={newStaff.username}
                      onChange={(e) => setNewStaff({ ...newStaff, username: e.target.value })}
                      className={`${INPUT_FIELD_CLASS} bg-surface`}
                    />
                    <input
                      type="email"
                      required
                      aria-label="Staff Work Email"
                      placeholder="Work email"
                      value={newStaff.email}
                      onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                      className={`${INPUT_FIELD_CLASS} bg-surface`}
                    />
                    <select
                      aria-label="Staff Role"
                      value={newStaff.role}
                      onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })}
                      className={`${INPUT_FIELD_CLASS} bg-surface font-semibold`}
                    >
                      <option value="PHARMACIST">Pharmacist</option>
                      <option value="COUNTER_STAFF">Counter Staff</option>
                      <option value="INVENTORY_STAFF">Inventory Staff</option>
                      <option value="ADMIN">Admin / Co-Owner</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="password"
                      required
                      minLength={12}
                      aria-label="Staff Initial Password"
                      placeholder="Password (min 12 chars)"
                      value={newStaff.password}
                      onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
                      className={`${INPUT_FIELD_CLASS} bg-surface`}
                    />
                    <input
                      type="text"
                      aria-label="Staff Phone Number"
                      placeholder="Phone (optional)"
                      value={newStaff.phone_number}
                      onChange={(e) => setNewStaff({ ...newStaff, phone_number: e.target.value })}
                      className={`${INPUT_FIELD_CLASS} bg-surface`}
                    />
                    <Button type="submit" variant="brand" size="md" disabled={saving}>
                      {saving ? 'Adding...' : '+ Create Staff User'}
                    </Button>
                  </div>
                </form>

                <div className="border border-border rounded-2xl overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-subtle border-b border-border text-ink-subtle font-bold uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-4">Staff User</th>
                        <th className="py-2.5 px-4">Role</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-right">Access</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {staffList.map((member) => (
                        <tr key={member.id} className="hover:bg-surface-subtle">
                          <td className="py-2.5 px-4">
                            <span className="font-bold text-ink block">{member.username}</span>
                            <span className="text-[11px] text-ink-muted">{member.email || 'No email'}</span>
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-ink">{member.role_display}</td>
                          <td className="py-2.5 px-4">
                            <Badge variant={member.is_active ? 'brand' : 'danger'}>
                              {member.is_active ? 'Active' : 'Suspended'}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleToggleStaffActive(member)}
                            >
                              {member.is_active ? 'Suspend' : 'Activate'}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

export default function StoreSettingsModal({ isOpen, onClose, onSaved }) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      titleId="store-settings-modal-title"
      maxWidthClass="max-w-3xl"
      header={
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-brand text-white flex items-center justify-center shadow-2xs shrink-0">
            <Building2 className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id="store-settings-modal-title" className="text-sm font-black text-ink truncate">
              Workspace, Currency &amp; Team Governance
            </h2>
            <p className="text-[11px] text-ink-muted truncate">
              Configure store license, global tax/currency, direct bank UPI, and staff access
            </p>
          </div>
        </div>
      }
    >
      <StoreSettingsContent onClose={onClose} onSaved={onSaved} />
    </Modal>
  );
}
