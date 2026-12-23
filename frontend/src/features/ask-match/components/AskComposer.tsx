import { useState, type FormEvent, type KeyboardEvent } from 'react'
import { Zap } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'

const MAX_LEN = 500

interface AskComposerProps {
  asking: boolean
  onAsk: (question: string) => void
}

export function AskComposer({ asking, onAsk }: AskComposerProps) {
  const [text, setText] = useState('')

  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    const q = text.trim()
    if (!q || asking) return
    onAsk(q)
    setText('')
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      submit()
    }
  }

  return (
    <div className="border-t border-outline-variant bg-surface-container-low p-gutter-md">
      <form onSubmit={submit} className="flex items-center gap-gutter-sm">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ask anything about the live match…"
          aria-label="Ask the Match AI"
          maxLength={MAX_LEN}
          disabled={asking}
          className="min-w-0 flex-1"
        />
        <Button type="submit" disabled={asking || text.trim().length === 0} className="shrink-0">
          <Zap className="size-4" aria-hidden />
          {asking ? 'Asking…' : 'Ask AI'}
        </Button>
      </form>
    </div>
  )
}
