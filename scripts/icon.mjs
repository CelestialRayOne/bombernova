/* global Buffer, window, document */
// Saves the app icon drawn by /dev/icon.html (dev server on port 5190) to build-resources/icon.png.
// Usage: node scripts/icon.mjs [preview.png]  (the optional preview shows it at small sizes too)
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
await page.goto('http://localhost:5190/dev/icon.html');
await page.waitForFunction(() => window.__iconDone === true);
const data = await page.evaluate(() => document.getElementById('icon').toDataURL('image/png'));
fs.mkdirSync('build-resources', { recursive: true });
fs.writeFileSync('build-resources/icon.png', Buffer.from(data.split(',')[1], 'base64'));
if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
await browser.close();
console.log('build-resources/icon.png written');
