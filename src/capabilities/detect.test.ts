import { describe, expect, it } from 'vitest'
import { describeBrowser } from './detect'

const UA = {
  chromeWin:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36',
  edgeWin:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0',
  firefoxWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0',
  firefoxAndroid: 'Mozilla/5.0 (Android 15; Mobile; rv:150.0) Gecko/150.0 Firefox/150.0',
  chromeAndroid:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36',
  safariIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
  chromeIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/150.0.0.0 Mobile/15E148 Safari/604.1',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
  samsung:
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36'
}

describe('describeBrowser', () => {
  it.each([
    ['chromeWin', 'Chrome 150.0.0.0', 'Windows', false],
    ['edgeWin', 'Edge 150.0.0.0', 'Windows', false],
    ['firefoxWin', 'Firefox 150.0', 'Windows', false],
    ['firefoxAndroid', 'Firefox 150.0', 'Android 15', true],
    ['chromeAndroid', 'Chrome 150.0.0.0', 'Android 14', true],
    ['safariIphone', 'Safari 26.1', 'iOS 26.1', true],
    ['chromeIphone', 'Chrome 150.0.0.0', 'iOS 26.1', true],
    ['safariMac', 'Safari 26.1', 'macOS', false],
    ['samsung', 'Samsung Internet 28.0', 'Android 14', true]
  ] as const)('%s', (key, browser, os, mobile) => {
    expect(describeBrowser(UA[key])).toEqual({ browser, os, mobile })
  })
})
