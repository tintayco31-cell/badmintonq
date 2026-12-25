// End-to-end tests for the Smash Queue badminton app.
//
// Focus: the two features built recently —
//   1. "Start Next" group chooser (organizer picks which queued group goes on a court)
//   2. Configurable skill levels (add / edit / remove in Settings)
// plus the core create-session / add-players flow that everything depends on.
//
// Tests run serially against ONE real session and clean it up at the end
// (End Session deletes the row from Supabase). Requires internet access.

import { test, expect } from '@playwright/test';

// Unique player names so getByRole(name) never collides.
const PLAYERS = ['QA Anna', 'QA Ben', 'QA Cara', 'QA Dan', 'QA Eve', 'QA Finn'];

// ---------------------------------------------------------------- helpers ---

async function gotoHome(page) {
  await page.goto('/index.html');
  // First load compiles ~190KB of JSX in-browser via Babel — be patient.
  await expect(page.getByRole('button', { name: 'Create session' })).toBeVisible({ timeout: 60_000 });
}

async function createSession(page) {
  await page.getByRole('button', { name: 'Create session' }).click();
  await page.getByPlaceholder('e.g. Sunday Morning Club').fill(`PW Test ${Date.now()}`);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  // Organizer view is up once the Settings action is rendered in the header.
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible({ timeout: 45_000 });
}

async function addPlayer(page, name) {
  // The Players panel is expanded by default for an empty roster; the name input
  // is always present while expanded.
  await page.getByPlaceholder('Player name').fill(name);
  await page.getByRole('button', { name: 'Add Player', exact: true }).click();
  // Row appears in the roster list.
  await expect(page.getByText(name, { exact: false }).first()).toBeVisible();
}

// Build a 4-player group in the queue via the picker → auto-pair → Queue Game.
async function queueGroup(page, names) {
  await page.getByRole('button', { name: 'Add', exact: true }).click();   // queue rail "+ Add"
  await expect(page.getByRole('heading', { name: 'Build Next Game' })).toBeVisible();
  for (const n of names) {
    await page.getByRole('button', { name: n }).click();
  }
  await page.getByRole('button', { name: 'Next: Teams' }).click();
  await page.getByRole('button', { name: /Auto-Pair/ }).click();
  await page.getByRole('button', { name: 'Queue Game' }).click();
  await expect(page.getByRole('heading', { name: /Queue · 1/ })).toBeVisible();
}

async function endSession(page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  const modal = page.locator('.modal-content');
  await modal.getByRole('button', { name: 'End Session' }).click();
  await modal.getByRole('button', { name: 'End & Save Summary' }).click();
  // Back on the home screen.
  await expect(page.getByRole('button', { name: 'Create session' })).toBeVisible({ timeout: 30_000 });
}

// ------------------------------------------------------------------ suite ---

test.describe.serial('Smash Queue', () => {
  let page;

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    await gotoHome(page);
    await createSession(page);
  });

  test.afterAll(async () => {
    // Best-effort cleanup so we don't leave rows in the shared Supabase project.
    try { await endSession(page); } catch { /* ignore — maintenance.sql sweeps stragglers */ }
    await page.close();
  });

  test('adds players to the roster', async () => {
    for (const name of PLAYERS) await addPlayer(page, name);
    // Header subtitle reflects the count.
    await expect(page.getByText(`${PLAYERS.length} players`, { exact: false })).toBeVisible();
  });

  test('configurable skill levels: add, edit, then it appears in the picker', async () => {
    await page.getByRole('button', { name: 'Settings' }).click();
    const modal = page.locator('.modal-content');
    await expect(modal.getByRole('heading', { name: 'Skill Levels' })).toBeVisible();

    const beforeRows = await modal.getByPlaceholder('Level name').count();

    // Add a new level and rename it.
    await modal.getByRole('button', { name: 'Add Level' }).click();
    await modal.getByPlaceholder('Level name').last().fill('QA Pro');
    await modal.getByPlaceholder('NB').last().fill('QP');
    await expect(modal.getByPlaceholder('Level name')).toHaveCount(beforeRows + 1);

    await modal.getByRole('button', { name: 'Save Levels' }).click();
    await expect(modal.getByRole('button', { name: /Saved/ })).toBeVisible();

    // Close settings, confirm the new level is selectable when adding a player.
    await modal.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('button', { name: 'QA Pro' })).toBeVisible();
  });

  test('configurable skill levels: remove a level', async () => {
    await page.getByRole('button', { name: 'Settings' }).click();
    const modal = page.locator('.modal-content');
    await expect(modal.getByRole('heading', { name: 'Skill Levels' })).toBeVisible();

    const before = await modal.getByPlaceholder('Level name').count();
    // The QA Pro level sorts last (highest value) → its remove button is last.
    await modal.getByRole('button', { name: 'Remove level' }).last().click();
    await expect(modal.getByPlaceholder('Level name')).toHaveCount(before - 1);

    await modal.getByRole('button', { name: 'Save Levels' }).click();
    await expect(modal.getByRole('button', { name: /Saved/ })).toBeVisible();

    await modal.getByRole('button', { name: 'Close' }).click();
    // The removed level is no longer offered in the Add Player picker.
    await expect(page.getByRole('button', { name: 'QA Pro' })).toHaveCount(0);
  });

  test('Start Next opens the group chooser and starts the chosen group', async () => {
    // Queue a ready 4-player group (none are on a court yet).
    await queueGroup(page, PLAYERS.slice(0, 4));

    // Open the chooser on the first empty court.
    await page.getByRole('button', { name: 'Start Next' }).first().click();

    // The chooser modal lists the queued group with its own Start button.
    const chooser = page.locator('.modal-content').filter({ hasText: 'Start a group on Court' });
    await expect(chooser).toBeVisible();
    await expect(chooser.getByText('NEXT UP')).toBeVisible();

    await chooser.getByRole('button', { name: 'Start', exact: true }).first().click();

    // Group left the queue and a court is now in play.
    await expect(page.getByRole('heading', { name: /Queue · 0/ })).toBeVisible();
    await expect(page.getByText('In play').first()).toBeVisible();
  });
});
