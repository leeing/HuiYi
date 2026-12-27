import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { Bookmark, TocItem } from "../api/types";
import { useAuth } from "../context/AuthContext";
import {
  extractToc,
  findChapterForOffset,
  findPageForOffset,
  paginateWithOffsets,
} from "../lib/paginate";
import type { RootStackParamList } from "../navigation/types";
import {
  clampLineHeight,
  COLORS,
  DEFAULT_LINE_HEIGHT,
  DEFAULT_READER_FONT_SIZE,
  fontSize as uiFontSize,
  HIGHLIGHT_COLOR_KEYS,
  HIGHLIGHT_COLORS,
  type HighlightColorKey,
  MAX_LINE_HEIGHT,
  MAX_READER_FONT_SIZE,
  MIN_LINE_HEIGHT,
  MIN_READER_FONT_SIZE,
  radius,
  READER_THEME_KEYS,
  READER_THEMES,
  type ReaderTheme,
  spacing,
} from "../theme/tokens";

type Props = NativeStackScreenProps<RootStackParamList, "Reader">;

interface ReaderPrefs {
  theme: ReaderTheme;
  fontSize: number;
  lineHeight: number;
}

interface QuickChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
}

const PREFS_KEY = "huiyi_mobile_reader_prefs";

const DEFAULT_PREFS: ReaderPrefs = {
  theme: "sepia",
  fontSize: DEFAULT_READER_FONT_SIZE,
  lineHeight: DEFAULT_LINE_HEIGHT,
};

