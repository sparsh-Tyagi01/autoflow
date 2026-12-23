'use client'

import { Check, Pencil, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '@/lib/axios'
import { useChatStore } from '@/store/chat-store'

export default function ConversationSidebar() {
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const {
    conversations,
    setConversations,
    setCurrentConversation,
    currentConversationId,
    loading,
  } = useChatStore()

  useEffect(() => {
    const fetchConversations = async () => {
      try {
        const response = await api.get('/conversations')
        setConversations(response.data)
        if (
          response.data.length > 0 &&
          !useChatStore.getState().currentConversationId
        ) {
          useChatStore.getState().setCurrentConversation(response.data[0]._id)
        }
      } catch {
        setNotice('Unable to load conversations.')
      }
    }
    fetchConversations()
  }, [setConversations])

  const createConversation = async () => {
    setNotice('')
    try {
      const response = await api.post('/conversations')
      setConversations([response.data, ...conversations])
      setCurrentConversation(response.data._id)
    } catch {
      setNotice('Could not create a new chat.')
    }
  }

  async function saveRename(id: string) {
    const next = draftTitle.trim()
    if (!next) {
      setEditingId(null)
      return
    }
    setNotice('')
    try {
      const result = await api.patch('/conversations/' + id, { title: next })
      setConversations(
        conversations.map((item) => (item._id === id ? result.data : item)),
      )
      setEditingId(null)
    } catch {
      setNotice('Could not rename chat. Retry after any active answer finishes.')
    }
  }

  async function confirmDelete(id: string) {
    setNotice('')
    try {
      await api.delete('/conversations/' + id)
      const remaining = conversations.filter((item) => item._id !== id)
      setConversations(remaining)
      setConfirmDeleteId(null)
      if (id === currentConversationId) {
        useChatStore.setState({
          messages: [],
          currentConversationId: remaining[0]?._id ?? null,
        })
      }
    } catch {
      setNotice('Could not delete chat. Retry after any active answer finishes.')
    }
  }

  const filtered = conversations.filter((item) =>
    item.title.toLowerCase().includes(query.trim().toLowerCase()),
  )

  return (
    <aside className="flex min-h-0 w-full flex-col gap-2 border-r bg-card/20 p-2 lg:h-full lg:w-72 lg:p-4">
      <div className="flex gap-2 lg:flex-col">
        <button
          disabled={loading}
          onClick={createConversation}
          className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          New chat
        </button>
        <input
          type="search"
          className="min-w-0 flex-1 rounded-lg border bg-background p-2 text-sm"
          placeholder="Search chats"
          aria-label="Search chats"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {notice && (
        <p role="alert" className="rounded-lg bg-red-500/10 px-2 py-1.5 text-xs text-red-500">
          {notice}
        </p>
      )}
      <div className="flex overflow-auto lg:block lg:flex-1">
        {filtered.length === 0 ? (
          <p className="p-3 text-xs text-muted-foreground">
            {conversations.length === 0
              ? 'No conversations yet. Start a new chat above.'
              : 'No chats match your search.'}
          </p>
        ) : (
          filtered.map(({ _id, title }) => (
            <div
              key={_id}
              className={
                'flex min-w-48 items-center gap-1.5 rounded-lg p-2 text-sm ' +
                (currentConversationId === _id ? 'bg-muted' : 'hover:bg-muted/50')
              }
            >
              {editingId === _id ? (
                <>
                  <input
                    autoFocus
                    aria-label="New conversation title"
                    className="min-w-0 flex-1 rounded border bg-background px-2 py-1 text-xs"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void saveRename(_id)
                      if (e.key === 'Escape') setEditingId(null)
                    }}
                  />
                  <button
                    aria-label="Save title"
                    onClick={() => saveRename(_id)}
                    className="p-1 text-emerald-600 hover:bg-background rounded"
                  >
                    <Check size={14} />
                  </button>
                  <button
                    aria-label="Cancel rename"
                    onClick={() => setEditingId(null)}
                    className="p-1 text-muted-foreground hover:bg-background rounded"
                  >
                    <X size={14} />
                  </button>
                </>
              ) : confirmDeleteId === _id ? (
                <>
                  <span className="min-w-0 flex-1 truncate text-xs text-red-500">
                    Delete chat?
                  </span>
                  <button
                    aria-label="Confirm delete"
                    onClick={() => confirmDelete(_id)}
                    className="rounded bg-red-600 px-2 py-0.5 text-xs text-white"
                  >
                    Yes
                  </button>
                  <button
                    aria-label="Cancel delete"
                    onClick={() => setConfirmDeleteId(null)}
                    className="rounded border px-2 py-0.5 text-xs"
                  >
                    No
                  </button>
                </>
              ) : (
                <>
                  <button
                    disabled={loading}
                    className="flex-1 truncate text-left"
                    onClick={() => setCurrentConversation(_id)}
                  >
                    {title}
                  </button>
                  <button
                    disabled={loading}
                    aria-label={'Rename ' + title}
                    onClick={() => {
                      setConfirmDeleteId(null)
                      setDraftTitle(title)
                      setEditingId(_id)
                    }}
                    className="rounded p-1 text-muted-foreground hover:text-foreground"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    disabled={loading}
                    aria-label={'Delete ' + title}
                    onClick={() => {
                      setEditingId(null)
                      setConfirmDeleteId(_id)
                    }}
                    className="rounded p-1 text-muted-foreground hover:text-red-500"
                  >
                    <Trash2 size={14} />
                  </button>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </aside>
  )
}
