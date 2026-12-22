'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/axios'
import { useAuthStore } from '@/store/auth-store'
import Link from 'next/link'
import { WorkspaceAlerts } from '@/components/workspace-alerts'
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
    <div className="flex h-dvh flex-col overflow-hidden md:flex-row">
      <Sidebar />
      <WorkspaceAlerts />
      <nav aria-label="Workspace" className="flex gap-4 overflow-x-auto border-b p-3 text-sm capitalize md:hidden">
        {['chat','agents','knowledge','workflows','analytics','settings'].map(route=>
          <Link key={route} href={'/'+route}>{route}</Link>)}
        <button onClick={async()=>{await api.post('/auth/logout');location.replace('/login')}}>Logout</button>
      </nav>

      <main className="flex-1 overflow-auto">
        {children}
      </main>
    </div>
  )
}