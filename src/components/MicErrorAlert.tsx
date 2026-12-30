'use client'

import { Alert, AlertDescription, Button } from '@/lib/ui'
import type { AudioAnalyzerError } from '@/hooks/useAudioAnalyzer'

// Always underlined, so the link variant's hover:underline shows nothing: thicken it instead.
// The library gives buttons a 44px minimum on touch pointers, which would push this inline
// link off its sentence's line.
const ALERT_LINK =
  'h-auto p-0 underline hover:decoration-2 [@media(pointer:coarse)]:min-h-0 [@media(pointer:coarse)]:min-w-0'

type MicErrorKind = Exclude<AudioAnalyzerError, null>

const ERROR_DETAILS: Record<
  MicErrorKind,
  { readonly message: string; readonly retryable: boolean }
> = {
  denied: {
    message: 'Microphone access denied. Allow mic access in your browser settings, then ',
    retryable: true,
  },
  'no-input': {
    message: 'No microphone found. Connect an audio input device, then ',
    retryable: true,
  },
  busy: {
    message: 'Microphone is busy in another app. Close the other app, then ',
    retryable: true,
  },
  suspended: {
    message: 'Audio input could not start right now. ',
    retryable: true,
  },
  silent: {
    message:
      'No sound from the microphone. Check that it isn’t muted, and that your browser is using the right one.',
    retryable: false,
  },
  unsupported: {
    message:
      'Microphone capture is not supported in this browser. Open this page over HTTPS in a modern browser.',
    retryable: false,
  },
}

export interface MicErrorAlertProps {
  readonly error: MicErrorKind
  readonly onRetry: () => void
}

export function MicErrorAlert({ error, onRetry }: MicErrorAlertProps) {
  const { message, retryable } = ERROR_DETAILS[error]

  return (
    <Alert variant="destructive" className="w-full">
      <AlertDescription>
        {message}
        {retryable && (
          // One unbreakable run, so the full stop can't wrap onto a line of its own.
          <span className="whitespace-nowrap">
            <Button variant="link" size="sm" className={ALERT_LINK} onClick={onRetry}>
              Retry
            </Button>
            .
          </span>
        )}
      </AlertDescription>
    </Alert>
  )
}
