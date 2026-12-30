import { useEffect, useState } from 'react'
import { apiErrorMessage } from '../api/client.js'
import { fetchHardwareAnomalyModelInfo, fetchLatestHardwareAnomaly } from '../api/hardware.js'

export default function useHardwareAnomaly(refreshMs = 2000) {
  const [state, setState] = useState({ info: null, latest: null, loading: true, error: null })

  useEffect(() => {
    let cancelled = false
    let timer
    let controller
    const refresh = async () => {
      controller = new AbortController()
      try {
        const infoResult = await fetchHardwareAnomalyModelInfo({ signal: controller.signal })
        let latestResult = null
        if (infoResult.data?.available) latestResult = await fetchLatestHardwareAnomaly({ signal: controller.signal })
        if (cancelled) return
        setState({ info: infoResult.data, latest: latestResult?.data ?? null, loading: false, error: null })
      } catch (error) {
        if (cancelled) return
        setState((previous) => ({ ...previous, loading: false, error: apiErrorMessage(error) }))
      }
      timer = window.setTimeout(refresh, refreshMs)
    }
    refresh()
    return () => {
      cancelled = true
      controller?.abort()
      window.clearTimeout(timer)
    }
  }, [refreshMs])

  return state
}
