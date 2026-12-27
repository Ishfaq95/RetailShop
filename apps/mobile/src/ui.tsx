import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, space } from "./theme";

export function Screen({
  children,
  style,
  safeTop = false,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  safeTop?: boolean;
}) {
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  return (
    <SafeAreaView
      edges={safeTop ? ["top", "left", "right", "bottom"] : ["left", "right", "bottom"]}
      style={[styles.screen, tablet ? styles.tablet : null, style]}
    >
      {children}
    </SafeAreaView>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Heading({ children }: { children: React.ReactNode }) {
  return <Text style={styles.heading}>{children}</Text>;
}

export function Muted({ children }: { children: React.ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function ErrorText({ children }: { children: React.ReactNode }) {
  return children ? (
    <Text style={styles.error} accessibilityLiveRegion="assertive" accessibilityRole="alert">
      {children}
    </Text>
  ) : null;
}

export function Field(props: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor={colors.muted}
      {...props}
      accessibilityLabel={props.accessibilityLabel ?? props.placeholder}
      style={[styles.input, props.style]}
    />
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      style={[styles.primary, disabled ? styles.disabled : null]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
    >
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

export function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.secondary} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={styles.secondaryText}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, onPress }: { children: React.ReactNode; onPress?: () => void }) {
  if (onPress) {
    return (
      <Pressable style={styles.card} onPress={onPress} accessibilityRole="button">
        {children}
      </Pressable>
    );
  }
  return <View style={styles.card}>{children}</View>;
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.chip, active ? styles.chipActive : null]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: Boolean(active) }}
    >
      <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{label}</Text>
    </Pressable>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.heading}>{title}</Text>
      <Text style={styles.muted}>{body}</Text>
    </View>
  );
}

export function LoadingBlock({ label }: { label: string }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.primary} />
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

export function Banner({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.banner} accessibilityRole="text" accessibilityLiveRegion="polite">
      <Text style={styles.bannerText}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  tablet: { width: "100%", maxWidth: 960, alignSelf: "center" },
  title: { fontSize: 28, fontWeight: "700", color: colors.text },
  heading: { fontSize: 20, fontWeight: "700", color: colors.text, marginBottom: space.sm },
  muted: { color: colors.muted, lineHeight: 20 },
  error: { color: colors.danger, marginBottom: space.sm },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: space.sm,
    color: colors.text,
    minHeight: 44,
  },
  primary: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginBottom: space.sm,
    minHeight: 44,
  },
  primaryText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  secondary: { paddingVertical: 12, alignItems: "center", marginBottom: space.xs, minHeight: 44, justifyContent: "center" },
  secondaryText: { color: colors.primary, fontWeight: "700" },
  disabled: { opacity: 0.5 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: space.md,
    marginBottom: space.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chip: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    marginRight: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.text, fontWeight: "600" },
  chipTextActive: { color: colors.primary },
  empty: { paddingVertical: 32 },
  loading: { paddingVertical: 32, alignItems: "center", gap: 8 },
  banner: {
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
    padding: space.md,
    marginBottom: space.md,
  },
  bannerText: { color: colors.primary, lineHeight: 20 },
});