export default function ReaderScreen({ route, navigation }: Props) {
  const { bookId, title: initialTitle, initialPage = 0 } = route.params;
  const { client, authState } = useAuth();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const [prefs, setPrefs] = useState<ReaderPrefs>(DEFAULT_PREFS);
  const [title, setTitle] = useState(initialTitle ?? "阅读中");
  const [author, setAuthor] = useState("");
  const [content, setContent] = useState("");
  const [toc, setToc] = useState<TocItem[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [pageIndex, setPageIndex] = useState(initialPage);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tocVisible, setTocVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [highlightVisible, setHighlightVisible] = useState(false);
  const [aiVisible, setAiVisible] = useState(false);

  // Highlight form state
  const [hlExcerpt, setHlExcerpt] = useState("");
  const [hlNote, setHlNote] = useState("");
  const [hlColor, setHlColor] = useState<HighlightColorKey>("amber");
  const [hlSaving, setHlSaving] = useState(false);

  // Quick AI overlay state
  const [aiSessionId, setAiSessionId] = useState<string | undefined>(undefined);
  const [aiMessages, setAiMessages] = useState<QuickChatMsg[]>([]);
  const [aiInput, setAiInput] = useState("");
  const [aiSending, setAiSending] = useState(false);

  const pagesReadSinceHeartbeat = useRef(0);
  const initialPageApplied = useRef(false);

  // Hydrate saved reader preferences
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(PREFS_KEY).then((raw) => {
      if (!active || !raw) return;
      try {
        const parsed = JSON.parse(raw) as Partial<ReaderPrefs>;
        setPrefs({
          theme:
            parsed.theme && parsed.theme in READER_THEMES
              ? parsed.theme
              : DEFAULT_PREFS.theme,
          fontSize:
            typeof parsed.fontSize === "number"
              ? Math.min(MAX_READER_FONT_SIZE, Math.max(MIN_READER_FONT_SIZE, parsed.fontSize))
              : DEFAULT_PREFS.fontSize,
          lineHeight:
            typeof parsed.lineHeight === "number"
              ? clampLineHeight(parsed.lineHeight)
              : DEFAULT_PREFS.lineHeight,
        });
      } catch {
        // Keep defaults on corrupted JSON
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const updatePrefs = useCallback((patch: Partial<ReaderPrefs>) => {
    setPrefs((prev) => {
      const next: ReaderPrefs = {
        ...prev,
        ...patch,
        fontSize: Math.min(
          MAX_READER_FONT_SIZE,
          Math.max(MIN_READER_FONT_SIZE, patch.fontSize ?? prev.fontSize),
        ),
        lineHeight: clampLineHeight(patch.lineHeight ?? prev.lineHeight),
      };
      void AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  // Load book content and bookmarks
  useEffect(() => {
    let active = true;
    async function load() {
      if (!client || !authState) return;
      setLoading(true);
      setError(null);
      try {
        const [contentRes, bookmarkRes] = await Promise.all([
          client.getBookContent(bookId),
          client.getBookmarks(authState.userId, bookId).catch(() => ({ bookmarks: [] })),
        ]);
        if (!active) return;
        setTitle(contentRes.title);
        setAuthor(contentRes.author);
        setContent(contentRes.content);
        const resolvedToc =
          contentRes.toc && contentRes.toc.length > 0
            ? contentRes.toc
            : extractToc(contentRes.content);
        setToc(resolvedToc);
        setBookmarks(bookmarkRes.bookmarks);
        if (!initialPageApplied.current) {
          initialPageApplied.current = true;
          setPageIndex(Math.max(0, route.params.initialPage ?? contentRes.current_page ?? 0));
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "加载书籍内容失败");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [authState, bookId, client, route.params.initialPage]);

  // Estimate characters per page from screen dimensions and typography
  const charsPerPage = useMemo(() => {
    const horizontalPad = spacing.xl * 2;
    const usableWidth = Math.max(220, width - horizontalPad);
    const usableHeight = Math.max(300, height - insets.top - insets.bottom - 148);
    const charsPerLine = Math.max(10, Math.floor(usableWidth / (prefs.fontSize * 1.02)));
    const linesPerPage = Math.max(8, Math.floor(usableHeight / (prefs.fontSize * prefs.lineHeight)));
    return Math.max(160, Math.min(1200, Math.floor(charsPerLine * linesPerPage * 0.88)));
  }, [height, insets.bottom, insets.top, prefs.fontSize, prefs.lineHeight, width]);

  const pages = useMemo(
    () => paginateWithOffsets(content, charsPerPage),
    [content, charsPerPage],
  );

  const safePageIndex = Math.min(Math.max(0, pageIndex), Math.max(0, pages.length - 1));
  const currentSlice = pages[safePageIndex] ?? { text: "", startOffset: 0, endOffset: 0 };
  const progress =
    pages.length <= 1 ? 100 : Math.round(((safePageIndex + 1) / pages.length) * 100);
  const currentChapter = useMemo(
    () => findChapterForOffset(toc, currentSlice.startOffset),
    [currentSlice.startOffset, toc],
  );
  const activeBookmark = useMemo(
    () => bookmarks.find((bm) => bm.page_index === safePageIndex) ?? null,
    [bookmarks, safePageIndex],
  );

  const themeStyle = READER_THEMES[prefs.theme];

  // Sync current page progress to backend (debounced)
  useEffect(() => {
    if (!client || !authState || loading || !content) return;
    const timer = setTimeout(() => {
      void client
        .updateCurrentBook({
          user_id: authState.userId,
          book_id: bookId,
          progress,
          current_page: safePageIndex,
        })
        .catch(() => {
          // Non-blocking progress sync
        });
    }, 600);
    return () => clearTimeout(timer);
  }, [authState, bookId, client, content, loading, progress, safePageIndex]);

  // Reading activity heartbeat every 30 seconds
  useEffect(() => {
    if (!client || !authState || loading || !content) return;
    const interval = setInterval(() => {
      const readPages = pagesReadSinceHeartbeat.current;
      pagesReadSinceHeartbeat.current = 0;
      void client
        .recordReadingActivity({
          user_id: authState.userId,
          book_id: bookId,
          duration_seconds: 30,
          pages_read: readPages,
        })
        .catch(() => {
          // Non-blocking heartbeat
        });
    }, 30000);
    return () => clearInterval(interval);
  }, [authState, bookId, client, content, loading]);

  const goToPage = useCallback(
    (next: number) => {
      const clamped = Math.min(Math.max(0, next), Math.max(0, pages.length - 1));
      setPageIndex((prev) => {
        if (clamped !== prev) {
          pagesReadSinceHeartbeat.current += 1;
        }
        return clamped;
      });
    },
    [pages.length],
  );

  const goToPageRef = useRef(goToPage);
  const currentPageRef = useRef(safePageIndex);
  goToPageRef.current = goToPage;
  currentPageRef.current = safePageIndex;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          Math.abs(gesture.dx) > 24 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
        onPanResponderRelease: (_evt, gesture) => {
          if (gesture.dx < -48) {
            goToPageRef.current(currentPageRef.current + 1);
          } else if (gesture.dx > 48) {
            goToPageRef.current(currentPageRef.current - 1);
          }
        },
      }),
    [],
  );

  async function handleToggleBookmark() {
    if (!client || !authState) return;
    try {
      if (activeBookmark) {
        await client.deleteBookmark(activeBookmark.id);
        setBookmarks((prev) => prev.filter((bm) => bm.id !== activeBookmark.id));
      } else {
        const excerpt = currentSlice.text.replace(/\s+/g, " ").trim().slice(0, 60);
        const created = await client.upsertBookmark({
          user_id: authState.userId,
          book_id: bookId,
          page_index: safePageIndex,
          chapter_title: currentChapter,
          excerpt,
        });
        setBookmarks((prev) => [
          created,
          ...prev.filter((bm) => bm.page_index !== created.page_index),
        ]);
      }
    } catch (err) {
      Alert.alert("书签操作失败", err instanceof Error ? err.message : "请稍后重试");
    }
  }

  function openHighlightModal() {
    const defaultSnippet = currentSlice.text.replace(/\s+/g, " ").trim().slice(0, 80);
    setHlExcerpt(defaultSnippet);
    setHlNote("");
    setHlColor("amber");
    setHighlightVisible(true);
  }

  async function handleSaveHighlight() {
    if (!client || !authState) return;
    const trimmed = hlExcerpt.trim();
    if (!trimmed) {
      Alert.alert("请输入摘录文字");
      return;
    }
    setHlSaving(true);
    try {
      await client.createHighlight({
        user_id: authState.userId,
        book_id: bookId,
        selected_text: trimmed,
        note: hlNote.trim(),
        color: hlColor,
        page_index: safePageIndex,
        start_offset: currentSlice.startOffset,
        end_offset: currentSlice.startOffset + trimmed.length,
        chapter_title: currentChapter,
      });
      setHighlightVisible(false);
      Alert.alert("已保存", "划线与批注已加入笔记");
    } catch (err) {
      Alert.alert("保存失败", err instanceof Error ? err.message : "请稍后重试");
    } finally {
      setHlSaving(false);
    }
  }

  async function handleSendAi(prompt?: string) {
    if (!client || !authState) return;
    const text = (prompt ?? aiInput).trim();
    if (!text) return;
    setAiInput("");
    const userMsg: QuickChatMsg = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
    };
    setAiMessages((prev) => [...prev, userMsg]);
    setAiSending(true);
    try {
      const res = await client.chat({
        message: text,
        user_id: authState.userId,
        book_id: bookId,
        book_context: title,
        session_id: aiSessionId,
        selected_text: currentSlice.text.slice(0, 300),
      });
      if (res.session_id) setAiSessionId(res.session_id);
      setAiMessages((prev) => [
        ...prev,
        {
          id: res.message_id ?? `a-${Date.now()}`,
          role: "assistant",
          content: res.response,
        },
      ]);
    } catch (err) {
      setAiMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `请求失败：${err instanceof Error ? err.message : "请检查 AI 配置"}`,
        },
      ]);
    } finally {
      setAiSending(false);
    }
  }

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: themeStyle.pageBg }]}>
        <ActivityIndicator color={themeStyle.accent} size="large" />
        <Text style={[styles.loadingText, { color: themeStyle.mutedText }]}>正在展开书卷…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.center, { backgroundColor: themeStyle.pageBg, padding: spacing.xxl }]}>
        <Text style={[styles.errorText, { color: themeStyle.accent }]}>{error}</Text>
        <Pressable style={styles.retryButton} onPress={() => navigation.goBack()}>
          <Text style={styles.retryText}>返回书架</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: themeStyle.pageBg,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      {/* Top reader bar */}
      <View style={[styles.topBar, { borderBottomColor: themeStyle.border }]}>
        <Pressable onPress={() => navigation.goBack()} style={styles.topBtn}>
          <Text style={[styles.topBtnText, { color: themeStyle.text }]}>← 返回</Text>
        </Pressable>
        <View style={styles.topCenter}>
          <Text style={[styles.topTitle, { color: themeStyle.text }]} numberOfLines={1}>
            {title}
          </Text>
          {currentChapter ? (
            <Text style={[styles.topChapter, { color: themeStyle.mutedText }]} numberOfLines={1}>
              {currentChapter}
            </Text>
          ) : author ? (
            <Text style={[styles.topChapter, { color: themeStyle.mutedText }]} numberOfLines={1}>
              {author}
            </Text>
          ) : null}
        </View>
        <Pressable
          onPress={() => {
            void handleToggleBookmark();
          }}
          style={styles.topBtn}
        >
          <Text
            style={[
              styles.bookmarkLabel,
              { color: activeBookmark ? themeStyle.accent : themeStyle.mutedText },
            ]}
          >
            {activeBookmark ? "★ 已签" : "☆ 书签"}
          </Text>
        </Pressable>
      </View>

      {/* Main page content */}
      <View style={styles.pageArea} {...panResponder.panHandlers}>
        <ScrollView contentContainerStyle={styles.pageScroll}>
          <Text
            selectable
            style={[
              styles.bodyText,
              {
                color: themeStyle.text,
                fontSize: prefs.fontSize,
                lineHeight: prefs.fontSize * prefs.lineHeight,
              },
            ]}
          >
            {currentSlice.text || "（本章暂无内容）"}
          </Text>
        </ScrollView>

        <View style={styles.pageMeta}>
          <Text style={[styles.pageMetaText, { color: themeStyle.mutedText }]}>
            第 {safePageIndex + 1} / {pages.length} 页
          </Text>
          <Text style={[styles.pageMetaText, { color: themeStyle.mutedText }]}>
            {progress}%
          </Text>
        </View>
      </View>

      {/* Bottom toolbar */}
      <View
        style={[
          styles.bottomBar,
          { backgroundColor: themeStyle.surfaceBg, borderTopColor: themeStyle.border },
        ]}
      >
        <Pressable
          style={[styles.navBtn, safePageIndex === 0 && styles.navBtnDisabled]}
          onPress={() => goToPage(safePageIndex - 1)}
          disabled={safePageIndex === 0}
        >
          <Text style={[styles.navBtnText, { color: themeStyle.text }]}>上一页</Text>
        </Pressable>

        <Pressable style={styles.toolBtn} onPress={() => setTocVisible(true)}>
          <Text style={[styles.toolBtnText, { color: themeStyle.text }]}>目录</Text>
        </Pressable>

        <Pressable style={styles.toolBtn} onPress={openHighlightModal}>
          <Text style={[styles.toolBtnText, { color: themeStyle.text }]}>笔记</Text>
        </Pressable>

        <Pressable style={styles.toolBtn} onPress={() => setAiVisible(true)}>
          <Text style={[styles.toolBtnText, { color: themeStyle.accent, fontWeight: "700" }]}>
            伴读
          </Text>
        </Pressable>

        <Pressable style={styles.toolBtn} onPress={() => setSettingsVisible(true)}>
          <Text style={[styles.toolBtnText, { color: themeStyle.text }]}>外观</Text>
        </Pressable>

        <Pressable
          style={[styles.navBtn, safePageIndex >= pages.length - 1 && styles.navBtnDisabled]}
          onPress={() => goToPage(safePageIndex + 1)}
          disabled={safePageIndex >= pages.length - 1}
        >
          <Text style={[styles.navBtnText, { color: themeStyle.text }]}>下一页</Text>
        </Pressable>
      </View>

      {/* TOC & Bookmarks Modal */}
      <Modal
        visible={tocVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setTocVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, { backgroundColor: themeStyle.pageBg }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: themeStyle.text }]}>
                目录 ({toc.length}) · 书签 ({bookmarks.length})
              </Text>
              <Pressable onPress={() => setTocVisible(false)}>
                <Text style={[styles.closeText, { color: themeStyle.accent }]}>关闭</Text>
              </Pressable>
            </View>
            <ScrollView style={styles.sheetScroll}>
              {bookmarks.length > 0 ? (
                <View style={styles.tocSection}>
                  <Text style={[styles.tocGroupLabel, { color: themeStyle.mutedText }]}>
                    我的书签
                  </Text>
                  {bookmarks.map((bm) => (
                    <Pressable
                      key={bm.id}
                      style={[styles.tocRow, { borderBottomColor: themeStyle.border }]}
                      onPress={() => {
                        goToPage(bm.page_index);
                        setTocVisible(false);
                      }}
                    >
                      <Text style={[styles.tocTitle, { color: themeStyle.accent }]} numberOfLines={1}>
                        ★ 第 {bm.page_index + 1} 页 {bm.chapter_title ? `· ${bm.chapter_title}` : ""}
                      </Text>
                      {bm.excerpt ? (
                        <Text style={[styles.bmExcerpt, { color: themeStyle.mutedText }]} numberOfLines={1}>
                          {bm.excerpt}
                        </Text>
                      ) : null}
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <Text style={[styles.tocGroupLabel, { color: themeStyle.mutedText }]}>
                章节目录
              </Text>
              {toc.length === 0 ? (
                <Text style={[styles.emptySheetText, { color: themeStyle.mutedText }]}>
                  未检测到章节标题
                </Text>
              ) : (
                toc.map((item, idx) => (
                  <Pressable
                    key={`${item.title}-${item.char_offset}-${idx}`}
                    style={[
                      styles.tocRow,
                      {
                        borderBottomColor: themeStyle.border,
                        paddingLeft: spacing.md + ((item.level ?? 1) - 1) * 14,
                      },
                    ]}
                    onPress={() => {
                      goToPage(findPageForOffset(pages, item.char_offset));
                      setTocVisible(false);
                    }}
                  >
                    <Text style={[styles.tocTitle, { color: themeStyle.text }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Appearance Settings Modal */}
      <Modal
        visible={settingsVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setSettingsVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, { backgroundColor: themeStyle.pageBg }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: themeStyle.text }]}>阅读外观</Text>
              <Pressable onPress={() => setSettingsVisible(false)}>
                <Text style={[styles.closeText, { color: themeStyle.accent }]}>完成</Text>
              </Pressable>
            </View>

            <Text style={[styles.settingLabel, { color: themeStyle.mutedText }]}>主题</Text>
            <View style={styles.themeRow}>
              {READER_THEME_KEYS.map((key) => {
                const option = READER_THEMES[key];
                const active = prefs.theme === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => updatePrefs({ theme: key })}
                    style={[
                      styles.themeSwatch,
                      {
                        backgroundColor: option.pageBg,
                        borderColor: active ? option.accent : option.border,
                        borderWidth: active ? 2 : 1,
                      },
                    ]}
                  >
                    <Text style={{ color: option.text, fontWeight: active ? "700" : "500" }}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.settingLabel, { color: themeStyle.mutedText }]}>
              字号 ({prefs.fontSize}px)
            </Text>
            <View style={styles.stepperRow}>
              <Pressable
                style={[styles.stepperBtn, { borderColor: themeStyle.border }]}
                onPress={() => updatePrefs({ fontSize: prefs.fontSize - 1 })}
              >
                <Text style={[styles.stepperText, { color: themeStyle.text }]}>A-</Text>
              </Pressable>
              <Pressable
                style={[styles.stepperBtn, { borderColor: themeStyle.border }]}
                onPress={() => updatePrefs({ fontSize: prefs.fontSize + 1 })}
              >
                <Text style={[styles.stepperText, { color: themeStyle.text }]}>A+</Text>
              </Pressable>
            </View>

            <Text style={[styles.settingLabel, { color: themeStyle.mutedText }]}>
              行高 ({prefs.lineHeight.toFixed(1)})
            </Text>
            <View style={styles.stepperRow}>
              <Pressable
                style={[styles.stepperBtn, { borderColor: themeStyle.border }]}
                onPress={() =>
                  updatePrefs({
                    lineHeight: Math.max(MIN_LINE_HEIGHT, prefs.lineHeight - 0.1),
                  })
                }
              >
                <Text style={[styles.stepperText, { color: themeStyle.text }]}>紧凑</Text>
              </Pressable>
              <Pressable
                style={[styles.stepperBtn, { borderColor: themeStyle.border }]}
                onPress={() =>
                  updatePrefs({
                    lineHeight: Math.min(MAX_LINE_HEIGHT, prefs.lineHeight + 0.1),
                  })
                }
              >
                <Text style={[styles.stepperText, { color: themeStyle.text }]}>疏朗</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Highlight & Note Modal */}
      <Modal
        visible={highlightVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setHighlightVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, { backgroundColor: COLORS.xuanPaper }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: COLORS.inkDark }]}>添加划线与笔记</Text>
              <Pressable onPress={() => setHighlightVisible(false)}>
                <Text style={[styles.closeText, { color: COLORS.warmRed }]}>取消</Text>
              </Pressable>
            </View>

            <Text style={[styles.settingLabel, { color: COLORS.inkMuted }]}>高亮颜色</Text>
            <View style={styles.colorRow}>
              {HIGHLIGHT_COLOR_KEYS.map((key) => {
                const styleItem = HIGHLIGHT_COLORS[key];
                const active = hlColor === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setHlColor(key)}
                    style={[
                      styles.colorChip,
                      {
                        backgroundColor: styleItem.tint,
                        borderColor: active ? styleItem.swatch : "transparent",
                      },
                    ]}
                  >
                    <View style={[styles.colorDot, { backgroundColor: styleItem.swatch }]} />
                    <Text style={{ fontSize: uiFontSize.xs, color: styleItem.text }}>
                      {styleItem.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.settingLabel, { color: COLORS.inkMuted }]}>摘录原文</Text>
            <TextInput
              value={hlExcerpt}
              onChangeText={setHlExcerpt}
              multiline
              style={styles.modalTextarea}
              placeholder="粘贴或编辑需要保存的句子"
              placeholderTextColor={COLORS.inkSubtle}
            />

            <Text style={[styles.settingLabel, { color: COLORS.inkMuted }]}>我的批注（选填）</Text>
            <TextInput
              value={hlNote}
              onChangeText={setHlNote}
              multiline
              style={styles.modalTextarea}
              placeholder="写下此刻的会意与感悟"
              placeholderTextColor={COLORS.inkSubtle}
            />

            <Pressable
              style={[styles.saveBtn, hlSaving && styles.navBtnDisabled]}
              onPress={() => {
                void handleSaveHighlight();
              }}
              disabled={hlSaving}
            >
              <Text style={styles.saveBtnText}>{hlSaving ? "保存中…" : "保存笔记"}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* AI Companion Modal */}
      <Modal
        visible={aiVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAiVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, styles.aiSheet, { backgroundColor: COLORS.xuanPaper }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: COLORS.inkDark }]}>AI 伴读 · 《{title}》</Text>
              <Pressable onPress={() => setAiVisible(false)}>
                <Text style={[styles.closeText, { color: COLORS.warmRed }]}>收起</Text>
              </Pressable>
            </View>

            <ScrollView style={styles.aiScroll}>
              {aiMessages.length === 0 ? (
                <View style={styles.aiStarters}>
                  {[
                    "请解释本页的核心意旨",
                    "这段文字有什么修辞或典故？",
                    "用三句话概括本页内容",
                  ].map((prompt) => (
                    <Pressable
                      key={prompt}
                      style={styles.starterChip}
                      onPress={() => {
                        void handleSendAi(prompt);
                      }}
                    >
                      <Text style={styles.starterText}>{prompt}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                aiMessages.map((msg) => (
                  <View
                    key={msg.id}
                    style={[
                      styles.aiBubble,
                      msg.role === "user" ? styles.aiUserBubble : styles.aiAssistantBubble,
                    ]}
                  >
                    <Text
                      style={[
                        styles.aiBubbleText,
                        msg.role === "user" && { color: "#FFFFFF" },
                      ]}
                    >
                      {msg.content}
                    </Text>
                  </View>
                ))
              )}
              {aiSending ? (
                <ActivityIndicator color={COLORS.warmRed} style={{ marginTop: spacing.md }} />
              ) : null}
            </ScrollView>

            <View style={styles.aiComposer}>
              <TextInput
                value={aiInput}
                onChangeText={setAiInput}
                placeholder="针对当前页提问…"
                placeholderTextColor={COLORS.inkSubtle}
                style={styles.aiInput}
                returnKeyType="send"
                onSubmitEditing={() => {
                  void handleSendAi();
                }}
              />
              <Pressable
                style={[styles.aiSendBtn, aiSending && styles.navBtnDisabled]}
                onPress={() => {
                  void handleSendAi();
                }}
                disabled={aiSending}
              >
                <Text style={styles.aiSendText}>发送</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: spacing.md,
    fontSize: uiFontSize.base,
  },
  errorText: {
    fontSize: uiFontSize.base,
    textAlign: "center",
    marginBottom: spacing.lg,
  },
  retryButton: {
    backgroundColor: COLORS.warmRed,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
  },
  retryText: {
    color: "#FFFFFF",
    fontWeight: "600",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  topBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    minWidth: 64,
  },
  topBtnText: {
    fontSize: uiFontSize.sm,
  },
  bookmarkLabel: {
    fontSize: uiFontSize.xs,
    fontWeight: "600",
    textAlign: "right",
  },
  topCenter: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: spacing.sm,
  },
  topTitle: {
    fontSize: uiFontSize.base,
    fontWeight: "700",
  },
  topChapter: {
    fontSize: uiFontSize.xs,
    marginTop: 2,
  },
  pageArea: {
    flex: 1,
  },
  pageScroll: {
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
  },
  bodyText: {
    letterSpacing: 0.4,
  },
  pageMeta: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xs + 2,
  },
  pageMetaText: {
    fontSize: uiFontSize.xs,
  },
  bottomBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
  },
  navBtn: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
  },
  navBtnDisabled: {
    opacity: 0.4,
  },
  navBtnText: {
    fontSize: uiFontSize.xs,
    fontWeight: "600",
  },
  toolBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  toolBtnText: {
    fontSize: uiFontSize.xs,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xl,
    maxHeight: "78%",
  },
  aiSheet: {
    height: "75%",
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.md,
  },
  sheetTitle: {
    fontSize: uiFontSize.md,
    fontWeight: "700",
    flex: 1,
    marginRight: spacing.md,
  },
  closeText: {
    fontSize: uiFontSize.sm,
    fontWeight: "600",
  },
  sheetScroll: {
    maxHeight: 420,
  },
  tocSection: {
    marginBottom: spacing.md,
  },
  tocGroupLabel: {
    fontSize: uiFontSize.xs,
    fontWeight: "600",
    marginVertical: spacing.sm,
  },
  tocRow: {
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  tocTitle: {
    fontSize: uiFontSize.base,
  },
  bmExcerpt: {
    fontSize: uiFontSize.xs,
    marginTop: 2,
  },
  emptySheetText: {
    fontSize: uiFontSize.sm,
    paddingVertical: spacing.xl,
    textAlign: "center",
  },
  settingLabel: {
    fontSize: uiFontSize.xs,
    fontWeight: "600",
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  themeRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  themeSwatch: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
  },
  stepperRow: {
    flexDirection: "row",
    gap: spacing.md,
  },
  stepperBtn: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: "center",
  },
  stepperText: {
    fontSize: uiFontSize.base,
    fontWeight: "600",
  },
  colorRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  colorChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 2,
  },
  colorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  modalTextarea: {
    backgroundColor: COLORS.cardWhite,
    borderWidth: 1,
    borderColor: COLORS.borderMedium,
    borderRadius: radius.md,
    padding: spacing.md,
    minHeight: 72,
    textAlignVertical: "top",
    color: COLORS.inkDark,
    fontSize: uiFontSize.base,
  },
  saveBtn: {
    marginTop: spacing.lg,
    backgroundColor: COLORS.warmRed,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
  },
  saveBtnText: {
    color: "#FFFFFF",
    fontSize: uiFontSize.md,
    fontWeight: "600",
  },
  aiScroll: {
    flex: 1,
  },
  aiStarters: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  starterChip: {
    backgroundColor: COLORS.cardWhite,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  starterText: {
    color: COLORS.inkDark,
    fontSize: uiFontSize.sm,
  },
  aiBubble: {
    maxWidth: "86%",
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
  },
  aiUserBubble: {
    alignSelf: "flex-end",
    backgroundColor: COLORS.warmRed,
  },
  aiAssistantBubble: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.cardWhite,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  aiBubbleText: {
    fontSize: uiFontSize.sm,
    color: COLORS.inkDark,
    lineHeight: 20,
  },
  aiComposer: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  aiInput: {
    flex: 1,
    backgroundColor: COLORS.cardWhite,
    borderWidth: 1,
    borderColor: COLORS.borderMedium,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: uiFontSize.base,
    color: COLORS.inkDark,
  },
  aiSendBtn: {
    backgroundColor: COLORS.warmRed,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  aiSendText: {
    color: "#FFFFFF",
    fontWeight: "600",
  },
});
