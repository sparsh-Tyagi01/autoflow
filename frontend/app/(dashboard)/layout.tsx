'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/axios'
import { useAuthStore } from '@/store/auth-store'
import Sidebar from '@/components/layout/sidebar'

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    api.get('/auth/me', { signal: controller.signal }).then(({ data }) => {
      useAuthStore.getState().setUser(data.user)
      setReady(true)
    }).catch(error => {
      if (controller.signal.aborted) return
      if (error.response?.status === 401) window.location.replace('/login')
      else setFailed(true)
    })
    return () => controller.abort()
  }, [])
  if (failed) return <button onClick={() => location.reload()}>Connection failed. Retry</button>
  if (!ready) return <p role="status">Loading workspace…</p>
  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />

      <main className="flex-1 overflow-auto">
        {children}
      </main>
    </div>
  )
}