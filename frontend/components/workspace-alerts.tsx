'use client'

import { useEffect, useState } from 'react'
import { socket } from '@/lib/socket'
import { useAuthStore } from '@/store/auth-store'

type Notice = { title: string; message: string }

function enabled(key: string) {
  try {
    return localStorage.getItem(key) !== 'off'
  } catch {
    return true
  }
}

export function AlertPreference() {
  const key = 'workspace-alerts:' + useAuthStore((state) => state.user?.id)
  const [failed, setFailed] = useState(false)
  return (
    <label className="block text-sm">
      <input
        type="checkbox"
        className="mr-2"
        defaultChecked={enabled(key)}
        onChange={(event) => {
          const box = event.currentTarget
          try {
            localStorage.setItem(key, box.checked ? 'on' : 'off')
            setFailed(false)
          } catch {
            box.checked = !box.checked
            setFailed(true)
          }
        }}
      />
      Show workflow and document updates in this browser
      {failed && <span role="alert"> Browser storage is unavailable.</span>}
    </label>
  )
}

export function WorkspaceAlerts() {
  const key = 'workspace-alerts:' + useAuthStore((state) => state.user?.id)
  const [notice, setNotice] = useState<Notice | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function receive(next: Notice) {
      if (!enabled(key)) return
      clearTimeout(timer)
      setNotice(next)
      timer = setTimeout(() => setNotice(null), 7000)
    }
    socket.on('notification', receive)
    return () => {
      clearTimeout(timer)
      socket.off('notification', receive)
    }
  }, [key])
  if (!notice) return null
  return (
    <aside className="fixed right-4 top-16 z-40 max-w-[min(22rem,90vw)] rounded-xl border bg-card p-4 shadow-lg">
      <button
        className="float-right ml-4"
        aria-label="Dismiss notification"
        onClick={() => setNotice(null)}
      >
        ×
      </button>
      <div role="status" className="break-words text-sm">
        <strong>{notice.title}</strong>
        <p>{notice.message}</p>
      </div>
    </aside>
  )
}
