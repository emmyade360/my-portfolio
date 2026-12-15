import { signInWithEmailAndPassword } from "firebase/auth";
import { useState } from "react";
import { KeyboardAvoidingView, StyleSheet, Text, TextInput, View } from "react-native";
import { auth } from "../firebase";
import { Button, Screen } from "../ui";

export default function SignInScreen({ theme }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const signIn = async () => {
    setBusy(true);
    setError("");
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch {
      setError("That email and password don't match. Use the account you set up with scripts/live-chat-owner.mjs.");
    } finally {
      setBusy(false);
    }
  };

  const input = [styles.input, { color: theme.ink, borderColor: theme.line, backgroundColor: theme.surface }];

  return (
    <Screen theme={theme}>
      <KeyboardAvoidingView behavior="padding" style={styles.body}>
        <View style={[styles.mark, { backgroundColor: theme.accent }]} />
        <Text style={[styles.title, { color: theme.ink }]}>Portfolio Inbox</Text>
        <Text style={[styles.lead, { color: theme.soft }]}>Sign in to receive messages and calls from your website.</Text>
        <TextInput style={input} value={email} onChangeText={setEmail} placeholder="Email" placeholderTextColor={theme.faint} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" />
        <TextInput style={input} value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor={theme.faint} secureTextEntry autoComplete="password" textContentType="password" onSubmitEditing={signIn} />
        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
        <Button theme={theme} label="Sign in" onPress={signIn} busy={busy} disabled={!email.trim() || !password} />
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: "center", paddingHorizontal: 24, gap: 12 },
  mark: { width: 48, height: 48, borderRadius: 14, marginBottom: 8 },
  title: { fontSize: 28, fontWeight: "700" },
  lead: { fontSize: 15, lineHeight: 22, marginBottom: 12 },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, fontSize: 16 },
  error: { fontSize: 14, lineHeight: 20 },
});
