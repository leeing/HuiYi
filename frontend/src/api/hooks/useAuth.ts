import { apiClient } from "@/api/client";
import type {
  AuthResponse,
  LoginRequest,
  ProfileListResponse,
  RegisterRequest,
  UpdateUserProfileRequest,
  UserProfile,
} from "@/api/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const PROFILES_QUERY_KEY = ["profiles"] as const;

export function useLogin() {
  return useMutation({
    mutationFn: (data: LoginRequest) =>
      apiClient<AuthResponse>("/login", {
        method: "POST",
        body: JSON.stringify(data),
      }),
  });
}

export function useRegister() {
  return useMutation({
    mutationFn: (data: RegisterRequest) =>
      apiClient<AuthResponse>("/register", {
        method: "POST",
        body: JSON.stringify(data),
      }),
  });
}

export function useProfiles() {
  return useQuery({
    queryKey: PROFILES_QUERY_KEY,
    queryFn: () => apiClient<ProfileListResponse>("/profiles"),
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: UpdateUserProfileRequest) =>
      apiClient<UserProfile>("/user_profile", {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PROFILES_QUERY_KEY });
    },
  });
}
