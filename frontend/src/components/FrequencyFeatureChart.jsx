import { Bar } from 'react-chartjs-2'
import { BarController, BarElement, CategoryScale, Chart as ChartJS, LinearScale, Tooltip, Legend } from 'chart.js'

ChartJS.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend)

const options = {
  responsive: true, maintainAspectRatio: false,
  plugins: { legend: { position: 'bottom', labels: { color: '#8b98a8', boxWidth: 9, boxHeight: 9, font: { size: 9 } } }, tooltip: { enabled: true } },
  scales: {
    x: { grid: { display: false }, ticks: { color: '#8492a2', font: { size: 9 } }, border: { display: false } },
    y: { title: { display: true, text: 'Frequency (Hz)', color: '#728093', font: { size: 9 } }, grid: { color: 'rgba(148,163,184,.08)' }, ticks: { color: '#728093', font: { size: 8 } }, border: { display: false } },
  },
}

export default function FrequencyFeatureChart({ windows }) {
  const data = {
    labels: windows.map((window) => `Window ${window.windowIndex + 1}`),
    datasets: [
      { label: 'Vibration dominant frequency', data: windows.map((window) => window.features.vibration_dominant_frequency_hz), backgroundColor: 'rgba(77,208,223,.72)', borderRadius: 3 },
      { label: 'Vibration spectral centroid', data: windows.map((window) => window.features.vibration_spectral_centroid_hz), backgroundColor: 'rgba(155,141,245,.72)', borderRadius: 3 },
    ],
  }
  return <div className="frequency-chart" role="img" aria-label="Actual vibration dominant frequency and spectral centroid for each extracted feature window"><Bar data={data} options={options}/></div>
}
