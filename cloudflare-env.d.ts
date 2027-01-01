declare namespace Cloudflare {
  interface Env {
    TEST_DB?: D1Database;
    DB?: D1Database;
    BUCKET?: R2Bucket;
    /** Optional. Set both to also email alerts through Resend. */
    RESEND_API_KEY?: string;
    MAIL_FROM?: string;
    /** Optional. Set all three to enable closed-tab Web Push notifications. */
    VAPID_PUBLIC_KEY?: string;
    VAPID_PRIVATE_KEY?: string;
    VAPID_SUBJECT?: string;
    /** Comma-separated institute emails allowed to access /admin and pilot controls. */
    ADMIN_EMAILS?: string;
  }
}
