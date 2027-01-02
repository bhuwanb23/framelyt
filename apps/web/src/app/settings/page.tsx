"use client";

import { Suspense, useEffect, useState, type JSX } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Accessibility, Bell, Eye, Handshake, Palette, User, type LucideIcon } from "lucide-react";
import {
  changePassword,
  listSessions,
  revokeSession,
  updateUser,
  useSession,
} from "@/lib/auth-client";
import { ThemeToggle } from "@/components/theme-toggle";
import { SignInRedirect } from "@/components/workspace/workspace-gate";
import {
  DefaultDueDaysField,
  MutedKindsFields,
  PresencePreferenceField,
  QuietHoursFields,
  useCollaborationPreferences,
  type PreferencesState,
} from "@/components/ide/collaboration/preferences-fields";
import { cn } from "@/lib/utils";

/**
 * Wave 5 (doc 23): real /settings page. Ships only sections backed by a
 * real API — Profile (Better Auth), Appearance (theme), Notifications /
 * Collaboration defaults / Presence (user-scoped collaboration
 * preferences, shared with the sidebar Team tab). AI preferences and a
 * global Workspace section are deferred: neither has a backend yet.
 * Deep-linkable via ?section=<key>. Rendered inside the global AppFrame
 * shell like every app page (2027-01 unification); the marketing site
 * header now appears only on `/`.
 */

type SectionKey =
  "profile" | "appearance" | "notifications" | "collaboration" | "presence" | "accessibility";

const SECTIONS: Array<{ key: SectionKey; label: string; Icon: LucideIcon }> = [
  { key: "profile", label: "Profile", Icon: User },
  { key: "appearance", label: "Appearance", Icon: Palette },
  { key: "notifications", label: "Notifications", Icon: Bell },
  { key: "collaboration", label: "Collaboration defaults", Icon: Handshake },
  { key: "presence", label: "Presence", Icon: Eye },
  { key: "accessibility", label: "Accessibility", Icon: Accessibility },
];

const SECTION_KEYS = new Set<string>(SECTIONS.map((s) => s.key));

const inputClass =
  "w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm text-on-surface";

function SectionHeading({ title, children }: { title: string; children: string }): JSX.Element {
  return (
    <div className="border-b border-outline-variant pb-3">
      <h2 className="font-headline text-headline-md text-on-surface">{title}</h2>
      <p className="mt-1 text-sm text-on-surface-variant">{children}</p>
    </div>
  );
}

