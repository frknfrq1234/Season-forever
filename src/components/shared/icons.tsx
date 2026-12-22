// Brand icons (lucide no longer ships them).
type Props = { className?: string }

export function WhatsAppIcon({ className = 'size-5' }: Props) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.15h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.22 8.22 0 0 1-1.26-4.38c0-4.54 3.7-8.23 8.25-8.23 2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.82c0 4.54-3.7 8.23-8.23 8.23Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.78.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.43.06-.66.31-.23.25-.87.85-.87 2.07s.89 2.4 1.01 2.57c.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.11-.22-.17-.47-.29Z" />
    </svg>
  )
}

export function SocialIcon({ name, className = 'size-5' }: { name: string; className?: string }) {
  const paths: Record<string, React.ReactNode> = {
    instagram: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="17.3" cy="6.7" r="1.2" fill="currentColor" />
      </>
    ),
    facebook: <path fill="currentColor" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 4v2.2H8v3h2.5V21h3Z" />,
    youtube: (
      <>
        <rect x="2.5" y="5.5" width="19" height="13" rx="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="m10 9 5 3-5 3V9Z" fill="currentColor" />
      </>
    ),
    x: <path fill="currentColor" d="M4 4h4.3l4 5.4L17 4h2.6l-6.1 7 6.5 9h-4.3l-4.3-5.9L6.3 20H3.7l6.5-7.4L4 4Z" />,
    google: (
      <path
        fill="currentColor"
        d="M12 11v3h4.9c-.5 1.8-2 3.2-4.9 3.2a5.2 5.2 0 0 1 0-10.4c1.4 0 2.6.5 3.5 1.4l2.2-2.2A8 8 0 0 0 12 4a8 8 0 1 0 0 16c4.6 0 7.8-3.2 7.8-7.8 0-.4 0-.8-.1-1.2H12Z"
      />
    ),
    tripadvisor: (
      <>
        <circle cx="7" cy="13" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="17" cy="13" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M3 7h3c2-1.3 4-2 6-2s4 .7 6 2h3" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="7" cy="13" r="1" fill="currentColor" />
        <circle cx="17" cy="13" r="1" fill="currentColor" />
      </>
    ),
  }
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      {paths[name] ?? <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" />}
    </svg>
  )
}
