import React, { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { canUse, remainingQuantity } from "./access";
import { api, apiPage } from "./api";
import { strings } from "./strings";
import { NotificationsScreen } from "./notifications";
import { onRealtime } from "./realtime";
import { useSession } from "./session";
import { formatPkr } from "./shopLink";
import { colors } from "./theme";
import type {
  Access,
  Branch,
  Dashboard,
  DeliveryJob,
  StaffMember,
  StaffOrder,
  StaffProduct,
  StockBalance,
} from "./types";
import {
  Card,
  Chip,
  EmptyState,
  ErrorText,
  Field,
  Heading,
  LoadingBlock,
  Muted,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from "./ui";

type StaffContextValue = {
  access: Access | null;
  dashboard: Dashboard | null;
  error: string | null;
  busy: boolean;
  reload: () => Promise<void>;
};

const StaffContext = React.createContext<StaffContextValue | null>(null);
const Tab = createBottomTabNavigator();
const OrdersStack = createNativeStackNavigator<{ Queue: undefined; Detail: { orderId: string } }>();
const StockStack = createNativeStackNavigator<{ Lookup: undefined; Adjust: { balance: StockBalance } }>();
const DeliveryStack = createNativeStackNavigator<{ Jobs: undefined; Detail: { deliveryId: string } }>();
const MoreStack = createNativeStackNavigator<{ MoreHome: undefined; Notifications: undefined }>();

export function StaffApp() {
  const { memberships, setMemberships } = useSession();
  const [access, setAccess] = useState<Access | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function reload() {
    setBusy(true);
    setError(null);
    try {
      const [nextAccess, nextDashboard, me] = await Promise.all([
        api<Access>("/api/v1/access"),
        api<Dashboard>("/api/v1/dashboard"),
        api<{ memberships: typeof memberships }>("/api/v1/auth/me"),
      ]);
      setAccess(nextAccess);
      setDashboard(nextDashboard);
      setMemberships(me.memberships);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load staff workspace");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void reload();
    return onRealtime(() => {
      void reload();
    });
  }, []);

  const permissions = access?.permissions ?? [];

  return (
    <StaffContext.Provider value={{ access, dashboard, error, busy, reload }}>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.muted,
          tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
          tabBarIconStyle: { display: "none", height: 0, width: 0 },
          tabBarLabelStyle: { fontSize: 13, fontWeight: "700", marginBottom: 8 },
        }}
      >
        <Tab.Screen name="Home" component={StaffHomeScreen} />
        {canUse(permissions, "orders.read") ? (
          <Tab.Screen name="Orders" component={StaffOrdersNavigator} />
        ) : null}
        {canUse(permissions, "inventory.read") ? (
          <Tab.Screen name="Stock" component={StaffStockNavigator} />
        ) : null}
        {canUse(permissions, ["delivery.read", "delivery.manage", "delivery.update_assigned"]) ? (
          <Tab.Screen name="Delivery" component={StaffDeliveryNavigator} />
        ) : null}
        <Tab.Screen name="More" component={StaffMoreNavigator} />
      </Tab.Navigator>
    </StaffContext.Provider>
  );
}

function useStaff() {
  const value = React.useContext(StaffContext);
  if (!value) throw new Error("Staff workspace is required");
  return value;
}

function StaffHomeScreen() {
  const { user, memberships } = useSession();
  const { dashboard, error, busy, reload } = useStaff();
  const shopName = memberships.find((item) => item.business)?.business?.name ?? "Staff workspace";

  return (
    <Screen safeTop>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <Heading>Staff workspace</Heading>
        <Muted>
          {user?.name} · {shopName}
        </Muted>
        <ErrorText>{error}</ErrorText>
        {busy && !dashboard ? <LoadingBlock label="Loading dashboard" /> : null}
        {dashboard ? <Muted>{dashboard.inclusion}</Muted> : null}
        {(dashboard?.cards ?? []).map((card) => (
          <Card key={card.key}>
            <Muted>{card.label}</Muted>
            <Text style={{ fontSize: 24, fontWeight: "700", color: colors.text }}>
              {card.unit === "minor" ? formatPkr(card.value) : card.value}
            </Text>
          </Card>
        ))}
        {dashboard && dashboard.cards.length === 0 ? (
          <EmptyState title="No counters" body="This role has no dashboard figures." />
        ) : null}
        <SecondaryButton label="Refresh dashboard" onPress={() => void reload()} />
      </ScrollView>
    </Screen>
  );
}

