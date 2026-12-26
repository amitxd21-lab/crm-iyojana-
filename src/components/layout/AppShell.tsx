import React, { useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import * as Popover from '@radix-ui/react-popover';
import {
  LayoutDashboard,
  UserPlus,
  Users,
  Briefcase,
  TrendingUp,
  Target,
  IndianRupee,
  Flag,
  Award,
  CheckSquare,
  CalendarCheck,
  CalendarDays,
  BarChart3,
  Settings,
  Search,
  Bell,
  Sun,
  Moon,
  Menu,
  X,
  RotateCcw,
  ChevronRight,
  AlertCircle,
  Cake,
  Clock,
  Calculator,
  Plus,
  ArrowRight,
  Command,
  SlidersHorizontal,
  ShieldCheck,
  BookUser,
  Building2,
  Bot,
  Lock,
  LogOut,
  Sparkles,
} from 'lucide-react';
import { useCRM } from '@/src/context/CRMContext';
import { formatDateIN, formatINRCompact, getTaskUrgencyMeta, getTodayISO_IST } from '@/src/lib/formatters';
import { Button, ModalDialog } from '@/src/components/ui/primitives';
import { AuthModal } from '@/src/components/auth/AuthModal';
import { AISidebar } from '@/src/components/ai/AISidebar';
import { cn } from '@/src/lib/utils';
import { toast } from 'sonner';

interface NavGroup {
  label: string;
  items: { to: string; label: string; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/leads', label: 'Lead Master', icon: UserPlus },
      { to: '/clients', label: 'Client Master', icon: Users },
    ],
  },
  {
    label: 'Wealth & Advisory',
    items: [
      { to: '/products', label: 'Product Master', icon: Briefcase },
      { to: '/investments', label: 'Investment Master', icon: TrendingUp },
      { to: '/insurance', label: 'Insurance Master', icon: ShieldCheck },
      { to: '/partners', label: 'Partners & Docs', icon: Building2 },
      { to: '/goals', label: 'Financial Goals', icon: Target },
      { to: '/ai-goal-planner', label: 'AI Goal Planner', icon: Sparkles },
      { to: '/calculators', label: 'Goal & SWP Calculators', icon: SlidersHorizontal },
      { to: '/planner', label: 'Proposal & SIP Planner', icon: Calculator },
      { to: '/revenue', label: 'Revenue Master', icon: IndianRupee },
    ],
  },
  {
    label: 'Performance & Operations',
    items: [
      { to: '/business-goals', label: 'Business Goals & KPI', icon: Flag },
      { to: '/employees', label: 'Employee Performance', icon: Award },
      { to: '/tasks', label: 'Tasks & Follow-ups', icon: CheckSquare },
      { to: '/reviews', label: 'Client Reviews', icon: CalendarCheck },
      { to: '/calendar', label: 'Calendar & Reminders', icon: CalendarDays },
    ],
  },
  {
    label: 'Intelligence & Admin',
    items: [
      { to: '/contacts', label: 'Smart Contacts', icon: BookUser },
      { to: '/ai-assistant', label: 'AI Assistant', icon: Bot },
      { to: '/reports', label: 'Reports & Analytics', icon: BarChart3 },
      { to: '/settings', label: 'Masters & Settings', icon: Settings },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    state,
    sortedPendingTasks,
    theme,
    toggleTheme,
    resetDemoData,
    getClientName,
    activeActor,
    switchActiveEmployee,
    authLocked,
    isAuthenticated,
    setAuthModalOpen,
    logout,
    privacyMaskEnabled,
    togglePrivacyMask,
  } = useCRM();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchScope, setSearchScope] = useState<'ALL' | 'CLIENTS' | 'LEADS' | 'PRODUCTS' | 'POLICIES' | 'CONTACTS'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [aiSidebarOpen, setAiSidebarOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const today = getTodayISO_IST();

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const quickWorkflowActions = useMemo(
    () => [
      {
        id: 'act-new-lead',
        label: 'Create New Lead',
        hint: 'Lead Master',
        route: '/leads?new=1',
      },
      {
        id: 'act-new-task',
        label: 'Add Priority Follow-up Task',
        hint: 'Tasks & Follow-ups',
        route: '/tasks?new=1',
      },
      {
        id: 'act-new-insurance',
        label: 'New Digital Insurance Proposal',
        hint: 'Insurance Master',
        route: '/insurance/proposals/new',
      },
      {
        id: 'act-planner',
        label: 'Open Wealth Proposal & SIP Planner',
        hint: 'Advisory Studio',
        route: '/planner',
      },
      {
        id: 'act-calculators',
        label: 'Open Goal Setting & SWP Calculators',
        hint: 'Goal Shortfall & SWP',
        route: '/calculators',
      },
      {
        id: 'act-overdue',
        label: 'Review Overdue & P1 Tasks',
        hint: `${sortedPendingTasks.filter((t) => t.priority === 'High' || t.dueDate < today).length} urgent`,
        route: '/tasks?filter=overdue',
      },
      {
        id: 'act-investments',
        label: 'Open Lead → Client Investment Lineage',
        hint: 'Investment Master',
        route: '/investments',
      },
      {
        id: 'act-reviews',
        label: 'Client Portfolio Reviews',
        hint: 'Client Reviews',
        route: '/reviews',
      },
    ],
    [sortedPendingTasks, today]
  );

  const commandResults = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    const recordHits: { id: string; title: string; subtitle: string; route: string; kind: string }[] = [];

    if (q) {
      sortedPendingTasks.forEach((t) => {
        if (t.title.toLowerCase().includes(q) || t.id.toLowerCase().includes(q)) {
          recordHits.push({
            id: t.id,
            title: `[${t.priority}] ${t.title}`,
            subtitle: `Task · Due ${formatDateIN(t.dueDate)} ${t.dueTime || ''}`,
            route: t.relatedType === 'Client' ? `/clients/${t.relatedId}` : `/leads?highlight=${t.relatedId}`,
            kind: 'Task',
          });
        }
      });

      state.leads.forEach((l) => {
        if (
          l.fullName.toLowerCase().includes(q) ||
          l.id.toLowerCase().includes(q) ||
          l.workingStage.toLowerCase().includes(q)
        ) {
          recordHits.push({
            id: l.id,
            title: l.fullName,
            subtitle: `${l.id} · ${l.segment} · ${l.workingStage}`,
            route: `/leads?highlight=${l.id}`,
            kind: 'Lead',
          });
        }
      });

      state.clients.forEach((c) => {
        if (c.fullName.toLowerCase().includes(q) || c.id.toLowerCase().includes(q) || c.city.toLowerCase().includes(q)) {
          recordHits.push({
            id: c.id,
            title: c.fullName,
            subtitle: `${c.id} · ${c.segment} · ${c.city}`,
            route: `/clients/${c.id}`,
            kind: 'Client',
          });
        }
      });

      state.goals.forEach((g) => {
        if (g.goalName.toLowerCase().includes(q) || g.category.toLowerCase().includes(q)) {
          recordHits.push({
            id: g.id,
            title: g.goalName,
            subtitle: `Goal · Target ${formatINRCompact(g.targetAmount)}`,
            route: `/goals?highlight=${g.id}`,
            kind: 'Goal',
          });
        }
      });
    }

    const filteredActions = quickWorkflowActions.filter(
      (a) => !q || a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q)
    );

    return { filteredActions, recordHits: recordHits.slice(0, 8) };
  }, [commandQuery, quickWorkflowActions, sortedPendingTasks, state.leads, state.clients, state.goals]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q && searchScope === 'ALL') return [];
    const results: { id: string; title: string; subtitle: string; route: string; kind: string }[] = [];

    if (searchScope === 'ALL' || searchScope === 'CLIENTS') {
      state.clients.forEach((c) => {
        if (c.isArchived) return;
        if (
          !q ||
          c.fullName.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.mobile.includes(q) ||
          c.city.toLowerCase().includes(q)
        ) {
          results.push({
            id: c.id,
            title: c.fullName,
            subtitle: `${c.id} · ${c.segment} · ${c.city}`,
            route: `/clients/${c.id}`,
            kind: 'Client',
          });
        }
      });
    }

    if (searchScope === 'ALL' || searchScope === 'LEADS') {
      state.leads.forEach((l) => {
        if (l.isArchived || l.convertedClientId || l.closureOutcome === 'Converted') return;
        if (
          !q ||
          l.fullName.toLowerCase().includes(q) ||
          l.id.toLowerCase().includes(q) ||
          l.mobile.includes(q) ||
          (l.productInterest || '').toLowerCase().includes(q)
        ) {
          results.push({
            id: l.id,
            title: l.fullName,
            subtitle: `${l.id} · ${l.productInterest} · ${l.workingStage}`,
            route: `/leads?highlight=${l.id}`,
            kind: 'Lead',
          });
        }
      });
    }

    if (searchScope === 'ALL' || searchScope === 'PRODUCTS') {
      state.products.forEach((p) => {
        if (
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.provider.toLowerCase().includes(q)
        ) {
          results.push({
            id: p.id,
            title: p.name,
            subtitle: `${p.category} · ${p.provider}`,
            route: '/products',
            kind: 'Product',
          });
        }
      });
    }

    if (searchScope === 'ALL' || searchScope === 'POLICIES') {
      state.investments.forEach((inv) => {
        const isPolicy =
          inv.productCategory === 'LIC' ||
          inv.productCategory === 'Life Insurance' ||
          inv.productCategory === 'Health Insurance' ||
          inv.productCategory === 'Insurance';
        if (!isPolicy) return;
        const clientName = getClientName(inv.clientId);
        if (
          !q ||
          inv.folioOrPolicyNo.toLowerCase().includes(q) ||
          inv.productName.toLowerCase().includes(q) ||
          inv.provider.toLowerCase().includes(q) ||
          clientName.toLowerCase().includes(q)
        ) {
          results.push({
            id: inv.id,
            title: `${inv.productName} (${inv.folioOrPolicyNo})`,
            subtitle: `${clientName} · ${inv.provider}`,
            route: `/clients/${inv.clientId}`,
            kind: 'Policy',
          });
        }
      });
    }

    if (searchScope === 'ALL' || searchScope === 'CONTACTS') {
      (state.contacts || []).forEach((cnt) => {
        if (
          !q ||
          cnt.fullName.toLowerCase().includes(q) ||
          cnt.mobile.includes(q) ||
          (cnt.clientNeed || '').toLowerCase().includes(q) ||
          (cnt.company || '').toLowerCase().includes(q)
        ) {
          results.push({
            id: cnt.id,
            title: cnt.fullName,
            subtitle: cnt.clientNeed ? `Need: ${cnt.clientNeed}` : `${cnt.mobile} · ${cnt.conversionStatus}`,
            route: '/contacts',
            kind: 'Contact',
          });
        }
      });
    }

    if (searchScope === 'ALL' && q) {
      state.investments.forEach((inv) => {
        if (
          inv.productName.toLowerCase().includes(q) ||
          inv.id.toLowerCase().includes(q) ||
          inv.folioOrPolicyNo.toLowerCase().includes(q)
        ) {
          results.push({
            id: inv.id,
            title: inv.productName,
            subtitle: `${inv.id} · ${getClientName(inv.clientId)} · ${formatINRCompact(inv.currentValue)}`,
            route: `/investments?highlight=${inv.id}`,
            kind: 'Holding',
          });
        }
      });
    }

    return results.slice(0, 8);
  }, [searchQuery, searchScope, state.leads, state.clients, state.products, state.contacts, state.investments, getClientName]);

  const openTaskCounts = useMemo(() => {
    const high = sortedPendingTasks.filter((t) => t.priority === 'High').length;
    return { total: sortedPendingTasks.length, high };
  }, [sortedPendingTasks]);

  const notifications = useMemo(() => {
    const items: {
      id: string;
      title: string;
      meta: string;
      route: string;
      tone: 'red' | 'amber' | 'blue';
      icon: React.ComponentType<{ className?: string }>;
    }[] = [];

    // Already sorted globally by urgency (priority + overdue/today/upcoming + dueDate + dueTime)
    sortedPendingTasks.forEach((t) => {
      const urgency = getTaskUrgencyMeta(t, today);
      items.push({
        id: `tsk-${t.id}`,
        title: `[${t.priority}] ${urgency.isOverdue ? 'Overdue: ' : ''}${t.title}`,
        meta: `${urgency.urgencyLabel} · Due ${formatDateIN(t.dueDate)} ${t.dueTime || ''}`,
        route: urgency.isOverdue ? '/tasks?filter=overdue' : '/tasks',
        tone: urgency.isOverdue || t.priority === 'High' ? 'red' : 'amber',
        icon: urgency.isOverdue ? AlertCircle : Clock,
      });
    });

    state.clients.forEach((c) => {
      const dobMD = c.dob.slice(5);
      const todayMD = today.slice(5);
      if (dobMD >= todayMD && dobMD <= `${today.slice(5, 8)}31`) {
        items.push({
          id: `b-${c.id}`,
          title: `Upcoming Birthday: ${c.fullName}`,
          meta: `DOB ${formatDateIN(c.dob)} · ${c.segment}`,
          route: `/clients/${c.id}`,
          tone: 'blue',
          icon: Cake,
        });
      }
    });

    return items.slice(0, 8);
  }, [sortedPendingTasks, state.clients, today]);

  const activeUser =
    state.employees.find((e) => e.id === activeActor.employeeId) || state.employees[0];

  const handleResetDemo = () => {
    setProfileOpen(false);
    setConfirmClearOpen(true);
  };

  const confirmClearWorkspace = () => {
    resetDemoData();
    setConfirmClearOpen(false);
    toast.success('All workspace records cleared. Ready for live data.');
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-[#14243A] text-slate-200 select-none">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-white/10">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              navigate('/');
              setMobileOpen(false);
            }}
            className="text-left focus:outline-none cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#12A89D] flex items-center justify-center text-white font-bold text-sm font-display shadow-xs">
                iY
              </div>
              <div>
                <div className="text-base font-bold tracking-tight text-white font-display leading-none">
                  iYojana CRM
                </div>
                <div className="text-[11px] text-slate-400 mt-1 leading-none">
                  Wealth &amp; Advisory Suite
                </div>
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.to === '/'
                    ? location.pathname === '/'
                    : location.pathname.startsWith(item.to);
                const isTasksItem = item.to === '/tasks';
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      'flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap',
                      isActive
                        ? 'bg-[#12A89D] text-white'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {isTasksItem && openTaskCounts.total > 0 && (
                      <span
                        className={cn(
                          'text-[10px] font-mono-num px-1.5 py-0.5 rounded font-semibold shrink-0',
                          isActive
                            ? 'bg-white/20 text-white'
                            : openTaskCounts.high > 0
                            ? 'bg-red-500/20 text-red-300'
                            : 'bg-white/10 text-slate-300'
                        )}
                      >
                        {openTaskCounts.total}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Sidebar Demo Footer */}
      <div className="px-4 py-3.5 border-t border-white/10 text-[11px] text-slate-400">
        <div className="font-medium text-slate-200">Smarter Leads. Stronger Client Relationships.</div>
        <div className="mt-1 font-mono-num">IST (Asia/Kolkata) · INR (₹) · DD/MM/YYYY</div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F8FC] dark:bg-[#0B1320] text-[#14243A] dark:text-slate-100">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 fixed inset-y-0 left-0 z-30 border-r border-[#1E3352]">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-[270px] max-w-[85vw] h-full z-10 shadow-2xl">
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-[260px] flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white/95 dark:bg-[#121E31]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4">
          {/* Left: Mobile Menu + Global Search */}
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative flex-1 flex items-center gap-2">
              <div className="relative flex-1 flex items-center h-9 rounded-lg bg-[#F6F8FC] dark:bg-[#0B1320] border border-slate-200 dark:border-slate-700 focus-within:ring-2 focus-within:ring-[#12A89D]/40 focus-within:border-[#12A89D]">
                <select
                  aria-label="Search scope"
                  value={searchScope}
                  onChange={(e) => {
                    setSearchScope(e.target.value as typeof searchScope);
                    setSearchFocused(true);
                  }}
                  className="h-full pl-2.5 pr-1.5 bg-transparent border-r border-slate-200 dark:border-slate-700 text-xs font-medium text-[#14243A] dark:text-slate-200 focus:outline-none cursor-pointer shrink-0"
                >
                  <option value="ALL" className="bg-white dark:bg-[#121E31]">All</option>
                  <option value="CLIENTS" className="bg-white dark:bg-[#121E31]">Clients</option>
                  <option value="LEADS" className="bg-white dark:bg-[#121E31]">Leads</option>
                  <option value="PRODUCTS" className="bg-white dark:bg-[#121E31]">Products</option>
                  <option value="POLICIES" className="bg-white dark:bg-[#121E31]">Policies</option>
                  <option value="CONTACTS" className="bg-white dark:bg-[#121E31]">Contacts</option>
                </select>
                <div className="relative flex-1 flex items-center h-full">
                  <Search className="w-3.5 h-3.5 text-slate-400 ml-2.5 shrink-0 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                    placeholder={`Search ${searchScope === 'ALL' ? 'clients, leads, products, contacts...' : searchScope.toLowerCase()}...`}
                    className="w-full h-full pl-2 pr-14 bg-transparent text-xs sm:text-sm text-[#14243A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setCommandOpen(true)}
                    title="Open Quick Command Palette (Ctrl+K)"
                    className="hidden sm:inline-flex items-center gap-1 absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 text-[10px] font-mono-num text-slate-500 hover:text-[#12A89D] cursor-pointer"
                  >
                    <Command className="w-2.5 h-2.5" />
                    <span>K</span>
                  </button>
                </div>
                {searchFocused && (searchQuery.trim().length > 0 || searchScope !== 'ALL') && (
                  <div className="absolute left-0 right-0 top-10 rounded-xl bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 shadow-lg overflow-hidden z-40">
                    {searchResults.length === 0 ? (
                      <div className="px-4 py-3 text-xs text-slate-500">
                        No matching records for &ldquo;{searchQuery || searchScope}&rdquo;.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                        {searchResults.map((res) => (
                          <button
                            key={`${res.kind}-${res.id}`}
                            type="button"
                            onMouseDown={() => {
                              navigate(res.route);
                              setSearchQuery('');
                            }}
                            className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#1A2B44] flex items-center justify-between gap-3 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#14243A] dark:text-white truncate">
                                {res.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {res.subtitle}
                              </div>
                            </div>
                            <span className="text-[11px] font-medium text-[#12A89D] shrink-0 flex items-center gap-1">
                              {res.kind}
                              <ChevronRight className="w-3.5 h-3.5" />
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                className="hidden lg:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#12A89D] hover:bg-[#0E8F85] text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Quick Action</span>
              </button>
            </div>
          </div>

          {/* Right: Demo Indicator, Calendar Shortcut, Notification Bell, Theme Toggle, Profile */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div
              title="Live workspace connected to persistent SQLite storage. All values reflect your real entered records."
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 text-xs font-medium whitespace-nowrap"
            >
              <span>Live Workspace</span>
              <span aria-hidden="true">·</span>
              <span className="font-normal">INR (₹)</span>
            </div>

            <button
              type="button"
              onClick={() => setAiSidebarOpen((prev) => !prev)}
              title="Toggle iYojana AI Operations Agent"
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border',
                aiSidebarOpen
                  ? 'bg-[#12A89D] text-white border-[#12A89D]'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2B44]'
              )}
            >
              <Bot className="w-4 h-4" />
              <span className="hidden sm:inline">AI Agent</span>
            </button>

            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              title="Team Login & Credential Security"
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2B44] cursor-pointer"
            >
              <Lock className={cn('w-3.5 h-3.5', isAuthenticated ? 'text-[#16A34A]' : 'text-amber-600')} />
              <span className="hidden xl:inline">{authLocked ? 'Sign In' : isAuthenticated ? 'Verified' : 'Setup Auth'}</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/calendar')}
              title="Calendar & Reminders"
              aria-label="Open Calendar & Reminders"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A2B44] transition-colors cursor-pointer"
            >
              <CalendarDays className="w-4 h-4" />
            </button>

            {/* Notifications Popover */}
            <Popover.Root open={notifOpen} onOpenChange={setNotifOpen}>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  aria-label="Notifications"
                  className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A2B44] transition-colors cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  {notifications.length > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-mono-num font-semibold flex items-center justify-center">
                      {notifications.length}
                    </span>
                  )}
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="end"
                  sideOffset={8}
                  className="z-50 w-80 sm:w-96 rounded-xl bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden"
                >
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#14243A] dark:text-white font-display">
                      Actionable Alerts
                    </span>
                    <span className="text-xs text-slate-500 font-mono-num">
                      {notifications.length} active
                    </span>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">
                        All follow-ups and alerts are up to date.
                      </div>
                    ) : (
                      notifications.map((n) => {
                        const Icon = n.icon;
                        const colorMap = {
                          red: 'text-[#DC2626]',
                          amber: 'text-[#D97706]',
                          blue: 'text-[#2563EB]',
                        };
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              navigate(n.route);
                              setNotifOpen(false);
                            }}
                            className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-[#1A2B44] flex items-start gap-3 transition-colors cursor-pointer"
                          >
                            <Icon className={cn('w-4 h-4 mt-0.5 shrink-0', colorMap[n.tone])} />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-[#14243A] dark:text-white truncate">
                                {n.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {n.meta}
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A2B44] transition-colors cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {/* Demo User Profile */}
            <Popover.Root open={profileOpen} onOpenChange={setProfileOpen}>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2.5 pl-2 pr-2.5 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-[#1A2B44] transition-colors cursor-pointer"
                >
                  <img
                    src={activeUser?.avatarUrl}
                    alt={activeUser?.name || 'Demo Executive'}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                  <div className="hidden sm:block text-left">
                    <div className="text-xs font-semibold text-[#14243A] dark:text-white leading-tight whitespace-nowrap">
                      {activeUser?.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight whitespace-nowrap">
                      {activeUser?.role} (Demo)
                    </div>
                  </div>
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="end"
                  sideOffset={8}
                  className="z-50 w-64 rounded-xl bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-700 shadow-xl p-3 space-y-2"
                >
                  <div className="px-2 py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="text-xs font-semibold text-[#14243A] dark:text-white">
                      {activeUser?.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {activeUser?.email}
                    </div>
                    <div className="text-[11px] text-[#12A89D] mt-1 font-medium">
                      Role: {activeActor.accessRole} · Privacy Mask: {privacyMaskEnabled ? 'On' : 'Off'}
                    </div>
                  </div>
                  <div className="px-2 py-1 space-y-1 border-b border-slate-100 dark:border-slate-800">
                    <div className="text-[11px] font-medium text-slate-500">Switch Demo Role</div>
                    <select
                      value={activeActor.employeeId}
                      onChange={async (e) => {
                        await switchActiveEmployee(e.target.value);
                        toast.success('Switched active RBAC role.');
                      }}
                      className="w-full h-8 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1929] text-xs"
                    >
                      {state.employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} ({emp.accessRole})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => togglePrivacyMask()}
                    className="w-full px-2.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2B44] rounded-lg flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span>Privacy Masking</span>
                    <span className="font-mono-num text-[#12A89D]">
                      {privacyMaskEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigate('/settings');
                      setProfileOpen(false);
                    }}
                    className="w-full px-2.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2B44] rounded-lg flex items-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Masters & Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalOpen(true);
                      setProfileOpen(false);
                    }}
                    className="w-full px-2.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2B44] rounded-lg flex items-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{isAuthenticated ? 'Switch / Sign In' : 'Sign In / Set Passwords'}</span>
                  </button>
                  {isAuthenticated && (
                    <button
                      type="button"
                      onClick={async () => {
                        await logout();
                        setProfileOpen(false);
                        toast.info('Signed out of iYojana CRM.');
                      }}
                      className="w-full px-2.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1A2B44] rounded-lg flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleResetDemo}
                    className="w-full px-2.5 py-2 text-left text-xs font-medium text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Clear All Data</span>
                  </button>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          </div>
        </header>

        {/* Mobile Live Workspace Strip */}
        <div className="md:hidden px-4 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800/50 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
          <span>Live Workspace · Persistent Records (INR)</span>
          <span className="font-mono-num">IST</span>
        </div>

        {/* Page Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Quick Workflow Command Palette (Ctrl+K / Cmd+K) */}
      <ModalDialog
        open={commandOpen}
        onOpenChange={(open) => {
          setCommandOpen(open);
          if (!open) setCommandQuery('');
        }}
        title="Quick Workflow Command"
        description="Jump to any Lead, Client, Priority Task, or start an advisory action immediately."
        maxWidth="max-w-xl"
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={commandQuery}
              onChange={(e) => setCommandQuery(e.target.value)}
              placeholder="Type a command, client name, lead ID, or task..."
              className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#F6F8FC] dark:bg-[#0B1320] border border-slate-200 dark:border-slate-700 text-sm text-[#14243A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#12A89D]/40 focus:border-[#12A89D]"
            />
          </div>

          {commandResults.filteredActions.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500 px-1">Workflow Actions</div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                {commandResults.filteredActions.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      navigate(act.route);
                      setCommandOpen(false);
                      setCommandQuery('');
                    }}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-[#1A2B44] flex items-center justify-between gap-3 cursor-pointer text-xs"
                  >
                    <span className="font-medium text-[#14243A] dark:text-white">{act.label}</span>
                    <span className="text-[11px] text-[#12A89D] inline-flex items-center gap-1 shrink-0">
                      <span>{act.hint}</span>
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {commandResults.recordHits.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500 px-1">Matching Records</div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                {commandResults.recordHits.map((hit) => (
                  <button
                    key={`${hit.kind}-${hit.id}`}
                    type="button"
                    onClick={() => {
                      navigate(hit.route);
                      setCommandOpen(false);
                      setCommandQuery('');
                    }}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-[#1A2B44] flex items-center justify-between gap-3 cursor-pointer text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#14243A] dark:text-white truncate">{hit.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{hit.subtitle}</div>
                    </div>
                    <span className="text-[11px] font-medium text-[#12A89D] shrink-0">{hit.kind}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </ModalDialog>

      <ModalDialog
        open={confirmClearOpen}
        onOpenChange={setConfirmClearOpen}
        title="Clear All Workspace Data?"
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirmClearOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={confirmClearWorkspace}>
              Clear All Data
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          This permanently removes all clients, leads, investments, insurance proposals, meetings, goals, revenues, tasks, and contacts from this workspace. Your 3 team member accounts, organization settings, automation rules, document templates, partner platforms, and mutual fund scheme catalog will be preserved.
        </p>
      </ModalDialog>

      <AISidebar open={aiSidebarOpen} onClose={() => setAiSidebarOpen(false)} />
      <AuthModal />
    </div>
  );
}
