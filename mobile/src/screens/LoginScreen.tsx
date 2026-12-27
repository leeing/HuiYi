import { useEffect, useState } from "react";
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
import type { ProfileItem } from "../api/types";
import { useAuth } from "../context/AuthContext";
import { getAvatarMeta } from "../lib/format";
import type { AuthStackParamList } from "../navigation/types";
import { COLORS, fontSize, radius, spacing } from "../theme/tokens";

type Props = NativeStackScreenProps<AuthStackParamList, "Login">;

export default function LoginScreen({ navigation }: Props) {
  const { client, serverUrl, login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [profiles, setProfiles] = useState<ProfileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadProfiles() {
      if (!client) return;
      try {
        const res = await client.getProfiles();
        if (active) setProfiles(res.profiles);
      } catch {
        // Optional convenience list — ignore failures silently
      }
    }
    void loadProfiles();
    return () => {
      active = false;
    };
  }, [client]);

  async function handleLogin() {
    if (!username.trim() || !password) {
      setError("请输入用户名和密码");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await login({ username: username.trim(), password });
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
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
        <View style={styles.header}>
          <View style={styles.seal}>
            <Text style={styles.sealText}>会意</Text>
          </View>
          <Text style={styles.title}>欢迎回到书房</Text>
          <Pressable
            style={styles.serverBadge}
            onPress={() => navigation.navigate("ServerConfig", { editing: true })}
          >
            <Text style={styles.serverBadgeText} numberOfLines={1}>
              {serverUrl ?? "未配置服务器"} · 修改
            </Text>
          </Pressable>
        </View>

        {profiles.length > 0 ? (
          <View style={styles.profilesSection}>
            <Text style={styles.sectionLabel}>家庭档案快捷选择</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.profilesRow}>
                {profiles.map((profile) => {
                  const avatar = getAvatarMeta(profile.avatar);
                  const selected = username.trim() === profile.username;
                  return (
                    <Pressable
                      key={profile.user_id}
                      style={[styles.profileChip, selected && styles.profileChipActive]}
                      onPress={() => {
                        setUsername(profile.username);
                        setError(null);
                      }}
                    >
                      <View style={[styles.avatarCircle, { backgroundColor: avatar.bg }]}>
                        <Text style={[styles.avatarText, { color: avatar.color }]}>
                          {avatar.label}
                        </Text>
                      </View>
                      <Text style={styles.profileName} numberOfLines={1}>
                        {profile.username}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.label}>用户名</Text>
          <TextInput
            value={username}
            onChangeText={setUsername}
            placeholder="输入用户名"
            placeholderTextColor={COLORS.inkSubtle}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />

          <Text style={[styles.label, styles.labelSpacing]}>密码</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="输入密码"
            placeholderTextColor={COLORS.inkSubtle}
            secureTextEntry
            style={styles.input}
            returnKeyType="done"
            onSubmitEditing={() => {
              void handleLogin();
            }}
          />

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            style={[styles.primaryButton, loading && styles.buttonDisabled]}
            onPress={() => {
              void handleLogin();
            }}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryButtonText}>登录</Text>
            )}
          </Pressable>

          <Pressable
            style={styles.linkRow}
            onPress={() => navigation.navigate("Register")}
          >
            <Text style={styles.linkText}>还没有账号？</Text>
            <Text style={styles.linkAccent}>立即注册</Text>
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
  header: {
    alignItems: "center",
    marginBottom: spacing.xxl,
  },
  seal: {
    width: 60,
    height: 60,
    borderRadius: radius.md,
    backgroundColor: COLORS.warmRed,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  sealText: {
    color: "#FFFFFF",
    fontSize: fontSize.lg,
    fontWeight: "700",
    letterSpacing: 2,
  },
  title: {
    fontSize: fontSize.xl,
    fontWeight: "700",
    color: COLORS.inkDark,
    marginBottom: spacing.sm,
  },
  serverBadge: {
    backgroundColor: COLORS.xuanSurface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    maxWidth: "100%",
  },
  serverBadgeText: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
  },
  profilesSection: {
    marginBottom: spacing.lg,
  },
  sectionLabel: {
    fontSize: fontSize.xs,
    color: COLORS.inkMuted,
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  profilesRow: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  profileChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: COLORS.cardWhite,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  profileChipActive: {
    borderColor: COLORS.warmRed,
    backgroundColor: COLORS.warmRedLight,
  },
  avatarCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: fontSize.xs,
    fontWeight: "700",
  },
  profileName: {
    fontSize: fontSize.sm,
    color: COLORS.inkDark,
    maxWidth: 110,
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
    marginBottom: spacing.xs + 2,
  },
  labelSpacing: {
    marginTop: spacing.lg,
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