function StaffMoreNavigator() {
  return (
    <MoreStack.Navigator screenOptions={stackOptions}>
      <MoreStack.Screen name="MoreHome" component={StaffMoreScreen} options={{ title: "More" }} />
      <MoreStack.Screen name="Notifications" component={NotificationsScreen} options={{ title: "Notifications" }} />
    </MoreStack.Navigator>
  );
}

function StaffMoreScreen({ navigation }: { navigation: { navigate: (screen: "Notifications") => void } }) {
  const { memberships, setExperience, logout } = useSession();
  const { reload } = useStaff();
  const [error, setError] = useState<string | null>(null);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Heading>More</Heading>
        <ErrorText>{error}</ErrorText>
        <PrimaryButton label="Notifications" onPress={() => navigation.navigate("Notifications")} />
        {memberships.length > 1
          ? memberships.map((membership) => (
              <Card
                key={membership.id}
                onPress={() =>
                  void api("/api/v1/businesses/current/switch", {
                    method: "POST",
                    body: JSON.stringify({ businessId: membership.businessId }),
                  })
                    .then(() => reload())
                    .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not switch business"))
                }
              >
                <Text style={{ fontWeight: "700" }}>{membership.business?.name ?? membership.businessId}</Text>
                <Muted>Switch to this business</Muted>
              </Card>
            ))
          : null}
        <PrimaryButton label="Shop as customer" onPress={() => setExperience("customer")} />
        <SecondaryButton label="Sign out" onPress={() => void logout()} />
      </ScrollView>
    </Screen>
  );
}

function StaffOrdersNavigator() {
  return (
    <OrdersStack.Navigator screenOptions={stackOptions}>
      <OrdersStack.Screen name="Queue" component={StaffOrderQueueScreen} options={{ title: "Order queue" }} />
      <OrdersStack.Screen name="Detail" component={StaffOrderDetailScreen} options={{ title: "Order" }} />
    </OrdersStack.Navigator>
  );
}

function StaffStockNavigator() {
  return (
    <StockStack.Navigator screenOptions={stackOptions}>
      <StockStack.Screen name="Lookup" component={StaffStockScreen} options={{ title: "Stock" }} />
      <StockStack.Screen name="Adjust" component={StaffAdjustScreen} options={{ title: "Stock item" }} />
    </StockStack.Navigator>
  );
}

function StaffDeliveryNavigator() {
  return (
    <DeliveryStack.Navigator screenOptions={stackOptions}>
      <DeliveryStack.Screen name="Jobs" component={StaffDeliveryListScreen} options={{ title: "Delivery" }} />
      <DeliveryStack.Screen name="Detail" component={StaffDeliveryDetailScreen} options={{ title: "Job" }} />
    </DeliveryStack.Navigator>
  );
}

const stackOptions = {
  headerStyle: { backgroundColor: colors.bg },
  headerTintColor: colors.primary,
  headerShadowVisible: false,
  contentStyle: { backgroundColor: colors.bg },
};

