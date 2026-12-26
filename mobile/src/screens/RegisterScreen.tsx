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
import { AVATAR_OPTIONS } from "../lib/format";
import type { AuthStackParamList } from "../navigation/types";
import { COLORS, fontSize, radius, spacing } from "../theme/tokens";

type Props = NativeStackScreenProps<AuthStackParamList, "Register">;

export default function RegisterScreen({ navigation }: Props) {
  const { register } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [signature, setSignature] = useState("");
  const [avatar, setAvatar] = useState<string>(AVATAR_OPTIONS[0].id);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRegister() {
    if (!username.trim() || !password) {
      setError("请输入用户名和密码");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await register({
        username: username.trim(),
        password,
        avatar,
        signature: signature.trim() || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "注册失败");
    } finally {
      setLoading(false);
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
        <Text style={styles.title}>新建读书档案</Text>
        <Text style={styles.subtitle}>选择一枚书印头像，开启专属阅读与批注空间。</Text>

        <View style={styles.card}>
          <Text style={styles.label}>选择头像</Text>
          <View style={styles.avatarRow}>
            {AVATAR_OPTIONS.map((item) => {
              const selected = avatar === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setAvatar(item.id)}
                  style={[
                    styles.avatarOption,
                    { backgroundColor: item.bg },
                    selected && styles.avatarOptionActive,
                  ]}
                >
                  <Text style={[styles.avatarLabel, { color: item.color }]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, styles.labelSpacing]}>用户名</Text>
          <TextInput
            value={username}
            onChangeText={setUsername}
            placeholder="例如：青灯读史"
            placeholderTextColor={COLORS.inkSubtle}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />

          <Text style={[styles.label, styles.labelSpacing]}>密码</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="设置登录密码"
            placeholderTextColor={COLORS.inkSubtle}
            secureTextEntry
            style={styles.input}
          />

          <Text style={[styles.label, styles.labelSpacing]}>个性签名（选填）</Text>
          <TextInput
            value={signature}
            onChangeText={setSignature}
            placeholder="书山有路勤为径"
            placeholderTextColor={COLORS.inkSubtle}
            style={styles.input}
          />

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            style={[styles.primaryButton, loading && styles.buttonDisabled]}
            onPress={() => {
              void handleRegister();
            }}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryButtonText}>注册并进入书房</Text>
            )}
          </Pressable>

          <Pressable style={styles.linkRow} onPress={() => navigation.goBack()}>
            <Text style={styles.linkText}>已有账号？</Text>
            <Text style={styles.linkAccent}>返回登录</Text>
          </Pressable>
        </View>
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
  },
  title: {
    fontSize: fontSize.xxl,
    fontWeight: "700",
    color: COLORS.inkDark,
    marginBottom: spacing.xs,
  },
  subtitle: {
    fontSize: fontSize.base,
    color: COLORS.inkMuted,
    marginBottom: spacing.xl,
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
  labelSpacing: {
    marginTop: spacing.lg,
  },
  avatarRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  avatarOption: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "transparent",
  },
  avatarOptionActive: {
    borderColor: COLORS.warmRed,
  },
  avatarLabel: {
    fontSize: fontSize.lg,
    fontWeight: "700",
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
  errorBox: {
    backgroundColor: COLORS.warmRedLight,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: fontSize.sm,
  },
  primaryButton: {
    marginTop: spacing.xl,
    backgroundColor: COLORS.warmRed,
    borderRadius: radius.md,
    paddingVertical: spacing.md + 2,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: fontSize.md,
    fontWeight: "600",
  },
  linkRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: spacing.lg,
  },
  linkText: {
    fontSize: fontSize.sm,
    color: COLORS.inkMuted,
  },
  linkAccent: {
    fontSize: fontSize.sm,
    color: COLORS.warmRed,
    fontWeight: "600",
  },
});
