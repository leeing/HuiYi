import { ApiError } from "@/api/client";
import { useLogin, useProfiles } from "@/api/hooks/useAuth";
import { useAuth } from "@/app/AuthContext";
import { UserAvatar } from "@/components/AppShell";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";

const schema = z.object({
  username: z.string().min(1, "用户名不能为空").describe("用户名"),
  password: z.string().min(1, "密码不能为空").describe("登录密码"),
});

type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const loginMutation = useLogin();
  const profilesQuery = useProfiles();
  const profiles = profilesQuery.data?.profiles ?? [];

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    setFocus,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const currentUsername = watch("username");

  async function onSubmit(values: FormValues) {
    try {
      const res = await loginMutation.mutateAsync(values);
      auth.login(res.user_id, values.username, res.avatar, res.signature);
      void navigate("/", { replace: true });
    } catch (err) {
      const message = err instanceof ApiError ? err.detail : "登录失败，请重试";
      setError("root", { message });
    }
  }

  function handleSelectProfile(username: string) {
    setValue("username", username, { shouldValidate: true });
    setFocus("password");
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-xuan-paper px-4 py-10">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-ink-dark/10 bg-white/95 shadow-sm">
        <div className="h-1 bg-warm-red" aria-hidden="true" />
        <div className="p-8">
          <div className="mb-6 text-center">
            <div className="mb-2 text-3xl" aria-hidden="true">
              🏮
            </div>
            <h1 className="text-2xl font-semibold tracking-widest text-ink-dark">
              会意
            </h1>
            <p className="mt-1 text-sm tracking-wider text-ink-dark/50">
              懂书也懂你
            </p>
          </div>

          {profiles.length > 0 && (
            <div className="mb-5">
              <p className="mb-2 text-xs text-ink-dark/50">快速选择成员</p>
              <div className="flex flex-wrap gap-2">
                {profiles.map((profile) => {
                  const selected = currentUsername === profile.username;
                  return (
                    <button
                      key={profile.user_id}
                      type="button"
                      onClick={() => handleSelectProfile(profile.username)}
                      aria-pressed={selected}
                      className={`inline-flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-3 text-xs transition ${
                        selected
                          ? "border-warm-red bg-warm-red/10 text-warm-red"
                          : "border-ink-dark/15 bg-xuan-paper/60 text-ink-dark/80 hover:border-warm-red/40 hover:bg-warm-red/5"
                      }`}
                    >
                      <UserAvatar
                        avatar={profile.avatar}
                        username={profile.username}
                        sizeClass="h-5 w-5 text-[10px]"
                      />
                      <span className="max-w-[6rem] truncate">
                        {profile.username}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <form
            onSubmit={handleSubmit(onSubmit)}
            className="space-y-4"
            noValidate
          >
            <div>
              <label
                htmlFor="username"
                className="block text-sm text-ink-dark/70"
              >
                用户名
              </label>
              <input
                id="username"
                type="text"
                autoComplete="username"
                className="mt-1 w-full rounded-lg border border-ink-dark/20 bg-xuan-paper px-3 py-2 text-ink-dark outline-none transition focus:border-warm-red"
                {...register("username")}
              />
              {errors.username && (
                <p className="mt-1 text-xs text-warm-red">
                  {errors.username.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm text-ink-dark/70"
              >
                密码
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                className="mt-1 w-full rounded-lg border border-ink-dark/20 bg-xuan-paper px-3 py-2 text-ink-dark outline-none transition focus:border-warm-red"
                {...register("password")}
              />
              {errors.password && (
                <p className="mt-1 text-xs text-warm-red">
                  {errors.password.message}
                </p>
              )}
            </div>

            {errors.root && (
              <p
                role="alert"
                className="rounded-lg bg-warm-red/10 px-3 py-2 text-sm text-warm-red"
              >
                {errors.root.message}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-lg bg-warm-red py-2.5 text-sm font-medium text-white transition hover:bg-warm-red/90 disabled:opacity-50"
            >
              {isSubmitting ? "登录中…" : "登录"}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-ink-dark/50">
            没有账号？{" "}
            <Link to="/register" className="text-warm-red hover:underline">
              注册
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
