import { useCallback, useMemo, useState } from "react";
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
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { Book, CurrentBookResponse } from "../api/types";
import { useAuth } from "../context/AuthContext";
import { formatBytes, getBookCoverColor } from "../lib/format";
import type { RootStackParamList } from "../navigation/types";
import { COLORS, fontSize, radius, spacing } from "../theme/tokens";

type StatusFilter = "all" | "reading" | "unread" | "finished";

const STATUS_FILTERS: ReadonlyArray<{ key: StatusFilter; label: string }> = [
  { key: "all", label: "全部" },
  { key: "reading", label: "在读" },
  { key: "unread", label: "未读" },
  { key: "finished", label: "已读完" },
];

export default function BookshelfScreen() {
  const { client, authState } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [books, setBooks] = useState<Book[]>([]);
  const [currentBook, setCurrentBook] = useState<CurrentBookResponse | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBooks = useCallback(
    async (isRefresh = false) => {
      if (!client || !authState) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [booksRes, currentRes] = await Promise.all([
          client.getBooks(authState.userId),
          client.getCurrentBook(authState.userId),
        ]);
        setBooks(booksRes.books);
        setCurrentBook(currentRes);
      } catch (err) {
        setError(err instanceof Error ? err.message : "加载书架失败");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authState, client],
  );

  useFocusEffect(
    useCallback(() => {
      void loadBooks(false);
    }, [loadBooks]),
  );

  const continueBook = useMemo(() => {
    if (!currentBook?.book_id) return null;
    return books.find((b) => b.id === currentBook.book_id) ?? null;
  }, [books, currentBook]);

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return books.filter((book) => {
      if (statusFilter === "reading" && !(book.progress > 0 && book.progress < 100)) {
        return false;
      }
      if (statusFilter === "unread" && book.progress > 0) {
        return false;
      }
      if (statusFilter === "finished" && book.progress < 100) {
        return false;
      }
      if (!q) return true;
      return (
        book.title.toLowerCase().includes(q) || book.author.toLowerCase().includes(q)
      );
    });
  }, [books, search, statusFilter]);

  async function handleUpload() {
    if (!client || !authState) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["text/plain", "application/epub+zip", "application/pdf", "*/*"],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      setUploading(true);
      const base64 = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await client.uploadBook({
        user_id: authState.userId,
        filename: asset.name,
        content: base64,
      });
      Alert.alert("上传成功", `《${asset.name}》已加入书架`);
      await loadBooks(false);
    } catch (err) {
      Alert.alert("上传失败", err instanceof Error ? err.message : "请确认文件格式受支持");
    } finally {
      setUploading(false);
    }
  }

  function confirmDelete(book: Book) {
    if (!client) return;
    Alert.alert("移出书架", `确定删除《${book.title}》吗？`, [
      { text: "取消", style: "cancel" },
      {
        text: "删除",
        style: "destructive",
        onPress: () => {
          void (async () => {
            try {
              await client.deleteBook(book.id);
              await loadBooks(false);
            } catch (err) {
              Alert.alert("删除失败", err instanceof Error ? err.message : "请稍后重试");
            }
          })();
        },
      },
    ]);
  }

  function openReader(book: Book) {
    navigation.navigate("Reader", {
      bookId: book.id,
      title: book.title,
      initialPage: book.current_page ?? 0,
    });
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>我的书架</Text>
          <Text style={styles.subtitle}>共 {books.length} 册藏书</Text>
        </View>
        <Pressable
          style={[styles.uploadButton, uploading && styles.buttonDisabled]}
          onPress={() => {
            void handleUpload();
          }}
          disabled={uploading}
        >
          {uploading ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.uploadButtonText}>+ 导入</Text>
          )}
        </Pressable>
      </View>

      {continueBook ? (
        <Pressable style={styles.continueCard} onPress={() => openReader(continueBook)}>
          <View style={styles.continueMeta}>
            <Text style={styles.continueLabel}>继续阅读</Text>
            <Text style={styles.continueTitle} numberOfLines={1}>
              《{continueBook.title}》
            </Text>
            <Text style={styles.continueSub} numberOfLines={1}>
              {continueBook.author || "佚名"} · 进度 {continueBook.progress}%
            </Text>
          </View>
          <View style={styles.continueAction}>
            <Text style={styles.continueActionText}>续读</Text>
          </View>
        </Pressable>
      ) : null}

      <View style={styles.controls}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="搜索书名或作者"
          placeholderTextColor={COLORS.inkSubtle}
          style={styles.searchInput}
        />
        <View style={styles.filterRow}>
          {STATUS_FILTERS.map((item) => {
            const active = statusFilter === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setStatusFilter(item.key)}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {item.label}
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
          data={filteredBooks}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void loadBooks(true);
              }}
              tintColor={COLORS.warmRed}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>书架暂无匹配藏书</Text>
              <Text style={styles.emptySub}>可点击右上角「导入」或前往「公版」添加经典。</Text>
            </View>
          }
          renderItem={({ item }) => {
            const [primaryColor] = getBookCoverColor(item.title);
            const sizeLabel = formatBytes(item.file_size);
            return (
              <Pressable
                style={styles.bookCard}
                onPress={() => openReader(item)}
                onLongPress={() => confirmDelete(item)}
              >
                <View style={[styles.cover, { backgroundColor: primaryColor }]}>
                  <Text style={styles.coverText} numberOfLines={3}>
                    {item.title}
                  </Text>
                </View>
                <View style={styles.bookInfo}>
                  <Text style={styles.bookTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.bookAuthor} numberOfLines={1}>
                    {item.author || "佚名"}
                  </Text>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaTag}>
                      {(item.file_type ?? "TXT").toUpperCase()}
                    </Text>
                    {sizeLabel ? <Text style={styles.metaText}>{sizeLabel}</Text> : null}
                    <Text style={styles.metaText}>
                      {item.progress >= 100
                        ? "已读完"
                        : item.progress > 0
                          ? `已读 ${item.progress}%`
                          : "未读"}
                    </Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${Math.min(100, Math.max(0, item.progress))}%` },
                      ]}
                    />
                  </View>
                </View>
              </Pressable>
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
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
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
  uploadButton: {
    backgroundColor: COLORS.warmRed,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  uploadButtonText: {
    color: "#FFFFFF",
    fontSize: fontSize.sm,
    fontWeight: "600",
  },
  continueCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: spacing.xl,
    marginBottom: spacing.md,
    backgroundColor: COLORS.inkDark,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  continueMeta: {
    flex: 1,
    marginRight: spacing.md,
  },
  continueLabel: {
    fontSize: fontSize.xs,
    color: "#E0C9B0",
    marginBottom: 4,
  },
  continueTitle: {
    fontSize: fontSize.md,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  continueSub: {
    fontSize: fontSize.xs,
    color: "rgba(255,255,255,0.72)",
    marginTop: 4,
  },
  continueAction: {
    backgroundColor: COLORS.warmRed,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
  },
  continueActionText: {
    color: "#FFFFFF",
    fontSize: fontSize.sm,
    fontWeight: "600",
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
    backgroundColor: COLORS.warmRed,
  },
  filterText: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
  },
  filterTextActive: {
    color: "#FFFFFF",
    fontWeight: "600",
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
  bookCard: {
    flexDirection: "row",
    backgroundColor: COLORS.cardWhite,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: spacing.md,
  },
  cover: {
    width: 64,
    height: 88,
    borderRadius: radius.sm,
    padding: spacing.sm,
    justifyContent: "center",
  },
  coverText: {
    color: "#FFFFFF",
    fontSize: fontSize.xs,
    fontWeight: "700",
    lineHeight: 16,
  },
  bookInfo: {
    flex: 1,
    justifyContent: "space-between",
  },
  bookTitle: {
    fontSize: fontSize.md,
    fontWeight: "700",
    color: COLORS.inkDark,
  },
  bookAuthor: {
    fontSize: fontSize.sm,
    color: COLORS.inkMuted,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  metaTag: {
    fontSize: 10,
    fontWeight: "700",
    color: COLORS.warmRed,
    backgroundColor: COLORS.warmRedLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  metaText: {
    fontSize: fontSize.xs,
    color: COLORS.inkSubtle,
  },
  progressTrack: {
    height: 4,
    backgroundColor: COLORS.xuanSurface,
    borderRadius: 2,
    marginTop: spacing.sm,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: COLORS.warmRed,
    borderRadius: 2,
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
