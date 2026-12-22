import { useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'

/** Listens for status broadcasts on a private-by-token topic, e.g. "order:<tracking token>". */
export function useLiveStatus(topic: string, onChange: () => void) {
  const handler = useRef(onChange)
  handler.current = onChange
  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | undefined
    // Deferred so React's double-mount in development never leaves a half-closed channel behind.
    const timer = setTimeout(() => {
      channel = supabase
        .channel(topic)
        .on('broadcast', { event: 'status' }, () => handler.current())
        .subscribe()
    }, 50)
    return () => {
      clearTimeout(timer)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [topic])
}
