import React, { useEffect, useMemo, useState } from "react";
import { Image, PermissionsAndroid, Platform, ScrollView, Text, View } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Camera } from "react-native-camera-kit";
import { WebView } from "react-native-webview";
import { api, apiPage } from "./api";
import { API_BASE_URL } from "./config";
import { NotificationsScreen } from "./notifications";
import { joinOrderRoom, onRealtime } from "./realtime";
import { useSession } from "./session";
import { productName, stockLabel, useShop } from "./shopSession";
import { formatPkr, parseShopSlug } from "./shopLink";
import { strings } from "./strings";
import { colors } from "./theme";
import type { CustomerOrder, PublicProduct, PublicShopListItem } from "./types";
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

type ShopStackParamList = {
  Directory: undefined;
  Scan: undefined;
  Shop: undefined;
  Product: { productId: string };
  Cart: undefined;
  Checkout: undefined;
  Confirm: { order: CustomerOrder };
  Pay: { order: CustomerOrder; checkoutUrl: string };
  ShopAccount: undefined;
};

type OrdersStackParamList = {
  OrderList: undefined;
  OrderDetail: { order: CustomerOrder };
  Pay: { order: CustomerOrder; checkoutUrl: string };
  Confirm: { order: CustomerOrder };
};

type AccountStackParamList = {
  AccountHome: undefined;
  Notifications: undefined;
};

const Tab = createBottomTabNavigator();
const ShopStack = createNativeStackNavigator<ShopStackParamList>();
const OrdersStack = createNativeStackNavigator<OrdersStackParamList>();
const AccountStack = createNativeStackNavigator<AccountStackParamList>();

export function CustomerNavigator() {
  return (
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
      <Tab.Screen name="Shops" component={ShopStackNavigator} />
      <Tab.Screen name="Orders" component={OrdersStackNavigator} />
      <Tab.Screen name="Account" component={AccountStackNavigator} />
    </Tab.Navigator>
  );
}

function ShopStackNavigator() {
  const { pendingSlug, consumePendingSlug, setExperience } = useSession();
  const { openShop } = useShop();

  return (
    <ShopStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.primary,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <ShopStack.Screen name="Directory" options={{ title: "Shops" }}>
        {(props) => (
          <DirectoryScreen
            {...props}
            pendingSlug={pendingSlug}
            consumePendingSlug={consumePendingSlug}
            openShop={openShop}
            setExperience={setExperience}
          />
        )}
      </ShopStack.Screen>
      <ShopStack.Screen name="Scan" component={ScanScreen} options={{ title: "Scan shop QR" }} />
      <ShopStack.Screen name="Shop" component={ShopScreen} options={{ title: "Shop" }} />
      <ShopStack.Screen name="Product" component={ProductScreen} options={{ title: "Product" }} />
      <ShopStack.Screen name="Cart" component={CartScreen} options={{ title: "Cart" }} />
      <ShopStack.Screen name="Checkout" component={CheckoutScreen} options={{ title: "Checkout" }} />
      <ShopStack.Screen name="Confirm" component={ConfirmScreen} options={{ title: "Order placed" }} />
      <ShopStack.Screen name="Pay" component={PayScreen} options={{ title: "Pay" }} />
      <ShopStack.Screen name="ShopAccount" component={ShopAccountScreen} options={{ title: "Shop account" }} />
    </ShopStack.Navigator>
  );
}

function OrdersStackNavigator() {
  return (
    <OrdersStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.primary,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <OrdersStack.Screen name="OrderList" component={OrderListScreen} options={{ title: "My orders" }} />
      <OrdersStack.Screen name="OrderDetail" component={CustomerOrderScreen} options={{ title: "Order" }} />
      <OrdersStack.Screen name="Pay" component={PayScreen} options={{ title: "Pay" }} />
      <OrdersStack.Screen name="Confirm" component={ConfirmScreen} options={{ title: "Order placed" }} />
    </OrdersStack.Navigator>
  );
}

