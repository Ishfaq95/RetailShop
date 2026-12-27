import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Linking } from "react-native";
import { defaultExperience } from "./access";
import { api, clearTokens, getAccessToken, saveTokens } from "./api";
import { connectRealtime, disconnectRealtime } from "./realtime";
import { parseShopSlug } from "./shopLink";
import type { MeResponse, Membership, PublicUser } from "./types";

type SessionValue = {
  booting: boolean;
  user: PublicUser | null;
  memberships: Membership[];
  experience: "staff" | "customer";
  pendingSlug: string | null;
  setExperience: (experience: "staff" | "customer") => void;
  setMemberships: (memberships: Membership[]) => void;
  consumePendingSlug: () => string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [experience, setExperience] = useState<"staff" | "customer">("customer");
  const [pendingSlug, setPendingSlug] = useState<string | null>(null);

  useEffect(() => {
    void restore();
    const handleUrl = (url: string | null | undefined) => {
      const slug = url ? parseShopSlug(url) : null;
      if (slug) setPendingSlug(slug);
    };
    void Promise.resolve(Linking.getInitialURL?.() ?? null).then(handleUrl);
    const subscription = Linking.addEventListener?.("url", (event) => handleUrl(event.url));
    return () => subscription?.remove();
  }, []);

  async function applyMe(me: MeResponse) {
    setUser(me.user);
    setMemberships(me.memberships);
    setExperience(defaultExperience(me.memberships));
  }

  async function restore() {
    try {
      const token = await getAccessToken();
      if (!token) return;
      await applyMe(await api<MeResponse>("/api/v1/auth/me"));
      await connectRealtime();
    } catch {
      disconnectRealtime();
      await clearTokens();
      setUser(null);
      setMemberships([]);
      setExperience("customer");
    } finally {
      setBooting(false);
    }
  }

  async function authenticate(path: string, body: Record<string, string>) {
    const data = await api<{ tokens: { accessToken: string; refreshToken: string } }>(
      path,
      { method: "POST", body: JSON.stringify(body) },
      false,
    );
    await saveTokens(data.tokens.accessToken, data.tokens.refreshToken);
    await applyMe(await api<MeResponse>("/api/v1/auth/me"));
    await connectRealtime();
  }

  const value = useMemo<SessionValue>(
    () => ({
      booting,
      user,
      memberships,
      experience,
      pendingSlug,
      setExperience,
      setMemberships,
      consumePendingSlug: () => {
        const slug = pendingSlug;
        setPendingSlug(null);
        return slug;
      },
      login: (email, password) => authenticate("/api/v1/auth/login", { email: email.trim(), password }),
      register: (name, email, password) =>
        authenticate("/api/v1/auth/register", { name: name.trim(), email: email.trim(), password }),
      logout: async () => {
        try {
          await api("/api/v1/auth/logout", { method: "POST", body: JSON.stringify({}) });
        } catch {
          // Local sign-out still happens if the session is already gone.
        }
        disconnectRealtime();
        await clearTokens();
        setUser(null);
        setMemberships([]);
        setExperience("customer");
      },
    }),
    [booting, user, memberships, experience, pendingSlug],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("SessionProvider is required");
  return value;
}
