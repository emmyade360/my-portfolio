import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function Screen({ theme, children, style }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { backgroundColor: theme.page, paddingTop: insets.top, paddingBottom: insets.bottom }, style]}>
      {children}
    </View>
  );
}

export function Header({ theme, title, subtitle, onBack, right }) {
  return (
    <View style={[styles.header, { borderBottomColor: theme.line, backgroundColor: theme.surface }]}>
      {onBack ? (
        <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
          <Text style={[styles.backText, { color: theme.accent }]}>‹</Text>
        </Pressable>
      ) : null}
      <View style={styles.headerText}>
        <Text style={[styles.title, { color: theme.ink }]} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: theme.faint }]} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Button({ theme, label, onPress, variant = "primary", disabled, busy, style }) {
  const palette = {
    primary: { backgroundColor: theme.accent, color: theme.onAccent, borderColor: theme.accent },
    secondary: { backgroundColor: "transparent", color: theme.ink, borderColor: theme.line },
    danger: { backgroundColor: theme.danger, color: "#ffffff", borderColor: theme.danger },
    success: { backgroundColor: theme.success, color: "#ffffff", borderColor: theme.success },
  }[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.backgroundColor, borderColor: palette.borderColor, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={palette.color} /> : <Text style={[styles.buttonText, { color: palette.color }]}>{label}</Text>}
    </Pressable>
  );
}

export function Centered({ theme, title, body, children }) {
  return (
    <Screen theme={theme} style={styles.centered}>
      {title ? <Text style={[styles.centeredTitle, { color: theme.ink }]}>{title}</Text> : null}
      {body ? <Text style={[styles.centeredBody, { color: theme.soft }]}>{body}</Text> : null}
      {children}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { paddingRight: 4 },
  backText: { fontSize: 34, lineHeight: 36, fontWeight: "300" },
  headerText: { flex: 1 },
  title: { fontSize: 18, fontWeight: "700" },
  subtitle: { fontSize: 13, marginTop: 1 },
  button: { minHeight: 48, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  buttonText: { fontSize: 15, fontWeight: "700" },
  centered: { alignItems: "center", justifyContent: "center", paddingHorizontal: 28, gap: 14 },
  centeredTitle: { fontSize: 22, fontWeight: "700", textAlign: "center" },
  centeredBody: { fontSize: 15, lineHeight: 22, textAlign: "center" },
});
