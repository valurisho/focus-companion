import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./utils/supabase";
import welcomeMark from "../assets/welcome-mark.svg";

export type BuddyLook = "blob" | "cat" | "owl";

/** Buddy names are stitched on a pillow in the room, so they stay short. */
export const BUDDY_NAME_MAX_LENGTH = 10;

export interface UserProfile {
  id: string;
  username: string | null;
  buddy_name: string;
  buddy_look: BuddyLook;
  session_minutes: number;
}

type Page = "loading" | "welcome" | "buddy" | "auth";
type AuthMode = "sign-up" | "sign-in";

/** Every new account starts with 20-minute sessions; they change it from the timer screen. */
const DEFAULT_SESSION_MINUTES = 20;
const profileSelect = "id, username, buddy_name, buddy_look, session_minutes";
/** There is one buddy (the plain "blob" drawing). The look picker is gone, and older cat/owl accounts show this buddy too. */
export const DEFAULT_BUDDY_LOOK: BuddyLook = "blob";

function messageFromError(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    return String(error.message);
  }
  return "Something went wrong. Please try again.";
}

function friendlyError(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    if ("code" in error && error.code === "23505") {
      return "That username is already taken. Please choose another.";
    }
    if ("code" in error && error.code === "23514") {
      return "Please use 3–20 letters, numbers, or underscores for your username.";
    }
    if ("message" in error && typeof error.message === "string") {
      const msg = (error.message as string).toLowerCase();
      if (msg.includes("invalid login credentials") || msg.includes("invalid credentials")) {
        return "Incorrect email or password.";
      }
      if (msg.includes("email not confirmed")) {
        return "Please confirm your email before logging in. Check your inbox for the confirmation link.";
      }
      if (msg.includes("user already registered") || msg.includes("email already in use") || msg.includes("already been registered")) {
        return "An account with that email already exists. Try logging in instead.";
      }
      if (msg.includes("password should be at least") || msg.includes("password must be at least")) {
        return "Your password must be at least 6 characters.";
      }
      if (msg.includes("unable to validate email") || msg.includes("invalid email") || msg.includes("email address is invalid")) {
        return "Please enter a valid email address.";
      }
      if (msg.includes("too many requests") || msg.includes("for security purposes, you can only request this") || msg.includes("rate limit")) {
        return "Too many attempts. Please wait a moment and try again.";
      }
      if (msg.includes("signup is disabled") || msg.includes("signups not allowed")) {
        return "New accounts are currently unavailable. Please try again later.";
      }
    }
  }
  return messageFromError(error);
}

async function getOrCreateProfile(user: User): Promise<UserProfile> {
  const { data, error } = await supabase
    .from("profiles")
    .select(profileSelect)
    .eq("id", user.id)
    .maybeSingle();

  if (error) throw error;
  if (data) return data as UserProfile;

  const metadata = user.user_metadata ?? {};
  const requestedName =
    typeof metadata.buddy_name === "string" ? metadata.buddy_name.trim() : "";
  const { data: created, error: createError } = await supabase
    .from("profiles")
    .insert({
      id: user.id,
      buddy_name: requestedName.slice(0, BUDDY_NAME_MAX_LENGTH) || "Tomo",
      buddy_look: DEFAULT_BUDDY_LOOK,
      session_minutes: DEFAULT_SESSION_MINUTES,
    })
    .select(profileSelect)
    .single();

  if (createError) throw createError;
  return created as UserProfile;
}

/** A starting username from the email, e.g. "lisa.m+2@gmail.com" becomes "lisa_m". Fits the 3–20 letters, numbers and underscores rule. */
function usernameFromEmail(email: string) {
  const local = email.split("@")[0].split("+")[0].toLowerCase();
  const cleaned = local.replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 20);
  return cleaned.length >= 3 ? cleaned : "tomo_pal";
}

/**
 * Finishes a new account's profile without asking for a username: it is made from the email,
 * with a few random digits added if someone already has it.
 */
async function completeProfile(user: User, buddyName: string): Promise<UserProfile> {
  const base = usernameFromEmail(user.email ?? "");
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const username = attempt === 0
      ? base
      : `${base.slice(0, 15)}_${Math.floor(1000 + Math.random() * 9000)}`;
    const { data, error } = await supabase
      .from("profiles")
      .update({
        username,
        buddy_name: buddyName.trim().slice(0, BUDDY_NAME_MAX_LENGTH) || "Tomo",
        buddy_look: DEFAULT_BUDDY_LOOK,
        session_minutes: DEFAULT_SESSION_MINUTES,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id)
      .select(profileSelect)
      .single();
    // 23505: username taken, so try again with digits on the end
    if (error && "code" in error && error.code === "23505") continue;
    if (error) throw error;
    if (!data) throw new Error("Your profile could not be saved. Please try again.");
    return data as UserProfile;
  }
  throw new Error("Your profile could not be saved. Please try again.");
}


