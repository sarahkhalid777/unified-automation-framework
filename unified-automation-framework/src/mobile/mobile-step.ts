import { browser } from '@wdio/globals';
import * as allure from 'allure-js-commons';

/**
 * Runs one named step of a mobile test and shows it in the Allure report,
 * with a picture of the phone at the end of the step.
 */
export async function mobileStep(name: string, actions: () => Promise<void>): Promise<void> {
  await allure.step(name, async () => {
    await actions();
    const picture = await browser.takeScreenshot(); // base64 text
    await allure.attachment(name, Buffer.from(picture, 'base64'), 'image/png');
  });
}
