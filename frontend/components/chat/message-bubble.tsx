import ReactMarkdown from 'react-markdown'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism'
import { Message } from '@/store/chat-store'

interface Props {
  message: Message
}

export default function MessageBubble({ message }: Props) {
  const isUser = message.role === 'user'
  return (
    <div
      className={`max-w-3xl rounded-2xl px-4 py-3 text-sm leading-relaxed ${
        isUser
          ? 'ml-auto bg-primary text-primary-foreground'
          : 'bg-muted text-foreground'
      }`}
    >
      <div className="space-y-2 [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:whitespace-pre-wrap [&_ul]:list-disc [&_ul]:pl-5">
        <ReactMarkdown
          components={{
            code({ className, children, ...props }) {
              const match = /language-(\w+)/.exec(className || '')
              const content = String(children).replace(/\n$/, '')
              if (match) {
                return (
                  <SyntaxHighlighter
                    style={oneDark}
                    language={match[1]}
                    PreTag="div"
                    className="!my-2 !rounded-lg !text-xs"
                  >
                    {content}
                  </SyntaxHighlighter>
                )
              }
              return (
                <code
                  className="rounded bg-background/60 px-1.5 py-0.5 font-mono text-xs"
                  {...props}
                >
                  {children}
                </code>
              )
            },
          }}
        >
          {message.content}
        </ReactMarkdown>
      </div>
    </div>
  )
}
