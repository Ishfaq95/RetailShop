import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { apiGet, apiSend, clearTokens, getRefreshToken } from "../api/client";
import { canUse, navItems } from "../lib/nav";
import { strings } from "../lib/strings";
import type { Access, Business, Membership, PublicUser } from "../types";
import { useToast } from "./toast";
import { Button, Select } from "./ui";

function formatClock(now: Date) {
  return now.toLocaleString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AppShell({
  user,
  access,
  business,
  memberships,
  onSwitched,
  onLogout,
}: {
  user: PublicUser;
  access: Access;
  business: Business | null;
  memberships: Membership[];
  onSwitched: () => void;
  onLogout: () => void;
}) {
  const toast = useToast();
  const items = navItems.filter((item) => canUse(access.permissions, item.permission));
  const mainItems = items.filter((item) => item.group !== "more");
  const moreItems = items.filter((item) => item.group === "more");
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const unread = useQuery({
    queryKey: ["notifications-unread"],
    queryFn: () => apiGet<{ unread: number }>("/notifications/unread-count"),
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        {strings.skipToContent}
      </a>
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-top">
          <div className="brand-block">
            <span className="brand-mark" aria-hidden="true">
              {(business?.name ?? "S").slice(0, 1)}
            </span>
            <div>
              <h1>{business?.name ?? "Retail Shop"}</h1>
              <p className="muted">Staff</p>
            </div>
          </div>
          <Button
            className="secondary menu-toggle"
            type="button"
            aria-expanded={menuOpen}
            aria-controls="app-nav"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? strings.closeMenu : strings.openMenu}
          </Button>
        </div>
        {memberships.length > 1 ? (
          <label className="field">
            <span>{strings.switchBusiness}</span>
            <Select
              value={access.businessId}
              onChange={async (event) => {
                await apiSend("post", "/businesses/current/switch", { businessId: event.target.value });
                toast.success("Business switched.");
                onSwitched();
              }}
            >
              {memberships.map((membership) => (
                <option key={membership.id} value={membership.businessId}>
                  {membership.business?.name ?? membership.businessId}
                </option>
              ))}
            </Select>
          </label>
        ) : null}
        <nav id="app-nav" aria-label={strings.mainNav}>
          {mainItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) => (isActive ? "active" : "")}
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
            </NavLink>
          ))}
          {moreItems.length > 0 ? (
            <div className="nav-more">
              <button type="button" className="nav-more-toggle" onClick={() => setMoreOpen((open) => !open)}>
                {moreOpen ? "Hide more" : "More"}
              </button>
              {moreOpen
                ? moreItems.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) => (isActive ? "active" : "")}
                      onClick={() => setMenuOpen(false)}
                    >
                      {item.label}
                    </NavLink>
                  ))
                : null}
            </div>
          ) : null}
        </nav>
        <div className="sidebar-user">
          <strong>{user.name}</strong>
          <span className="muted">Signed in</span>
          <Button
            className="secondary"
            onClick={async () => {
              try {
                await apiSend("post", "/auth/logout", { refreshToken: getRefreshToken() ?? undefined });
              } finally {
                clearTokens();
                onLogout();
              }
            }}
          >
            Sign out
          </Button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <p className={`status-pill ${online ? "online" : "offline"}`}>{online ? "Online" : "Offline"}</p>
          <NavLink className="notify-link" to="/notifications">
            Notifications
            {(unread.data?.unread ?? 0) > 0 ? <span className="notify-count">{unread.data?.unread}</span> : null}
          </NavLink>
          <time dateTime={now.toISOString()}>{formatClock(now)}</time>
        </header>
        <main className="main" id="main" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
