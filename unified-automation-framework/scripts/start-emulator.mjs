// Starts the Android emulator named in .env. Leave the terminal open while the mobile tests run.
import { spawn } from 'node:child_process';
import path from 'node:path';
import dotenv from 'dotenv';

// One .env file for the whole project, in the folder above the framework.
dotenv.config({ path: path.resolve(import.meta.dirname, '..', '..', '.env'), quiet: true });

const { ANDROID_HOME, ANDROID_AVD } = process.env;
if (!ANDROID_HOME || !ANDROID_AVD) {
  console.error('Set ANDROID_HOME and ANDROID_AVD in .env first.');
  process.exit(1);
}

const emulator = path.join(ANDROID_HOME, 'emulator', process.platform === 'win32' ? 'emulator.exe' : 'emulator');
console.log(`Starting emulator ${ANDROID_AVD}...`);
spawn(emulator, ['-avd', ANDROID_AVD, '-no-boot-anim'], { stdio: 'inherit' }).on('error', (error) => {
  console.error(`Could not start the emulator: ${error.message}`);
  process.exitCode = 1;
});
