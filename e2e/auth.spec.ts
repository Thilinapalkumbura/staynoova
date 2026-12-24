import { expect, test } from "@playwright/test";
import { PASSWORD, USERS } from "./env";
import { day, db, logIn, uid } from "./helpers";

// Accounts: sign up, confirm email, log in/out, reset a forgotten password.
// (The login rate limit is 20 per 15 minutes per IP, so keep the number of logins here small.)

/** The newest link of this kind emailed to this address (emails are logged, not sent, in tests). */
async function emailedLink(to: string, path: string) {
  const mail = await db.emailLog.findFirstOrThrow({ where: { to, text: { contains: path } }, orderBy: { createdAt: "desc" } });
  const match = mail.text.match(new RegExp(`https?://[^\\s"]*${path}\\?token=[^\\s"]+`));
  if (!match) throw new Error(`No ${path} link in email to ${to}`);
  return new URL(match[0]).pathname + new URL(match[0]).search;
}

test.describe("accounts", () => {
  test("sign up, see the confirm-email banner, then confirm the email", async ({ page }) => {
    const email = `new-${uid()}@example.com`;
    await page.goto("/signup");
    await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
    await page.getByLabel("Name").fill("New Traveller");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("a-good-password");
    await page.getByRole("button", { name: "Sign up", exact: true }).click();

    await expect(page).toHaveURL("/");
    await expect(page.getByText("Please confirm your email")).toBeVisible();
    await expect.poll(() => db.emailLog.count({ where: { to: email } })).toBeGreaterThanOrEqual(2); // welcome + confirm

    // Until the email is confirmed, booking requests are refused.
    const hotel = await db.listing.findFirstOrThrow({ where: { rooms: { some: {} } } });
    await page.goto(`/hotels/${hotel.id}?checkIn=${day(90)}&checkOut=${day(91)}`);
    await page.getByRole("button", { name: "Request to book" }).first().click();
    await expect(page.getByText("Please confirm your email address first").first()).toBeVisible();

    await page.goto(await emailedLink(email, "/verify-email"));
    await expect(page.getByText("Your email is confirmed")).toBeVisible();
    await expect(page.getByText("Please confirm your email")).toHaveCount(0);
    expect((await db.user.findUniqueOrThrow({ where: { email } })).emailVerified).not.toBeNull();
  });

  test("sign-up form checks its fields and refuses a taken email", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Name").fill("X");
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Sign up", exact: true }).click();
    await expect(page.getByText("Enter your name")).toBeVisible();
    await expect(page.getByText("Enter a valid email")).toBeVisible();
    await expect(page.getByText("Use at least 8 characters")).toBeVisible();

    await page.getByLabel("Name").fill("Someone");
    await page.getByLabel("Email").fill(USERS.guest);
    await page.getByLabel("Password").fill("a-good-password");
    await page.getByRole("button", { name: "Sign up", exact: true }).click();
    await expect(page.getByText("An account with this email already exists")).toBeVisible();
  });

  test("a bad confirmation link is rejected", async ({ page }) => {
    await page.goto("/verify-email?token=not-a-real-token");
    await expect(page.getByText("That confirmation link is invalid or has expired")).toBeVisible();
  });

  test("wrong password is refused; right one logs in and goes back where you were; log out", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(USERS.guest);
    await page.getByLabel("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByText("Incorrect email or password.")).toBeVisible();

    await page.goto("/trips");
    await expect(page).toHaveURL(/\/login\?next=%2Ftrips/);
    await page.getByLabel("Email").fill(USERS.guest);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page).toHaveURL("/trips");

    await page.locator("summary", { hasText: "Account menu" }).click();
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page.getByRole("link", { name: "Log in" }).first()).toBeVisible();
    await page.goto("/trips");
    await expect(page).toHaveURL(/\/login/);
  });

  test("login never redirects to another site", async ({ page }) => {
    await page.goto("/login?next=https://evil.example.com/");
    await page.getByLabel("Email").fill(USERS.guest);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page).toHaveURL("/");
  });

  test("forgot password: emailed link sets a new password and logs you in", async ({ page }) => {
    const email = `reset-${uid()}@example.com`;
    await db.user.create({ data: { name: "Reset Me", email, passwordHash: "x", emailVerified: new Date() } });

    await page.goto("/login");
    await page.getByRole("link", { name: /forgot/i }).click();
    await expect(page).toHaveURL("/forgot-password");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.locator("p.bg-green-50")).toBeVisible();

    const link = await expect.poll(() => db.emailLog.count({ where: { to: email } })).toBe(1).then(() => emailedLink(email, "/reset-password"));
    await page.goto(link);
    await page.getByLabel("New password", { exact: true }).fill("brand-new-pass");
    await page.getByLabel("Confirm new password").fill("brand-new-pass");
    await page.getByRole("button", { name: "Set new password" }).click();
    await expect(page.getByText("Your password has been changed")).toBeVisible();

    // The link only works once.
    await page.goto(link);
    await expect(page.getByText("This link is invalid or has expired.")).toBeVisible();

    await page.context().clearCookies();
    await logIn(page, email, "brand-new-pass");
  });

  test("social sign-in buttons are disabled when not configured", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText("Continue with Google")).toBeVisible();
    await expect(page.getByRole("link", { name: "Continue with Google" })).toHaveCount(0);
  });
});
