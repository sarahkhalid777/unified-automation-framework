import { defineConfig, devices } from '@playwright/test';
import mainConfig from './playwright.config';

// Settings for the demo commands: a visible, slow browser and one test at a time.
//   npm run demo:login
//   npm run demo:web

// The pause after every action, in milliseconds. 1000 = 1 second. Make it bigger to go slower.
const PAUSE = 700;

const slowBrowser = {
  ...devices['Desktop Chrome'],
  headless: false,
  launchOptions: { slowMo: PAUSE },
};

// The two checks that run first: is the shop on, and is the data ready?
const setupProjects = mainConfig.projects!.filter((project) => ['app-health', 'test-data'].includes(project.name!));

export default defineConfig({
  ...mainConfig,
  workers: 1,
  retries: 0,
  timeout: 0, // no time limit, because the pauses make the tests longer
  projects: [
    ...setupProjects,
    { name: 'login-demo', testDir: './tests/demo', use: { ...slowBrowser, video: 'off', trace: 'off' } },
    { name: 'web-demo', testDir: './tests/web', dependencies: ['test-data'], use: slowBrowser },
  ],
});
