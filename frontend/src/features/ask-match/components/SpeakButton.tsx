import { useEffect, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { IconButton } from '../../../components/ui/IconButton'

function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

/** Read-aloud control for Ask answers — browser speech synthesis only.
 *  No audio is recorded or sent anywhere; this is client-side TTS. */
export function SpeakButton({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false)
  const supported = speechSupported()

  // Stop speech if the component unmounts or text changes mid-read.
  useEffect(() => {
    return () => {
      if (supported) window.speechSynthesis.cancel()
    }
  }, [supported, text])

  if (!supported) return null

  const toggle = () => {
    if (speaking) {
      window.speechSynthesis.cancel()
      setSpeaking(false)
      return
    }
    const utter = new SpeechSynthesisUtterance(text)
    utter.lang = 'en-US'
    utter.rate = 1
    utter.onend = () => setSpeaking(false)
    utter.onerror = () => setSpeaking(false)
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(utter)
    setSpeaking(true)
  }

  return (
    <IconButton
      icon={speaking ? VolumeX : Volume2}
      label={speaking ? 'Stop reading answer' : 'Read answer aloud'}
      variant="ghost"
      size="sm"
      onClick={toggle}
    />
  )
}