function DirectoryScreen({
  navigation,
  pendingSlug,
  consumePendingSlug,
  openShop,
}: {
  navigation: { navigate: (screen: keyof ShopStackParamList) => void };
  pendingSlug: string | null;
  consumePendingSlug: () => string | null;
  openShop: (slug: string) => Promise<void>;
  setExperience: (experience: "staff" | "customer") => void;
}) {
  const [query, setQuery] = useState("");
  const [shops, setShops] = useState<PublicShopListItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load(nextPage: number, search: string, append: boolean) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: "20" });
      if (search.trim()) params.set("q", search.trim());
      const result = await apiPage<PublicShopListItem[]>(`/api/v1/public/shops?${params.toString()}`, {}, false);
      setShops((current) => (append ? [...current, ...result.data] : result.data));
      setPage(nextPage);
      setTotal(result.meta.total ?? result.data.length);
      if (
        !append &&
        !search.trim() &&
        !pendingSlug &&
        (result.meta.total ?? result.data.length) === 1 &&
        result.data[0]
      ) {
        await enterShop(result.data[0].slug);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load shops");
    } finally {
      setLoading(false);
    }
  }

  async function enterShop(slug: string) {
    setError(null);
    try {
      await openShop(slug);
      navigation.navigate("Shop");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not open shop");
    }
  }

  useEffect(() => {
    void load(1, query, false);
  }, []);

  useEffect(() => {
    if (!pendingSlug) return;
    const slug = consumePendingSlug();
    if (slug) void enterShop(slug);
  }, [pendingSlug]);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <Heading>Find a shop</Heading>
        <Muted>Browse active shops, then choose items from that shop.</Muted>
        <Field
          placeholder="Search shops by name"
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => void load(1, query, false)}
          returnKeyType="search"
        />
        <PrimaryButton label="Search" onPress={() => void load(1, query, false)} />
        <SecondaryButton label="Scan shop QR" onPress={() => navigation.navigate("Scan")} />
        <ErrorText>{error}</ErrorText>
        {loading && shops.length === 0 ? <LoadingBlock label="Loading shops" /> : null}
        {!loading && shops.length === 0 ? (
          <EmptyState title="No shops found" body="Try another name, or scan a shop QR code." />
        ) : null}
        {shops.map((shop) => (
          <Card key={shop.id} onPress={() => void enterShop(shop.slug)}>
            <Text style={{ fontSize: 18, fontWeight: "700", color: colors.text }}>{shop.name}</Text>
            <Muted>
              {shop.currency}
              {shop.branches[0] ? ` · ${shop.branches[0].name}` : ""}
              {shop.branches[0]?.address ? ` · ${shop.branches[0].address}` : ""}
            </Muted>
          </Card>
        ))}
        {shops.length < total ? (
          <SecondaryButton label="Load more shops" onPress={() => void load(page + 1, query, true)} />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function ScanScreen({ navigation }: { navigation: { navigate: (screen: "Shop") => void; goBack: () => void } }) {
  const { openShop } = useShop();
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(Platform.OS !== "android");

  useEffect(() => {
    if (Platform.OS !== "android") return;
    void PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA).then((granted) => {
      if (granted === PermissionsAndroid.RESULTS.GRANTED) setReady(true);
      else setError("Camera permission is required to scan a shop QR");
    });
  }, []);

  async function handleCode(value: string) {
    const slug = parseShopSlug(value);
    if (!slug) {
      setError("That QR code is not a shop link");
      return;
    }
    try {
      await openShop(slug);
      navigation.navigate("Shop");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not open shop");
    }
  }

  return (
    <Screen>
      <View style={{ padding: 16, flex: 1 }}>
        <Muted>Point the camera at a shop QR code.</Muted>
        <ErrorText>{error}</ErrorText>
        {ready ? (
          <Camera
            style={{ flex: 1, borderRadius: 16, overflow: "hidden" }}
            scanBarcode
            showFrame
            onReadCode={(event) => {
              const value = event.nativeEvent.codeStringValue;
              if (value) void handleCode(value);
            }}
          />
        ) : (
          <LoadingBlock label="Waiting for camera permission" />
        )}
      </View>
    </Screen>
  );
}

function ShopScreen({
  navigation,
}: {
  navigation: { navigate: (screen: "Product" | "Cart" | "ShopAccount", params?: { productId: string }) => void };
}) {
  const { shop, categories, products, cart, branchId, setBranchId } = useShop();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return products.filter((product) => {
      if (categoryId && product.categoryId !== categoryId) return false;
      if (!needle) return true;
      const skuMatch = product.variants.some((variant) => variant.sku.toLowerCase().includes(needle));
      return product.name.toLowerCase().includes(needle) || skuMatch;
    });
  }, [products, categoryId, search]);

  if (!shop) {
    return (
      <Screen>
        <View style={{ padding: 16 }}>
          <EmptyState title="No shop open" body="Go back and choose a shop from the directory." />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
        <Heading>{shop.name}</Heading>
        <Muted>
          {shop.currency} · {visible.length} products
        </Muted>
        <Field
          placeholder={strings.searchProducts}
          value={search}
          onChangeText={setSearch}
          accessibilityLabel={strings.searchProducts}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 8 }}>
          {shop.branches.map((branch) => (
            <Chip
              key={branch.id}
              label={branch.name}
              active={branchId === branch.id}
              onPress={() => setBranchId(branch.id)}
            />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chip label="All" active={!categoryId} onPress={() => setCategoryId(null)} />
          {categories.map((category) => (
            <Chip
              key={category.id}
              label={category.name}
              active={categoryId === category.id}
              onPress={() => setCategoryId(category.id)}
            />
          ))}
        </ScrollView>
        {visible.length === 0 ? <EmptyState title="No products" body="This shop has no items in this category." /> : null}
        {visible.map((product) => {
          const variant = product.variants[0];
          return (
            <Card key={product.id} onPress={() => navigation.navigate("Product", { productId: product.id })}>
              {product.images[0] ? (
                <Image source={{ uri: `${API_BASE_URL}${product.images[0].url}` }} style={{ width: "100%", height: 140, borderRadius: 12, marginBottom: 8 }} />
              ) : null}
              <Text style={{ fontSize: 17, fontWeight: "700", color: colors.text }}>{product.name}</Text>
              {variant ? (
                <Muted>
                  {formatPkr(variant.defaultPriceMinor)} · {stockLabel(variant.stock)}
                </Muted>
              ) : null}
            </Card>
          );
        })}
        <PrimaryButton label={`Cart (${cart?.lines.length ?? 0})`} onPress={() => navigation.navigate("Cart")} />
        <SecondaryButton label="Shop account" onPress={() => navigation.navigate("ShopAccount")} />
      </ScrollView>
    </Screen>
  );
}

function ProductScreen({
  route,
  navigation,
}: {
  route: { params: { productId: string } };
  navigation: { navigate: (screen: "Cart") => void };
}) {
  const { products, cart, saveCart } = useShop();
  const product = products.find((item) => item.id === route.params.productId) ?? null;
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function addToCart(selected: PublicProduct) {
    const variant = selected.variants[0];
    if (!variant) return;
    setBusy(true);
    setError(null);
    try {
      const current = cart?.lines ?? [];
      const existing = current.find((line) => line.variantId === variant.id);
      const nextLines = existing
        ? current.map((line) =>
            line.variantId === variant.id
              ? { ...line, quantity: String(Number(line.quantity) + Number(quantity)) }
              : line,
          )
        : [...current, { variantId: variant.id, quantity, unitId: null }];
      await saveCart(nextLines);
      navigation.navigate("Cart");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update cart");
    } finally {
      setBusy(false);
    }
  }

  if (!product) {
    return (
      <Screen>
        <View style={{ padding: 16 }}>
          <EmptyState title="Product unavailable" body="Go back to the shop catalogue." />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Heading>{product.name}</Heading>
        <Muted>{product.description ?? "No description"}</Muted>
        {product.variants.map((variant) => (
          <Card key={variant.id}>
            <Text style={{ fontWeight: "700" }}>{variant.sku}</Text>
            <Text>{formatPkr(variant.defaultPriceMinor)}</Text>
            <Muted>{stockLabel(variant.stock)}</Muted>
          </Card>
        ))}
        <Field value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton label={busy ? "Adding..." : "Add to cart"} onPress={() => void addToCart(product)} disabled={busy} />
      </ScrollView>
    </Screen>
  );
}

function CartScreen({ navigation }: { navigation: { navigate: (screen: "Checkout" | "Shop") => void } }) {
  const { cart, products } = useShop();
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Heading>Cart</Heading>
        {(cart?.lines ?? []).map((line) => (
          <Card key={line.variantId}>
            <Text style={{ fontWeight: "700" }}>{productName(products, line.variantId)}</Text>
            <Muted>Quantity {line.quantity}</Muted>
          </Card>
        ))}
        {(cart?.lines.length ?? 0) === 0 ? <EmptyState title="Cart is empty" body="Add items from this shop first." /> : null}
        <PrimaryButton
          label="Checkout"
          onPress={() => navigation.navigate("Checkout")}
          disabled={(cart?.lines.length ?? 0) === 0}
        />
        <SecondaryButton label="Continue shopping" onPress={() => navigation.navigate("Shop")} />
      </ScrollView>
    </Screen>
  );
}

function CheckoutScreen({
  navigation,
}: {
  navigation: {
    navigate: (
      screen: "Confirm" | "Pay",
      params: { order: CustomerOrder } | { order: CustomerOrder; checkoutUrl: string },
    ) => void;
  };
}) {
  const { shop, branchId, clearCartLocal } = useShop();
  const [fulfilmentType, setFulfilmentType] = useState<"pickup" | "delivery">("pickup");
  const [paymentIntent, setPaymentIntent] = useState<"cod" | "pay_at_shop" | "jazzcash" | "easypaisa">("cod");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!shop || !branchId) return;
    setBusy(true);
    setError(null);
    try {
      const order = await api<CustomerOrder>("/api/v1/customer/orders", {
        method: "POST",
        body: JSON.stringify({
          slug: shop.slug,
          branchId,
          fulfilmentType,
          paymentIntent,
          ...(fulfilmentType === "delivery" ? { deliveryAddress: deliveryAddress.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          idempotencyKey: `mobile-${Date.now()}`,
        }),
      });
      clearCartLocal();
      if (paymentIntent === "jazzcash" || paymentIntent === "easypaisa") {
        const checkout = await api<{ checkoutUrl: string }>(`/api/v1/customer/orders/${order.id}/checkout`, {
          method: "POST",
        });
        navigation.navigate("Pay", { order, checkoutUrl: checkout.checkoutUrl });
        return;
      }
      navigation.navigate("Confirm", { order });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not place order");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Heading>Checkout</Heading>
        <Muted>The server prices this order. Totals are confirmed after submit.</Muted>
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginVertical: 8 }}>
          <Chip label="Pickup" active={fulfilmentType === "pickup"} onPress={() => setFulfilmentType("pickup")} />
          <Chip label="Delivery" active={fulfilmentType === "delivery"} onPress={() => setFulfilmentType("delivery")} />
          <Chip label="Cash on delivery / pickup" active={paymentIntent === "cod"} onPress={() => setPaymentIntent("cod")} />
          <Chip label="Pay at shop" active={paymentIntent === "pay_at_shop"} onPress={() => setPaymentIntent("pay_at_shop")} />
          <Chip label="JazzCash" active={paymentIntent === "jazzcash"} onPress={() => setPaymentIntent("jazzcash")} />
          <Chip label="Easypaisa" active={paymentIntent === "easypaisa"} onPress={() => setPaymentIntent("easypaisa")} />
        </View>
        {fulfilmentType === "delivery" ? (
          <Field placeholder="Delivery address" value={deliveryAddress} onChangeText={setDeliveryAddress} />
        ) : null}
        <Field placeholder="Note" value={note} onChangeText={setNote} />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton label={busy ? "Placing order..." : "Place order"} onPress={() => void submit()} disabled={busy} />
      </ScrollView>
    </Screen>
  );
}

