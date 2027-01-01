/**
 * Translates Better Auth OAuth callback error codes into clear, honest
 * user-facing messages for the Login and Preferences screens.
 */
export function getGoogleAuthErrorMessage(errorCode?: string | null): string | null {
  if (!errorCode) return null;
  const normalized = errorCode.trim().toLowerCase();

  switch (normalized) {
    case "access_denied":
      return "Google sign-in was cancelled. No changes were made.";
    case "signup_disabled":
      return "This Google account isn't linked to a CourseTrack account, and public signup is disabled. If you already have an account, sign in with email and password and connect Google in Preferences.";
    case "user_limit_reached":
      return "CourseTrack has reached its maximum number of user accounts right now. New signups are temporarily paused. Existing users can still sign in.";
    case "account_not_linked":
      return "An account with this email already exists, but Google isn't connected yet. Sign in with your email and password, then use Connect Google account in Preferences.";
    case "email_does_not_match":
      return "The selected Google account email does not match your signed-in CourseTrack email address.";
    case "account_already_linked_to_different_user":
      return "This Google account is already connected to a different CourseTrack account.";
    case "unable_to_link_account":
      return "Unable to connect this Google account. Please try again.";
    case "email_not_found":
      return "Google did not provide an email address for this account.";
    case "state_mismatch":
    case "invalid_callback_request":
    case "invalid_code":
      return "Google sign-in could not be verified or expired. Please try again.";
    default:
      return "Google sign-in failed. Please try again or use your email and password.";
  }
}
