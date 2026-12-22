'use client'

import { Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'

import { api } from '@/lib/axios'

import { useChatStore } from '@/store/chat-store'

export default function ConversationSidebar() {
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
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
      } catch (error) {
        console.error(error)
      }
    }

    fetchConversations()
  }, [setConversations])

  const createConversation = async () => {
    try {
      const response = await api.post('/conversations')

      setConversations([response.data, ...conversations])

      setCurrentConversation(response.data._id)
    } catch (error) {
      console.error(error)
    }
  }

  async function manage(id: string, title: string, remove = false) {
    setNotice('')
    try {
      if (remove) {
        if (!confirm('Delete this conversation and its saved memory?')) return
        await api.delete('/conversations/' + id)
        const remaining = conversations.filter((item) => item._id !== id)
        setConversations(remaining)
        if (id === currentConversationId)
          useChatStore.setState({
            messages: [],
            currentConversationId: remaining[0]?._id ?? null,
          })
      } else {
        const next = prompt('Conversation title', title)?.trim()
        if (!next) return
        const result = await api.patch('/conversations/' + id, { title: next })
        setConversations(
          conversations.map((item) => (item._id === id ? result.data : item)),
        )
      }
    } catch {
      setNotice(
        'Could not update chat. Retry after any active answer finishes.',
      )
    }
  }
  return (
    <aside className="flex min-h-0 w-full flex-col gap-2 border-r bg-card/20 p-2 lg:h-full lg:w-72 lg:p-4">
      <div className="flex gap-2 lg:flex-col">
        <button
          disabled={loading}
          onClick={createConversation}
          className="rounded-lg bg-primary px-3 py-2 text-primary-foreground"
        >
          New chat
        </button>
        <input
          type="search"
          className="min-w-0 flex-1 rounded-lg border p-2"
          placeholder="Search chats"
          aria-label="Search chats"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {notice && <p role="alert">{notice}</p>}
      <div className="flex overflow-auto lg:block lg:flex-1">
        {conversations
          .filter((item) =>
            item.title.toLowerCase().includes(query.trim().toLowerCase()),
          )
          .map(({ _id, title }) => (
            <div
              key={_id}
              className={
                'flex min-w-48 items-center gap-2 rounded-lg p-2 ' +
                (currentConversationId === _id ? 'bg-muted' : '')
              }
            >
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
                onClick={() => manage(_id, title)}
              >
                <Pencil size={15} />
              </button>
              <button
                disabled={loading}
                aria-label={'Delete ' + title}
                onClick={() => manage(_id, title, true)}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
      </div>
    </aside>
  )
}
