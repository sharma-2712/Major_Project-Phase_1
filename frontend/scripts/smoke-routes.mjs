import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { createServer } from 'vite'

const expectedRoutes = [
  ['/', 'Dashboard'],
  ['/monitoring', 'Motor monitoring'],
  ['/anomalies', 'Anomaly detection'],
  ['/signals', 'Signal analysis'],
  ['/reports', 'Historical reports'],
  ['/model', 'Model information'],
  ['/settings', 'Settings'],
]

const vite = await createServer({ configFile: './vite.config.js', server: { middlewareMode: true }, appType: 'custom' })
try {
  const { default: App } = await vite.ssrLoadModule('/src/App.jsx')
  for (const [path, expectedText] of expectedRoutes) {
    const markup = renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(App)))
    assert.ok(markup.includes(expectedText), `${path} should render its ${expectedText} heading`)
    assert.ok(markup.includes('Main navigation'), `${path} should include the shared navigation`)
    console.log(`PASS ${path} renders ${expectedText}`)
  }
} finally {
  await vite.close()
}

const css = await readFile(new URL('../src/index.css', import.meta.url), 'utf8')
for (const breakpoint of ['@media (max-width: 1100px)', '@media (max-width: 780px)', '@media (max-width: 520px)']) {
  assert.ok(css.includes(breakpoint), `responsive layout should define ${breakpoint}`)
}
console.log('PASS tablet and mobile responsive breakpoints are defined')
