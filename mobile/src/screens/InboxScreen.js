import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { db } from "../firebase";
import { formatClock } from "../theme";
import { Header, Screen } from "../ui";

export default function InboxScreen({ theme, onOpen, onSignOut, notificationsOff, fullScreenOff, onAllowFullScreen }) {
  const [conversations, setConversations] = useState(null);

  useEffect(() => {
    const recent = query(collection(db, "conversations"), orderBy("updatedAt", "desc"), limit(100));
    return onSnapshot(recent, (snap) => {
      setConversations(snap.docs.map((item) => {
        const data = item.data({ serverTimestamps: "estimate" });
        return { id: item.id, ...data, updatedAt: data.updatedAt?.toDate?.() };
      }));
    }, () => setConversations([]));
  }, []);

  return (
    <Screen theme={theme}>
      <Header
        theme={theme}
        title="Inbox"
        subtitle="Messages and calls from your website"
        right={<Pressable onPress={onSignOut} hitSlop={10}><Text style={{ color: theme.faint, fontSize: 14 }}>Sign out</Text></Pressable>}
      />
      {notificationsOff ? (
        <Text style={[styles.banner, { backgroundColor: theme.accentSoft, color: theme.ink }]}>
          Notifications are off, so you only see messages while this app is open.
        </Text>
      ) : null}
      {!notificationsOff && fullScreenOff ? (
        <Pressable onPress={onAllowFullScreen}>
          <Text style={[styles.banner, { backgroundColor: theme.accentSoft, color: theme.ink }]}>
            Calls can't ring full screen yet. Tap to allow full-screen notifications for this app.
          </Text>
        </Pressable>
      ) : null}
      <FlatList
        data={conversations || []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={conversations?.length ? null : styles.emptyWrap}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: theme.faint }]}>
            {conversations ? "No conversations yet. When someone uses the chat button on your site, it shows up here." : "Loading"}
          </Text>
        }
        renderItem={({ item }) => {
          const unread = item.ownerUnread > 0;
          const preview = item.lastMessage
            ? `${item.lastSender === "owner" ? "You: " : ""}${item.lastMessage}`
            : "Started a call";
          return (
            <Pressable
              onPress={() => onOpen(item.id)}
              style={({ pressed }) => [styles.row, { borderBottomColor: theme.line, backgroundColor: pressed ? theme.muted : "transparent" }]}
            >
              <View style={[styles.avatar, { backgroundColor: theme.accentSoft }]}>
                <Text style={[styles.initial, { color: theme.accent }]}>{(item.visitorName || "?").slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={styles.rowText}>
                <View style={styles.rowTop}>
                  <Text style={[styles.name, { color: theme.ink, fontWeight: unread ? "800" : "600" }]} numberOfLines={1}>{item.visitorName || "Visitor"}</Text>
                  <Text style={[styles.time, { color: unread ? theme.accent : theme.faint }]}>{formatClock(item.updatedAt)}</Text>
                </View>
                <View style={styles.rowTop}>
                  <Text style={[styles.preview, { color: unread ? theme.ink : theme.soft }]} numberOfLines={1}>{preview}</Text>
                  {unread ? (
                    <View style={[styles.badge, { backgroundColor: theme.accent }]}>
                      <Text style={[styles.badgeText, { color: theme.onAccent }]}>{item.ownerUnread > 9 ? "9+" : item.ownerUnread}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: { margin: 12, padding: 12, borderRadius: 12, fontSize: 14, lineHeight: 20 },
  emptyWrap: { flexGrow: 1, justifyContent: "center", padding: 32 },
  empty: { fontSize: 15, lineHeight: 22, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  initial: { fontSize: 18, fontWeight: "700" },
  rowText: { flex: 1, gap: 3 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, fontSize: 16 },
  time: { fontSize: 12 },
  preview: { flex: 1, fontSize: 14 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  badgeText: { fontSize: 11, fontWeight: "800" },
});
