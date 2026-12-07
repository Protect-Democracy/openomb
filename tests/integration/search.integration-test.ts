import { expect, test } from '@playwright/test';

test('search page has basic expected items', async ({ page }) => {
  await page.goto('/search');

  // Make sure title is Search Appotionments
  await expect(
    page.locator('main').getByRole('heading', { name: 'Search Apportionments' })
  ).toBeVisible();

  // Should be an input with id=term
  await expect(page.locator('input#term')).toBeVisible();

  // Should be a button with text Search
  await expect(page.locator('button').getByText('Search')).toBeVisible();
});

test('repeated search params do not break the filter list', async ({ page }) => {
  // A repeated value previously caused a Svelte each_key_duplicate error on the client
  // (see PD-APPORTIONMENTS-BROWSER-HT).
  const pageErrors: Error[] = [];
  page.on('pageerror', (error) => pageErrors.push(error));

  await page.goto('/search?year=2022&year=2022');
  await expect(page.locator('.filters button')).toHaveCount(1);
  expect(pageErrors).toEqual([]);
});

test('search with no file results still offers a subscription', async ({ page }) => {
  // Users should be able to follow a search that has no matches yet, so they are
  // notified if matching apportionments are approved later.
  await page.goto('/search?term=zzzznonexistentterm');

  await expect(page.getByText('No files were found').filter({ visible: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Follow Updates' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log in to Subscribe' })).toBeVisible();
});

test('linked to search pages have some items', async ({ page }) => {
  // Since we are going to a number of pages here
  test.slow();

  // Note that these tests are a little brittle, as they depend on the test data
  // set which is not guaranteed to have this specific data in it.  But these are
  // general enough where they *should* have results.
  const testPages = [
    '/search?term=test',
    '/search?year=2022&year=2023',
    '/search?agencyBureau=department-of-state',
    '/search?agencyBureau=department-of-education%2Coffice-of-federal-student-aid',
    '/search?tafs=2024',
    '/search?account=general',
    '/search?approver=deputy-associate-director-for-health-programs',
    '/search?approvedStart=2025-03-01&approvedEnd=2025-06-25',
    '/search?lineNum=1000',
    '/search?footnoteNum=A',
    '/search?apportionmentType=letter'
  ];
  for (const url of testPages) {
    await page.goto(url);

    // Make sure title is there
    await expect(
      page.locator('main').getByRole('heading', { name: 'Search Apportionments' })
    ).toBeVisible();

    // Should have text similar to Results 1 - 50 of 130 files
    const resultsText = await page.locator('.result-count p').first().innerText();
    const match = resultsText.match(/Results [\d,]+ - [\d,]+ of ([\d,]+) files/);
    const totalResults = match ? parseInt(match[1].replace(/,/g, ''), 10) : 0;
    expect(totalResults).toBeGreaterThan(0);
  }
});

test('files search API handles invalid page params without erroring', async ({ request }) => {
  // page=0 previously computed a negative OFFSET (e.g. offset=-100 for limit=100),
  // which Postgres rejects with "OFFSET must not be negative", 500ing the endpoint
  // (see PD-APPORTIONMENTS-BROWSER-HD). Negative and non-numeric page values should
  // behave the same way.
  for (const page of ['0', '-1', 'abc']) {
    const response = await request.get(`/api/v1/files/search?page=${page}&limit=100`);
    expect(response.status(), `page=${page} should not error`).toBeLessThan(500);

    const body = await response.json();
    expect(
      body.paging.offset,
      `page=${page} should not produce a negative offset`
    ).toBeGreaterThanOrEqual(0);
  }
});
