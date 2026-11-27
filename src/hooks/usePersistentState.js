import { useEffect, useState } from 'react'

// Temporary persistence in the browser until the backend is ready
export default function usePersistentState(key, initial) {
  const storageKey = `stylo3.${key}`
  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      return saved !== null ? JSON.parse(saved) : initial
    } catch {
      return initial
    }
  })

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(value))
  }, [storageKey, value])

  return [value, setValue]
}
