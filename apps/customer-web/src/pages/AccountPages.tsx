import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiGet, apiGetPage, apiMessage, apiSend } from "../api/client";
import { formatPkr } from "../money";
import { useShop } from "../shop";
import type { PublicUser, ShopAccount } from "../types";
import { Banner, Button, QueryState } from "../ui";

type NotificationRow = {
  id: string;
  title: string;
  body: string;
  readAt: string | null;
};

type Preferences = { inApp: boolean; push: boolean };

export function AccountPage({ user }: { user: PublicUser }) {
  return (
    <section>
      <h1>Account</h1>
      <div className="panel">
        <strong>{user.name}</strong>
        <p className="muted">{user.email ?? user.phone ?? "Signed in"}</p>
      </div>
      <p>
        <Link to="/notifications">Notifications</Link>
      </p>
    </section>
  );
}

export function NotificationsPage() {
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["notifications", page],
    queryFn: () => apiGetPage<NotificationRow[]>("/notifications", { page: String(page), limit: "20" }),
  });
  const prefs = useQuery({
    queryKey: ["notification-preferences"],
    queryFn: () => apiGet<Preferences>("/notification-preferences"),
  });
  const markAll = useMutation({
    mutationFn: () => apiSend("post", "/notifications/read-all", {}),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
  const markOne = useMutation({
    mutationFn: (id: string) => apiSend("post", `/notifications/${id}/read`, {}),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
  const savePrefs = useMutation({
    mutationFn: (next: Preferences) => apiSend("put", "/notification-preferences", next),
    onSuccess: async () => {
      setMessage("Preferences saved.");
      await client.invalidateQueries({ queryKey: ["notification-preferences"] });
    },
  });
  const rows = list.data?.data ?? [];

  return (
    <section>
      <h1>Notifications</h1>
      {message ? <Banner tone="success">{message}</Banner> : null}
      {prefs.data ? (
        <div className="card" style={{ width: "100%", marginBottom: 16 }}>
          <p>In-app alerts: {prefs.data.inApp ? "on" : "off"}</p>
          <p>Push alerts: {prefs.data.push ? "on" : "off"}</p>
          <Button
            className="secondary"
            type="button"
            onClick={() => savePrefs.mutate({ inApp: prefs.data.inApp, push: !prefs.data.push })}
          >
            {prefs.data.push ? "Turn push off" : "Turn push on"}
          </Button>
        </div>
      ) : null}
      <Button className="secondary" type="button" disabled={markAll.isPending} onClick={() => markAll.mutate()}>
        Mark all read
      </Button>
      <QueryState
        loading={list.isLoading}
        error={list.error ? apiMessage(list.error) : null}
        empty={!list.isLoading && rows.length === 0}
        emptyText="No notifications yet."
      >
        <div className="grid" style={{ marginTop: 16 }}>
          {rows.map((row) => (
            <article className="shop-card" key={row.id}>
              <span className="muted">{row.readAt ? "Read" : "Unread"}</span>
              <strong>{row.title}</strong>
              <p>{row.body}</p>
              {!row.readAt ? (
                <Button className="secondary" type="button" onClick={() => markOne.mutate(row.id)}>
                  Mark read
                </Button>
              ) : null}
            </article>
          ))}
        </div>
      </QueryState>
      {(list.data?.meta.total ?? 0) > 20 ? (
        <div className="row" style={{ marginTop: 16 }}>
          <Button className="secondary" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>
            Previous
          </Button>
          <Button
            className="secondary"
            type="button"
            disabled={page * 20 >= (list.data?.meta.total ?? 0)}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}
    </section>
  );
}

export function ShopAccountPage() {
  const { slug = "" } = useParams();
  const { shop, openShop } = useShop();
  const ready = shop?.slug === slug;
  const load = useQuery({
    queryKey: ["open-shop", slug],
    enabled: Boolean(slug) && !ready,
    queryFn: async () => {
      await openShop(slug);
      return slug;
    },
  });
  const account = useQuery({
    queryKey: ["shop-account", shop?.id],
    enabled: Boolean(shop?.id) && ready,
    queryFn: () => apiGet<ShopAccount>(`/customer/businesses/${shop!.id}/account`),
  });

  if (!ready) {
    return <QueryState loading={load.isLoading} error={load.error ? apiMessage(load.error) : null}>{null}</QueryState>;
  }

  return (
    <section>
      <h1>{shop.name} account</h1>
      <QueryState loading={account.isLoading} error={account.error ? apiMessage(account.error) : null}>
        {account.data ? (
          <>
            <div className="panel" style={{ marginBottom: 12 }}>
              <p className="muted">Receivable</p>
              <strong>{formatPkr(account.data.receivableMinor)}</strong>
            </div>
            <div className="panel" style={{ marginBottom: 12 }}>
              <p className="muted">Wallet</p>
              <strong>{formatPkr(account.data.walletMinor)}</strong>
            </div>
            <p className="muted">Wallet and receivable stay separate for this shop.</p>
          </>
        ) : null}
      </QueryState>
      <p>
        <Link to={`/shop/${shop.slug}`}>Back to menu</Link>
      </p>
    </section>
  );
}
