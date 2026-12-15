import { Linking, StyleSheet, Text, View } from "react-native";
import { Button, Screen } from "../ui";

function PermissionRow({ theme, title, body, granted, onAllow }) {
  return (
    <View style={[styles.row, { borderColor: theme.line, backgroundColor: theme.surface }]}>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: theme.ink }]}>{title}</Text>
        <Text style={[styles.rowBody, { color: theme.soft }]}>{body}</Text>
      </View>
      {granted
        ? <Text style={[styles.granted, { color: theme.success }]}>Allowed</Text>
        : <Button theme={theme} label="Allow" onPress={onAllow} style={styles.allow} />}
    </View>
  );
}

export default function SetupScreen({ theme, permissions, onAllowNotifications, onAllowMicrophone, onAllowFullScreen, onDone }) {
  const ready = permissions.notifications && permissions.microphone;

  return (
    <Screen theme={theme}>
      <View style={styles.body}>
        <Text style={[styles.title, { color: theme.ink }]}>{permissions.fullScreen ? "Two permissions" : "Three permissions"}</Text>
        <Text style={[styles.lead, { color: theme.soft }]}>
          These let a visitor's message or call reach you anywhere, even when this app is closed.
        </Text>
        <PermissionRow
          theme={theme}
          title="Notifications"
          body="Alerts for new messages and a ringing alert for calls."
          granted={permissions.notifications}
          onAllow={onAllowNotifications}
        />
        <PermissionRow
          theme={theme}
          title="Microphone"
          body="So visitors can hear you when you pick up a call."
          granted={permissions.microphone}
          onAllow={onAllowMicrophone}
        />
        {permissions.fullScreen ? null : (
          <PermissionRow
            theme={theme}
            title="Full-screen calls"
            body="Lets a call light up the screen and ring over the lock screen."
            granted={false}
            onAllow={onAllowFullScreen}
          />
        )}
        <Text style={[styles.hint, { color: theme.faint }]}>
          If a button does nothing, Android has stopped asking. Turn the permission on in system settings instead.
        </Text>
        <Button theme={theme} label="Open system settings" variant="secondary" onPress={() => Linking.openSettings()} />
        <View style={styles.spacer} />
        <Button theme={theme} label={ready ? "Continue" : "Continue without them"} variant={ready ? "primary" : "secondary"} onPress={onDone} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, padding: 24, gap: 14 },
  title: { fontSize: 26, fontWeight: "700", marginTop: 24 },
  lead: { fontSize: 15, lineHeight: 22, marginBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderWidth: 1, borderRadius: 18 },
  rowText: { flex: 1, gap: 3 },
  rowTitle: { fontSize: 16, fontWeight: "700" },
  rowBody: { fontSize: 14, lineHeight: 20 },
  granted: { fontSize: 14, fontWeight: "700" },
  allow: { minHeight: 40 },
  hint: { fontSize: 13, lineHeight: 19 },
  spacer: { flex: 1 },
});
