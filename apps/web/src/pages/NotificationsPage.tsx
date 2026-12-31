import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { apiGet, apiGetPage, apiSend } from "../api/client";
import { useToast } from "../components/toast";
import { Button, Empty, Page, Pager, QueryState } from "../components/ui";
import { queryError } from "../hooks";

type NotificationRow = {
  id: string;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string | null;
};

type Preferences = { inApp: boolean; push: boolean };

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
      await client.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
  });
  const markOne = useMutation({
    mutationFn: (id: string) => apiSend("post", `/notifications/${id}/read`, {}),
    onSuccess: async () => {
      toast.success("Notification marked read.");
      await client.invalidateQueries({ queryKey: ["notifications"] });
      await client.invalidateQueries({ queryKey: ["notifications-unread"] });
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
    <Page
      title="Notifications"
      actions={
        <Button className="secondary" onClick={() => markAll.mutate()} disabled={markAll.isPending}>
          Mark all read
        </Button>
      }
    >
      {prefs.data ? (
        <div className="card" style={{ width: "100%", marginBottom: 16 }}>
          <p>In-app alerts: {prefs.data.inApp ? "on" : "off"}</p>
          <p>Push alerts: {prefs.data.push ? "on" : "off"}</p>
          <Button
            className="secondary"
            onClick={() => savePrefs.mutate({ inApp: prefs.data.inApp, push: !prefs.data.push })}
          >
            {prefs.data.push ? "Turn push off" : "Turn push on"}
          </Button>
        </div>
      ) : null}
      <QueryState loading={list.isLoading} error={queryError(list.error)} empty={!list.isLoading && rows.length === 0}>
        {rows.length === 0 ? <Empty>No notifications yet.</Empty> : null}
        <div className="grid">
          {rows.map((row) => (
            <article className="stat" key={row.id}>
              <span>{row.readAt ? "Read" : "Unread"}</span>
              <strong>{row.title}</strong>
              <p>{row.body}</p>
              {!row.readAt ? (
                <Button className="secondary" onClick={() => markOne.mutate(row.id)}>
                  Mark read
                </Button>
              ) : null}
            </article>
          ))}
        </div>
        <Pager
          page={list.data?.meta.page ?? page}
          limit={list.data?.meta.limit ?? 20}
          total={list.data?.meta.total ?? 0}
          onPage={setPage}
        />
      </QueryState>
    </Page>
  );
}
