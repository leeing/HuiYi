import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useAuth } from "../context/AuthContext";
import AiChatScreen from "../screens/AiChatScreen";
import BookshelfScreen from "../screens/BookshelfScreen";
import LoginScreen from "../screens/LoginScreen";
import NotesScreen from "../screens/NotesScreen";
import ProfileScreen from "../screens/ProfileScreen";
import PublicLibraryScreen from "../screens/PublicLibraryScreen";
import ReaderScreen from "../screens/ReaderScreen";
import RegisterScreen from "../screens/RegisterScreen";
import ServerConfigScreen from "../screens/ServerConfigScreen";
import { COLORS, fontSize } from "../theme/tokens";
import type { AuthStackParamList, MainTabParamList, RootStackParamList } from "./types";

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const MainTab = createBottomTabNavigator<MainTabParamList>();
const RootStack = createNativeStackNavigator<RootStackParamList>();

function TabBadge({ label, focused }: { label: string; focused: boolean }) {
  return (
    <Text style={[styles.tabBadge, focused && styles.tabBadgeActive]}>
      {label}
    </Text>
  );
}

function MainTabsNavigator() {
  return (
    <MainTab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.warmRed,
        tabBarInactiveTintColor: COLORS.inkSubtle,
        tabBarStyle: {
          backgroundColor: COLORS.cardWhite,
          borderTopColor: COLORS.borderLight,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
        },
      }}
    >
      <MainTab.Screen
        name="Bookshelf"
        component={BookshelfScreen}
        options={{
          title: "书架",
          tabBarIcon: ({ focused }) => <TabBadge label="书" focused={focused} />,
        }}
      />
      <MainTab.Screen
        name="PublicLibrary"
        component={PublicLibraryScreen}
        options={{
          title: "公版",
          tabBarIcon: ({ focused }) => <TabBadge label="库" focused={focused} />,
        }}
      />
      <MainTab.Screen
        name="Notes"
        component={NotesScreen}
        options={{
          title: "笔记",
          tabBarIcon: ({ focused }) => <TabBadge label="注" focused={focused} />,
        }}
      />
      <MainTab.Screen
        name="AiChat"
        component={AiChatScreen}
        options={{
          title: "伴读",
          tabBarIcon: ({ focused }) => <TabBadge label="悟" focused={focused} />,
        }}
      />
      <MainTab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          title: "我的",
          tabBarIcon: ({ focused }) => <TabBadge label="我" focused={focused} />,
        }}
      />
    </MainTab.Navigator>
  );
}

export default function AppNavigator() {
  const { isReady, serverUrl, authState } = useAuth();

  if (!isReady) {
    return (
      <View style={styles.splash}>
        <View style={styles.seal}>
          <Text style={styles.sealText}>会意</Text>
        </View>
        <ActivityIndicator color={COLORS.warmRed} style={{ marginTop: 16 }} />
      </View>
    );
  }

  return (
    <NavigationContainer>
      {authState && serverUrl ? (
        <RootStack.Navigator screenOptions={{ headerShown: false }}>
          <RootStack.Screen name="MainTabs" component={MainTabsNavigator} />
          <RootStack.Screen
            name="Reader"
            component={ReaderScreen}
            options={{ animation: "slide_from_right" }}
          />
          <RootStack.Screen
            name="ServerConfigModal"
            component={ServerConfigScreen}
            options={{ presentation: "modal" }}
          />
        </RootStack.Navigator>
      ) : (
        <AuthStack.Navigator
          initialRouteName={serverUrl ? "Login" : "ServerConfig"}
          screenOptions={{ headerShown: false }}
        >
          <AuthStack.Screen name="ServerConfig" component={ServerConfigScreen} />
          <AuthStack.Screen name="Login" component={LoginScreen} />
          <AuthStack.Screen name="Register" component={RegisterScreen} />
        </AuthStack.Navigator>
      )}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: COLORS.xuanPaper,
    alignItems: "center",
    justifyContent: "center",
  },
  seal: {
    width: 68,
    height: 68,
    borderRadius: 12,
    backgroundColor: COLORS.warmRed,
    alignItems: "center",
    justifyContent: "center",
  },
  sealText: {
    color: "#FFFFFF",
    fontSize: fontSize.xl,
    fontWeight: "700",
    letterSpacing: 2,
  },
  tabBadge: {
    fontSize: 16,
    color: COLORS.inkSubtle,
    fontWeight: "600",
  },
  tabBadgeActive: {
    color: COLORS.warmRed,
    fontWeight: "700",
  },
});
