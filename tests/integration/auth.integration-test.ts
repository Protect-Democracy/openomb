import { expect, test } from '@playwright/test';
import { integrationAuthenticate } from '$tests/helpers/authenticate';
import { createApportionment } from '$tests/helpers/apportionment';
import { runNotifyCommand } from '$tests/helpers/notify';
import { subscriptionsByUser } from '$queries/subscriptions';
import { db } from '$db/connection';
import { subscriptions } from '$schema/subscriptions';
import { sql, eq } from 'drizzle-orm';
import { emailClient } from '$tests/helpers/email';

// NOTE: We put all these tests here because they use the test email service, which is
// shared.  Specifically if we look for new messages, if tests are done in parallel, then
// we might not get the message we are expecting.
//
// TODO: Move to Playwright projects, which can specify parallel and serial.

const ERROR_MESSAGE = 'Something went wrong. Please try again.';

// These two tests intercept the signIn POST at the network level, so they don't
// consume the email service and can run independently of Mailpit state.

test('signIn shows error when server returns HTML instead of JSON', async ({ page }) => {
  // Simulates the production bug where CloudFront stripped X-Auth-Return-Redirect,
  // causing Auth.js to 302 → /subscribe/verify, which the fetch followed and got HTML.
  await page.route(/\/auth\/signin\/http-email/, (route) => {
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><html><body>Not found</body></html>'
    });
  });

  await page.goto('/subscribe');
  await page.getByLabel('Email').fill('test@example.com');
  await page.getByRole('button', { name: 'Send link' }).click();

  await expect(page.getByText(ERROR_MESSAGE)).toBeVisible();
});

test('signIn shows error when Auth.js returns an error code', async ({ page, baseURL }) => {
  // Simulates an Auth.js error (e.g. misconfigured provider) where the response
  // URL includes ?error=Configuration, which Auth.js client surfaces as result.error.
  await page.route(/\/auth\/signin\/http-email/, (route) => {
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ url: `${baseURL}/subscribe/error?error=Configuration` })
    });
  });

  await page.goto('/subscribe');
  await page.getByLabel('Email').fill('test@example.com');
  await page.getByRole('button', { name: 'Send link' }).click();

  await expect(page.getByText(ERROR_MESSAGE)).toBeVisible();
});

test('page still loads when the callback-url cookie is malformed', async ({
  page,
  context,
  baseURL
}) => {
  // Reproduces PD-APPORTIONMENTS-BROWSER-F8: a malformed `authjs.callback-url` cookie (e.g. sent
  // by a bot/scanner) makes Auth.js's assertConfig() reject the request, and its internal
  // `session` action returns a generic 500 instead of rendering an HTML error page.
  // hooks.server.ts calls `event.locals.auth()` unconditionally on every request just to check
  // for a logged-in user, so this used to crash every page instead of just treating the visitor
  // as logged out.
  await context.addCookies([
    {
      name: 'authjs.callback-url',
      value: 'not-a-valid-url',
      url: baseURL
    }
  ]);

  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('banner').getByText('OpenOMB')).toBeVisible();
});

