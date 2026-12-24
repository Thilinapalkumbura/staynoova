"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, signup } from "@/actions/auth";
import { Field, inputClass } from "./Field";
import { SubmitButton } from "./SubmitButton";

const OAUTH_ERRORS: Record<string, string> = {
  oauth: "Sign-in was cancelled or failed. Please try again.",
  email: "We couldn't get a verified email address from that account. Please sign up with email instead.",
  provider: "That sign-in option isn't available.",
};

export function AuthForm({
  mode,
  next,
  providers,
  oauthError,
}: {
  mode: "login" | "signup";
  next: string;
  providers: { google: boolean; facebook: boolean };
  oauthError?: string;
}) {
  const [state, action] = useActionState(mode === "login" ? login : signup, undefined);
  const errors = state?.fieldErrors ?? {};
  const isSignup = mode === "signup";
  const nextQs = next !== "/" ? `?next=${encodeURIComponent(next)}` : "";
  const otherHref = `/${isSignup ? "login" : "signup"}${nextQs}`;

  return (
    <div className="mx-auto mt-12 max-w-md rounded-2xl border border-gray-200 p-8 shadow-sm">
      <h1 className="text-2xl font-semibold">{isSignup ? "Create your account" : "Welcome back"}</h1>
      <p className="mt-1 text-sm text-gray-600">
        {isSignup ? "Book hotels and tours, save favorites and list your own hotel." : "Log in to book and manage your trips."}
      </p>

      {oauthError && OAUTH_ERRORS[oauthError] && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {OAUTH_ERRORS[oauthError]}
        </p>
      )}

      <div className="mt-6 space-y-2">
        <SocialButton provider="google" enabled={providers.google} next={nextQs} label={`${isSignup ? "Sign up" : "Continue"} with Google`} />
        <SocialButton provider="facebook" enabled={providers.facebook} next={nextQs} label={`${isSignup ? "Sign up" : "Continue"} with Facebook`} />
      </div>

      <div className="my-6 flex items-center gap-3 text-xs text-gray-500">
        <span className="h-px flex-1 bg-gray-200" /> or with email <span className="h-px flex-1 bg-gray-200" />
      </div>

      <form action={action} className="space-y-4" noValidate>
        <input type="hidden" name="next" value={next} />
        {isSignup && (
          <Field label="Name" name="name" errors={errors.name}>
            <input id="name" name="name" autoComplete="name" defaultValue={state?.values?.name} className={inputClass} />
          </Field>
        )}
        <Field label="Email" name="email" errors={errors.email}>
          <input id="email" name="email" type="email" autoComplete="email" defaultValue={state?.values?.email} className={inputClass} />
        </Field>
        <Field label="Password" name="password" errors={errors.password} hint={isSignup ? "At least 8 characters" : undefined}>
          <input id="password" name="password" type="password" autoComplete={isSignup ? "new-password" : "current-password"} className={inputClass} />
        </Field>
        {!isSignup && (
          <p className="-mt-2 text-right text-sm">
            <Link href="/forgot-password" className="font-medium underline">
              Forgot password?
            </Link>
          </p>
        )}
        {state?.error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {state.error}
          </p>
        )}
        <SubmitButton className="w-full">{isSignup ? "Sign up" : "Log in"}</SubmitButton>
      </form>

      <p className="mt-6 text-center text-sm text-gray-600">
        {isSignup ? "Already have an account?" : "New to Staynoova?"}{" "}
        <Link href={otherHref} className="font-semibold text-gray-900 underline">
          {isSignup ? "Log in" : "Sign up"}
        </Link>
      </p>
      {!isSignup && (
        <p className="mt-4 rounded-lg bg-gray-50 px-3 py-2 text-center text-xs text-gray-500">
          Demo: guest@staynoova.test, host1@staynoova.test or admin@staynoova.test · password123
        </p>
      )}
    </div>
  );
}

function SocialButton({ provider, enabled, next, label }: { provider: "google" | "facebook"; enabled: boolean; next: string; label: string }) {
  const icon =
    provider === "google" ? (
      <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
    ) : (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
        <path fill="#1877F2" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4h-3V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z" />
      </svg>
    );
  const cls = "flex w-full items-center justify-center gap-3 rounded-lg border border-gray-300 px-4 py-2.5 font-medium";
  if (!enabled) {
    return (
      <span
        className={`${cls} cursor-not-allowed opacity-50`}
        title={`Not configured yet: set ${provider.toUpperCase()}_CLIENT_ID and ${provider.toUpperCase()}_CLIENT_SECRET in .env`}
        aria-disabled
      >
        {icon}
        {label}
      </span>
    );
  }
  return (
    // A plain link: the OAuth flow is a full-page redirect.
    <a href={`/auth/${provider}${next}`} className={`${cls} hover:bg-gray-50`}>
      {icon}
      {label}
    </a>
  );
}