function formatDuration(minutes: number) {
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    return remainder ? `${hours} hr ${remainder} min` : `${hours} hr`;
  }
  return `${minutes} min`;
}

export function BuddyAvatar({
  look,
  className = "",
}: {
  look: BuddyLook;
  className?: string;
}) {
  return (
    <svg className={className} viewBox="0 0 72 72" aria-hidden="true">
      {look === "cat" && (
        <path className="avatar-ears" d="M15 31 18 8l18 15L54 8l3 23" />
      )}
      {look === "owl" && (
        <path className="avatar-ears" d="M15 29q3-18 12-15m30 15q-3-18-12-15" />
      )}
      <path className="avatar-body" d="M13 62c2-24 9-38 23-38s21 14 23 38z" />
      {look === "owl" && (
        <>
          <circle className="avatar-eye-ring" cx="27" cy="43" r="9" />
          <circle className="avatar-eye-ring" cx="45" cy="43" r="9" />
          <path className="avatar-beak" d="m36 46 4 5h-8z" />
        </>
      )}
      {look !== "owl" && (
        <>
          <circle className="avatar-eye" cx="27" cy="43" r="2.3" />
          <circle className="avatar-eye" cx="45" cy="43" r="2.3" />
          <path className="avatar-smile" d="M31 51q5 5 10 0" />
        </>
      )}
    </svg>
  );
}

function StepMarker({ step }: { step: number }) {
  return (
    <div className="onboarding-progress" aria-label={`Step ${step} of 2`}>
      <span className={step >= 1 ? "active" : ""} />
      <span className={step >= 2 ? "active" : ""} />
      <span className="onboarding-step-label">Step {step} of 2</span>
    </div>
  );
}

