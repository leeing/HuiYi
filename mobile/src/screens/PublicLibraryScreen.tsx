import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { PublicBookItem } from "../api/types";
import { useAuth } from "../context/AuthContext";
import { formatWordCount, getBookCoverColor } from "../lib/format";
import type { RootStackParamList } from "../navigation/types";
import { COLORS, fontSize, radius, spacing } from "../theme/tokens";

export default function PublicLibraryScreen() {
  const { client, authState } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [books, setBooks] = useState<PublicBookItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>("全部");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [addingSlug, setAddingSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const categoryRef = useRef(activeCategory);
  const searchRef = useRef(search);
  categoryRef.current = activeCategory;
  searchRef.current = search;

  const loadLibrary = useCallback(
    async (isRefresh = false, categoryOverride?: string, queryOverride?: string) => {
      if (!client || !authState) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const chosenCategory = categoryOverride ?? categoryRef.current;
        const categoryParam = chosenCategory === "全部" ? undefined : chosenCategory;
        const qParam = (queryOverride ?? searchRef.current).trim() || undefined;
        const res = await client.getPublicLibrary({
          userId: authState.userId,
          category: categoryParam,
          q: qParam,
        });
        setBooks(res.books);
        setCategories(res.categories);
      } catch (err) {
        setError(err instanceof Error ? err.message : "加载公版书库失败");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authState, client],
  );

  useFocusEffect(
    useCallback(() => {
      void loadLibrary(false);
    }, [loadLibrary]),
  );

  async function handleAdd(item: PublicBookItem) {
    if (!client || !authState) return;
    if (item.already_in_shelf && item.shelf_book_id) {
      navigation.navigate("Reader", { bookId: item.shelf_book_id, title: item.title });
      return;
    }
    setAddingSlug(item.slug);
    try {
      const res = await client.addPublicBook(item.slug, { user_id: authState.userId });
      setBooks((prev) =>
        prev.map((b) =>
          b.slug === item.slug
            ? { ...b, already_in_shelf: true, shelf_book_id: res.book_id }
            : b,
        ),
      );
      Alert.alert(
        res.already_existed ? "已在书架" : "已加入书架",
        `《${item.title}》${res.already_existed ? "已经在你的书架中" : "已成功收入书架"}`,
      );
    } catch (err) {
      Alert.alert("添加失败", err instanceof Error ? err.message : "请稍后重试");
    } finally {
      setAddingSlug(null);
    }
  }

  const allCategories = ["全部", ...categories];

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>公版经典书库</Text>
        <Text style={styles.subtitle}>精选传世公版名著，一键收入私人书架</Text>
      </View>

      <View style={styles.controls}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={() => {
            void loadLibrary(false, activeCategory, search);
          }}
          placeholder="搜索书名、作者或简介"
          placeholderTextColor={COLORS.inkSubtle}
          returnKeyType="search"
          style={styles.searchInput}
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.catRow}>
            {allCategories.map((cat) => {
              const active = activeCategory === cat;
              return (
                <Pressable
                  key={cat}
                  style={[styles.catChip, active && styles.catChipActive]}
                  onPress={() => {
                    setActiveCategory(cat);
                    void loadLibrary(false, cat, search);
                  }}
                >
                  <Text style={[styles.catText, active && styles.catTextActive]}>{cat}</Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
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
          data={books}
          keyExtractor={(item) => item.slug}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void loadLibrary(true);
              }}
              tintColor={COLORS.warmRed}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>未找到符合条件的公版书籍</Text>
            </View>
          }
          renderItem={({ item }) => {
            const [primaryColor] = getBookCoverColor(item.title);
            const busy = addingSlug === item.slug;
            return (
              <View style={styles.card}>
                <View style={[styles.cover, { backgroundColor: primaryColor }]}>
                  <Text style={styles.coverText} numberOfLines={3}>
                    {item.title}
                  </Text>
                </View>
                <View style={styles.info}>
                  <View style={styles.titleRow}>
                    <Text style={styles.bookTitle} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={styles.catBadge}>{item.category}</Text>
                  </View>
                  <Text style={styles.authorText}>
                    {item.author} · {item.era} · {formatWordCount(item.word_count)}
                  </Text>
                  <Text style={styles.desc} numberOfLines={2}>
                    {item.description}
                  </Text>
                  <Pressable
                    style={[
                      styles.actionBtn,
                      item.already_in_shelf && styles.inShelfBtn,
                      busy && styles.btnDisabled,
                    ]}
                    onPress={() => {
                      void handleAdd(item);
                    }}
                    disabled={busy}
                  >
                    <Text
                      style={[
                        styles.actionBtnText,
                        item.already_in_shelf && styles.inShelfBtnText,
                      ]}
                    >
                      {busy ? "加入中…" : item.already_in_shelf ? "已在书架 · 阅读" : "+ 加入书架"}
                    </Text>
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
  catRow: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  catChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    backgroundColor: COLORS.xuanSurface,
  },
  catChipActive: {
    backgroundColor: COLORS.warmRed,
  },
  catText: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
  },
  catTextActive: {
    color: "#FFFFFF",
    fontWeight: "600",
  },
  errorBox: {
    marginHorizontal: spacing.xl,
    marginBottom: spacing.sm,
    backgroundColor: COLORS.warmRedLight,
    padding: spacing.md,
    borderRadius: radius.sm,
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
    height: 92,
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
  info: {
    flex: 1,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  bookTitle: {
    fontSize: fontSize.md,
    fontWeight: "700",
    color: COLORS.inkDark,
    flex: 1,
  },
  catBadge: {
    fontSize: 10,
    color: COLORS.inkMuted,
    backgroundColor: COLORS.xuanSurface,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  authorText: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
    marginTop: 3,
  },
  desc: {
    fontSize: fontSize.xs,
    color: COLORS.inkSubtle,
    lineHeight: 17,
    marginTop: spacing.xs + 2,
  },
  actionBtn: {
    alignSelf: "flex-start",
    marginTop: spacing.sm,
    backgroundColor: COLORS.warmRed,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
  },
  inShelfBtn: {
    backgroundColor: COLORS.xuanSurface,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  actionBtnText: {
    fontSize: fontSize.xs,
    color: "#FFFFFF",
    fontWeight: "600",
  },
  inShelfBtnText: {
    color: COLORS.inkDark,
  },
  emptyBox: {
    alignItems: "center",
    paddingVertical: spacing.xxxl,
  },
  emptyText: {
    color: COLORS.inkMuted,
    fontSize: fontSize.base,
  },
});
