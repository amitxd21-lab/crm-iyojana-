import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Toaster } from 'sonner';
import { CRMProvider, useCRM } from '@/src/context/CRMContext';
import { AppShell } from '@/src/components/layout/AppShell';
import { LoginPage } from '@/src/components/auth/LoginPage';

const DashboardPage = lazy(() => import('@/src/pages/DashboardPage'));
const LeadsPage = lazy(() => import('@/src/pages/LeadsPage'));
const ClientsPage = lazy(() => import('@/src/pages/ClientsPage'));
const ClientDetailPage = lazy(() => import('@/src/pages/ClientDetailPage'));
const ProductsPage = lazy(() => import('@/src/pages/ProductsPage'));
const InvestmentsPage = lazy(() => import('@/src/pages/InvestmentsPage'));
const GoalsPage = lazy(() => import('@/src/pages/GoalsPage'));
const RevenuePage = lazy(() => import('@/src/pages/RevenuePage'));
const BusinessGoalsPage = lazy(() => import('@/src/pages/BusinessGoalsPage'));
const EmployeesPage = lazy(() => import('@/src/pages/EmployeesPage'));
const TasksPage = lazy(() => import('@/src/pages/TasksPage'));
const ReviewsPage = lazy(() => import('@/src/pages/ReviewsPage'));
const CalendarPage = lazy(() => import('@/src/pages/CalendarPage'));
const ReportsPage = lazy(() => import('@/src/pages/ReportsPage'));
const SettingsPage = lazy(() => import('@/src/pages/SettingsPage'));
const PlannerPage = lazy(() => import('@/src/pages/PlannerPage'));
const CalculatorsPage = lazy(() => import('@/src/pages/CalculatorsPage'));
const InsurancePage = lazy(() => import('@/src/pages/InsurancePage'));
const ContactsPage = lazy(() => import('@/src/pages/ContactsPage'));
const PartnersPage = lazy(() => import('@/src/pages/PartnersPage'));
const AIAssistantPage = lazy(() => import('@/src/pages/AIAssistantPage'));
const AIGoalPlannerPage = lazy(() => import('@/src/pages/AIGoalPlannerPage'));
const PublicReschedulePage = lazy(() => import('@/src/pages/PublicReschedulePage'));

function RouteLoader() {
  return (
    <div className="py-16 flex items-center justify-center text-xs text-slate-500">
      Loading module...
    </div>
  );
}

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
      >
        <Suspense fallback={<RouteLoader />}>
          <Routes location={location}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/leads" element={<LeadsPage />} />
            <Route path="/clients" element={<ClientsPage />} />
            <Route path="/clients/:clientId" element={<ClientDetailPage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/investments" element={<InvestmentsPage />} />
            <Route path="/goals" element={<GoalsPage />} />
            <Route path="/ai-goal-planner" element={<AIGoalPlannerPage />} />
            <Route path="/revenue" element={<RevenuePage />} />
            <Route path="/business-goals" element={<BusinessGoalsPage />} />
            <Route path="/employees" element={<EmployeesPage />} />
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/reviews" element={<ReviewsPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/planner" element={<PlannerPage />} />
            <Route path="/calculators" element={<CalculatorsPage />} />
            <Route path="/insurance" element={<InsurancePage />} />
            <Route path="/insurance/proposals/new" element={<InsurancePage />} />
            <Route path="/insurance/proposals/:proposalId" element={<InsurancePage />} />
            <Route path="/contacts" element={<ContactsPage />} />
            <Route path="/partners" element={<PartnersPage />} />
            <Route path="/ai-assistant" element={<AIAssistantPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

function RootRouter() {
  const location = useLocation();
  const { authChecking, authLocked, isAuthenticated } = useCRM();
  if (location.pathname.startsWith('/reschedule/')) {
    return (
      <Suspense fallback={<RouteLoader />}>
        <Routes>
          <Route path="/reschedule/:token" element={<PublicReschedulePage />} />
        </Routes>
      </Suspense>
    );
  }
  if (authChecking) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#F4F7FB] dark:bg-[#0B1320] text-xs text-slate-500">
        Loading iYojana CRM...
      </div>
    );
  }
  if (authLocked && !isAuthenticated) {
    return <LoginPage />;
  }
  return (
    <AppShell>
      <AnimatedRoutes />
    </AppShell>
  );
}

export default function App() {
  return (
    <CRMProvider>
      <BrowserRouter>
        <RootRouter />
        <Toaster position="bottom-right" richColors closeButton />
      </BrowserRouter>
    </CRMProvider>
  );
}
