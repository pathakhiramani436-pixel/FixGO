import React from 'react';
import { Bell, CheckCheck, ArrowRight, SlidersHorizontal } from 'lucide-react';
import type { AppNotification, AppTab } from '../types/fixgo.ts';

interface NotificationsViewProps {
  notifications: AppNotification[];
  onMarkOneRead: (id: number) => void;
  onMarkAllRead: () => void;
  onNavigateLink: (linkTab: string) => void;
  onOpenPreferences?: () => void;
  onClose: () => void;
}

export function NotificationsView({
  notifications,
  onMarkOneRead,
  onMarkAllRead,
  onNavigateLink,
  onOpenPreferences,
  onClose,
}: NotificationsViewProps) {
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 flex items-center gap-2">
            <Bell className="w-6 h-6 text-sky-600" />
            <span>Notifications & Real-Time Alerts</span>
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Instant alerts for messages, booking requests, quotes, verification updates, and home
            reminders ({unreadCount} unread).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenPreferences && (
            <button
              type="button"
              onClick={onOpenPreferences}
              className="min-h-[40px] px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5"
            >
              <SlidersHorizontal className="w-4 h-4 text-slate-600" />
              <span>Notification Preferences</span>
            </button>
          )}
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="min-h-[40px] px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5"
            >
              <CheckCheck className="w-4 h-4 text-emerald-600" />
              <span>Mark All Read</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-semibold"
          >
            Back
          </button>
        </div>
      </div>

      {notifications.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <p className="text-sm text-slate-600">
            You are all caught up. Real-time alerts for bookings, quotations, messages, and
            maintenance reminders appear here automatically.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                n.isRead ? 'bg-white' : 'bg-sky-50/40'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {!n.isRead && <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />}
                  <p className={`text-sm ${n.isRead ? 'text-slate-800 font-medium' : 'text-slate-900 font-bold'}`}>
                    {n.title}
                  </p>
                </div>
                <p className="text-xs text-slate-600">{n.body}</p>
                <p className="text-[11px] font-mono text-slate-400">
                  {new Date(n.createdAt).toLocaleString()}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => onMarkOneRead(n.id)}
                    className="min-h-[36px] px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700"
                  >
                    Mark Read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!n.isRead) onMarkOneRead(n.id);
                    onNavigateLink((n.linkTab as AppTab) || 'home');
                  }}
                  className="min-h-[36px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                >
                  <span>Open</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
