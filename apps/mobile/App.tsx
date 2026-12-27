import React, { useState } from "react";
import { StatusBar, View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { CustomerNavigator } from "./src/customer";
import { SessionProvider, useSession } from "./src/session";
import { ShopProvider } from "./src/shopSession";
import { StaffApp } from "./src/StaffApp";
import { colors } from "./src/theme";
import { ErrorText, Field, Heading, LoadingBlock, Muted, PrimaryButton, Screen, SecondaryButton } from "./src/ui";

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SessionProvider>
          <ShopProvider>
            <StatusBar barStyle="dark-content" />
            <Root />
          </ShopProvider>
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Root() {
  const { booting, user, experience } = useSession();
  if (booting) {
    return (
      <Screen safeTop>
        <View style={{ flex: 1, justifyContent: "center" }}>
          <LoadingBlock label="Loading Retail Shop" />
        </View>
      </Screen>
    );
  }

  return (
    <NavigationContainer>
      {!user ? <AuthScreen /> : experience === "staff" ? <StaffApp /> : <CustomerNavigator />}
    </NavigationContainer>
  );
}

function AuthScreen() {
  const { login, register } = useSession();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") await login(email, password);
      else await register(name, email, password);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen safeTop>
      <View style={{ flex: 1, padding: 24, justifyContent: "center", backgroundColor: colors.bg }}>
        <Heading>Retail Shop</Heading>
        <Muted>{mode === "login" ? "Sign in to browse shops and orders." : "Create a customer account."}</Muted>
        {mode === "register" ? (
          <Field placeholder="Name" accessibilityLabel="Name" value={name} onChangeText={setName} />
        ) : null}
        <Field
          placeholder="Email"
          accessibilityLabel="Email"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <Field
          placeholder="Password"
          accessibilityLabel="Password"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton label={busy ? "Please wait..." : mode === "login" ? "Sign in" : "Register"} onPress={() => void submit()} disabled={busy} />
        <SecondaryButton
          label={mode === "login" ? "Need an account? Register" : "Already registered? Sign in"}
          onPress={() => setMode(mode === "login" ? "register" : "login")}
        />
      </View>
    </Screen>
  );
}
