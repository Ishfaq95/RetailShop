import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { getAccessToken } from "./api/client";
import { AppShell } from "./components/AppShell";
import { Banner } from "./components/ui";
import { useAccess, useBusiness, useMe } from "./hooks";
import { ForgotPage, InvitePage, LoginPage, OnboardPage, RegisterPage, ResetPage } from "./pages/AuthPages";
import { BranchesPage, SettingsPage, StaffPage } from "./pages/AdminPages";
import { CataloguePage, InventoryPage } from "./pages/CatalogInventoryPages";
import { OrdersPage, PurchasingPage, SalesPage } from "./pages/CommercePages";
import { PosPage } from "./pages/PosPage";
import { DashboardPage } from "./pages/DashboardPage";
import {
  AccountingPage,
  CashPage,
  CustomersPage,
  DeliveryPage,
  ExpensesPage,
  PaymentsPage,
  WalletsPage,
} from "./pages/MoneyPages";
import { AuditPage, ReportsPage } from "./pages/ReportsPages";
import { NotificationsPage } from "./pages/NotificationsPage";
import { strings } from "./lib/strings";
import { connectRealtime } from "./realtime";
import { markSessionExpired, setUser, type RootState } from "./store";

function Guard({ permission, children }: { permission?: string | string[]; children: ReactNode }) {
  const access = useAccess(Boolean(getAccessToken()));
  if (!access.data) return <Banner tone="info">Loading access…</Banner>;
  const keys = permission ? (Array.isArray(permission) ? permission : [permission]) : [];
  if (keys.length > 0 && !keys.some((key) => access.data.permissions.includes(key))) {
    return <Banner tone="error">You do not have permission to open this screen.</Banner>;
  }
  return <>{children}</>;
}

export function App() {
  const dispatch = useDispatch();
  const location = useLocation();
  const client = useQueryClient();
  const sessionExpired = useSelector((state: RootState) => state.session.sessionExpired);
  const [token, setToken] = useState(() => getAccessToken());
  const me = useMe(Boolean(token));
  const hasMembership = (me.data?.memberships.length ?? 0) > 0;
  const access = useAccess(Boolean(token) && hasMembership);
  const business = useBusiness(Boolean(access.data?.permissions.includes("business.settings.read")));
  const [offline, setOffline] = useState(typeof navigator !== "undefined" ? !navigator.onLine : false);

  useEffect(() => {
    const syncToken = () => setToken(getAccessToken());
    const onExpired = () => {
      syncToken();
      dispatch(markSessionExpired());
    };
    window.addEventListener("retail:session-changed", syncToken);
    window.addEventListener("retail:session-expired", onExpired);
    return () => {
      window.removeEventListener("retail:session-changed", syncToken);
      window.removeEventListener("retail:session-expired", onExpired);
    };
  }, [dispatch]);

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  useEffect(() => {
    if (me.data?.user) dispatch(setUser(me.data.user));
  }, [dispatch, me.data?.user]);

  useEffect(() => {
    if (!token) return;
    return connectRealtime((keys) => {
      void client.invalidateQueries(keys ? { predicate: (query) => keys.includes(String(query.queryKey[0])) } : undefined);
    });
  }, [client, token, me.data?.user?.id]);

  const offlineBanner = offline ? (
    <Banner tone="error">
      <span className="offline-banner">{strings.offline}</span>
    </Banner>
  ) : null;
  const publicAuth = ["/login", "/register", "/forgot", "/reset", "/invite"].includes(location.pathname);

  if (!token || publicAuth) {
    return (
      <>
        {offlineBanner}
      <Routes>
        <Route path="/login" element={<LoginPage sessionExpired={sessionExpired} />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot" element={<ForgotPage />} />
        <Route path="/reset" element={<ResetPage />} />
        <Route path="/invite" element={<InvitePage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
      </>
    );
  }

  if (me.isLoading) return <>{offlineBanner}<Banner tone="info">Loading session…</Banner></>;
  if (me.error && !publicAuth) return <>{offlineBanner}<LoginPage sessionExpired /></>;
  if (!hasMembership) {
    return (
      <>
        {offlineBanner}
      <OnboardPage
        onDone={async () => {
          await client.invalidateQueries();
        }}
      />
      </>
    );
  }
  if (access.isLoading || !access.data || !me.data) return <>{offlineBanner}<Banner tone="info">Loading shop access…</Banner></>;
  if (access.error) return <>{offlineBanner}<Banner tone="error">No active business membership was found.</Banner></>;

  return (
    <>
      {offlineBanner}
    <Routes>
      <Route
        element={
          <AppShell
            user={me.data.user}
            access={access.data}
            business={business.data ?? null}
            memberships={me.data.memberships}
            onSwitched={async () => {
              await client.invalidateQueries();
            }}
            onLogout={() => {
              dispatch(setUser(null));
              client.clear();
              window.location.assign(`${import.meta.env.BASE_URL}login`);
            }}
          />
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/settings" element={<Guard permission="business.settings.read"><SettingsPage access={access.data} /></Guard>} />
        <Route path="/branches" element={<Guard permission="business.settings.read"><BranchesPage access={access.data} /></Guard>} />
        <Route path="/staff" element={<Guard permission="staff.read"><StaffPage access={access.data} /></Guard>} />
        <Route path="/catalogue" element={<Guard permission="catalog.manage"><CataloguePage access={access.data} /></Guard>} />
        <Route path="/inventory" element={<Guard permission="inventory.read"><InventoryPage access={access.data} /></Guard>} />
        <Route path="/purchasing" element={<Guard permission={["purchases.read", "suppliers.manage"]}><PurchasingPage access={access.data} /></Guard>} />
        <Route path="/pos" element={<Guard permission="pos.sell"><PosPage access={access.data} business={business.data ?? null} /></Guard>} />
        <Route path="/sales" element={<Guard permission="sales.read"><SalesPage access={access.data} /></Guard>} />
        <Route path="/orders" element={<Guard permission="orders.read"><OrdersPage access={access.data} /></Guard>} />
        <Route path="/customers" element={<Guard permission="customers.read"><CustomersPage access={access.data} /></Guard>} />
        <Route path="/wallets" element={<Guard permission="wallet.read"><WalletsPage access={access.data} /></Guard>} />
        <Route path="/payments" element={<Guard permission="payments.read"><PaymentsPage access={access.data} /></Guard>} />
        <Route path="/delivery" element={<Guard permission={["delivery.read", "delivery.manage", "delivery.update_assigned"]}><DeliveryPage access={access.data} /></Guard>} />
        <Route path="/expenses" element={<Guard permission="expenses.manage"><ExpensesPage /></Guard>} />
        <Route path="/cash" element={<Guard permission="cash.session.manage"><CashPage /></Guard>} />
        <Route path="/accounting" element={<Guard permission="accounting.read"><AccountingPage access={access.data} /></Guard>} />
        <Route path="/reports" element={<Guard permission={["reports.operational", "reports.financial"]}><ReportsPage access={access.data} /></Guard>} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/audit" element={<Guard permission="audit.read"><AuditPage /></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </>
  );
}