function PayScreen({
  route,
  navigation,
}: {
  route: { params: { order: CustomerOrder; checkoutUrl: string } };
  navigation: { navigate: (screen: "Confirm", params: { order: CustomerOrder }) => void };
}) {
  const { order, checkoutUrl } = route.params;
  return (
    <Screen>
      <WebView
        source={{ uri: checkoutUrl }}
        onNavigationStateChange={(state) => {
          if (state.url.includes("/pay/result")) {
            void api<CustomerOrder>(`/api/v1/customer/orders/${order.id}`)
              .then((fresh) => navigation.navigate("Confirm", { order: fresh }))
              .catch(() => navigation.navigate("Confirm", { order }));
          }
        }}
      />
    </Screen>
  );
}

function ConfirmScreen({
  route,
  navigation,
}: {
  route: { params: { order: CustomerOrder } };
  navigation: { navigate: (screen: "Directory") => void };
}) {
  const order = route.params.order;
  return (
    <Screen>
      <View style={{ padding: 16 }}>
        <Heading>Order {order.orderNumber}</Heading>
        <Text>Status {order.status}</Text>
        <Text>Payment {order.paymentStatus}</Text>
        <Text>Total {formatPkr(order.totalMinor)}</Text>
        {order.expiresAt ? <Muted>Reserved until {order.expiresAt}</Muted> : null}
        <PrimaryButton label="Back to shops" onPress={() => navigation.navigate("Directory")} />
      </View>
    </Screen>
  );
}

