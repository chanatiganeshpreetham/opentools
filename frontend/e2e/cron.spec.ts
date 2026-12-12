import { expect, test } from '@playwright/test'

test('cron: explains weekdays at 09:00 and lists the requested number of runs in the chosen zone', async ({
  page,
}) => {
  await page.goto('/tools/cron-explainer')
  await page.getByLabel('Time zone (IANA name)').fill('Asia/Kolkata')
  await page.getByLabel('Runs to show (1 to 20)').fill('5')
  await expect(page.getByTestId('cron-text')).toHaveText('At 09:00 AM, Monday through Friday')
  await expect(page.getByTestId('cron-run')).toHaveCount(5)
  for (const t of await page.getByTestId('cron-run').allInnerTexts())
    expect(t).toMatch(/T09:00:00\+05:30$/)
})

test('cron: six fields, a bad zone and out-of-range values give clear messages', async ({
  page,
}) => {
  await page.goto('/tools/cron-explainer')
  const box = page.getByLabel('Cron expression (5 fields)')
  const alert = page.getByRole('alert').filter({ hasText: /./ })
  await box.fill('0 0 9 * * *')
  await expect(alert).toContainText('exactly 5 fields')
  await box.fill('0 0 L * *')
  await expect(alert).toContainText('Quartz')
  await box.fill('61 * * * *')
  await expect(alert).toBeVisible()
  await box.fill('* * * * *')
  await page.getByLabel('Time zone (IANA name)').fill('Mars/Base')
  await expect(alert).toContainText('time zone')
})
