"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Plug, Bell, Bot, Save, Shield } from "lucide-react";
import type { WorkspaceSettingsRecord } from "@/lib/types";

export default function SettingsPage() {
  const [settings, setSettings] = useState<WorkspaceSettingsRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    fetch("/api/workspaces/1")
      .then((r) => r.json())
      .then((d) => setSettings(d.settings));
  }, []);

  const saveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    const res = await fetch("/api/workspaces/1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "updateSettings",
        presenceVisible: settings.presenceVisible,
        quietHours: settings.quietHours,
        defaultModel: settings.defaultModel,
        agentInstructions: settings.agentInstructions,
        connections: settings.connections,
        triggers: settings.triggers,
      }),
    });
    const d = await res.json();
    if (d.settings) setSettings(d.settings);
    setSaving(false);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2500);
  };

  if (!settings) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="surface-card h-72 animate-pulse rounded-3xl" />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-zinc-400">
            Workspace Configuration
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">
            Settings & Agent Governance
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Manage collaboration preferences, default AI models, tool connections, and autonomous
            triggers.
          </p>
        </div>

        <button
          onClick={saveSettings}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-zinc-800 dark:bg-white dark:text-zinc-900"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save Changes"}
        </button>
      </div>

      {savedToast && (
        <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" />
          Workspace settings persisted to PostgreSQL.
        </div>
      )}

      <div className="mt-6 space-y-5">
        {/* Agent Defaults */}
        <section className="surface-card rounded-2xl p-6">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-rose-500" />
            <h2 className="text-base font-semibold">AI Agent Preferences</h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-500">
                Default Copilot Model
              </label>
              <select
                value={settings.defaultModel}
                onChange={(e) => setSettings({ ...settings, defaultModel: e.target.value })}
                className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                <option value="Claude 5.1">Claude 5.1</option>
                <option value="GPT-5 Thinking">GPT-5 Thinking</option>
                <option value="Gemini 2.5 Pro">Gemini 2.5 Pro</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-500">
                Quiet Hours (Notification Mute)
              </label>
              <input
                value={settings.quietHours}
                onChange={(e) => setSettings({ ...settings, quietHours: e.target.value })}
                className="w-full rounded-xl border px-3 py-2 text-sm outline-none"
                style={{ borderColor: "var(--border-subtle)" }}
              />
            </div>
          </div>

          <div className="mt-4">
            <label className="mb-1 block text-xs font-semibold text-zinc-500">
              System Instructions for Agents
            </label>
            <textarea
              value={settings.agentInstructions}
              onChange={(e) => setSettings({ ...settings, agentInstructions: e.target.value })}
              rows={3}
              className="w-full rounded-xl border p-3 text-sm outline-none"
              style={{ borderColor: "var(--border-subtle)" }}
            />
          </div>
        </section>

        {/* Collaboration Preferences */}
        <section className="surface-card rounded-2xl p-6">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-indigo-500" />
            <h2 className="text-base font-semibold">Collaboration & Presence</h2>
          </div>

          <div
            className="mt-4 flex items-center justify-between rounded-xl border p-3.5"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div>
              <p className="text-sm font-semibold">Show live cursor & room presence</p>
              <p className="text-xs text-zinc-500">
                Let teammates see which artifact or studio tab you are actively editing.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.presenceVisible}
              onChange={(e) => setSettings({ ...settings, presenceVisible: e.target.checked })}
              className="h-4 w-4 accent-zinc-900"
            />
          </div>
        </section>

        {/* Connections */}
        <section className="surface-card rounded-2xl p-6">
          <div className="flex items-center gap-2">
            <Plug className="h-4 w-4 text-emerald-500" />
            <h2 className="text-base font-semibold">Connected Tools</h2>
          </div>
          <div className="mt-4 space-y-2.5">
            {settings.connections.map((conn, idx) => (
              <div
                key={conn.id}
                className="flex items-center justify-between rounded-xl border p-3"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div>
                  <p className="text-sm font-semibold">{conn.name}</p>
                  <p className="text-xs text-zinc-500">
                    {conn.category} • {conn.status}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = [...settings.connections];
                    next[idx] = {
                      ...conn,
                      connected: !conn.connected,
                      status: !conn.connected ? "Active" : "Disconnected",
                    };
                    setSettings({ ...settings, connections: next });
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    conn.connected
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  }`}
                >
                  {conn.connected ? "Connected" : "Connect"}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Triggers */}
        <section className="surface-card rounded-2xl p-6">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-amber-500" />
            <h2 className="text-base font-semibold">Autonomous Triggers</h2>
          </div>
          <div className="mt-4 space-y-2.5">
            {settings.triggers.map((trg, idx) => (
              <div
                key={trg.id}
                className="flex items-center justify-between rounded-xl border p-3"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div>
                  <p className="text-sm font-semibold">{trg.title}</p>
                  <p className="text-xs text-zinc-500">{trg.schedule}</p>
                </div>
                <input
                  type="checkbox"
                  checked={trg.enabled}
                  onChange={(e) => {
                    const next = [...settings.triggers];
                    next[idx] = { ...trg, enabled: e.target.checked };
                    setSettings({ ...settings, triggers: next });
                  }}
                  className="h-4 w-4 accent-zinc-900"
                />
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
