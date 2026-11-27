// Small fetch helper for the browser: sends JSON, throws an Error with the server's message
export async function api(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401) {
    // Session ended - back to the login screen
    // Full reload so no data from the old session stays in memory
    window.location.replace('/login')
    throw new Error(data.error || 'Please sign in again')
  }
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
  return data
}
