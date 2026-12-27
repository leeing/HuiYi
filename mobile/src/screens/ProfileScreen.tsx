import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { LLMConfig, ReadingStats } from "../api/types";
import { useAuth } from "../context/AuthContext";
import { AVATAR_OPTIONS, formatDuration, formatShortDate } from "../lib/format";
import type { RootStackParamList } from "../navigation/types";
import { COLORS, fontSize, radius, spacing } from "../theme/tokens";

export default function ProfileScreen() {
  const { client, authState, serverUrl, updateProfile, logout } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [avatar, setAvatar] = useState(authState?.avatar ?? AVATAR_OPTIONS[0].id);
  const [signature, setSignature] = useState(authState?.signature ?? "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [stats, setStats] = useState<ReadingStats | null>(null);
  const [llmConfig, setLlmConfig] = useState<LLMConfig | null>(null);
  const [provider, setProvider] = useState("dashscope");
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [persona, setPersona] = useState("warm_companion");
  const [customPrompt, setCustomPrompt] = useState("");
  const [savingLlm, setSavingLlm] = useState(false);
  const [testingLlm, setTestingLlm] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!client || !authState) return;
    setLoading(true);
    try {
      const [statsRes, llmRes] = await Promise.all([
        client.getStats(authState.userId).catch(() => null),
        client.getLLMConfig(authState.userId).catch(() => null),
      ]);
      if (statsRes) setStats(statsRes);
      if (llmRes) {
        setLlmConfig(llmRes);
        setProvider(llmRes.provider);
        setBaseUrl(llmRes.base_url);
        setModel(llmRes.model);
        setPersona(llmRes.persona);
        setCustomPrompt(llmRes.custom_system_prompt);
      }
      setAvatar(authState.avatar);
      setSignature(authState.signature);
    } finally {
      setLoading(false);
    }
  }, [authState, client]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData]),
  );

  async function handleSaveProfile() {
    setSavingProfile(true);
    try {
      await updateProfile({ avatar, signature: signature.trim() });
      Alert.alert("已保存", "个人资料已更新");
    } catch (err) {
      Alert.alert("保存失败", err instanceof Error ? err.message : "请稍后重试");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveLlm() {
    if (!client || !authState) return;
    setSavingLlm(true);
    try {
      const updated = await client.updateLLMConfig({
        user_id: authState.userId,
        provider,
        base_url: baseUrl.trim(),
        model: model.trim(),
        api_key: apiKeyInput.trim() ? apiKeyInput.trim() : null,
        persona,
        custom_system_prompt: customPrompt.trim(),
      });
      setLlmConfig(updated);
      setApiKeyInput("");
      Alert.alert("已保存", "AI 模型与伴读人格设置已更新");
    } catch (err) {
      Alert.alert("保存失败", err instanceof Error ? err.message : "请稍后重试");
    } finally {
      setSavingLlm(false);
    }
  }

  async function handleTestLlm() {
    if (!client || !authState) return;
    setTestingLlm(true);
    try {
      const res = await client.testLLMConfig({
        user_id: authState.userId,
        provider,
        base_url: baseUrl.trim() || undefined,
        model: model.trim() || undefined,
        api_key: apiKeyInput.trim() || undefined,
      });
      Alert.alert(
        res.ok ? "连接成功" : "连接失败",
        `${res.message}\n模型：${res.model}\n耗时：${res.latency_ms}ms`,
      );
    } catch (err) {
      Alert.alert("测试失败", err instanceof Error ? err.message : "无法连接到模型服务");
    } finally {
      setTestingLlm(false);
    }
  }

  const recentDays = stats?.calendar.filter((d) => d.duration_seconds > 0 || d.pages_read > 0).slice(-7).reverse() ?? [];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.pageTitle}>我的书斋</Text>

      {/* Profile Editor */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>个人档案 · {authState?.username}</Text>
        <View style={styles.avatarRow}>
          {AVATAR_OPTIONS.map((item) => {
            const active = avatar === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setAvatar(item.id)}
                style={[
                  styles.avatarItem,
                  { backgroundColor: item.bg },
                  active && styles.avatarItemActive,
                ]}
              >
                <Text style={[styles.avatarLabel, { color: item.color }]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.label}>个性签名</Text>
        <TextInput
          value={signature}
          onChangeText={setSignature}
          placeholder="写一句读书座右铭"
          placeholderTextColor={COLORS.inkSubtle}
          style={styles.input}
        />
        <Pressable
          style={[styles.primaryBtn, savingProfile && styles.disabled]}
          onPress={() => {
            void handleSaveProfile();
          }}
          disabled={savingProfile}
        >
          <Text style={styles.primaryBtnText}>{savingProfile ? "保存中…" : "保存资料"}</Text>
        </Pressable>
      </View>

      {/* Reading Stats KPIs */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>阅读统计</Text>
        {loading && !stats ? (
          <ActivityIndicator color={COLORS.warmRed} />
        ) : stats ? (
          <>
            <View style={styles.kpiGrid}>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiValue}>{stats.total_books}</Text>
                <Text style={styles.kpiLabel}>藏书总数</Text>
              </View>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiValue}>{stats.finished_books}</Text>
                <Text style={styles.kpiLabel}>已读完</Text>
              </View>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiValue}>{stats.total_reading_minutes}</Text>
                <Text style={styles.kpiLabel}>阅读分钟</Text>
              </View>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiValue}>{stats.current_streak_days}</Text>
                <Text style={styles.kpiLabel}>连续天数</Text>
              </View>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiValue}>{stats.total_highlights}</Text>
                <Text style={styles.kpiLabel}>划线笔记</Text>
              </View>
              <View style={styles.kpiBox}>
                <Text style={styles.kpiValue}>{stats.total_pages_read}</Text>
                <Text style={styles.kpiLabel}>累计页数</Text>
              </View>
            </View>

            {recentDays.length > 0 ? (
              <View style={styles.daysSection}>
                <Text style={styles.subTitle}>近期阅读记录</Text>
                {recentDays.map((day) => (
                  <View key={day.date} style={styles.dayRow}>
                    <Text style={styles.dayDate}>{formatShortDate(day.date)}</Text>
                    <Text style={styles.dayMeta}>
                      {formatDuration(day.duration_seconds)} · {day.pages_read} 页
                    </Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.emptyMeta}>打开书籍阅读后将自动记录每日阅读时长</Text>
            )}
          </>
        ) : (
          <Text style={styles.emptyMeta}>暂无法读取统计数据</Text>
        )}
      </View>

      {/* Custom LLM Settings */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>AI 模型与伴读人格</Text>
        {llmConfig ? (
          <>
            <Text style={styles.label}>服务商</Text>
            <View style={styles.chipWrap}>
              {llmConfig.providers.map((p) => {
                const active = provider === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => {
                      setProvider(p.id);
                      setBaseUrl(p.base_url);
                      setModel(p.default_model);
                    }}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>模型名称</Text>
            <TextInput
              value={model}
              onChangeText={setModel}
              placeholder="例如 qwen-plus / gpt-4o-mini"
              placeholderTextColor={COLORS.inkSubtle}
              autoCapitalize="none"
              style={styles.input}
            />

            <Text style={styles.label}>API Base URL</Text>
            <TextInput
              value={baseUrl}
              onChangeText={setBaseUrl}
              placeholder="https://dashscope.aliyuncs.com/compatible-mode/v1"
              placeholderTextColor={COLORS.inkSubtle}
              autoCapitalize="none"
              style={styles.input}
            />

            <Text style={styles.label}>
              API Key（当前：{llmConfig.has_api_key ? llmConfig.api_key_masked : "未设置"}）
            </Text>
            <TextInput
              value={apiKeyInput}
              onChangeText={setApiKeyInput}
              placeholder="留空则保持原有密钥"
              placeholderTextColor={COLORS.inkSubtle}
              autoCapitalize="none"
              secureTextEntry
              style={styles.input}
            />

            <Text style={styles.label}>伴读人格</Text>
            <View style={styles.chipWrap}>
              {llmConfig.personas.map((p) => {
                const active = persona === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => setPersona(p.id)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>自定义系统提示词（选填）</Text>
            <TextInput
              value={customPrompt}
              onChangeText={setCustomPrompt}
              multiline
              placeholder="补充你希望 AI 伴读遵循的风格"
              placeholderTextColor={COLORS.inkSubtle}
              style={[styles.input, styles.textarea]}
            />

            <View style={styles.llmButtons}>
              <Pressable
                style={[styles.outlineBtn, testingLlm && styles.disabled]}
                onPress={() => {
                  void handleTestLlm();
                }}
                disabled={testingLlm}
              >
                <Text style={styles.outlineBtnText}>{testingLlm ? "测试中…" : "测试连通"}</Text>
              </Pressable>
              <Pressable
                style={[styles.primaryBtn, styles.flexBtn, savingLlm && styles.disabled]}
                onPress={() => {
                  void handleSaveLlm();
                }}
                disabled={savingLlm}
              >
                <Text style={styles.primaryBtnText}>{savingLlm ? "保存中…" : "保存 AI 配置"}</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <Text style={styles.emptyMeta}>加载 LLM 配置失败</Text>
        )}
      </View>

      {/* Server & Session */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>服务器与账号</Text>
        <Text style={styles.serverInfo} numberOfLines={1}>
          当前服务器：{serverUrl ?? "未配置"}
        </Text>
        <View style={styles.llmButtons}>
          <Pressable
            style={styles.outlineBtn}
            onPress={() => navigation.navigate("ServerConfigModal", { editing: true })}
          >
            <Text style={styles.outlineBtnText}>修改服务器</Text>
          </Pressable>
          <Pressable
            style={styles.logoutBtn}
            onPress={() => {
              void logout();
            }}
          >
            <Text style={styles.logoutText}>退出登录</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.xuanPaper,
  },
  content: {
    padding: spacing.xl,
    paddingBottom: spacing.xxxl,
    gap: spacing.lg,
  },
  pageTitle: {
    fontSize: fontSize.xl,
    fontWeight: "700",
    color: COLORS.inkDark,
  },
  card: {
    backgroundColor: COLORS.cardWhite,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  cardTitle: {
    fontSize: fontSize.md,
    fontWeight: "700",
    color: COLORS.inkDark,
    marginBottom: spacing.md,
  },
  avatarRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  avatarItem: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "transparent",
  },
  avatarItemActive: {
    borderColor: COLORS.warmRed,
  },
  avatarLabel: {
    fontSize: fontSize.lg,
    fontWeight: "700",
  },
  label: {
    fontSize: fontSize.xs,
    fontWeight: "600",
    color: COLORS.inkMuted,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: COLORS.xuanPaper,
    borderWidth: 1,
    borderColor: COLORS.borderMedium,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontSize: fontSize.sm,
    color: COLORS.inkDark,
  },
  textarea: {
    minHeight: 68,
    textAlignVertical: "top",
  },
  primaryBtn: {
    marginTop: spacing.md,
    backgroundColor: COLORS.warmRed,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
  },
  flexBtn: {
    flex: 1,
    marginTop: 0,
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontSize: fontSize.sm,
    fontWeight: "600",
  },
  disabled: {
    opacity: 0.65,
  },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  kpiBox: {
    width: "31%",
    backgroundColor: COLORS.xuanPaper,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  kpiValue: {
    fontSize: fontSize.xl,
    fontWeight: "700",
    color: COLORS.warmRed,
  },
  kpiLabel: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
    marginTop: 2,
  },
  daysSection: {
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  subTitle: {
    fontSize: fontSize.xs,
    fontWeight: "600",
    color: COLORS.inkMuted,
    marginBottom: spacing.sm,
  },
  dayRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  dayDate: {
    fontSize: fontSize.sm,
    color: COLORS.inkDark,
    fontWeight: "500",
  },
  dayMeta: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
  },
  emptyMeta: {
    fontSize: fontSize.xs,
    color: COLORS.inkSubtle,
    marginTop: spacing.sm,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  chip: {
    backgroundColor: COLORS.xuanSurface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
  },
  chipActive: {
    backgroundColor: COLORS.warmRed,
  },
  chipText: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
  },
  chipTextActive: {
    color: "#FFFFFF",
    fontWeight: "600",
  },
  llmButtons: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.md,
  },
  outlineBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.borderMedium,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
  },
  outlineBtnText: {
    fontSize: fontSize.sm,
    color: COLORS.inkDark,
    fontWeight: "600",
  },
  serverInfo: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
    marginBottom: spacing.xs,
  },
  logoutBtn: {
    flex: 1,
    backgroundColor: COLORS.warmRedLight,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
  },
  logoutText: {
    fontSize: fontSize.sm,
    color: COLORS.danger,
    fontWeight: "600",
  },
});
