import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { Book, ChatSession } from "../api/types";
import { useAuth } from "../context/AuthContext";
import { formatShortDate } from "../lib/format";
import { COLORS, fontSize, radius, spacing } from "../theme/tokens";

interface ThreadItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  selectedText?: string | null;
}

const QUICK_STARTERS = [
  "推荐一本适合周末安静阅读的经典",
  "帮我梳理儒家与道家思想的核心差异",
  "如何写更有深度的读书批注？",
] as const;

export default function AiChatScreen() {
  const { client, authState } = useAuth();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | undefined>(undefined);
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [messages, setMessages] = useState<ThreadItem[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);

  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [bookModalOpen, setBookModalOpen] = useState(false);

  const loadMeta = useCallback(async () => {
    if (!client || !authState) return;
    try {
      const [sessionsRes, booksRes] = await Promise.all([
        client.getChatSessions(authState.userId),
        client.getBooks(authState.userId),
      ]);
      setSessions(sessionsRes.sessions);
      setBooks(booksRes.books);
    } catch {
      // Allow composing even if metadata fails transiently
    }
  }, [authState, client]);

  useFocusEffect(
    useCallback(() => {
      void loadMeta();
    }, [loadMeta]),
  );

  const booksRef = useRef<Book[]>(books);
  booksRef.current = books;

  useEffect(() => {
    if (!activeSessionId || !client) return;
    let active = true;
    setLoadingThread(true);
    void client
      .getChatMessages(activeSessionId)
      .then((res) => {
        if (!active) return;
        setMessages(
          res.messages.map((m) => ({
            id: m.id,
            role: m.role === "user" ? "user" : "assistant",
            content: m.content,
            selectedText: m.selected_text,
          })),
        );
        if (res.book_id) {
          const found = booksRef.current.find((b) => b.id === res.book_id) ?? null;
          setSelectedBook(found);
        }
      })
      .catch(() => {
        // Keep current view
      })
      .finally(() => {
        if (active) setLoadingThread(false);
      });
    return () => {
      active = false;
    };
  }, [activeSessionId, client]);

  function startNewChat() {
    setActiveSessionId(undefined);
    setMessages([]);
    setSessionModalOpen(false);
  }

  async function handleDeleteSession(id: string) {
    if (!client) return;
    try {
      await client.deleteChatSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSessionId === id) {
        setActiveSessionId(undefined);
        setMessages([]);
      }
    } catch (err) {
      Alert.alert("删除失败", err instanceof Error ? err.message : "请稍后重试");
    }
  }

  async function handleSend(textOverride?: string) {
    if (!client || !authState) return;
    const text = (textOverride ?? input).trim();
    if (!text) return;

    setInput("");
    const localUserId = `u-${Date.now()}`;
    setMessages((prev) => [...prev, { id: localUserId, role: "user", content: text }]);
    setSending(true);
    try {
      const res = await client.chat({
        message: text,
        user_id: authState.userId,
        session_id: activeSessionId,
        book_id: selectedBook?.id,
        book_context: selectedBook?.title,
      });
      if (res.session_id) {
        setActiveSessionId(res.session_id);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: res.message_id ?? `a-${Date.now()}`,
          role: "assistant",
          content: res.response,
        },
      ]);
      void loadMeta();
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `发送失败：${err instanceof Error ? err.message : "请检查 AI 模型配置"}`,
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={80}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.title}>AI 伴读</Text>
          <Pressable style={styles.bookChip} onPress={() => setBookModalOpen(true)}>
            <Text style={styles.bookChipText} numberOfLines={1}>
              {selectedBook ? `《${selectedBook.title}》` : "通用共读"} ▾
            </Text>
          </Pressable>
        </View>
        <View style={styles.headerActions}>
          <Pressable style={styles.headerBtn} onPress={() => setSessionModalOpen(true)}>
            <Text style={styles.headerBtnText}>会话 ({sessions.length})</Text>
          </Pressable>
          <Pressable style={styles.newBtn} onPress={startNewChat}>
            <Text style={styles.newBtnText}>+ 新对话</Text>
          </Pressable>
        </View>
      </View>

      {loadingThread ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.warmRed} />
        </View>
      ) : (
        <FlatList
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.thread}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>与书友AI共话书卷</Text>
              <Text style={styles.emptySub}>可选择一本书作为上下文，或点击下方话题开启对话。</Text>
              <View style={styles.starters}>
                {QUICK_STARTERS.map((prompt) => (
                  <Pressable
                    key={prompt}
                    style={styles.starterCard}
                    onPress={() => {
                      void handleSend(prompt);
                    }}
                  >
                    <Text style={styles.starterText}>{prompt}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          }
          renderItem={({ item }) => (
            <View
              style={[
                styles.bubble,
                item.role === "user" ? styles.userBubble : styles.assistantBubble,
              ]}
            >
              {item.selectedText ? (
                <Text style={styles.quoteNote} numberOfLines={2}>
                  引用：{item.selectedText}
                </Text>
              ) : null}
              <Text
                style={[
                  styles.bubbleText,
                  item.role === "user" && { color: "#FFFFFF" },
                ]}
              >
                {item.content}
              </Text>
            </View>
          )}
          ListFooterComponent={
            sending ? (
              <View style={styles.thinkingRow}>
                <ActivityIndicator size="small" color={COLORS.warmRed} />
                <Text style={styles.thinkingText}>正在斟酌回复…</Text>
              </View>
            ) : null
          }
        />
      )}

      <View style={styles.composer}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="输入问题或读书感想…"
          placeholderTextColor={COLORS.inkSubtle}
          style={styles.input}
          multiline
        />
        <Pressable
          style={[styles.sendBtn, sending && styles.btnDisabled]}
          onPress={() => {
            void handleSend();
          }}
          disabled={sending}
        >
          <Text style={styles.sendText}>发送</Text>
        </Pressable>
      </View>

      {/* Sessions modal */}
      <Modal
        visible={sessionModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSessionModalOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>历史会话</Text>
              <Pressable onPress={() => setSessionModalOpen(false)}>
                <Text style={styles.closeText}>关闭</Text>
              </Pressable>
            </View>
            <ScrollView>
              {sessions.length === 0 ? (
                <Text style={styles.emptySheet}>暂无历史对话</Text>
              ) : (
                sessions.map((s) => (
                  <View key={s.id} style={styles.sessionRow}>
                    <Pressable
                      style={styles.sessionMain}
                      onPress={() => {
                        setActiveSessionId(s.id);
                        setSessionModalOpen(false);
                      }}
                    >
                      <Text style={styles.sessionTitle} numberOfLines={1}>
                        {s.title}
                      </Text>
                      <Text style={styles.sessionMeta}>
                        {s.book_title ? `《${s.book_title}》 · ` : ""}
                        {s.message_count} 条 · {formatShortDate(s.updated_at)}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        void handleDeleteSession(s.id);
                      }}
                    >
                      <Text style={styles.deleteText}>删除</Text>
                    </Pressable>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Book context picker modal */}
      <Modal
        visible={bookModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setBookModalOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>选择伴读书籍上下文</Text>
              <Pressable onPress={() => setBookModalOpen(false)}>
                <Text style={styles.closeText}>关闭</Text>
              </Pressable>
            </View>
            <ScrollView>
              <Pressable
                style={styles.bookRow}
                onPress={() => {
                  setSelectedBook(null);
                  setBookModalOpen(false);
                }}
              >
                <Text style={styles.bookRowTitle}>通用共读（不绑定书籍）</Text>
              </Pressable>
              {books.map((book) => (
                <Pressable
                  key={book.id}
                  style={styles.bookRow}
                  onPress={() => {
                    setSelectedBook(book);
                    setBookModalOpen(false);
                  }}
                >
                  <Text style={styles.bookRowTitle} numberOfLines={1}>
                    《{book.title}》
                  </Text>
                  <Text style={styles.bookRowAuthor}>{book.author || "佚名"}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.xuanPaper,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  headerLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginRight: spacing.sm,
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: "700",
    color: COLORS.inkDark,
  },
  bookChip: {
    backgroundColor: COLORS.xuanSurface,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    maxWidth: 130,
  },
  bookChipText: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
  },
  headerActions: {
    flexDirection: "row",
    gap: spacing.xs + 2,
  },
  headerBtn: {
    backgroundColor: COLORS.cardWhite,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
  },
  headerBtnText: {
    fontSize: fontSize.xs,
    color: COLORS.inkDark,
  },
  newBtn: {
    backgroundColor: COLORS.warmRed,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
  },
  newBtnText: {
    fontSize: fontSize.xs,
    color: "#FFFFFF",
    fontWeight: "600",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  thread: {
    padding: spacing.lg,
    flexGrow: 1,
  },
  emptyBox: {
    paddingVertical: spacing.xxl,
    alignItems: "center",
  },
  emptyTitle: {
    fontSize: fontSize.lg,
    fontWeight: "700",
    color: COLORS.inkDark,
    marginBottom: spacing.xs,
  },
  emptySub: {
    fontSize: fontSize.sm,
    color: COLORS.inkMuted,
    textAlign: "center",
    marginBottom: spacing.xl,
  },
  starters: {
    width: "100%",
    gap: spacing.sm,
  },
  starterCard: {
    backgroundColor: COLORS.cardWhite,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  starterText: {
    fontSize: fontSize.sm,
    color: COLORS.inkDark,
  },
  bubble: {
    maxWidth: "85%",
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  userBubble: {
    alignSelf: "flex-end",
    backgroundColor: COLORS.warmRed,
  },
  assistantBubble: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.cardWhite,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  quoteNote: {
    fontSize: fontSize.xs,
    color: "rgba(255,255,255,0.8)",
    marginBottom: 4,
  },
  bubbleText: {
    fontSize: fontSize.base,
    color: COLORS.inkDark,
    lineHeight: 22,
  },
  thinkingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  thinkingText: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
  },
  composer: {
    flexDirection: "row",
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.cardWhite,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.xuanPaper,
    borderWidth: 1,
    borderColor: COLORS.borderMedium,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    maxHeight: 100,
    fontSize: fontSize.base,
    color: COLORS.inkDark,
  },
  sendBtn: {
    backgroundColor: COLORS.warmRed,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  btnDisabled: {
    opacity: 0.6,
  },
  sendText: {
    color: "#FFFFFF",
    fontWeight: "600",
  },
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: COLORS.xuanPaper,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xl,
    maxHeight: "72%",
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.md,
  },
  sheetTitle: {
    fontSize: fontSize.md,
    fontWeight: "700",
    color: COLORS.inkDark,
  },
  closeText: {
    color: COLORS.warmRed,
    fontSize: fontSize.sm,
    fontWeight: "600",
  },
  emptySheet: {
    textAlign: "center",
    color: COLORS.inkMuted,
    paddingVertical: spacing.xl,
  },
  sessionRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  sessionMain: {
    flex: 1,
    marginRight: spacing.md,
  },
  sessionTitle: {
    fontSize: fontSize.base,
    color: COLORS.inkDark,
    fontWeight: "600",
  },
  sessionMeta: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
    marginTop: 2,
  },
  deleteText: {
    color: COLORS.danger,
    fontSize: fontSize.xs,
  },
  bookRow: {
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  bookRowTitle: {
    fontSize: fontSize.base,
    color: COLORS.inkDark,
    fontWeight: "600",
  },
  bookRowAuthor: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
    marginTop: 2,
  },
});
