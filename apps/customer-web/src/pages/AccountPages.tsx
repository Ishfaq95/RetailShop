import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiGet, apiGetPage, apiMessage, apiSend } from "../api/client";
import { formatDuePkr, formatPkr } from "../money";
import { useShop } from "../shop";
import type { CustomerShopWallet, PublicUser, ShopAccount } from "../types";
import { useToast } from "../toast";
import { Button, QueryState } from "../ui";

type NotificationRow = {
  id: string;
  title: string;
  body: string;
  readAt: string | null;
};

type Preferences = { inApp: boolean; push: boolean };

export function AccountPage({ user }: { user: PublicUser }) {
  const wallets = useQuery({
    queryKey: ["customer-accounts"],
    queryFn: () => apiGet<CustomerShopWallet[]>("/customer/accounts"),
  });

  return (
    <section>
      <h1>Account</h1>
      <div className="panel">
        <strong>{user.name}</strong>
        <p className="muted">{user.email ?? user.phone ?? "Signed in"}</p>
      </div>
      <QueryState
        loading={wallets.isLoading}
        error={wallets.error ? apiMessage(wallets.error) : null}
        empty={(wallets.data ?? []).length === 0}
        emptyText="Open a shop to see your wallet and amount due for that shop."
      >
        <div className="wallet-list">
          {(wallets.data ?? []).map((row) => (
            <Link key={row.businessId} className="panel wallet-card" to={`/shop/${row.slug}/account`}>
              <p className="muted">{row.shopName}</p>
              <strong>Wallet {formatPkr(row.walletMinor)}</strong>
              {row.receivableMinor > 0 ? (
                <p className="amount-due">Amount due {formatDuePkr(row.receivableMinor)}</p>
              ) : (
                <p className="muted">Amount due {formatPkr(0)}</p>
              )}
            </Link>
          ))}
        </div>
      </QueryState>
      <p>
        <Link to="/notifications">Notifications</Link>
      </p>
    </section>
  );
}

export function NotificationsPage() {
  const client = useQueryClient();
  const toast = useToast();
  const [page, setPage] = useState(1);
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
      toast.success("All notifications marked read.");
      await client.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
  const markOne = useMutation({
    mutationFn: (id: string) => apiSend("post", `/notifications/${id}/read`, {}),
    onSuccess: async () => {
      toast.success("Notification marked read.");
      await client.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
  const savePrefs = useMutation({
    mutationFn: (next: Preferences) => apiSend("put", "/notification-preferences", next),
    onSuccess: async () => {
      toast.success("Preferences saved.");
      await client.invalidateQueries({ queryKey: ["notification-preferences"] });
    },
  });
  const rows = list.data?.data ?? [];

  return (
    <section>
      <h1>Notifications</h1>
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
              <p className="muted">Wallet</p>
              <strong>{formatPkr(account.data.walletMinor)}</strong>
            </div>
            <div className="panel" style={{ marginBottom: 12 }}>
              <p className="muted">Amount due</p>
              <strong className={account.data.receivableMinor > 0 ? "amount-due" : undefined}>
                {account.data.receivableMinor > 0
                  ? formatDuePkr(account.data.receivableMinor)
                  : formatPkr(0)}
              </strong>
            </div>
            <p className="muted">Wallet is advance with this shop. Amount due is unpaid balance. They stay separate.</p>
          </>
        ) : null}
      </QueryState>
      <p>
        <Link to={`/shop/${shop.slug}`}>Back to menu</Link>
      </p>
    </section>
  );
}
