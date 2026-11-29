import React from 'react';
import { Bell, MessageSquare, Wrench } from 'lucide-react';
import type { AppTab } from '../types/fixgo.ts';

interface TopNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  unreadMessages: number;
  unreadNotifications: number;
  onOpenMessages: () => void;
  onOpenNotifications: () => void;
  onOpenRequestModal: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'marketplace', label: 'Marketplace' },
  { id: 'fixai', label: 'FixAI' },
  { id: 'community', label: 'Community' },
  { id: 'myhome', label: 'My Home' },
  { id: 'profile', label: 'Profile' },
];

export function TopNav({
  activeTab,
  onSelectTab,
  unreadMessages,
  unreadNotifications,
  onOpenMessages,
  onOpenNotifications,
  onOpenRequestModal,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 h-[56px] md:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-3 md:gap-6">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="flex items-center gap-2 font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-lg px-1"
        >
          <Wrench className="w-5 h-5 text-emerald-600" />
          <span>FixGo</span>
        </button>

        <nav aria-label="Main navigation" className="hidden md:flex items-center gap-5 lg:gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  isActive
                    ? 'text-emerald-700 border-emerald-600'
                    : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">

          <button
            type="button"
            onClick={onOpenMessages}
            aria-label={`Messages (${unreadMessages} unread)`}
            className="relative min-h-[38px] min-w-[38px] px-2 flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shrink-0"
          >
            <MessageSquare className="w-4 h-4" />
            {unreadMessages > 0 && (
              <span className="ml-1 text-[11px] font-mono font-bold text-sky-700 tabular-nums">
                {unreadMessages}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label={`Alerts and notifications (${unreadNotifications} unread)`}
            className="relative min-h-[38px] min-w-[38px] px-2 flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shrink-0"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifications > 0 && (
              <span className="ml-1 text-[11px] font-mono font-bold text-emerald-700 tabular-nums">
                {unreadNotifications}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenRequestModal}
            className="min-h-[38px] md:min-h-[40px] px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            Request Repair
          </button>
        </div>
      </div>
    </header>
  );
}

