import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, Text } from "react-native";
import { api, apiPage } from "./api";
import { strings } from "./strings";
import { onRealtime } from "./realtime";
import { colors } from "./theme";
import { Card, EmptyState, ErrorText, Heading, LoadingBlock, Muted, PrimaryButton, Screen, SecondaryButton } from "./ui";

type NotificationRow = {
  id: string;
  title: string;
  body: string;
  readAt: string | null;
};

type Preferences = { inApp: boolean; push: boolean };

export function NotificationsScreen() {
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async (nextPage = 1, append = false) => {
    setError(null);
    try {
      const [nextRows, nextPrefs] = await Promise.all([
        apiPage<NotificationRow[]>(`/api/v1/notifications?page=${nextPage}&limit=20`),
        api<Preferences>("/api/v1/notification-preferences"),
      ]);
      setRows((current) => (append ? [...current, ...nextRows.data] : nextRows.data));
      setPage(nextPage);
      setTotal(nextRows.meta.total ?? nextRows.data.length);
      setPrefs(nextPrefs);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load notifications");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    return onRealtime(() => {
      void reload();
    });
  }, [reload]);

  return (
    <Screen safeTop>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <Heading>Notifications</Heading>
        <Muted>Live updates refresh this list from the server. Missed socket messages are not trusted.</Muted>
        <ErrorText>{error}</ErrorText>
        {loading ? <LoadingBlock label="Loading notifications" /> : null}
        {prefs ? (
          <Card>
            <Text style={{ fontWeight: "700", color: colors.text }}>Push alerts: {prefs.push ? "on" : "off"}</Text>
            <SecondaryButton
              label={prefs.push ? "Turn push off" : "Turn push on"}
              onPress={() =>
                void api("/api/v1/notification-preferences", {
                  method: "PUT",
                  body: JSON.stringify({ inApp: prefs.inApp, push: !prefs.push }),
                }).then(() => reload())
              }
            />
          </Card>
        ) : null}
        <PrimaryButton
          label="Mark all read"
          onPress={() =>
            void api("/api/v1/notifications/read-all", { method: "POST", body: JSON.stringify({}) }).then(() => reload())
          }
        />
        {!loading && rows.length === 0 ? <EmptyState title="No notifications" body="Shop updates will appear here." /> : null}
        {rows.map((row) => (
          <Card
            key={row.id}
            onPress={() =>
              row.readAt
                ? undefined
                : void api(`/api/v1/notifications/${row.id}/read`, { method: "POST", body: JSON.stringify({}) }).then(() =>
                    reload(),
                  )
            }
          >
            <Muted>{row.readAt ? "Read" : "Unread"}</Muted>
            <Text style={{ fontWeight: "700", color: colors.text }}>{row.title}</Text>
            <Muted>{row.body}</Muted>
          </Card>
        ))}
        {rows.length < total ? (
          <SecondaryButton label={strings.loadMore} onPress={() => void reload(page + 1, true)} />
        ) : null}
      </ScrollView>
    </Screen>
  );
}
