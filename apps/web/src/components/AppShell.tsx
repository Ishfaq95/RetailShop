import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { apiSend, clearTokens, getRefreshToken } from "../api/client";
import { canUse, navItems } from "../lib/nav";
import { strings } from "../lib/strings";
import type { Access, Business, Membership, PublicUser } from "../types";
import { Button, Select } from "./ui";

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
  const items = navItems.filter((item) => canUse(access.permissions, item.permission));
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        {strings.skipToContent}
      </a>
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-top">
          <h1>{business?.name ?? "Retail Shop"}</h1>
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
        <p className="muted">{user.name}</p>
        {memberships.length > 1 ? (
          <label className="field">
            <span>{strings.switchBusiness}</span>
            <Select
              value={access.businessId}
              onChange={async (event) => {
                await apiSend("post", "/businesses/current/switch", { businessId: event.target.value });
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
          {items.map((item) => (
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
        </nav>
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
      </aside>
      <main className="main" id="main" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
