/** Keeps the files of the app on the device. A new version loads in the background and starts the next time that the app opens. */
export function startOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  navigator.serviceWorker
    .register('/sw.js')
    .then(({ waiting }) => {
      if (!waiting) return
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
      waiting.postMessage({ type: 'SKIP_WAITING' })
    })
    // The app also works without it, but only with a connection.
    .catch(console.error)
}
