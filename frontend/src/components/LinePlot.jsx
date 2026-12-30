import { Line } from 'react-chartjs-2'
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Tooltip } from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip)

const options = {
  responsive: true, maintainAspectRatio: false, animation: false,
  plugins: { legend: { display: false }, tooltip: { enabled: false } },
  scales: {
    x: { grid: { color: 'rgba(148,163,184,.07)' }, ticks: { color: '#64748b', maxTicksLimit: 6 }, border: { display: false } },
    y: { grid: { color: 'rgba(148,163,184,.07)' }, ticks: { color: '#64748b', maxTicksLimit: 5 }, border: { display: false } },
  },
}

export default function LinePlot({ data, options: customOptions }) {
  return <Line data={data} options={customOptions || options}/>
}
