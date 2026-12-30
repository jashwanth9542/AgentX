import React, { useState } from 'react';
import { Check, Plus, RotateCcw, ShieldOff, Square, Trash2, User, Volume2 } from 'lucide-react';
import {
  FAMILY_PROFILE_LIST,
  familyProfileToUserType,
  userTypeToFamilyProfile,
} from '../../config/familyProfiles';
import { AgentXLogo } from '../common/AgentXLogo';
import { validatePublicHttpsUrl } from '../../services/appLauncher';
import { detectRuntimeCapabilities } from '../../services/platformAdapters';
import {
  loadPersonalShortcuts,
  savePersonalShortcuts,
} from '../../services/universalDiscoveryService';
import type { PersonalShortcut, PlatformCapabilities } from '../../types/platform';
import {
  startOAuthConnection,
  type OAuthProviderId,
} from '../../services/supabaseBackendService';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { PERSONALITY_MODE_ORDER, PERSONALITY_THEMES } from '../../config/themes';
import { useAgentX } from '../../state/AgentXContext';
import type { PersonalityModeId, PreferredLanguage } from '../../types/agentx';

export const ProfileSettingsSection: React.FC = () => {
  const {
    studentProfile,
    updateStudentProfile,
    setPersonalityMode,
    voice,
    voicePreferences,
    updateVoicePreferences,
    theme,
  speechLocale,
  setSpeechLocale,
  easyModeSettings,
  updateEasyModeSettings,
  authSession,
  logoutAccount,
  clearAccountPersonalData,
  media,
  } = useAgentX();

  const accountId = authSession?.userId || 'guest';
  const [shortcuts, setShortcuts] = React.useState<PersonalShortcut[]>(() =>
    loadPersonalShortcuts(accountId)
  );
  const [shortcutName, setShortcutName] = React.useState('');
  const [shortcutUrl, setShortcutUrl] = React.useState('');
  const [shortcutError, setShortcutError] = React.useState<string | null>(null);
  const [capabilities, setCapabilities] = React.useState<PlatformCapabilities | null>(null);

  React.useEffect(() => {
    void detectRuntimeCapabilities().then(setCapabilities);
  }, []);

  const [subjectsText, setSubjectsText] = useState(
    studentProfile.subjects.join(', ')
  );
  const [savedBanner, setSavedBanner] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const subjects = subjectsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    updateStudentProfile({ subjects });
    setSavedBanner(true);
    window.setTimeout(() => setSavedBanner(false), 1800);
  };

  return (
    <form onSubmit={handleSave} className="glass-panel space-y-4 rounded-2xl p-5">
      {/* Account & Session Management */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <div className="space-y-0.5 text-xs">
          <div className="flex items-center gap-2 font-semibold text-white">
            <span>
              {authSession?.mode === 'guest'
                ? 'Guest Mode (Local Browser Session)'
                : authSession?.fullName || 'Signed In'}
            </span>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-normal text-slate-300">
              {authSession?.provider === 'guest'
                ? 'Offline-ready'
                : authSession?.email || authSession?.provider}
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Account data, tasks, and preferences are isolated per account in this browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => clearAccountPersonalData()}
            className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
          >
            Reset Account Data
          </button>
          <button
            type="button"
            onClick={() => void logoutAccount()}
            className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-100 hover:bg-rose-500/25"
          >
            {authSession?.mode === 'guest' ? 'Create Account / Sign In' : 'Logout / Switch Account'}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4" style={{ color: theme.secondaryHex }} />
          <h2 className="text-sm font-medium text-white">
            Personal Profile (Local Only)
          </h2>
        </div>

        {savedBanner && (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
            <Check className="h-3.5 w-3.5" />
            Saved locally
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Full Name</span>
          <input
            type="text"
            value={studentProfile.name}
            onChange={(e) => updateStudentProfile({ name: e.target.value })}
            placeholder="e.g., Aarav Sharma"
            className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-white/25 focus:outline-none"
          />
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Preferred Nickname</span>
          <input
            type="text"
            value={studentProfile.nickname}
            onChange={(e) => updateStudentProfile({ nickname: e.target.value })}
            placeholder="Used in smart greetings"
            className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-white/25 focus:outline-none"
          />
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400">College / University</span>
          <input
            type="text"
            value={studentProfile.college}
            onChange={(e) => updateStudentProfile({ college: e.target.value })}
            placeholder="e.g., IIT / NIT / State Univ"
            className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-white/25 focus:outline-none"
          />
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Course &amp; Academic Year</span>
          <div className="flex gap-2">
            <input
              type="text"
              value={studentProfile.course}
              onChange={(e) => updateStudentProfile({ course: e.target.value })}
              placeholder="B.Tech CSE"
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-white/25 focus:outline-none"
            />
            <input
              type="text"
              value={studentProfile.academicYear}
              onChange={(e) => updateStudentProfile({ academicYear: e.target.value })}
              placeholder="3rd Yr"
              className="w-24 rounded-xl border border-white/10 bg-black/30 px-2.5 py-2 text-xs text-white placeholder-slate-500 focus:border-white/25 focus:outline-none"
            />
          </div>
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Preferred Language</span>
          <select
            value={studentProfile.preferredLanguage}
            onChange={(e) =>
              updateStudentProfile({
                preferredLanguage: e.target.value as PreferredLanguage,
              })
            }
            className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white focus:outline-none"
          >
            <option value="en">English</option>
            <option value="te">Telugu (తెలుగు)</option>
            <option value="hi">Hindi (हिन्दी)</option>
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Default Personality</span>
          <select
            value={studentProfile.defaultPersonality}
            onChange={(e) => {
              const mode = e.target.value as PersonalityModeId;
              updateStudentProfile({ defaultPersonality: mode });
              setPersonalityMode(mode);
            }}
            className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white focus:outline-none"
          >
            {PERSONALITY_MODE_ORDER.map((id) => (
              <option key={id} value={id}>
                {PERSONALITY_THEMES[id].name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block space-y-1 text-xs">
        <span className="text-slate-400">Subjects (comma-separated)</span>
        <input
          type="text"
          value={subjectsText}
          onChange={(e) => setSubjectsText(e.target.value)}
          placeholder="Algorithms, Operating Systems, Linear Algebra"
          className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-white/25 focus:outline-none"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="text-slate-400">Academic Goals</span>
        <textarea
          rows={2}
          value={studentProfile.academicGoals}
          onChange={(e) => updateStudentProfile({ academicGoals: e.target.value })}
          placeholder="e.g., Ace semester finals and ship our Agentic AI hackathon demo"
          className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-white/25 focus:outline-none"
        />
      </label>

      {/* Voice Settings */}
      <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <div className="flex justify-between text-slate-400">
            <span>Voice Speed</span>
            <span className="font-mono-tech">{studentProfile.voiceRate.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min={0.75}
            max={1.35}
            step={0.05}
            value={studentProfile.voiceRate}
            onChange={(e) =>
              updateStudentProfile({ voiceRate: parseFloat(e.target.value) })
            }
            className="w-full accent-cyan-400"
          />
        </label>

        <label className="space-y-1 text-xs">
          <div className="flex justify-between text-slate-400">
            <span>Voice Pitch</span>
            <span className="font-mono-tech">{studentProfile.voicePitch.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0.8}
            max={1.3}
            step={0.05}
            value={studentProfile.voicePitch}
            onChange={(e) =>
              updateStudentProfile({ voicePitch: parseFloat(e.target.value) })
            }
            className="w-full accent-cyan-400"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              voice.speak(
                `Hello ${studentProfile.nickname || 'friend'}, AgentX voice preferences are active.`
              )
            }
            className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs text-slate-200 hover:text-white"
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>Preview Voice</span>
          </button>

          <button
            type="button"
            disabled={!voice.lastSpokenText}
            onClick={voice.repeatLastResponse}
            className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs text-slate-200 hover:text-white disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Repeat Last</span>
          </button>

          {voice.isSpeaking && (
            <button
              type="button"
              onClick={voice.stopSpeaking}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/25 px-3 py-2 text-xs font-medium text-rose-100 hover:bg-rose-500/35"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop Speaking</span>
            </button>
          )}
        </div>

        <button
          type="submit"
          className="rounded-xl px-4 py-2 text-xs font-semibold text-white"
          style={{
            background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
          }}
        >
          Save Profile
        </button>
      </div>

      {/* Adaptive Family Mode Profile Selector */}
      <div className="border-t border-white/10 pt-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Adaptive Family Mode
          </h3>
          <span className="text-[11px] text-slate-400">
            How would you like AgentX to help you?
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {FAMILY_PROFILE_LIST.map((profile) => {
            const active =
              userTypeToFamilyProfile(studentProfile.userType) === profile.id;
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() => {
                  updateStudentProfile({
                    userType: familyProfileToUserType(profile.id),
                    ...(profile.recommendedVoiceRate
                      ? { voiceRate: profile.recommendedVoiceRate }
                      : {}),
                  });
                  if (profile.easyModeRecommended) {
                    updateEasyModeSettings({
                      enabled: true,
                      slowerSpeech: true,
                    });
                  }
                }}
                className={`rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                  active
                    ? 'border-cyan-400/60 bg-cyan-500/20 text-white'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                <div className="font-semibold">{profile.label}</div>
                <div className="mt-0.5 line-clamp-2 text-[10px] text-slate-400">
                  {profile.tagline}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Voice Studio (Browser SpeechSynthesis) */}
      <div className="border-t border-white/10 pt-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4" style={{ color: theme.secondaryHex }} />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Voice Studio
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            {voice.availableVoices.length} browser voices detected
          </span>
        </div>

        {/* Language Tabs */}
        <div>
          <span className="mb-1.5 block text-xs text-slate-400">
            Voice Language
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'en-IN', label: 'English (India)' },
                { id: 'te-IN', label: 'Telugu' },
                { id: 'hi-IN', label: 'Hindi' },
              ] as const
            ).map((lang) => {
              const active = speechLocale === lang.id;
              return (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => setSpeechLocale(lang.id)}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                    active
                      ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {lang.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Per-Language Voice Selector */}
        {(() => {
          const langPrefix = speechLocale.split('-')[0].toLowerCase();
          const matchingVoices = voice.availableVoices.filter((v) =>
            v.lang.toLowerCase().startsWith(langPrefix)
          );
          const otherVoices = voice.availableVoices.filter(
            (v) => !v.lang.toLowerCase().startsWith(langPrefix)
          );
          const selectedForLocale =
            voicePreferences.voiceByLocale?.[speechLocale] ??
            voicePreferences.selectedVoiceURI ??
            '';

          return (
            <div>
              <label className="mb-1 flex items-center justify-between text-xs text-slate-400">
                <span>Preferred Voice for {speechLocale}</span>
                <span className="text-[11px] text-slate-500">
                  {matchingVoices.length} matching
                </span>
              </label>
              <select
                value={selectedForLocale}
                onChange={(e) => {
                  const uri = e.target.value;
                  updateVoicePreferences({
                    selectedVoiceURI: uri,
                    voiceByLocale: {
                      ...(voicePreferences.voiceByLocale ?? {}),
                      [speechLocale]: uri,
                    },
                  });
                }}
                className="w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white focus:outline-none"
              >
                <option value="">
                  Auto-select best local {speechLocale} voice
                </option>
                {matchingVoices.length > 0 && (
                  <optgroup label={`Matching ${speechLocale} Voices`}>
                    {matchingVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang}) · {v.localService ? 'Local' : 'Remote'}
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherVoices.length > 0 && (
                  <optgroup label="Other Installed Voices">
                    {otherVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang}) · {v.localService ? 'Local' : 'Remote'}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {matchingVoices.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-300/90">
                  No native {speechLocale} voice is installed on this browser;
                  AgentX will fall back cleanly or use your selected voice.
                </p>
              )}
            </div>
          );
        })()}

        {/* Voice Style Presets */}
        <div>
          <span className="mb-1.5 block text-xs text-slate-400">
            Voice Style Presets
          </span>
          <div className="flex flex-wrap gap-2">
            {[
              { label: 'Friendly Companion', rate: 0.98, pitch: 1.02, slow: false },
              { label: 'Energetic Bestie', rate: 1.05, pitch: 1.08, slow: false },
              { label: 'Calm Study Assistant', rate: 0.9, pitch: 1.0, slow: false },
              { label: 'Professional Assistant', rate: 0.96, pitch: 0.97, slow: false },
              { label: 'Easy Mode', rate: 0.82, pitch: 1.0, slow: true },
            ].map((preset) => {
              const isSelected =
                Math.abs((studentProfile.voiceRate ?? 0.98) - preset.rate) < 0.015 &&
                Math.abs((studentProfile.voicePitch ?? 1.02) - preset.pitch) < 0.015;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    updateStudentProfile({
                      voiceRate: preset.rate,
                      voicePitch: preset.pitch,
                    });
                    updateEasyModeSettings({ slowerSpeech: preset.slow });
                  }}
                  className={`rounded-xl border px-3 py-1.5 text-xs transition ${
                    isSelected
                      ? 'border-violet-400/50 bg-violet-500/20 text-violet-100'
                      : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sliders */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 flex justify-between text-xs text-slate-400">
              <span>Speed</span>
              <span>{(studentProfile.voiceRate ?? 0.98).toFixed(2)}x</span>
            </label>
            <input
              type="range"
              min="0.7"
              max="1.35"
              step="0.02"
              value={studentProfile.voiceRate ?? 0.98}
              onChange={(e) =>
                updateStudentProfile({ voiceRate: Number(e.target.value) })
              }
              className="w-full accent-cyan-400"
            />
          </div>

          <div>
            <label className="mb-1 flex justify-between text-xs text-slate-400">
              <span>Pitch</span>
              <span>{(studentProfile.voicePitch ?? 1.02).toFixed(2)}</span>
            </label>
            <input
              type="range"
              min="0.75"
              max="1.3"
              step="0.02"
              value={studentProfile.voicePitch ?? 1.02}
              onChange={(e) =>
                updateStudentProfile({ voicePitch: Number(e.target.value) })
              }
              className="w-full accent-cyan-400"
            />
          </div>

          <div>
            <label className="mb-1 flex justify-between text-xs text-slate-400">
              <span>Volume</span>
              <span>{Math.round(voicePreferences.volume * 100)}%</span>
            </label>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              value={voicePreferences.volume}
              onChange={(e) =>
                updateVoicePreferences({ volume: Number(e.target.value) })
              }
              className="w-full accent-cyan-400"
            />
          </div>
        </div>

        {/* Slow Speech & Preview Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={easyModeSettings.slowerSpeech}
              onChange={(e) =>
                updateEasyModeSettings({ slowerSpeech: e.target.checked })
              }
              className="h-4 w-4 rounded border-white/20 bg-slate-900 accent-cyan-400"
            />
            <span>Slow Speech (Easy Mode clarity)</span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const samples: Record<string, string> = {
                  'en-IN':
                    "Hey! I'm AgentX, your personal companion. Ready whenever you are.",
                  'te-IN':
                    'హలో మావా! నేను AgentX. నీకు ఏం సహాయం కావాలో చెప్పు.',
                  'hi-IN':
                    'नमस्ते दोस्त! मैं AgentX हूँ। बताइए, आज मैं आपकी क्या मदद कर सकता हूँ?',
                };
                voice.speak(samples[speechLocale] ?? samples['en-IN'], undefined, undefined, {
                  localeOverride: speechLocale,
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-100 hover:bg-cyan-500/25 transition"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Preview Voice
            </button>

            <button
              type="button"
              onClick={() => voice.repeatLastResponse()}
              disabled={!voice.lastSpokenText}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 disabled:opacity-40 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Repeat
            </button>

            <button
              type="button"
              onClick={() => voice.stopSpeaking()}
              disabled={!voice.isSpeaking}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/15 px-3 py-1.5 text-xs text-rose-100 hover:bg-rose-500/25 disabled:opacity-40 transition"
            >
              <Square className="h-3 w-3" />
              Stop
            </button>

            <button
              type="button"
              onClick={() => {
                updateVoicePreferences({
                  selectedVoiceURI: '',
                  voiceByLocale: {},
                  volume: 1,
                });
                updateStudentProfile({ voiceRate: 0.98, voicePitch: 1.02 });
                updateEasyModeSettings({ slowerSpeech: false });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-400 hover:text-white hover:bg-white/10 transition"
            >
              Reset
            </button>
          </div>
        </div>
      </div>
      {/* Connected Google Workspace Integrations (Supabase OAuth) */}
      <div className="border-t border-white/10 pt-4 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Connected Google Apps (Free Access)
          </h3>
          <span className="text-[11px] text-slate-400">
            {authSession?.mode === 'authenticated' && isSupabaseConfigured()
              ? 'Ready to connect'
              : 'Sign in with Supabase to connect'}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'gmail', label: 'Gmail' },
              { id: 'google_calendar', label: 'Google Calendar' },
              { id: 'google_drive', label: 'Google Drive' },
            ] as Array<{ id: OAuthProviderId; label: string }>
          ).map((prov) => (
            <button
              key={prov.id}
              type="button"
              disabled={authSession?.mode !== 'authenticated' || !isSupabaseConfigured()}
              onClick={() => {
                void startOAuthConnection(prov.id).then((res) => {
                  if (res.ok && res.data.authorizationUrl) {
                    window.location.assign(res.data.authorizationUrl);
                  }
                });
              }}
              className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10 disabled:opacity-45"
            >
              Connect {prov.label}
            </button>
          ))}
        </div>
      </div>

      {/* Personal Shortcuts & Central Permissions Dashboard */}
      <div className="border-t border-white/10 pt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Personal Shortcuts (Account-Isolated)
          </h3>
          <span className="text-[11px] text-slate-400">
            Say &ldquo;Open [shortcut name]&rdquo;
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            type="text"
            value={shortcutName}
            onChange={(e) => setShortcutName(e.target.value)}
            placeholder="Shortcut name (e.g., college portal)"
            className="rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-white placeholder-slate-500"
          />
          <input
            type="url"
            value={shortcutUrl}
            onChange={(e) => setShortcutUrl(e.target.value)}
            placeholder="https://erp.example.edu"
            className="rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-white placeholder-slate-500"
          />
          <button
            type="button"
            onClick={() => {
              setShortcutError(null);
              const valid = validatePublicHttpsUrl(shortcutUrl);
              if (!shortcutName.trim() || !valid) {
                setShortcutError('Enter a shortcut name and valid public https:// URL.');
                return;
              }
              const next: PersonalShortcut[] = [
                {
                  id: `sc-${Date.now()}`,
                  name: shortcutName.trim(),
                  destination: valid,
                  action: 'open_url',
                  deviceType: 'web',
                  createdAt: new Date().toISOString(),
                },
                ...shortcuts,
              ];
              setShortcuts(next);
              savePersonalShortcuts(next, accountId);
              setShortcutName('');
              setShortcutUrl('');
            }}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-100 hover:bg-cyan-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Shortcut
          </button>
        </div>
        {shortcutError && <p className="text-[11px] text-rose-300">{shortcutError}</p>}
        {shortcuts.length > 0 && (
          <div className="space-y-1.5">
            {shortcuts.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/25 px-3 py-1.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-medium text-white">{s.name}</span>
                  <span className="ml-2 truncate text-[11px] text-slate-400">
                    {s.destination}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = shortcuts.filter((item) => item.id !== s.id);
                    setShortcuts(next);
                    savePersonalShortcuts(next, accountId);
                  }}
                  aria-label={`Delete shortcut ${s.name}`}
                  className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Central Permissions & Global Emergency Stop */}
      <div className="border-t border-white/10 pt-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Permissions, Capabilities &amp; Emergency Stop
          </h3>
          <button
            type="button"
            onClick={() => {
              voice.stopListening();
              voice.stopSpeaking();
              media.stopAllStreams();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/45 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
          >
            <ShieldOff className="h-3.5 w-3.5" />
            Emergency Stop (Revoke Active Mic/Cam/Screen)
          </button>
        </div>
        {capabilities && (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {(
              [
                ['Platform', capabilities.platform],
                ['Voice', capabilities.voiceRecognition],
                ['Speech', capabilities.speechSynthesis],
                ['Browser Nav', capabilities.browserNavigation],
                ['Camera', capabilities.camera],
                ['Screen', capabilities.screenAssistance],
                ['Notifications', capabilities.notifications],
                ['Contacts', capabilities.contacts],
                ['Dialer', capabilities.dialer],
              ] as const
            ).map(([label, status]) => (
              <span
                key={label}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-slate-300"
              >
                <strong className="text-white">{label}:</strong>{' '}
                {String(status).replace(/_/g, ' ')}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* About AgentX Branding */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs text-slate-400">
        <AgentXLogo size="sm" />
        <span>Your Friend. Your Intelligence. · Local-first AI Companion</span>
      </div>
    </form>
  );
};
