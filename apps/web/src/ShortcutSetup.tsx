import { useState } from 'react'
import { apiAddress } from './store'

/** How to install the iPhone Shortcut. It stays open until the first data arrives. */
export function ShortcutSetup({ isNew }: { isNew: boolean }) {
  const [copied, setCopied] = useState(false)
  const address = apiAddress()
  const copy = async () => {
    await navigator.clipboard.writeText(address)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <details className="card setup" open={isNew}>
      <summary>Set up the iPhone Shortcut</summary>
      <p className="secondary">“Wellbeing Sync” sends your new sleep, workouts and daily values. Open this page on your iPhone.</p>
      <ol>
        <li>
          Install the free app <a href="https://apps.apple.com/app/id1586435171">Actions</a>. Shortcuts cannot read workouts without it. Open it once, then restart your iPhone.
        </li>
        <li>
          Get the Shortcut, open the file and tap Add Shortcut.
          <a className="soft file" href="/Wellbeing%20Sync.shortcut" download="Wellbeing Sync.shortcut">
            Get Wellbeing Sync
          </a>
        </li>
        <li>
          It asks for the address of your API. Paste this one:
          <code>{address}</code>
          <button className="soft" onClick={copy}>
            {copied ? 'Copied' : 'Copy the address'}
          </button>
          <span className="visually-hidden" role="status">
            {copied && 'Address copied'}
          </span>
        </li>
        <li>Then it asks for your HEALTH_TOKEN. This is the value that you set on your server, not the token that you sign in with.</li>
        <li>In Settings, Apps, Shortcuts, Advanced, turn on Allow Sharing Large Amounts of Data.</li>
        <li>Run Wellbeing Sync and allow access when the iPhone asks.</li>
      </ol>
    </details>
  )
}
