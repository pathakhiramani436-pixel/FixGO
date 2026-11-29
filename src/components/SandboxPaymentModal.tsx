import React, { useState } from 'react';
import { X, CreditCard, Smartphone, Building2, ShieldAlert, CheckCircle2, Loader2 } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { formatInr, type SandboxPaymentMethod } from '../lib/domain.ts';
import type { SandboxPaymentRecord } from '../types/fixgo.ts';

interface SandboxPaymentModalProps {
  title: string;
  description: string;
  amountInr: number;
  endpoint: string;
  userEmail: string;
  onClose: () => void;
  onSuccess: (result: {
    payment: SandboxPaymentRecord;
    instrumentLabel: string;
    receiptEmailSent?: boolean;
    emailTransport?: string;
    emailPreviewUrl?: string;
  }) => void;
}

export function SandboxPaymentModal({
  title,
  description,
  amountInr,
  endpoint,
  userEmail,
  onClose,
  onSuccess,
}: SandboxPaymentModalProps) {
  const [method, setMethod] = useState<SandboxPaymentMethod>('card');
  const [cardLast4, setCardLast4] = useState('4242');
  const [upiId, setUpiId] = useState('success@fixgo');
  const [bankCode, setBankCode] = useState('HDFC');
  const [simulateOutcome, setSimulateOutcome] = useState<'approve' | 'decline'>('approve');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        payment: SandboxPaymentRecord;
        instrumentLabel: string;
        receiptEmailSent?: boolean;
        emailTransport?: string;
        emailPreviewUrl?: string;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          method,
          cardLast4: method === 'card' ? cardLast4 : undefined,
          upiId: method === 'upi' ? upiId : undefined,
          bankCode: method === 'netbanking' ? bankCode : undefined,
          simulateOutcome,
        }),
      });
      onSuccess(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sandbox payment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sandbox-pay-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-700">
              SANDBOX TEST MODE — No real money charged
            </p>
            <h2 id="sandbox-pay-title" className="font-display text-lg font-bold text-slate-900 mt-0.5">
              {title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close payment checkout"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 truncate">{description}</p>
              <p className="text-xs text-slate-600 mt-0.5 truncate">Receipt to: {userEmail}</p>
            </div>
            <span className="font-mono text-xl font-bold text-slate-900 tabular-nums shrink-0">
              {formatInr(amountInr)}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Built-in FixGo Test Sandbox. Records real test transactions in PostgreSQL without processing live bank funds.
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium"
            >
              {error}
            </div>
          )}

          {/* Method selector */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              Test Payment Method
            </span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'card', label: 'Card', icon: CreditCard },
                { id: 'upi', label: 'UPI', icon: Smartphone },
                { id: 'netbanking', label: 'Bank', icon: Building2 },
              ].map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMethod(opt.id as SandboxPaymentMethod);
                      setError(null);
                    }}
                    className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      method === opt.id
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {method === 'card' && (
            <div>
              <label htmlFor="sbx-card-last4" className="block text-xs font-medium text-slate-700 mb-1">
                Test Card Last 4 Digits (4242 = approve, 0002 = bank decline)
              </label>
              <input
                id="sbx-card-last4"
                type="text"
                maxLength={19}
                required
                value={cardLast4}
                onChange={(e) => setCardLast4(e.target.value)}
                placeholder="4242"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm"
              />
            </div>
          )}

          {method === 'upi' && (
            <div>
              <label htmlFor="sbx-upi" className="block text-xs font-medium text-slate-700 mb-1">
                Test UPI ID (success@fixgo or failure@fixgo)
              </label>
              <input
                id="sbx-upi"
                type="text"
                required
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="success@fixgo"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 font-mono text-sm"
              />
            </div>
          )}

          {method === 'netbanking' && (
            <div>
              <label htmlFor="sbx-bank" className="block text-xs font-medium text-slate-700 mb-1">
                Select Test Bank
              </label>
              <select
                id="sbx-bank"
                value={bankCode}
                onChange={(e) => setBankCode(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="HDFC">HDFC Test Bank</option>
                <option value="ICICI">ICICI Test Bank</option>
                <option value="SBI">SBI Test Bank</option>
                <option value="AXIS">Axis Test Bank</option>
              </select>
            </div>
          )}

          {/* Simulated Outcome */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              Simulated Gateway Response
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSimulateOutcome('approve')}
                className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap ${
                  simulateOutcome === 'approve'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Approve Payment
              </button>
              <button
                type="button"
                onClick={() => setSimulateOutcome('decline')}
                className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap ${
                  simulateOutcome === 'decline'
                    ? 'border-red-600 bg-red-50 text-red-700'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Simulate Bank Decline
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center gap-2 whitespace-nowrap"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Complete Sandbox Pay ({formatInr(amountInr)})</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