export function OnboardingFlow({
  onComplete,
}: {
  onComplete: (profile: UserProfile, email: string, isNewAccount?: boolean) => void;
}) {
  const [page, setPage] = useState<Page>("loading");
  const [authMode, setAuthMode] = useState<AuthMode>("sign-up");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [buddyName, setBuddyName] = useState("Tomo");
  const buddyLook = DEFAULT_BUDDY_LOOK;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [confirmPasswordTouched, setConfirmPasswordTouched] = useState(false);

  const acceptUser = useCallback(
    async (user: User, fromRestore = false) => {
      const profile = await getOrCreateProfile(user);
      const metadata = user.user_metadata ?? {};
      const metadataBuddyName =
        typeof metadata.buddy_name === "string" ? metadata.buddy_name.trim() : "";
      const restoredBuddyName =
        !profile.username && profile.buddy_name === "Tomo" && metadataBuddyName
          ? metadataBuddyName
          : profile.buddy_name;
      // Restore saved buddy details before the setup form can write them back.
      setBuddyName(restoredBuddyName?.trim() || "Tomo");
      if (profile.username) {
        onComplete(profile, user.email ?? "");
      } else if (fromRestore) {
        // Incomplete profile found on startup — either mid-setup state or a
        // stale session for a soft-deleted account. Sign out and go to welcome
        // so the user starts cleanly instead of landing mid-flow.
        await supabase.auth.signOut();
        setPage("welcome");
      } else {
        // New account: finish the profile behind the scenes and go straight to the room (and the tour)
        const completed = await completeProfile(user, restoredBuddyName?.trim() || "Tomo");
        onComplete(completed, user.email ?? "", true);
      }
    },
    [onComplete],
  );

  useEffect(() => {
    let mounted = true;
    // Use getUser() rather than getSession() so the session is validated
    // against the server. This rejects stale tokens for deleted/soft-deleted
    // accounts instead of silently treating them as valid.
    void supabase.auth.getUser().then(async ({ data, error }) => {
      if (!mounted) return;
      if (error || !data.user) {
        setPage("welcome");
        return;
      }
      try {
        await acceptUser(data.user, true);
      } catch (profileError) {
        if (!mounted) return;
        void supabase.auth.signOut();
        setErrorMessage('Could not load your profile. Please sign in again.');
        setPage('welcome');
      }
    });
    return () => {
      mounted = false;
    };
  }, [acceptUser]);

  const finishSignIn = async (user: User) => {
    await acceptUser(user);
    setStatusMessage("");
  };

  const submitAuthentication = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage("");
    setStatusMessage("");
    const normalizedEmail = email.trim().toLowerCase();

    if (authMode === "sign-up" && password !== confirmPassword) {
      setErrorMessage("Those passwords do not match.");
      return;
    }
    if (password.length < 6) {
      setErrorMessage("Your password must be at least 6 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (authMode === "sign-up") {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            data: {
              buddy_name: buddyName.trim().slice(0, BUDDY_NAME_MAX_LENGTH) || "Tomo",
              buddy_look: buddyLook,
            },
          },
        });
        if (error) throw error;
        setEmail(normalizedEmail);
        setPassword("");
        setConfirmPassword("");
        if (data.session && data.user) {
          await finishSignIn(data.user);
        } else {
          setAuthMode("sign-in");
          setStatusMessage(
            "Check your email to confirm your account, then come back here and log in.",
          );
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (error) throw error;
        if (!data.user)
          throw new Error("Sign-in succeeded but no account was returned.");
        await finishSignIn(data.user);
      }
    } catch (error) {
      setErrorMessage(friendlyError(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  function navigatePage(nextPage: Page) {
    setShowPassword(false);
    setShowConfirmPassword(false);
    setConfirmPasswordTouched(false);
    setPage(nextPage);
  }

  if (page === "loading") {
    return (
      <main className="app-shell onboarding-shell">
        <section className="study-window onboarding-window">
          <div className="onboarding-loading">
            <span className="loading-mark">✦</span>
            <p>Getting your study space ready…</p>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className={`app-shell onboarding-shell ${page === "welcome" ? "welcome-shell" : ""}`}>
      <section
        className="study-window onboarding-window"
        aria-label="Tomo's Nook setup"
      >

        <div className="onboarding-content">
          {page === "welcome" && (
            <section className="onboarding-card welcome-card">
              <p className="eyebrow">A little companion for your focus</p>
              <h1><span>Tomo's</span><span>Nook</span></h1>
              <div className="welcome-buddy" aria-hidden="true">
                <img className="welcome-mark" src={welcomeMark} alt="" />
              </div>
              <p className="onboarding-copy">
                Stay focused, finish sessions, and help your buddy grow along
                the way.
              </p>
              {errorMessage && (
                <p className="form-message error" role="alert">
                  {errorMessage}
                </p>
              )}
              <button
                className="onboarding-primary"
                onClick={() => {
                  setErrorMessage("");
                  navigatePage("buddy");
                  setAuthMode("sign-up");
                }}
              >
                Get started
              </button>
              <p className="onboarding-switch">
                Already have an account?{" "}
                <button
                  onClick={() => {
                    setErrorMessage("");
                    setStatusMessage("");
                    setAuthMode("sign-in");
                    navigatePage("auth");
                  }}
                >
                  Log in
                </button>
              </p>
            </section>
          )}

          {page === "buddy" && (
            <section className="onboarding-card">
              <StepMarker step={1} />
              <h1>Meet your study buddy</h1>
              <p className="onboarding-copy">
                Give your buddy a name.
              </p>

              <BuddyAvatar look={DEFAULT_BUDDY_LOOK} className="buddy-name-avatar" />

              <label className="onboarding-label" htmlFor="buddy-name">
                Name
              </label>
              <input
                id="buddy-name"
                className="onboarding-input"
                value={buddyName}
                onChange={(event) => setBuddyName(event.target.value)}
                maxLength={BUDDY_NAME_MAX_LENGTH}
                autoComplete="off"
              />
              <p className="field-hint">
                Up to {BUDDY_NAME_MAX_LENGTH} characters. You can change this later in Settings.
              </p>
              {!buddyName.trim() ? (
                <p className="form-message error" role="alert">
                  Please enter a name for your buddy.
                </p>
              ) : (
                <div className="buddy-name-preview">
                  <span>How it shows on the timer</span>
                  <strong>{buddyName.trim()}</strong>
                </div>
              )}

              <div className="onboarding-actions">
                <button
                  className="onboarding-secondary"
                  onClick={() => navigatePage("welcome")}
                >
                  Back
                </button>
                <button
                  className="onboarding-primary compact"
                  disabled={!buddyName.trim()}
                  onClick={() => {
                    setErrorMessage("");
                    navigatePage("auth");
                  }}
                >
                  Continue
                </button>
              </div>
            </section>
          )}

          {page === "auth" && (
            <section className="onboarding-card auth-card">
              <StepMarker step={2} />
              <div className="auth-heading">
                <div>
                  <p className="eyebrow">Your buddy is waiting</p>
                  <h1>
                    {authMode === "sign-up" ? "Create your account" : "Log in"}
                  </h1>
                </div>
              </div>
              {authMode === "sign-in" && (
                <p className="onboarding-copy">
                  Welcome back. Your study space is ready.
                </p>
              )}

              <form className="onboarding-form" onSubmit={submitAuthentication}>
                  <label className="onboarding-label" htmlFor="account-email">
                    Email
                  </label>
                  <input
                    id="account-email"
                    className="onboarding-input"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                  />
                  <label className="onboarding-label" htmlFor="account-password">
                    Password
                  </label>
                  <div className="password-wrapper">
                    <input
                      id="account-password"
                      className="onboarding-input"
                      type={showPassword ? "text" : "password"}
                      autoComplete={
                        authMode === "sign-up" ? "new-password" : "current-password"
                      }
                      minLength={6}
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="At least 6 characters"
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      {showPassword ? (
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path d="M2 2l12 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                          <path d="M6.5 4.5C7 4.2 7.5 4 8 4c3.5 0 6 4 6 4s-.8 1.6-2.3 2.8M4.1 5.6C2.6 6.8 2 8 2 8s2.5 4 6 4c.7 0 1.4-.2 2-.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                        </svg>
                      ) : (
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path d="M2 8s2.5-4 6-4 6 4 6 4-2.5 4-6 4-6-4-6-4z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
                          <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.5"/>
                        </svg>
                      )}
                    </button>
                  </div>
                  {authMode === "sign-up" && password.length > 0 && (
                    <ul className="pw-requirements" aria-label="Password requirements">
                      <li className={`pw-requirement ${password.length >= 6 ? "met" : "unmet"}`}>
                        <span aria-hidden="true">{password.length >= 6 ? "✓" : "○"}</span>
                        At least 6 characters
                      </li>
                    </ul>
                  )}
                  {authMode === "sign-up" && (
                    <>
                      <label
                        className="onboarding-label"
                        htmlFor="confirm-password"
                      >
                        Confirm password
                      </label>
                      <div className="password-wrapper">
                        <input
                          id="confirm-password"
                          className="onboarding-input"
                          type={showConfirmPassword ? "text" : "password"}
                          autoComplete="new-password"
                          required
                          value={confirmPassword}
                          onChange={(event) =>
                            setConfirmPassword(event.target.value)
                          }
                          onBlur={() => setConfirmPasswordTouched(true)}
                          placeholder="Enter your password again"
                        />
                        <button
                          type="button"
                          className="password-toggle"
                          aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                          onClick={() => setShowConfirmPassword((v) => !v)}
                        >
                          {showConfirmPassword ? (
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                              <path d="M2 2l12 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                              <path d="M6.5 4.5C7 4.2 7.5 4 8 4c3.5 0 6 4 6 4s-.8 1.6-2.3 2.8M4.1 5.6C2.6 6.8 2 8 2 8s2.5 4 6 4c.7 0 1.4-.2 2-.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                            </svg>
                          ) : (
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                              <path d="M2 8s2.5-4 6-4 6 4 6 4-2.5 4-6 4-6-4-6-4z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
                              <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.5"/>
                            </svg>
                          )}
                        </button>
                      </div>
                      {/* Checks as they type, like the length rule above; it only says "don't match" once they leave the field */}
                      {confirmPassword.length > 0 && (
                        <ul className="pw-requirements" aria-label="Password match" aria-live="polite">
                          <li className={`pw-requirement ${password === confirmPassword ? "met" : "unmet"}`}>
                            <span aria-hidden="true">{password === confirmPassword ? "✓" : "○"}</span>
                            {password === confirmPassword
                              ? "Passwords match"
                              : confirmPasswordTouched
                                ? "Passwords don't match yet"
                                : "Passwords match"}
                          </li>
                        </ul>
                      )}
                    </>
                  )}
                  {errorMessage && (
                    <p className="form-message error" role="alert">
                      {errorMessage}
                    </p>
                  )}
                  {statusMessage && (
                    <p className="form-message success" role="status">
                      {statusMessage}
                    </p>
                  )}
                  <button
                    className="onboarding-primary full-width"
                    type="submit"
                    disabled={isSubmitting}
                  >
                    {isSubmitting
                      ? "Please wait…"
                      : authMode === "sign-up"
                        ? "Create account & continue"
                        : "Log in & continue"}
                  </button>
                </form>

              <p className="onboarding-switch">
                {authMode === "sign-up"
                  ? "Already have an account?"
                  : "New here?"}{" "}
                <button
                  onClick={() => {
                    setErrorMessage("");
                    setStatusMessage("");
                    setShowPassword(false);
                    setShowConfirmPassword(false);
                    setConfirmPasswordTouched(false);
                    setAuthMode(authMode === "sign-up" ? "sign-in" : "sign-up");
                  }}
                >
                  {authMode === "sign-up" ? "Log in" : "Create an account"}
                </button>
              </p>
              <div className="onboarding-actions">
                <button
                  className="onboarding-secondary"
                  onClick={() => {
                    setErrorMessage("");
                    navigatePage(authMode === "sign-up" ? "buddy" : "welcome");
                  }}
                >
                  Back
                </button>
              </div>
            </section>
          )}
        </div>
      </section>
    </main>
  );
}
