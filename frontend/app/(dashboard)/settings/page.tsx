'use client'

import { useState } from 'react'
import { AlertPreference } from '@/components/workspace-alerts'
import ProviderSettings from '@/components/provider-settings'
import { motion } from 'framer-motion'
import {
  User,
  Key,
  Palette,

  Shield,
  Save,
  Check,
  Moon,
  Sun,
  Monitor,
} from 'lucide-react'
import { useTheme } from '@/components/theme-provider'
import { useAuthStore } from '@/store/auth-store'
import { api } from '@/lib/axios'

export default function SettingsPage() {
  const { user, setUser } = useAuthStore()
  const { theme, setTheme } = useTheme()
  const [activeTab, setActiveTab] = useState('profile')
  const [saved, setSaved] = useState(false)
  const [profile, setProfile] = useState({
    name: user?.name || '',
    email: user?.email || '',
  })
  const [passwords, setPasswords] = useState({
    current: '',
    newPassword: '',
    confirm: '',
  })

  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [passwordSaved, setPasswordSaved] = useState(false)
  const [sessionsNotice, setSessionsNotice] = useState('')
  async function revokeOtherSessions() {
    setError('')
    setSessionsNotice('')
    setSaving(true)
    try {
      await api.post('/auth/logout-all')
      setSessionsNotice('All other sessions have been signed out.')
    } catch {
      setError('Could not revoke other sessions. Please retry.')
    } finally {
      setSaving(false)
    }
  }
  async function save() {
    if (saving) return
    setError('')
    setSaving(true)
    try {
      if (activeTab === 'security') {
        if (passwords.newPassword !== passwords.confirm) {
          setError('Passwords do not match')
          return
        }
        await api.put('/auth/password', { current: passwords.current, newPassword: passwords.newPassword })
        setPasswords({ current: '', newPassword: '', confirm: '' })
        setPasswordSaved(true)
        setTimeout(() => setPasswordSaved(false), 3000)
        return
      }
      const response = await api.put('/auth/profile', { name: profile.name })
      setUser(response.data.user)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setError('Update failed. Check your details and retry. Passwords require at least 12 characters.')
    } finally {
      setSaving(false)
    }
  }

  const tabs = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'providers', label: 'Model providers', icon: Key },
    { id: 'security', label: 'Security', icon: Shield },
  ]

  const themes = [
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'system', label: 'System', icon: Monitor },
  ] as const

  return (
    <div className="h-full p-6 overflow-auto">
      <div className="max-w-4xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
          <p className="text-muted-foreground mt-1">
            Manage your account and preferences
          </p>
        </div>

        <div className="flex flex-col gap-4 lg:flex-row lg:gap-8">
          {/* Tab Navigation */}
          <div className="flex flex-wrap shrink-0 lg:block lg:w-48 lg:space-y-1">
            {tabs.map((tab) => {
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id)
                    setError('')
                  }}
                  className={`lg:w-full flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-all ${
                    activeTab === tab.id
                      ? 'bg-gradient-to-r from-violet-500/10 to-cyan-500/10 text-foreground border border-violet-500/20'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              )
            })}
          </div>

          {/* Tab Content */}
          <div className="flex-1">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="rounded-2xl border border-border/50 bg-card/50 backdrop-blur-sm p-8"
            >
              {activeTab === 'profile' && (
                <div className="space-y-6">
                  <h2 className="text-xl font-semibold">Profile</h2>
                  <AlertPreference />

                  <div className="flex items-center gap-4 mb-6">
                    <div className="h-16 w-16 rounded-full bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center text-white text-2xl font-bold">
                      {profile.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <p className="font-medium">{profile.name}</p>
                      <p className="text-sm text-muted-foreground">{profile.email}</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <label htmlFor="profile-name" className="text-sm font-medium mb-1.5 block">Name</label>
                      <input
                        id="profile-name"
                        type="text"
                        value={profile.name}
                        onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                        className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/50"
                      />
                    </div>
                    <div>
                      <label htmlFor="profile-email" className="text-sm font-medium mb-1.5 block">Email</label>
                      <input
                        id="profile-email"
                        type="email"
                        value={profile.email}
                        disabled
                        className="w-full rounded-xl border border-border bg-muted px-4 py-3 text-sm text-muted-foreground cursor-not-allowed"
                      />
                    </div>
                    <button
                      disabled={saving}
                      onClick={save}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 text-white font-medium text-sm hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
                      {saving ? 'Saving…' : saved ? 'Saved!' : 'Save Changes'}
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'appearance' && (
                <div className="space-y-6">
                  <h2 className="text-xl font-semibold">Appearance</h2>
                  <p className="text-sm text-muted-foreground">
                    Customize how AutoFlow looks on your device
                  </p>

                  <div className="space-y-3">
                    <label className="text-sm font-medium block">Theme</label>
                    <div className="grid grid-cols-3 gap-3">
                      {themes.map((t) => {
                        const Icon = t.icon
                        return (
                          <button
                            key={t.id}
                            onClick={() => setTheme(t.id)}
                            className={`flex flex-col items-center gap-3 p-5 rounded-xl border transition-all ${
                              theme === t.id
                                ? 'border-violet-500 bg-violet-500/10'
                                : 'border-border hover:border-border/80'
                            }`}
                          >
                            <Icon className={`h-6 w-6 ${theme === t.id ? 'text-violet-500' : 'text-muted-foreground'}`} />
                            <span className="text-sm font-medium">{t.label}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'providers' && <ProviderSettings />}
              {error && (
                <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-500">
                  {error}
                </p>
              )}
              {activeTab === 'security' && (
                <div className="space-y-6">
                  <h2 className="text-xl font-semibold">Security</h2>

                  <div className="space-y-4">
                    <div>
                      <label htmlFor="pw-current" className="text-sm font-medium mb-1.5 block">Current Password</label>
                      <input
                        id="pw-current"
                        type="password"
                        value={passwords.current}
                        onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
                        className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/50"
                      />
                    </div>
                    <div>
                      <label htmlFor="pw-new" className="text-sm font-medium mb-1.5 block">New Password</label>
                      <input
                        id="pw-new"
                        type="password"
                        value={passwords.newPassword}
                        onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
                        className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/50"
                      />
                    </div>
                    <div>
                      <label htmlFor="pw-confirm" className="text-sm font-medium mb-1.5 block">Confirm New Password</label>
                      <input
                        id="pw-confirm"
                        type="password"
                        value={passwords.confirm}
                        onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
                        className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/50"
                      />
                    </div>
                    <button
                      disabled={saving}
                      onClick={save}
                      className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 text-white font-medium text-sm hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      {passwordSaved ? <Check className="h-4 w-4" /> : null}
                      {saving ? 'Updating…' : passwordSaved ? 'Password Updated!' : 'Update Password'}
                    </button>
                  </div>

                  <div className="pt-6 border-t border-border/50">
                    <h3 className="font-medium mb-2">Sessions</h3>
                    <p className="text-sm text-muted-foreground mb-4">
                      Revoke all other signed-in browsers and devices. Your current session will stay active.
                    </p>
                    <div className="rounded-xl border border-border bg-muted/30 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium">Current Session</p>
                        <p className="text-xs text-muted-foreground">Active now</p>
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={revokeOtherSessions}
                        className="rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-medium text-red-500 hover:bg-red-500/10 disabled:opacity-50"
                      >
                        Sign out other sessions
                      </button>
                    </div>
                    {sessionsNotice && (
                      <p role="status" className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">
                        {sessionsNotice}
                      </p>
                    )}
                  </div>
                </div>
              )}


            </motion.div>
          </div>
        </div>
      </div>
    </div>
  )
}
