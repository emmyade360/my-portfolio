import { collection, doc, limitToLast, onSnapshot, orderBy, query, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { useEffect, useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { db } from "../firebase";
import { dismissNotificationsWhere, setOpenConversation } from "../notifications";
import { formatClock } from "../theme";
import { Header, Screen } from "../ui";

export default function ConversationScreen({ theme, conversationId, onBack }) {
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setOpenConversation(conversationId);
    dismissNotificationsWhere((data) => data.conversationId === conversationId).catch(() => {});
    const conversationRef = doc(db, "conversations", conversationId);
    const stopConversation = onSnapshot(conversationRef, (snap) => setConversation(snap.data() || null));
    const stopMessages = onSnapshot(
      query(collection(conversationRef, "messages"), orderBy("createdAt"), limitToLast(300)),
      (snap) => setMessages(snap.docs.map((item) => {
        const data = item.data({ serverTimestamps: "estimate" });
        return { id: item.id, ...data, createdAt: data.createdAt?.toDate?.() };
      }).reverse()),
    );
    return () => {
      setOpenConversation(null);
      stopConversation();
      stopMessages();
    };
  }, [conversationId]);

  // Opening the thread counts as reading it.
  useEffect(() => {
    if (conversation?.ownerUnread > 0) updateDoc(doc(db, "conversations", conversationId), { ownerUnread: 0 }).catch(() => {});
  }, [conversation?.ownerUnread, conversationId]);

  const send = async () => {
    const text = draft.trim().slice(0, 2000);
    if (!text) return;
    setDraft("");
    setError("");
    try {
      const conversationRef = doc(db, "conversations", conversationId);
      const batch = writeBatch(db);
      batch.set(doc(collection(conversationRef, "messages")), { text, sender: "owner", createdAt: serverTimestamp() });
      batch.update(conversationRef, { lastMessage: text, lastSender: "owner", updatedAt: serverTimestamp(), ownerUnread: 0 });
      await batch.commit();
    } catch {
      setDraft(text);
      setError("Not sent. Check your connection and try again.");
    }
  };

  const email = conversation?.visitorEmail;

  return (
    <Screen theme={theme}>
      <Header
        theme={theme}
        title={conversation?.visitorName || "Visitor"}
        subtitle={email || "No email left, so reply while they're on the site"}
        onBack={onBack}
        right={email ? (
          <Pressable onPress={() => Linking.openURL(`mailto:${email}`)} hitSlop={10}>
            <Text style={{ color: theme.accent, fontWeight: "700" }}>Email</Text>
          </Pressable>
        ) : null}
      />
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <FlatList
          inverted
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const mine = item.sender === "owner";
            return (
              <View style={[
                styles.bubble,
                mine
                  ? { alignSelf: "flex-end", backgroundColor: theme.accent, borderBottomRightRadius: 5 }
                  : { alignSelf: "flex-start", backgroundColor: theme.surface, borderColor: theme.line, borderWidth: 1, borderBottomLeftRadius: 5 },
              ]}>
                <Text style={[styles.text, { color: mine ? theme.onAccent : theme.ink }]}>{item.text}</Text>
                <Text style={[styles.time, { color: mine ? theme.onAccent : theme.faint }]}>{formatClock(item.createdAt)}</Text>
              </View>
            );
          }}
        />
        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
        <View style={[styles.composer, { borderTopColor: theme.line, backgroundColor: theme.surface }]}>
          <TextInput
            style={[styles.input, { color: theme.ink, backgroundColor: theme.page, borderColor: theme.line }]}
            value={draft}
            onChangeText={setDraft}
            placeholder="Reply"
            placeholderTextColor={theme.faint}
            multiline
            maxLength={2000}
          />
          <Pressable
            onPress={send}
            disabled={!draft.trim()}
            accessibilityRole="button"
            accessibilityLabel="Send"
            style={[styles.send, { backgroundColor: theme.accent, opacity: draft.trim() ? 1 : 0.4 }]}
          >
            <Text style={[styles.sendText, { color: theme.onAccent }]}>Send</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: 14, gap: 8 },
  bubble: { maxWidth: "82%", paddingHorizontal: 13, paddingVertical: 9, borderRadius: 18 },
  text: { fontSize: 15, lineHeight: 21 },
  time: { fontSize: 11, marginTop: 3, opacity: 0.7 },
  error: { paddingHorizontal: 16, paddingBottom: 6, fontSize: 13 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 10, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, maxHeight: 120, minHeight: 44, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 22, borderWidth: 1, fontSize: 15 },
  send: { height: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  sendText: { fontSize: 15, fontWeight: "700" },
});
