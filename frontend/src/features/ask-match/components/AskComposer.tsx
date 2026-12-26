import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Mic, MicOff, Square, Zap } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'

const MAX_LEN = 500

// Minimal Web Speech API typings (not in default TS DOM lib for all targets).
interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((e: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechCtor = new () => SpeechRecognitionLike

function getSpeechCtor(): SpeechCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor
    webkitSpeechRecognition?: SpeechCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

interface AskComposerProps {
  asking: boolean
  onAsk: (question: string) => void
}

export function AskComposer({ asking, onAsk }: AskComposerProps) {
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [voiceError, setVoiceError] = useState<string | null>(null)
  const recogRef = useRef<SpeechRecognitionLike | null>(null)

  const speechSupported = getSpeechCtor() !== null

  // Abort any in-flight recognition if the composer unmounts.
  useEffect(() => {
    return () => {
      recogRef.current?.abort()
      recogRef.current = null
    }
  }, [])

  const stopListening = () => {
    recogRef.current?.stop()
    recogRef.current = null
    setListening(false)
  }

  const toggleVoice = () => {
    if (listening) {
      stopListening()
      return
    }
    const Ctor = getSpeechCtor()
    if (!Ctor) {
      setVoiceError('Voice input is not supported in this browser.')
      return
    }
    setVoiceError(null)
    const recog = new Ctor()
    recog.lang = 'en-US'
    recog.interimResults = true
    recog.continuous = false
    recog.onresult = (e) => {
      // Interim + final results fill the input — the user can edit before
      // submitting, so recognition never bypasses review.
      let transcript = ''
      for (let i = 0; i < e.results.length; i++) {
        transcript += e.results[i][0].transcript
      }
      setText(transcript.slice(0, MAX_LEN))
    }
    recog.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        setVoiceError('Microphone permission denied — enable it in browser settings.')
      } else if (e.error === 'no-speech') {
        setVoiceError('No speech detected — try again.')
      } else if (e.error && e.error !== 'aborted') {
        setVoiceError('Voice recognition failed — type your question instead.')
      }
    }
    recog.onend = () => {
      recogRef.current = null
      setListening(false)
    }
    recogRef.current = recog
    try {
      recog.start()
      setListening(true)
    } catch {
      setVoiceError('Could not start the microphone.')
      setListening(false)
    }
  }

  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    const q = text.trim()
    if (!q || asking) return
    stopListening()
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
      {voiceError && (
        <p role="alert" className="mb-2 font-body text-body-sm text-error">
          {voiceError}
        </p>
      )}
      <form onSubmit={submit} className="flex items-center gap-gutter-sm">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={listening ? 'Listening… speak your question' : 'Ask anything about the live match…'}
          aria-label="Ask the Match AI"
          maxLength={MAX_LEN}
          disabled={asking}
          className="min-w-0 flex-1"
        />
        {speechSupported && (
          <Button
            type="button"
            variant={listening ? 'primary' : 'secondary'}
            size="sm"
            onClick={toggleVoice}
            disabled={asking}
            aria-label={listening ? 'Stop listening' : 'Voice input'}
            aria-pressed={listening}
            className="shrink-0"
          >
            {listening ? (
              <>
                <Square className="size-4" aria-hidden /> Stop
              </>
            ) : (
              <Mic className="size-4" aria-hidden />
            )}
          </Button>
        )}
        <Button type="submit" disabled={asking || text.trim().length === 0} className="shrink-0">
          <Zap className="size-4" aria-hidden />
          {asking ? 'Asking…' : 'Ask AI'}
        </Button>
      </form>
      {!speechSupported && (
        <p className="mt-2 font-body text-body-sm text-on-surface-variant">
          <MicOff className="mr-1 inline size-3.5 align-text-bottom" aria-hidden />
          Voice input is not supported in this browser — typing works as usual.
        </p>
      )}
    </div>
  )
}