function ProfileSection(): JSX.Element {
  const { data, isPending, refetch } = useSession();
  const user = data?.user ?? null;
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState("");
  const [nameSaved, setNameSaved] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [sessions, setSessions] = useState<Array<{
    token: string;
    createdAt: Date | string;
    userAgent?: string | null;
  }> | null>(null);
  const [sessionsError, setSessionsError] = useState("");

  useEffect(() => {
    if (user && name === "") setName(user.name ?? "");
  }, [user, name]);

  const loadSessions = async (): Promise<void> => {
    try {
      const res = await listSessions();
      if (res.error) {
        setSessionsError("Could not list sessions.");
        setSessions([]);
        return;
      }
      setSessions(res.data ?? []);
    } catch {
      setSessionsError("Could not list sessions.");
      setSessions([]);
    }
  };

  useEffect(() => {
    if (user) void loadSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (!user) {
    // Wave 6: middleware normally redirects anonymous users before this
    // page renders; this backstop (expired/forged cookie) redirects too.
    if (isPending) {
      return <p className="text-sm text-on-surface-variant">Loading profile…</p>;
    }
    return <SignInRedirect />;
  }

  return (
    <div className="flex flex-col gap-6">
      <SectionHeading title="Profile">Your name, password, and active sessions.</SectionHeading>
      <div>
        <p className="text-label-md text-on-surface-variant">Email</p>
        <p className="mt-0.5 text-sm font-medium text-on-surface">{user.email}</p>
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setNameError("");
          setNameSaved(false);
          const trimmed = name.trim();
          if (!trimmed) {
            setNameError("Name cannot be empty.");
            return;
          }
          const res = await updateUser({ name: trimmed });
          if (res.error) {
            setNameError(res.error.message ?? "Could not update your name.");
            return;
          }
          setNameSaved(true);
          await refetch();
        }}
      >
        <label htmlFor="settings-name" className="text-label-md text-on-surface">
          Name
        </label>
        <input
          id="settings-name"
          data-testid="settings-name-input"
          className={inputClass}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {nameError ? (
          <p role="alert" className="text-sm text-error">
            {nameError}
          </p>
        ) : null}
        {nameSaved ? <p className="text-sm text-success">Name updated.</p> : null}
        <div>
          <button
            type="submit"
            data-testid="settings-name-save"
            className="rounded-lg bg-primary px-4 py-2 text-label-md text-on-primary shadow-sm hover:bg-primary-container"
          >
            Save name
          </button>
        </div>
      </form>
      <form
        className="flex flex-col gap-2 border-t border-outline-variant pt-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setPasswordError("");
          setPasswordSaved(false);
          if (newPassword.length < 8) {
            setPasswordError("New password must be at least 8 characters.");
            return;
          }
          const res = await changePassword({ currentPassword, newPassword });
          if (res.error) {
            setPasswordError(res.error.message ?? "Could not change your password.");
            return;
          }
          setCurrentPassword("");
          setNewPassword("");
          setPasswordSaved(true);
        }}
      >
        <label htmlFor="settings-current-password" className="text-label-md text-on-surface">
          Current password
        </label>
        <input
          id="settings-current-password"
          type="password"
          autoComplete="current-password"
          data-testid="settings-current-password-input"
          className={inputClass}
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
        />
        <label htmlFor="settings-new-password" className="text-label-md text-on-surface">
          New password
        </label>
        <input
          id="settings-new-password"
          type="password"
          autoComplete="new-password"
          data-testid="settings-new-password-input"
          className={inputClass}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
        {passwordError ? (
          <p role="alert" className="text-sm text-error">
            {passwordError}
          </p>
        ) : null}
        {passwordSaved ? <p className="text-sm text-success">Password changed.</p> : null}
        <div>
          <button
            type="submit"
            data-testid="settings-password-save"
            className="rounded-lg bg-primary px-4 py-2 text-label-md text-on-primary shadow-sm hover:bg-primary-container"
          >
            Change password
          </button>
        </div>
      </form>
      <div className="border-t border-outline-variant pt-4">
        <h3 className="text-label-md text-on-surface">Active sessions</h3>
        {sessionsError ? <p className="mt-2 text-sm text-error">{sessionsError}</p> : null}
        {sessions === null ? (
          <p className="mt-2 text-sm text-on-surface-variant">Loading sessions…</p>
        ) : sessions.length === 0 ? (
          <p className="mt-2 text-sm text-on-surface-variant">No other sessions listed.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {sessions.map((s) => (
              <li
                key={s.token}
                className="flex items-center justify-between gap-3 rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2"
              >
                <span className="min-w-0 text-sm text-on-surface">
                  <span className="block truncate">{s.userAgent || "Session"}</span>
                  <span className="text-xs text-on-surface-variant">
                    {new Date(s.createdAt).toLocaleString()}
                  </span>
                </span>
                <button
                  type="button"
                  data-testid="settings-session-revoke"
                  className="shrink-0 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 py-1 text-label-sm text-on-surface shadow-sm hover:bg-surface-container"
                  onClick={async () => {
                    await revokeSession({ token: s.token });
                    await loadSessions();
                  }}
                >
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function AppearanceSection(): JSX.Element {
  return (
    <div className="flex flex-col gap-4">
      <SectionHeading title="Appearance">
        Light, dark, or follow your system. Applies everywhere.
      </SectionHeading>
      <ThemeToggle />
    </div>
  );
}

const SHORTCUTS: Array<[string, string]> = [
  ["Ctrl+K", "Command palette"],
  ["Ctrl+Shift+F", "Global search"],
  ["Ctrl+J", "AI assistant"],
  ["Ctrl+B", "Toggle sidebar"],
  ["Ctrl+S", "Save"],
  ["Alt+C", "Jump to collaboration comments"],
  ["Alt+R", "Jump to reviews"],
  ["Esc", "Close dialog or panel"],
];

function AccessibilitySection(): JSX.Element {
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    try {
      setReducedMotion(window.localStorage.getItem("framelyt-reduced-motion") === "reduced");
    } catch {
      setReducedMotion(false);
    }
  }, []);
  const toggle = (next: boolean): void => {
    setReducedMotion(next);
    try {
      window.localStorage.setItem("framelyt-reduced-motion", next ? "reduced" : "auto");
    } catch {
      // storage blocked; the in-session dataset still applies
    }
    if (next) document.documentElement.dataset.reducedMotion = "reduced";
    else delete document.documentElement.dataset.reducedMotion;
  };
  return (
    <div className="flex flex-col gap-6">
      <SectionHeading title="Accessibility">
        Keyboard shortcuts and motion preferences.
      </SectionHeading>
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="settings-reduced-motion"
          data-testid="settings-reduced-motion"
          checked={reducedMotion}
          onChange={(e) => toggle(e.target.checked)}
        />
        <label htmlFor="settings-reduced-motion" className="text-sm text-on-surface">
          Reduce motion (disable interface transitions)
        </label>
      </div>
      <div>
        <h3 className="text-label-md text-on-surface">Keyboard shortcuts</h3>
        <dl className="mt-2">
          {SHORTCUTS.map(([keys, label]) => (
            <div
              key={keys}
              className="flex items-center justify-between gap-3 border-t border-outline-variant py-2 text-sm"
            >
              <dt className="text-on-surface">{label}</dt>
              <dd>
                <kbd className="rounded border border-outline-variant bg-surface-container px-1.5 py-0.5 font-mono text-mono-sm text-on-surface">
                  {keys}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function SettingsInner(): JSX.Element {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const paramSection = searchParams.get("section") ?? "";
  const [section, setSection] = useState<SectionKey>(
    SECTION_KEYS.has(paramSection) ? (paramSection as SectionKey) : "notifications",
  );
  const { prefs, error, save, setPrefs } = useCollaborationPreferences();
  const prefsState: PreferencesState | null = prefs ? { prefs, error, save, setPrefs } : null;

  const select = (key: SectionKey): void => {
    setSection(key);
    router.replace(`${pathname}?section=${key}`, { scroll: false });
  };

  // Sync when the ?section= param changes without a remount (e.g. the
  // app palette deep-links sections while already on /settings). The
  // initial state only reads the param on mount.
  useEffect(() => {
    if (SECTION_KEYS.has(paramSection)) setSection(paramSection as SectionKey);
  }, [paramSection]);

  const prefsGate = (): JSX.Element => {
    if (prefsState) return <></>;
    return (
      <p className="text-sm text-on-surface-variant" data-testid="settings-prefs-loading">
        {error ?? "Loading preferences…"}
      </p>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="flex items-center gap-3">
        <Link
          href="/workspace"
          aria-label="Back to workspace"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface shadow-sm hover:bg-surface-container"
        >
          ←
        </Link>
        <div>
          <h1 className="font-headline text-headline-md text-on-surface">Settings</h1>
          <p className="text-sm text-on-surface-variant">
            Profile, appearance, and collaboration preferences.
          </p>
        </div>
      </div>
      <div className="mt-6 grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <aside
          aria-label="Settings sections"
          className="flex flex-col gap-1 rounded-xl border border-outline-variant bg-surface-container-lowest p-2.5 shadow-sm lg:col-span-3"
        >
          {SECTIONS.map(({ key, label, Icon }) => {
            const active = section === key;
            return (
              <button
                key={key}
                type="button"
                data-testid={`settings-nav-${key}`}
                data-settings-sec={key}
                aria-current={active ? "page" : undefined}
                onClick={() => select(key)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-label-md transition-colors duration-state-change ease-state-change",
                  active
                    ? "bg-secondary-container text-on-secondary-container"
                    : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface",
                )}
              >
                <Icon size={18} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </aside>
        <main className="min-w-0 lg:col-span-9">
          <div
            data-testid={`settings-section-${section}`}
            className="rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-sm"
          >
            {section === "profile" ? <ProfileSection /> : null}
            {section === "appearance" ? <AppearanceSection /> : null}
            {section === "notifications" ? (
              <div className="flex flex-col gap-4 text-sm">
                <SectionHeading title="Notifications">
                  Quiet hours and which notification kinds reach you.
                </SectionHeading>
                {prefsGate()}
                {prefsState ? (
                  <>
                    <QuietHoursFields state={prefsState} />
                    <MutedKindsFields state={prefsState} />
                  </>
                ) : null}
              </div>
            ) : null}
            {section === "collaboration" ? (
              <div className="flex flex-col gap-4 text-sm">
                <SectionHeading title="Collaboration defaults">
                  Defaults applied when you create review requests.
                </SectionHeading>
                {prefsGate()}
                {prefsState ? <DefaultDueDaysField state={prefsState} /> : null}
                <p className="text-on-surface-variant">
                  Default reviewers and saved dashboard filters are managed where they are used — in
                  the review composer and the team dashboard.
                </p>
              </div>
            ) : null}
            {section === "presence" ? (
              <div className="flex flex-col gap-4 text-sm">
                <SectionHeading title="Presence">
                  Whether collaborators can see you as active in a workspace.
                </SectionHeading>
                {prefsGate()}
                {prefsState ? <PresencePreferenceField state={prefsState} /> : null}
              </div>
            ) : null}
            {section === "accessibility" ? <AccessibilitySection /> : null}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function SettingsPage(): JSX.Element {
  return (
    <Suspense fallback={<div className="text-sm text-on-surface-variant">Loading settings…</div>}>
      <SettingsInner />
    </Suspense>
  );
}
