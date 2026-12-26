import type { NavigatorScreenParams } from "@react-navigation/native";

export type AuthStackParamList = {
  ServerConfig: { editing?: boolean } | undefined;
  Login: undefined;
  Register: undefined;
};

export type MainTabParamList = {
  Bookshelf: undefined;
  PublicLibrary: undefined;
  Notes: undefined;
  AiChat: { bookId?: string; bookTitle?: string } | undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList>;
  Reader: {
    bookId: string;
    title?: string;
    initialPage?: number;
  };
  ServerConfigModal: { editing?: boolean } | undefined;
};
