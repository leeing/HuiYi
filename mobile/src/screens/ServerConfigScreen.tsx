import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAuth } from "../context/AuthContext";
import type { AuthStackParamList, RootStackParamList } from "../navigation/types";
import { COLORS, fontSize, radius, spacing } from "../theme/tokens";

type Props =
  | NativeStackScreenProps<AuthStackParamList, "ServerConfig">
  | NativeStackScreenProps<RootStackParamList, "ServerConfigModal">;

const PRESETS = [
  { label: "iOS 模拟器", url: "http://127.0.0.1:8000" },
  { label: "Android 模拟器", url: "http://10.0.2.2:8000" },
] as const;

export default function ServerConfigScreen({ navigation, route }: Props) {
  const { serverUrl, setServerUrl } = useAuth();
  const [urlInput, setUrlInput] = useState(serverUrl ?? "http://127.0.0.1:8000");
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [probeSummary, setProbeSummary] = useState<string | null>(null);

  const editing = route.params?.editing === true;

  async function handleConnect() {
    setError(null);
    setProbeSummary(null);
    setTesting(true);
    try {
      const cfg = await setServerUrl(urlInput);
      const modeText = cfg.single_user_mode ? "单用户免登录模式" : "多用户家庭档案模式";
      const aiText = cfg.has_default_ai_key ? "已配置默认 AI" : "未配置默认 AI";
      setProbeSummary(`连接成功 · ${modeText} · ${aiText}`);

      if (editing && navigation.canGoBack()) {
        navigation.goBack();
      } else if (!cfg.single_user_mode) {
        (navigation as NativeStackScreenProps<AuthStackParamList, "ServerConfig">["navigation"]).navigate(
          "Login",
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "无法连接到服务器，请检查地址和网络");
    } finally {
      setTesting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.brand}>
          <View style={styles.seal}>
            <Text style={styles.sealText}>会意</Text>
          </View>
          <Text style={styles.title}>连接自托管书房</Text>
          <Text style={styles.subtitle}>
            填写你的 HuiYi 后端地址，应用会探测 /api/app_config 验证连通性。
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>服务器地址</Text>
          <TextInput
            value={urlInput}
            onChangeText={setUrlInput}
            placeholder="http://192.168.1.10:8000"
            placeholderTextColor={COLORS.inkSubtle}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={styles.input}
            returnKeyType="go"
            onSubmitEditing={() => {
              void handleConnect();
            }}
          />

          <View style={styles.presetRow}>
            {PRESETS.map((preset) => (
              <Pressable
                key={preset.url}
                style={styles.presetChip}
                onPress={() => {
                  setUrlInput(preset.url);
                  setError(null);
                }}
              >
                <Text style={styles.presetText}>{preset.label}</Text>
              </Pressable>
            ))}
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {probeSummary ? (
            <View style={styles.successBox}>
              <Text style={styles.successText}>{probeSummary}</Text>
            </View>
          ) : null}

          <Pressable
            style={[styles.primaryButton, testing && styles.buttonDisabled]}
            onPress={() => {
              void handleConnect();
            }}
            disabled={testing}
          >
            {testing ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryButtonText}>检测并连接</Text>
            )}
          </Pressable>

          {editing && navigation.canGoBack() ? (
            <Pressable style={styles.secondaryButton} onPress={() => navigation.goBack()}>
              <Text style={styles.secondaryButtonText}>返回</Text>
            </Pressable>
          ) : null}
        </View>

        <Text style={styles.tip}>
          提示：真机使用 Expo Go 调试时，请填入电脑局域网 IP（不要填 localhost）。
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: COLORS.xuanPaper,
  },
  container: {
    flexGrow: 1,
    justifyContent: "center",
    padding: spacing.xxl,
    backgroundColor: COLORS.xuanPaper,
  },
  brand: {
    alignItems: "center",
    marginBottom: spacing.xxxl,
  },
  seal: {
    width: 68,
    height: 68,
    borderRadius: radius.md,
    backgroundColor: COLORS.warmRed,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg,
  },
  sealText: {
    color: "#FFFFFF",
    fontSize: fontSize.xl,
    fontWeight: "700",
    letterSpacing: 2,
  },
  title: {
    fontSize: fontSize.xxl,
    fontWeight: "700",
    color: COLORS.inkDark,
    marginBottom: spacing.sm,
  },
  subtitle: {
    fontSize: fontSize.base,
    color: COLORS.inkMuted,
    textAlign: "center",
    lineHeight: 22,
  },
  card: {
    backgroundColor: COLORS.cardWhite,
    borderRadius: radius.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  label: {
    fontSize: fontSize.sm,
    fontWeight: "600",
    color: COLORS.inkDark,
    marginBottom: spacing.sm,
  },
  input: {
    backgroundColor: COLORS.xuanPaper,
    borderWidth: 1,
    borderColor: COLORS.borderMedium,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: fontSize.base,
    color: COLORS.inkDark,
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  presetChip: {
    backgroundColor: COLORS.xuanSurface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
  },
  presetText: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
  },
  errorBox: {
    backgroundColor: COLORS.warmRedLight,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: fontSize.sm,
  },
  successBox: {
    backgroundColor: "#E8F3E8",
    borderRadius: radius.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  successText: {
    color: COLORS.success,
    fontSize: fontSize.sm,
  },
  primaryButton: {
    backgroundColor: COLORS.warmRed,
    borderRadius: radius.md,
    paddingVertical: spacing.md + 2,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: fontSize.md,
    fontWeight: "600",
  },
  secondaryButton: {
    marginTop: spacing.md,
    paddingVertical: spacing.sm,
    alignItems: "center",
  },
  secondaryButtonText: {
    color: COLORS.inkMuted,
    fontSize: fontSize.base,
  },
  tip: {
    marginTop: spacing.xl,
    fontSize: fontSize.xs,
    color: COLORS.inkSubtle,
    textAlign: "center",
    lineHeight: 18,
  },
});
