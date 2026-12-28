import Link from "next/link";
import styles from "./AuthScreen.module.css";
import FomousWordmark from "./shared/FomousWordmark";

type AuthScreenProps = {
  email?: string;
  mode?: "login" | "register";
};

export default function AuthScreen({
  email,
  mode = "login",
}: AuthScreenProps) {
  const isRegister = mode === "register";

  return (
    <main className={styles.screen} id="main-content" tabIndex={-1}>
      <section className={styles.story} aria-label="About Fomous">
        <div className={styles.storyContent}>
          <div className={styles.heroVisual} aria-hidden="true" />

          <h2 className={styles.storyTitle}>
            Never miss another campus event.
          </h2>
          <p className={styles.storyDescription}>
            One feed for every event at HCMUS
          </p>
          <ul className={styles.tags} aria-label="What you can follow">
            <li className={styles.primaryTag}>ĐRL</li>
            <li>Club</li>
            <li>Workshop</li>
          </ul>
        </div>
      </section>

      <section className={styles.authPanel} aria-labelledby="fomous-wordmark">
        <div className={styles.authContent}>
          <h1 className={styles.wordmark} id="fomous-wordmark">
            <FomousWordmark size={48} />
          </h1>

          {email ? (
            <div className={styles.signedIn}>
              <p className={styles.signedInMessage}>
                Signed in as <strong>{email}</strong>
              </p>
              <Link className={styles.primaryButton} href="/events">
                Browse events
              </Link>
            </div>
          ) : (
            <>
              {isRegister && (
                <h2 className={styles.formTitle}>Create your account</h2>
              )}

              <p className={styles.intro}>
                {isRegister
                  ? "Use your HCMUS email or student ID to get started."
                  : "Sign in with your HCMUS account."}
              </p>

              <form className={styles.form} action="/auth/login?returnTo=%2Fevents" method="get">
                <input type="hidden" name="returnTo" value="/events" />
                {isRegister && (
                  <input type="hidden" name="screen_hint" value="signup" />
                )}

                <div className={styles.field}>
                  <label
                    className={styles.label}
                    htmlFor={isRegister ? "register-identifier" : "login-hint"}
                  >
                    {isRegister ? "Email or student ID" : "Username or student ID"}
                  </label>
                  <input
                    className={styles.input}
                    id={isRegister ? "register-identifier" : "login-hint"}
                    name="login_hint"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={254}
                    required
                  />
                </div>

                <button className={styles.primaryButton} type="submit">
                  {isRegister ? "Continue to sign up" : "Sign in"}
                </button>
              </form>

              <div className={styles.divider} aria-hidden="true">
                <span />
                <p>or</p>
                <span />
              </div>

              <a
                className={styles.googleButton}
                href={isRegister
                  ? "/auth/login?connection=google-oauth2&returnTo=%2Fevents&screen_hint=signup"
                  : "/auth/login?connection=google-oauth2&returnTo=%2Fevents"}
              >
                <span className={styles.googleMark} aria-hidden="true">
                  G
                </span>
                {isRegister ? "Continue with Google" : "Sign in with Google"}
              </a>

              <div className={styles.registerPrompt}>
                <p>
                  {isRegister
                    ? "Already have an account?"
                    : "Don’t have an account?"}
                </p>
                <a href={isRegister ? "/" : "/register"}>
                  {isRegister ? "Sign in" : "Register"}
                </a>
              </div>
              <Link className={styles.browseLink} href="/events">
                Browse events as a guest
              </Link>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
