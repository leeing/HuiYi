import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { Highlight } from "../api/types";
import { useAuth } from "../context/AuthContext";
import type { RootStackParamList } from "../navigation/types";
import {
  COLORS,
  fontSize,
  getHighlightStyle,
  HIGHLIGHT_COLOR_KEYS,
  HIGHLIGHT_COLORS,
  radius,
  spacing,
} from "../theme/tokens";

export default function NotesScreen() {
  const { client, authState } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [notes, setNotes] = useState<Highlight[]>([]);
  const [colorFilter, setColorFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const colorFilterRef = useRef(colorFilter);
  const searchRef = useRef(search);
  colorFilterRef.current = colorFilter;
  searchRef.current = search;

  const loadNotes = useCallback(
    async (isRefresh = false, colorOverride?: string, queryOverride?: string) => {
      if (!client || !authState) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const activeColor = colorOverride ?? colorFilterRef.current;
        const activeQ = (queryOverride ?? searchRef.current).trim();
        const res = await client.getHighlights(authState.userId, {
          color: activeColor === "all" ? undefined : activeColor,
          q: activeQ || undefined,
        });
        setNotes(res.highlights);
      } catch (err) {
        setError(err instanceof Error ? err.message : "加载笔记失败");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authState, client],
  );

  useFocusEffect(
    useCallback(() => {
      void loadNotes(false);
    }, [loadNotes]),
  );

  async function handleSaveNote(item: Highlight) {
    if (!client) return;
    setSavingId(item.id);
    try {
      const updated = await client.updateHighlight(item.id, { note: draftNote.trim() });
      setNotes((prev) => prev.map((n) => (n.id === item.id ? updated : n)));
      setEditingId(null);
    } catch (err) {
      Alert.alert("更新失败", err instanceof Error ? err.message : "请稍后重试");
    } finally {
      setSavingId(null);
    }
  }

  function confirmDelete(item: Highlight) {
    if (!client) return;
    Alert.alert("删除笔记", "确定删除这条划线与批注吗？", [
      { text: "取消", style: "cancel" },
      {
        text: "删除",
        style: "destructive",
        onPress: () => {
          void (async () => {
            try {
              await client.deleteHighlight(item.id);
              setNotes((prev) => prev.filter((n) => n.id !== item.id));
            } catch (err) {
              Alert.alert("删除失败", err instanceof Error ? err.message : "请稍后重试");
            }
          })();
        },
      },
    ]);
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>划线与笔记</Text>
        <Text style={styles.subtitle}>共 {notes.length} 条会意摘录</Text>
      </View>

      <View style={styles.controls}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={() => {
            void loadNotes(false, colorFilter, search);
          }}
          placeholder="搜索摘录、批注或书名"
          placeholderTextColor={COLORS.inkSubtle}
          returnKeyType="search"
          style={styles.searchInput}
        />

        <View style={styles.filterRow}>
          <Pressable
            style={[styles.filterChip, colorFilter === "all" && styles.filterChipActive]}
            onPress={() => {
              setColorFilter("all");
              void loadNotes(false, "all", search);
            }}
          >
            <Text style={[styles.filterText, colorFilter === "all" && styles.filterTextActive]}>
              全部
            </Text>
          </Pressable>
          {HIGHLIGHT_COLOR_KEYS.map((key) => {
            const meta = HIGHLIGHT_COLORS[key];
            const active = colorFilter === key;
            return (
              <Pressable
                key={key}
                style={[
                  styles.filterChip,
                  { backgroundColor: active ? meta.swatch : meta.tint },
                ]}
                onPress={() => {
                  setColorFilter(key);
                  void loadNotes(false, key, search);
                }}
              >
                <Text style={[styles.filterText, { color: active ? "#FFFFFF" : meta.text }]}>
                  {meta.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.warmRed} />
        </View>
      ) : (
        <FlatList
          data={notes}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void loadNotes(true);
              }}
              tintColor={COLORS.warmRed}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>暂无笔记</Text>
              <Text style={styles.emptySub}>在阅读器中点击「笔记」即可摘录句子并写下批注。</Text>
            </View>
          }
          renderItem={({ item }) => {
            const colorStyle = getHighlightStyle(item.color);
            const isEditing = editingId === item.id;
            return (
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.bookMeta} numberOfLines={1}>
                    《{item.book_title}》{item.chapter_title ? ` · ${item.chapter_title}` : ""}
                  </Text>
                  <Text style={[styles.pageTag, { color: colorStyle.text, backgroundColor: colorStyle.tint }]}>
                    第 {item.page_index + 1} 页
                  </Text>
                </View>

                <View style={[styles.quoteBlock, { borderLeftColor: colorStyle.swatch, backgroundColor: colorStyle.tint }]}>
                  <Text style={styles.quoteText}>{item.selected_text}</Text>
                </View>

                {isEditing ? (
                  <View style={styles.editBox}>
                    <TextInput
                      value={draftNote}
                      onChangeText={setDraftNote}
                      multiline
                      placeholder="写下你的批注…"
                      placeholderTextColor={COLORS.inkSubtle}
                      style={styles.noteInput}
                    />
                    <View style={styles.editActions}>
                      <Pressable onPress={() => setEditingId(null)}>
                        <Text style={styles.cancelText}>取消</Text>
                      </Pressable>
                      <Pressable
                        style={styles.saveChip}
                        onPress={() => {
                          void handleSaveNote(item);
                        }}
                        disabled={savingId === item.id}
                      >
                        <Text style={styles.saveChipText}>
                          {savingId === item.id ? "保存中…" : "保存"}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : item.note ? (
                  <Text style={styles.noteText}>{item.note}</Text>
                ) : null}

                <View style={styles.actions}>
                  <Pressable
                    onPress={() =>
                      navigation.navigate("Reader", {
                        bookId: item.book_id,
                        title: item.book_title,
                        initialPage: item.page_index,
                      })
                    }
                  >
                    <Text style={styles.actionPrimary}>跳回阅读</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setEditingId(item.id);
                      setDraftNote(item.note);
                    }}
                  >
                    <Text style={styles.actionMuted}>{item.note ? "编辑批注" : "添加批注"}</Text>
                  </Pressable>
                  <Pressable onPress={() => confirmDelete(item)}>
                    <Text style={styles.actionDanger}>删除</Text>
                  </Pressable>
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.xuanPaper,
  },
  header: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  title: {
    fontSize: fontSize.xl,
    fontWeight: "700",
    color: COLORS.inkDark,
  },
  subtitle: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
    marginTop: 2,
  },
  controls: {
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.sm,
  },
  searchInput: {
    backgroundColor: COLORS.cardWhite,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontSize: fontSize.base,
    color: COLORS.inkDark,
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    backgroundColor: COLORS.xuanSurface,
  },
  filterChipActive: {
    backgroundColor: COLORS.inkDark,
  },
  filterText: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
    fontWeight: "500",
  },
  filterTextActive: {
    color: "#FFFFFF",
  },
  errorBox: {
    marginHorizontal: spacing.xl,
    marginBottom: spacing.sm,
    backgroundColor: COLORS.warmRedLight,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: fontSize.sm,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  listContent: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  card: {
    backgroundColor: COLORS.cardWhite,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  bookMeta: {
    fontSize: fontSize.xs,
    fontWeight: "600",
    color: COLORS.inkMuted,
    flex: 1,
  },
  pageTag: {
    fontSize: 10,
    fontWeight: "600",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  quoteBlock: {
    borderLeftWidth: 3,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.xs,
  },
  quoteText: {
    fontSize: fontSize.base,
    color: COLORS.inkDark,
    lineHeight: 22,
  },
  noteText: {
    marginTop: spacing.sm,
    fontSize: fontSize.sm,
    color: COLORS.inkMuted,
    lineHeight: 20,
  },
  editBox: {
    marginTop: spacing.sm,
  },
  noteInput: {
    backgroundColor: COLORS.xuanPaper,
    borderWidth: 1,
    borderColor: COLORS.borderMedium,
    borderRadius: radius.sm,
    padding: spacing.sm,
    minHeight: 60,
    textAlignVertical: "top",
    color: COLORS.inkDark,
    fontSize: fontSize.sm,
  },
  editActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  cancelText: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
  },
  saveChip: {
    backgroundColor: COLORS.warmRed,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
  },
  saveChipText: {
    color: "#FFFFFF",
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
  actions: {
    flexDirection: "row",
    gap: spacing.lg,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  actionPrimary: {
    fontSize: fontSize.xs,
    color: COLORS.warmRed,
    fontWeight: "600",
  },
  actionMuted: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
  },
  actionDanger: {
    fontSize: fontSize.xs,
    color: COLORS.danger,
  },
  emptyBox: {
    alignItems: "center",
    paddingVertical: spacing.xxxl,
  },
  emptyTitle: {
    fontSize: fontSize.md,
    fontWeight: "600",
    color: COLORS.inkDark,
    marginBottom: spacing.xs,
  },
  emptySub: {
    fontSize: fontSize.sm,
    color: COLORS.inkMuted,
    textAlign: "center",
  },
});