test('basic email authentication', async ({ page, context, baseURL }) => {
  const { client: mailClient, teardown: emailTeardown } = await emailClient();

  // Clear any stale messages so waitForMessages only sees the one we're about to trigger
  await mailClient.deleteMessages();

  // Set a cookie to indicate that the user has JavaScript enabled, which is required for
  // our email verification flow
  await context.addCookies([
    {
      name: 'jsEnabled',
      value: 'true',
      url: baseURL
    }
  ]);

  // Subscribe / login
  await page.goto('/subscribe');

  // Fill in email
  await page.getByLabel('Email').fill('test@example.com');
  await page.getByRole('button', { name: 'Send link' }).click();

  // Wait for the confirmation email (polls until a message arrives)
  const emailResult = await mailClient.waitForMessages({ count: 1 });
  const email = emailResult.messages[0];

  // Check subject
  expect(email.Subject).toContain('Subscribe to OpenOMB');

  // Get the link from the email
  const emailHtml = await mailClient.renderMessageHTML(email.ID);
  const linkMatch = emailHtml.match(/"(https?:\/\/[^\s]+auth\/callback[^\s]+)"/im);
  if (!linkMatch) {
    throw new Error('No link found in email');
  }
  let authLink = linkMatch[1];

  // Check link
  expect(authLink).not.toBeNull();
  expect(authLink).toMatch(/^http/);

  // Ensure that any HTML entities in the link are decoded (e.g. &amp; to &)
  authLink = authLink.replace(/&amp;/g, '&');

  // Go to the link to log in
  await page.goto(authLink);
  await expect(page.getByRole('heading', { name: 'Your Account' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete account' })).toBeVisible();

  // Teardown email client
  await emailTeardown();
});

test('authenticated non-admin gets a 404 for /admin', async ({ page, context, baseURL }) => {
  // The admin allowlist for the test server process is set in playwright.setup.ts
  // via APPORTIONMENTS_ADMIN_EMAILS, which this email is deliberately not in.
  const auth = await integrationAuthenticate('not-an-admin@example.com', page, context, baseURL);

  const response = await page.goto('/admin');
  expect(response?.status()).toBe(404);

  await auth.teardown();
});

test('authenticated admin sees the user list and can view a user detail page', async ({
  page,
  context,
  baseURL
}) => {
  // Matches APPORTIONMENTS_ADMIN_EMAILS set in playwright.setup.ts.
  const ADMIN_EMAIL = 'admin-test@example.com';
  const auth = await integrationAuthenticate(ADMIN_EMAIL, page, context, baseURL);

  const response = await page.goto('/admin');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Admin: Users' })).toBeVisible();

  // The admin's own account (created by the login flow above) should be in the list.
  const adminRowLink = page.getByRole('link', { name: ADMIN_EMAIL });
  await expect(adminRowLink).toBeVisible();

  await adminRowLink.click();
  await expect(page.getByRole('heading', { name: ADMIN_EMAIL })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Subscriptions' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Saved Searches' })).toBeVisible();

  await auth.teardown();
});

test('can subscribe to a search with no results', async ({ page, context, baseURL }) => {
  const email = 'test-no-results-subscribe@example.com';
  const term = 'zzzznonexistentterm';
  const auth = await integrationAuthenticate(email, page, context, baseURL);

  await page.goto(`/search?term=${term}`);
  await expect(page.getByText('No files were found').filter({ visible: true })).toBeVisible();

  // If running again without a reset, then the subscription may still exist
  if (await page.getByRole('button', { name: 'Subscribe', exact: true }).isVisible()) {
    await page.getByRole('button', { name: 'Subscribe', exact: true }).click();
  }
  await expect(page.getByRole('button', { name: 'Unsubscribe' })).toBeVisible();

  // Saved search should be listed on the subscriptions page
  await page.goto('/subscribe');
  await expect(page.getByRole('link', { name: new RegExp(term) })).toBeVisible();

  await auth.teardown();
});

test('basic notification test', async ({ page, context, baseURL }) => {
  const email = 'test-notification-test@example.com';
  const auth = await integrationAuthenticate(email, page, context, baseURL);

  // Add the apportionment before searching so the search results are non-empty.
  // Test data is from 2021-2023 and won't appear in a recent-date filter.
  await createApportionment({ approvalTimestamp: new Date() }, [{ accountTitle: 'Test Account' }]);

  // Go to a search page for apportionments that are approved after 3 months ago
  const threeMonthsAgo = new Date();
  threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
  const threeMonthsAgoStr = threeMonthsAgo.toISOString().split('T')[0];
  await page.goto(`/search?approvedStart=${threeMonthsAgoStr}`);

  // Make sure that the .file-list has more than one <article> in it
  const articles = page.locator('.file-list article');
  expect(await articles.count()).toBeGreaterThan(0);

  // If running again without a reset, then the subscription may still exist, so check for the button
  if (await page.getByRole('button', { name: 'Subscribe', exact: true }).isVisible()) {
    // Press subscribe button
    await page.getByRole('button', { name: 'Subscribe' }).click();
  }

  // Button should change to "Unsubscribe"
  await expect(page.getByRole('button', { name: 'Unsubscribe' })).toBeVisible();

  // Check that subscription is on subscriptions page.  Look for link with "Approved After: "
  await page.goto('/subscribe');
  await expect(page.getByRole('link', { name: /Approved After: / })).toBeVisible();

  // Notifications won't go out until 18 hours after the subscription was created, so we need to
  // update the subscription to be old enough to trigger a notification.
  const user = await db.query.users.findFirst({
    where: (users, { eq }) => eq(users.email, email)
  });
  const search = await db.query.searches.findFirst({
    where: (searches, { eq }) =>
      eq(searches.userId, user?.id || '') &&
      sql`${searches.criterion}::jsonb @> ${JSON.stringify({ approvedStart: threeMonthsAgoStr })}::jsonb`
  });
  const subscription = await db.query.subscriptions.findFirst({
    where: (subs, { eq }) => eq(subs.userId, user?.id || '') && eq(subs.itemId, search?.id || '')
  });
  expect(subscription).toBeDefined();
  await db
    .update(subscriptions)
    // 24 hours ago
    .set({ lastNotifiedAt: new Date(Date.now() - 1000 * 60 * 60 * 24) })
    .where(eq(subscriptions.id, subscription?.id || ''));

  // See if the new apportionment shows up in the subscriptionsByUser query results
  const userSubscriptions = await subscriptionsByUser();
  const currentUserSubs = userSubscriptions[email];
  expect(currentUserSubs).toBeDefined();
  expect(currentUserSubs.length).toBeGreaterThan(0);
  const sub = currentUserSubs[0];
  expect(sub).toBeDefined();

  // Clear inbox (auth email is still present) so we wait only for the notification
  await auth.mailClient.deleteMessages();

  // Notify
  await runNotifyCommand();

  // Wait for email and check that it has the new apportionment in it
  const notificationResult = await auth.mailClient.waitForMessages(
    { count: 1 },
    { timeout: 10000 }
  );
  const emailData = notificationResult.messages[0];
  expect(emailData.Subject).toContain('Subscriptions');
  const emailHtml = await auth.mailClient.renderMessageHTML(emailData.ID);
  expect(emailHtml).toContain('Test Account');

  // Teardown
  await auth.teardown();
});
