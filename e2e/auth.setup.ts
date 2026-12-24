import { test as setup } from "@playwright/test";
import { USERS } from "./env";
import { authFile, logIn } from "./helpers";

// Log in once per role and save the session, so the other tests start signed in
// (and stay under the login rate limit).
for (const [role, email] of Object.entries(USERS)) {
  setup(`sign in as ${role}`, async ({ page }) => {
    await logIn(page, email);
    await page.context().storageState({ path: authFile(role) });
  });
}