function StaffOrderQueueScreen({
  navigation,
}: {
  navigation: { navigate: (screen: "Detail", params: { orderId: string }) => void };
}) {
  const [orders, setOrders] = useState<StaffOrder[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load(nextPage: number, append: boolean) {
    setLoading(true);
    setError(null);
    try {
      const result = await apiPage<StaffOrder[]>(`/api/v1/orders?page=${nextPage}&limit=20`);
      setOrders((current) => (append ? [...current, ...result.data] : result.data));
      setPage(nextPage);
      setTotal(result.meta.total ?? result.data.length);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load orders");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(1, false);
  }, []);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <ErrorText>{error}</ErrorText>
        {loading ? <LoadingBlock label="Loading orders" /> : null}
        {!loading && orders.length === 0 ? <EmptyState title="No orders" body="New customer orders will appear here." /> : null}
        {orders.map((order) => (
          <Card key={order.id} onPress={() => navigation.navigate("Detail", { orderId: order.id })}>
            <Text style={{ fontWeight: "700" }}>{order.orderNumber}</Text>
            <Muted>
              {order.status} · {order.fulfilmentType} · {formatPkr(order.totalMinor)}
            </Muted>
          </Card>
        ))}
        {orders.length < total ? (
          <SecondaryButton label={strings.loadMore} onPress={() => void load(page + 1, true)} />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function StaffOrderDetailScreen({ route }: { route: { params: { orderId: string } } }) {
  const { access } = useStaff();
  const permissions = access?.permissions ?? [];
  const [order, setOrder] = useState<StaffOrder | null>(null);
  const [reason, setReason] = useState("");
  const [fulfilQty, setFulfilQty] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    const next = await api<StaffOrder>(`/api/v1/orders/${route.params.orderId}`);
    setOrder(next);
    setFulfilQty(Object.fromEntries(next.lines.map((line) => [line.id, remainingQuantity(line)])));
  }

  useEffect(() => {
    void refresh().catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load order"));
  }, [route.params.orderId]);

  async function run(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Request failed");
    }
  }

  if (!order) {
    return (
      <Screen>
        <View style={{ padding: 16 }}>
          <ErrorText>{error}</ErrorText>
          <LoadingBlock label="Loading order" />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <Heading>{order.orderNumber}</Heading>
        <Text>Status {order.status}</Text>
        <Text>Payment {order.paymentStatus}</Text>
        <Muted>
          {order.fulfilmentType} · {order.paymentIntent}
        </Muted>
        {order.deliveryAddress ? <Muted>{order.deliveryAddress}</Muted> : null}
        <ErrorText>{error}</ErrorText>
        {order.lines.map((line) => (
          <Card key={line.id}>
            <Text style={{ fontWeight: "700" }}>{line.name}</Text>
            <Muted>
              Ordered {line.quantity} · fulfilled {line.fulfilledQuantity} · remaining {remainingQuantity(line)}
            </Muted>
            {canUse(permissions, "orders.fulfil") && remainingQuantity(line) !== "0" ? (
              <Field
                value={fulfilQty[line.id] ?? remainingQuantity(line)}
                onChangeText={(value) => setFulfilQty((current) => ({ ...current, [line.id]: value }))}
                keyboardType="decimal-pad"
              />
            ) : null}
          </Card>
        ))}
        {canUse(permissions, "orders.manage") ? (
          <Field placeholder="Reason for reject or cancel" value={reason} onChangeText={setReason} />
        ) : null}
        {canUse(permissions, "orders.manage") && order.status === "pending" ? (
          <PrimaryButton
            label="Confirm"
            onPress={() =>
              void run(async () => {
                await api(`/api/v1/orders/${order.id}/confirm`, { method: "POST", body: JSON.stringify({}) });
              })
            }
          />
        ) : null}
        {canUse(permissions, "orders.manage") && order.status === "confirmed" ? (
          <PrimaryButton
            label="Mark processing"
            onPress={() =>
              void run(async () => {
                await api(`/api/v1/orders/${order.id}/status`, {
                  method: "POST",
                  body: JSON.stringify({ status: "processing" }),
                });
              })
            }
          />
        ) : null}
        {canUse(permissions, "orders.manage") &&
        (order.status === "processing" || order.status === "partially_fulfilled") &&
        order.fulfilmentType === "pickup" ? (
          <PrimaryButton
            label="Ready for pickup"
            onPress={() =>
              void run(async () => {
                await api(`/api/v1/orders/${order.id}/status`, {
                  method: "POST",
                  body: JSON.stringify({ status: "ready" }),
                });
              })
            }
          />
        ) : null}
        {canUse(permissions, "orders.manage") &&
        (order.status === "processing" || order.status === "partially_fulfilled") &&
        order.fulfilmentType === "delivery" ? (
          <PrimaryButton
            label="Out for delivery"
            onPress={() =>
              void run(async () => {
                await api(`/api/v1/orders/${order.id}/status`, {
                  method: "POST",
                  body: JSON.stringify({ status: "out_for_delivery" }),
                });
              })
            }
          />
        ) : null}
        {canUse(permissions, "orders.fulfil") ? (
          <PrimaryButton
            label="Fulfil entered quantities"
            onPress={() =>
              void run(async () => {
                const lines = order.lines
                  .map((line) => ({ lineId: line.id, quantity: (fulfilQty[line.id] ?? "").trim() }))
                  .filter((line) => line.quantity && line.quantity !== "0");
                if (lines.length === 0) throw new Error("Enter a quantity to fulfil");
                await api(`/api/v1/orders/${order.id}/fulfil`, {
                  method: "POST",
                  body: JSON.stringify({ lines, idempotencyKey: `mobile-fulfil-${order.id}-${Date.now()}` }),
                });
              })
            }
          />
        ) : null}
        {canUse(permissions, "orders.manage") && order.status === "pending" ? (
          <SecondaryButton
            label="Reject"
            onPress={() =>
              void run(async () => {
                if (reason.trim().length < 2) throw new Error("Enter a reject reason");
                await api(`/api/v1/orders/${order.id}/reject`, {
                  method: "POST",
                  body: JSON.stringify({ reason: reason.trim() }),
                });
              })
            }
          />
        ) : null}
        {canUse(permissions, "orders.manage") && !["completed", "cancelled", "rejected", "expired"].includes(order.status) ? (
          <SecondaryButton
            label="Cancel order"
            onPress={() =>
              void run(async () => {
                if (reason.trim().length < 2) throw new Error("Enter a cancel reason");
                await api(`/api/v1/orders/${order.id}/cancel`, {
                  method: "POST",
                  body: JSON.stringify({ reason: reason.trim() }),
                });
              })
            }
          />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function StaffStockScreen({
  navigation,
}: {
  navigation: { navigate: (screen: "Adjust", params: { balance: StockBalance }) => void };
}) {
  const { access } = useStaff();
  const [balances, setBalances] = useState<StockBalance[]>([]);
  const [products, setProducts] = useState<StaffProduct[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        setBalances(await api<StockBalance[]>("/api/v1/inventory/balances"));
        if (canUse(access?.permissions ?? [], "catalog.read")) {
          setProducts(await api<StaffProduct[]>("/api/v1/products?limit=100"));
        }
        if (canUse(access?.permissions ?? [], "business.settings.read")) {
          setBranches(await api<Branch[]>("/api/v1/branches"));
        }
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Could not load stock");
      }
    })();
  }, [access]);

  function variantLabel(variantId: string) {
    for (const product of products) {
      const variant = product.variants.find((item) => item.id === variantId);
      if (variant) return `${product.name} · ${variant.sku}`;
    }
    return variantId;
  }

  const visible = balances.filter((balance) =>
    `${variantLabel(balance.variantId)} ${branches.find((branch) => branch.id === balance.branchId)?.name ?? balance.branchId}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Field placeholder="Search product, SKU, or branch" value={query} onChangeText={setQuery} />
        <ErrorText>{error}</ErrorText>
        {visible.length === 0 ? <EmptyState title="No stock rows" body="Try another search." /> : null}
        {visible.map((balance) => (
          <Card key={balance.id} onPress={() => navigation.navigate("Adjust", { balance })}>
            <Text style={{ fontWeight: "700" }}>{variantLabel(balance.variantId)}</Text>
            <Muted>{branches.find((branch) => branch.id === balance.branchId)?.name ?? balance.branchId}</Muted>
            <Text>
              On hand {balance.onHand} · reserved {balance.reserved} · available {balance.available}
            </Text>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}

function StaffAdjustScreen({
  route,
  navigation,
}: {
  route: { params: { balance: StockBalance } };
  navigation: { goBack: () => void };
}) {
  const { access } = useStaff();
  const permissions = access?.permissions ?? [];
  const balance = route.params.balance;
  const [adjustQty, setAdjustQty] = useState("1");
  const [adjustDirection, setAdjustDirection] = useState<"increase" | "decrease">("increase");
  const [adjustType, setAdjustType] = useState<"opening" | "adjustment" | "damage" | "loss">("adjustment");
  const [adjustReason, setAdjustReason] = useState("");
  const [countQty, setCountQty] = useState(balance.onHand);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
      navigation.goBack();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Request failed");
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Heading>Stock item</Heading>
        <Muted>
          On hand {balance.onHand} · reserved {balance.reserved} · available {balance.available}
        </Muted>
        <ErrorText>{error}</ErrorText>
        {canUse(permissions, "inventory.adjust") ? (
          <View>
            <Field value={adjustQty} onChangeText={setAdjustQty} keyboardType="decimal-pad" />
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              <Chip label="Increase" active={adjustDirection === "increase"} onPress={() => setAdjustDirection("increase")} />
              <Chip
                label="Decrease"
                active={adjustDirection === "decrease"}
                onPress={() => {
                  setAdjustDirection("decrease");
                  if (adjustType === "opening") setAdjustType("adjustment");
                }}
              />
              {(["opening", "adjustment", "damage", "loss"] as const).map((type) => (
                <Chip
                  key={type}
                  label={type}
                  active={adjustType === type}
                  onPress={() => {
                    setAdjustType(type);
                    if (type === "opening") setAdjustDirection("increase");
                    if (type === "damage" || type === "loss") setAdjustDirection("decrease");
                  }}
                />
              ))}
            </View>
            <Field placeholder="Reason, required for a decrease" value={adjustReason} onChangeText={setAdjustReason} />
            <PrimaryButton
              label="Post adjustment"
              onPress={() =>
                void run(async () => {
                  await api("/api/v1/inventory/adjustments", {
                    method: "POST",
                    body: JSON.stringify({
                      branchId: balance.branchId,
                      variantId: balance.variantId,
                      quantity: adjustQty.trim(),
                      direction: adjustDirection,
                      type: adjustType,
                      ...(adjustReason.trim() ? { reason: adjustReason.trim() } : {}),
                    }),
                  });
                })
              }
            />
          </View>
        ) : (
          <Muted>This role can look up stock and cannot post adjustments.</Muted>
        )}
        {canUse(permissions, "inventory.count") ? (
          <View>
            <Heading>Stock count</Heading>
            <Field value={countQty} onChangeText={setCountQty} keyboardType="decimal-pad" />
            <PrimaryButton
              label="Post count"
              onPress={() =>
                void run(async () => {
                  await api("/api/v1/inventory/counts", {
                    method: "POST",
                    body: JSON.stringify({
                      branchId: balance.branchId,
                      lines: [{ variantId: balance.variantId, countedQuantity: countQty.trim() }],
                    }),
                  });
                })
              }
            />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function StaffDeliveryListScreen({
  navigation,
}: {
  navigation: { navigate: (screen: "Detail", params: { deliveryId: string }) => void };
}) {
  const [jobs, setJobs] = useState<DeliveryJob[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api<DeliveryJob[]>("/api/v1/deliveries")
      .then(setJobs)
      .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load deliveries"));
  }, []);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <ErrorText>{error}</ErrorText>
        {jobs.length === 0 ? <EmptyState title="No delivery jobs" body="Assigned jobs will appear here." /> : null}
        {jobs.map((job) => (
          <Card key={job.id} onPress={() => navigation.navigate("Detail", { deliveryId: job.id })}>
            <Text style={{ fontWeight: "700" }}>
              {job.type} · {job.status}
            </Text>
            <Muted>{job.deliveryAddress ?? job.contactName ?? job.orderId}</Muted>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}

function StaffDeliveryDetailScreen({ route }: { route: { params: { deliveryId: string } } }) {
  const { access } = useStaff();
  const permissions = access?.permissions ?? [];
  const [job, setJob] = useState<DeliveryJob | null>(null);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [proofNote, setProofNote] = useState("");
  const [failReason, setFailReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setJob(await api<DeliveryJob>(`/api/v1/deliveries/${route.params.deliveryId}`));
    if (canUse(permissions, "staff.read")) setStaff(await api<StaffMember[]>("/api/v1/staff"));
  }

  useEffect(() => {
    void refresh().catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load job"));
  }, [route.params.deliveryId]);

  async function run(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Request failed");
    }
  }

  if (!job) {
    return (
      <Screen>
        <View style={{ padding: 16 }}>
          <ErrorText>{error}</ErrorText>
          <LoadingBlock label="Loading job" />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Heading>
          {job.type} · {job.status}
        </Heading>
        {job.deliveryAddress ? <Text>{job.deliveryAddress}</Text> : null}
        {job.contactName ? <Text>{job.contactName}</Text> : null}
        {job.contactPhone ? <Text>{job.contactPhone}</Text> : null}
        <ErrorText>{error}</ErrorText>
        {canUse(permissions, "delivery.manage")
          ? staff
              .filter((member) => member.status === "active")
              .map((member) => (
                <Card
                  key={member.id}
                  onPress={() =>
                    void run(async () => {
                      await api(`/api/v1/deliveries/${job.id}/assign`, {
                        method: "POST",
                        body: JSON.stringify({ membershipId: member.id }),
                      });
                    })
                  }
                >
                  <Text>{member.user?.name ?? member.id}</Text>
                  <Muted>Assign this staff member</Muted>
                </Card>
              ))
          : null}
        {canUse(permissions, ["delivery.manage", "delivery.update_assigned"]) ? (
          <View>
            <Field placeholder="Proof note" value={proofNote} onChangeText={setProofNote} />
            <PrimaryButton
              label="Complete handover"
              onPress={() =>
                void run(async () => {
                  await api(`/api/v1/deliveries/${job.id}/complete`, {
                    method: "POST",
                    body: JSON.stringify({
                      ...(proofNote.trim() ? { proofNote: proofNote.trim() } : {}),
                      idempotencyKey: `mobile-complete-${job.id}-${Date.now()}`,
                    }),
                  });
                })
              }
            />
            <Field placeholder="Failed or return reason" value={failReason} onChangeText={setFailReason} />
            <SecondaryButton
              label="Mark failed"
              onPress={() =>
                void run(async () => {
                  if (failReason.trim().length < 2) throw new Error("Enter a reason");
                  await api(`/api/v1/deliveries/${job.id}/fail`, {
                    method: "POST",
                    body: JSON.stringify({ reason: failReason.trim() }),
                  });
                })
              }
            />
            <SecondaryButton
              label="Return to shop"
              onPress={() =>
                void run(async () => {
                  if (failReason.trim().length < 2) throw new Error("Enter a reason");
                  await api(`/api/v1/deliveries/${job.id}/return`, {
                    method: "POST",
                    body: JSON.stringify({ reason: failReason.trim() }),
                  });
                })
              }
            />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
