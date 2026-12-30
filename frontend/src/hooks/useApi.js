import { useEffect, useState } from 'react'
import { api, apiErrorMessage } from '../api/client.js'

export default function useApi(path, enabled = true) {
  const [state, setState] = useState({ data: null, loading: Boolean(enabled), error: null })

  useEffect(() => {
    if (!enabled || !path) {
      setState({ data: null, loading: false, error: null })
      return undefined
    }
    const controller = new AbortController()
    setState((previous) => ({ ...previous, loading: true, error: null }))
    api.get(path, { signal: controller.signal })
      .then((response) => setState({ data: response.data.data ?? response.data, loading: false, error: null }))
      .catch((error) => {
        if (error.code !== 'ERR_CANCELED') setState({ data: null, loading: false, error: apiErrorMessage(error) })
      })
    return () => controller.abort()
  }, [path, enabled])

  return state
}
