import { useEffect, useState } from 'react'
import { apiErrorMessage } from '../api/client.js'
import { fetchHardwareHistory, fetchHardwareStatus, fetchLatestHardwareReading } from '../api/hardware.js'

const initialState = { status: null, latest: null, history: [], loading: true, error: null, lastRefreshAt: null }

// Schedule the next refresh only after all three requests settle. This prevents
// slow network/API responses from building up overlapping polling requests.
export default function useHardwareTelemetry(refreshMs = 2000) {
  const [state, setState] = useState(initialState)

  useEffect(() => {
    let cancelled = false
    let timer
    let controller

    const refresh = async () => {
      controller = new AbortController()
      const results = await Promise.allSettled([
        fetchHardwareStatus({ signal: controller.signal }),
        fetchLatestHardwareReading({ signal: controller.signal }),
        fetchHardwareHistory({ limit: 60, signal: controller.signal }),
      ])
      if (cancelled) return
      const [statusResult, latestResult, historyResult] = results
      const failures = results.filter((result) => result.status === 'rejected')
      setState((previous) => ({
        status: statusResult.status === 'fulfilled' ? statusResult.value.data : previous.status,
        latest: latestResult.status === 'fulfilled' ? latestResult.value.data : previous.latest,
        history: historyResult.status === 'fulfilled' ? historyResult.value.data : previous.history,
        loading: false,
        error: failures.length ? apiErrorMessage(failures[0].reason) : null,
        lastRefreshAt: new Date().toISOString(),
      }))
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