function ShopAccountScreen() {
  const { account, loadAccount } = useShop();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void loadAccount().catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load account"));
  }, []);

  return (
    <Screen>
      <View style={{ padding: 16 }}>
        <Heading>{account?.name ?? "Shop account"}</Heading>
        <ErrorText>{error}</ErrorText>
        {account ? (
          <>
            <Card>
              <Muted>Wallet</Muted>
              <Text style={{ fontSize: 22, fontWeight: "700" }}>{formatPkr(account.walletMinor)}</Text>
            </Card>
            <Card>
              <Muted>Amount due</Muted>
              <Text style={{ fontSize: 22, fontWeight: "700" }}>
                {account.receivableMinor > 0 ? `-${formatPkr(account.receivableMinor)}` : formatPkr(0)}
              </Text>
            </Card>
            <Muted>Wallet is advance with this shop. Amount due is unpaid balance. They stay separate.</Muted>
          </>
        ) : (
          <LoadingBlock label="Loading shop account" />
        )}
      </View>
    </Screen>
  );
}

function OrderListScreen({
  navigation,
}: {
  navigation: { navigate: (screen: "OrderDetail", params: { order: CustomerOrder }) => void };
}) {
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load(nextPage: number, append: boolean) {
    setLoading(true);
    setError(null);
    try {
      const result = await apiPage<CustomerOrder[]>(`/api/v1/customer/orders?page=${nextPage}&limit=20`);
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
    return onRealtime(() => {
      void load(1, false);
    });
  }, []);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <ErrorText>{error}</ErrorText>
        {loading ? <LoadingBlock label="Loading orders" /> : null}
        {!loading && orders.length === 0 ? <EmptyState title="No orders yet" body="Orders from any shop will appear here." /> : null}
        {orders.map((order) => (
          <Card key={order.id} onPress={() => navigation.navigate("OrderDetail", { order })}>
            <Text style={{ fontWeight: "700" }}>{order.orderNumber}</Text>
            <Muted>
              {order.status} · {formatPkr(order.totalMinor)}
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

function CustomerOrderScreen({
  route,
  navigation,
}: {
  route: { params: { order: CustomerOrder } };
  navigation: { navigate: (screen: "Pay", params: { order: CustomerOrder; checkoutUrl: string }) => void };
}) {
  const [order, setOrder] = useState(route.params.order);
  useEffect(() => {
    void joinOrderRoom(order.id);
    const load = () => {
      void api<CustomerOrder>(`/api/v1/customer/orders/${order.id}`)
        .then(setOrder)
        .catch(() => undefined);
    };
    load();
    return onRealtime(load);
  }, [order.id]);
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Heading>{order.orderNumber}</Heading>
        <Text>Status {order.status}</Text>
        <Text>Payment {order.paymentStatus}</Text>
        <Muted>
          {order.fulfilmentType} · {order.paymentIntent}
        </Muted>
        {order.paymentStatus !== "paid" && (order.paymentIntent === "jazzcash" || order.paymentIntent === "easypaisa") ? (
          <PrimaryButton
            label="Pay now"
            onPress={() => {
              void api<{ checkoutUrl: string }>(`/api/v1/customer/orders/${order.id}/checkout`, { method: "POST" })
                .then((checkout) => {
                  navigation.navigate("Pay", { order, checkoutUrl: checkout.checkoutUrl });
                })
                .catch(() => undefined);
            }}
          />
        ) : null}
        {order.lines.map((line) => (
          <Card key={line.id}>
            <Text style={{ fontWeight: "700" }}>{line.name}</Text>
            <Muted>
              Ordered {line.quantity} · reserved {line.reservedQuantity} · fulfilled {line.fulfilledQuantity}
            </Muted>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}

function AccountStackNavigator() {
  return (
    <AccountStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.primary,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <AccountStack.Screen name="AccountHome" component={AccountScreen} options={{ title: "Account" }} />
      <AccountStack.Screen name="Notifications" component={NotificationsScreen} options={{ title: "Notifications" }} />
    </AccountStack.Navigator>
  );
}

function AccountScreen({ navigation }: { navigation: { navigate: (screen: "Notifications") => void } }) {
  const { user, memberships, setExperience, logout } = useSession();
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <Heading>Account</Heading>
        <Card>
          <Text style={{ fontSize: 18, fontWeight: "700" }}>{user?.name}</Text>
          <Muted>{user?.email ?? user?.phone ?? "Signed in"}</Muted>
        </Card>
        <PrimaryButton label="Notifications" onPress={() => navigation.navigate("Notifications")} />
        {memberships.length > 0 ? (
          <PrimaryButton label="Open staff workspace" onPress={() => setExperience("staff")} />
        ) : null}
        <SecondaryButton label="Sign out" onPress={() => void logout()} />
      </ScrollView>
    </Screen>
  );
}
