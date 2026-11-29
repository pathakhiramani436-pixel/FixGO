import React from 'react';
import { Home, Store, Bot, Users, User, Shield } from 'lucide-react';
import type { AppTab } from '../types/fixgo.ts';

interface MobileBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

const TABS: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'marketplace', label: 'Market', icon: Store },
  { id: 'fixai', label: 'FixAI', icon: Bot },
  { id: 'community', label: 'Community', icon: Users },
  { id: 'myhome', label: 'My Home', icon: Shield },
  { id: 'profile', label: 'Profile', icon: User },
];

export function MobileBottomNav({ activeTab, onSelectTab }: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-[58px] bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-6 items-center px-1"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectTab(tab.id)}
            className={`relative min-h-[44px] flex flex-col items-center justify-center rounded-lg transition-colors ${
              active ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span className="text-[10px] font-medium tracking-tight mt-0.5 whitespace-nowrap">
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

