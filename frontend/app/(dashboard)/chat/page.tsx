import ChatWindow from '@/components/chat/chat-window'

import ConversationSidebar from '@/components/chat/conversation-sidebar'

export default function ChatPage() {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden lg:flex-row">
      <ConversationSidebar />

      <div className="min-w-0 flex-1 p-3 lg:p-6 lg:h-full flex flex-col min-h-0">
        <ChatWindow />
      </div>
    </div>
  )
}