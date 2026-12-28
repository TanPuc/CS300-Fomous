"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type {
  EventDetails,
  RegistrationStep,
  ReminderOption,
} from "@/types/registration";
import { RegistrationConfirmation } from "./RegistrationConfirmation";
import Modal from "../shared/Modal";

interface RegistrationFlowModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: EventDetails;
  isAuthenticated: boolean;
  hasGoogleCalendarLinked: boolean;
  initialStep?: RegistrationStep;
  autoRegisterOnReturn?: boolean;
  justConnected?: boolean;
  onRegistered?: () => void;
  onUnregistered?: () => void;
}

const REMINDER_LABELS: Record<ReminderOption, string> = {
  "1_day": "1 day before",
  "1_hour": "1 hour before",
  both: "Both (1 day & 1 hour before)",
  none: "No reminder",
};

export function RegistrationFlowModal({
  isOpen,
  onClose,
  event,
  isAuthenticated,
  hasGoogleCalendarLinked,
  initialStep,
  autoRegisterOnReturn = false,
  justConnected = false,
  onRegistered,
  onUnregistered,
}: RegistrationFlowModalProps) {
  const router = useRouter();
  const pathname = usePathname();
  const handledReturnRef = useRef(false);

  const [step, setStep] = useState<RegistrationStep>(
    initialStep ?? (isAuthenticated ? "CONFIRM" : "LOGGED_OUT"),
  );
  const [selectedReminder, setSelectedReminder] =
    useState<ReminderOption>("1_hour");
  const [isLoading, setIsLoading] = useState(false);
  const [isRestoring, setIsRestoring] = useState(Boolean(initialStep && autoRegisterOnReturn));
  const [error, setError] = useState("");
  const [eventEnded, setEventEnded] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [wasSynced, setWasSynced] = useState(false);
  const [googleCalendarUrl, setGoogleCalendarUrl] = useState<string | null>(
    null,
  );

  const registerUserRecordOnly = useCallback(async () => {
    const response = await fetch("/api/events/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId: event.id, syncCalendar: false }),
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        code?: string;
      } | null;
      const err = new Error(payload?.error || "Registration request failed") as Error & {
        code?: string;
      };
      err.code = payload?.code;
      throw err;
    }
  }, [event.id]);

  // Clean up OAuth return params after the modal is opened by the parent.
  useEffect(() => {
    if (!initialStep || handledReturnRef.current) return;
    handledReturnRef.current = true;

    if (autoRegisterOnReturn) {
      void registerUserRecordOnly()
        .then(() => onRegistered?.())
        .catch(() => {
          setError("We couldn’t confirm your registration. Try registering again.");
          setStep("CONFIRM");
        })
        .finally(() => setIsRestoring(false));
    }
    const url = new URL(window.location.href);
    for (const key of ["eventId", "calendarLinked", "calendarError"]) {
      url.searchParams.delete(key);
    }
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [initialStep, autoRegisterOnReturn, registerUserRecordOnly, onRegistered]);

  if (!isOpen) return null;

  const handleRegisterWithoutSync = async () => {
    setIsLoading(true);
    setError("");
    try {
      await registerUserRecordOnly();
      setWasSynced(false);
      setStep("SUCCESS");
      onRegistered?.();
    } catch (err) {
      const ended = (err as { code?: string })?.code === "EVENT_ENDED";
      if (ended) {
        setEventEnded(true);
        setError(
          err instanceof Error
            ? err.message
            : "This event has ended and cannot be added to your calendar.",
        );
      } else {
        setError("We couldn’t confirm your registration. Try again.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleStartSyncFlow = () => {
    setError("");
    if (hasGoogleCalendarLinked) {
      setStep("REMINDER");
    } else {
      setStep("OAUTH_CONSENT");
    }
  };

  const handleGoogleOAuth = () => {
    setIsRedirecting(true);
    const params = new URLSearchParams({
      eventId: event.id,
      returnTo: pathname + window.location.search,
    });
    // Full navigation required: this API route redirects to Google OAuth.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(
      `/api/auth/google-calendar/connect?${params.toString()}`,
    );
  };

  const handleCompleteSync = async () => {
    setIsLoading(true);
    setError("");
    try {
      const res = await fetch("/api/events/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: event.id,
          syncCalendar: true,
          reminder: selectedReminder,
        }),
      });

      const data = (await res.json()) as {
        registered?: boolean;
        syncStatus?: string;
        calendarEventUrl?: string;
        error?: string;
        code?: string;
      };

      if (res.status === 409 && data.code === "EVENT_ENDED") {
        setEventEnded(true);
        setError(
          data.error || "This event has ended and cannot be added to your calendar.",
        );
        return;
      }

      if (!res.ok || !data.registered) {
        throw new Error("Registration request failed");
      }
      onRegistered?.();
      if (data.syncStatus !== "SYNCED") {
        setStep("SYNC_FAILED");
        return;
      }

      setWasSynced(true);
      setGoogleCalendarUrl(data.calendarEventUrl || "https://calendar.google.com");
      setStep("SUCCESS");
    } catch {
      setError("We couldn’t complete the request. Try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelRegistration = async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/events/register?eventId=${encodeURIComponent(event.id)}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Cancellation request failed");
      onUnregistered?.();
      onClose();
    } catch {
      setError("We couldn’t confirm the cancellation. Try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal
      aria-label="Event registration"
      busy={isLoading || isRedirecting || isRestoring}
      onDismiss={onClose}
      style={{ maxWidth: 448 }}
    >
      {error && <p role="alert" className="border-b border-red-200 bg-red-50 px-6 py-3 text-sm text-red-800">{error}</p>}
      {isRestoring && (
        <p role="status" className="p-6 text-sm text-slate-700">Confirming your registration…</p>
      )}
      {!isRestoring && step === "CONFIRM" && (
        <RegistrationConfirmation
          event={event}
          isSubmitting={isLoading}
          hasGoogleCalendarLinked={hasGoogleCalendarLinked}
          onCancel={onClose}
          onRegisterWithSync={handleStartSyncFlow}
          onRegisterWithoutSync={handleRegisterWithoutSync}
        />
      )}

      {!isRestoring && step === "OAUTH_CONSENT" && (
        <div className="p-6">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 font-bold text-slate-600">
                G
              </div>
              <h2 className="text-xl font-bold text-slate-900">
                Connect Google Calendar
              </h2>
            </div>

            <p className="mt-4 text-sm text-slate-600">
              Fomous will open Google to ask for your permission. Here&apos;s
              what we can access:
            </p>

            <ul className="mt-4 space-y-3 pl-4 text-sm">
              <li className="font-semibold text-slate-800">
                Add events you register for to your calendar
              </li>
              <li className="font-semibold text-slate-800">
                Update or remove those events if the organizer changes them
              </li>
              <li className="text-slate-500">
                We cannot read your other calendar events
              </li>
            </ul>

            <p className="mt-5 text-xs text-slate-500">
              You can disconnect at any time in Profile &rarr; Linked Google
              account.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setStep("CONFIRM")}
              disabled={isLoading || isRedirecting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Not now
            </button>
            <button
              type="button"
              onClick={handleGoogleOAuth}
              disabled={isLoading || isRedirecting}
              className="rounded-lg bg-[var(--fomous-blue)] px-5 py-2 text-sm font-semibold text-white hover:bg-[var(--fomous-blue-hover)]"
            >
              {isRedirecting ? "Connecting..." : "Continue to Google"}
            </button>
          </div>
        </div>
      )}

      {!isRestoring && step === "REMINDER" && (
        <div className="p-6">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {justConnected ? "You’re registered — add to Google Calendar" : "Add to Google Calendar"}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              {hasGoogleCalendarLinked || justConnected
                ? "Google Calendar is connected. Pick a reminder and we’ll add this event."
                : "We’ll add it to the Google Calendar event."}
            </p>

            <div className="mt-5 space-y-2.5">
              {(
                [
                  { id: "1_day", label: "1 day before" },
                  { id: "1_hour", label: "1 hour before" },
                  { id: "both", label: "Both" },
                  { id: "none", label: "No reminder" },
                ] as { id: ReminderOption; label: string }[]
              ).map((option) => {
                const isSelected = selectedReminder === option.id;
                return (
                  <label
                    key={option.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3.5 text-sm font-medium transition ${
                      isSelected
                        ? "border-blue-500 bg-blue-50/60 text-slate-900"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="reminder"
                      checked={isSelected}
                      onChange={() => setSelectedReminder(option.id)}
                      className="h-4 w-4 accent-[#0B4F9F]"
                    />
                    <span>{option.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              onClick={() =>
                setStep(hasGoogleCalendarLinked ? "CONFIRM" : "OAUTH_CONSENT")
              }
              disabled={isLoading}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleCompleteSync}
              disabled={isLoading || eventEnded}
              className="rounded-lg bg-[var(--fomous-blue)] px-5 py-2 text-sm font-semibold text-white hover:bg-[var(--fomous-blue-hover)] disabled:opacity-50"
            >
              {isLoading ? "Adding..." : "Add to calendar"}
            </button>
          </div>
        </div>
      )}

      {!isRestoring && step === "SUCCESS" && (
        <div className="p-6 text-center">
          <div className="mt-4 flex flex-col items-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-teal-100 text-teal-700">
              <svg
                className="h-8 w-8"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M5 13l4 4L19 7"
                />
              </svg>
            </div>

            <h2 className="mt-5 text-xl font-bold text-slate-900">
              You&apos;re registered
            </h2>

            {wasSynced ? (
              <>
                <p className="mt-2 text-sm font-semibold text-slate-800">
                  Added to your Google Calendar.
                </p>
                <p className="mt-1.5 text-xs text-slate-500">
                  Reminder set for {REMINDER_LABELS[selectedReminder].toLowerCase()}{" "}
                  - {event.dateDisplay}, {event.timeDisplay.split("–")[0]}
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                You can sync this event to your calendar anytime from My Events.
              </p>
            )}
          </div>

          <div className="mt-8 w-full space-y-2.5">
            {wasSynced && googleCalendarUrl && (
              <a
                href={googleCalendarUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50"
              >
                Open in Google Calendar
              </a>
            )}
            <Link
              href="/profile?tab=my-events"
              onClick={onClose}
              className="block w-full rounded-lg bg-[var(--fomous-blue)] py-2.5 text-sm font-semibold text-white hover:bg-[var(--fomous-blue-hover)]"
            >
              View My Events
            </Link>
          </div>
        </div>
      )}

      {!isRestoring && step === "SYNC_FAILED" && (
        <div className="p-6">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100 font-bold text-red-700">
                !
              </div>
              <h2 className="text-xl font-bold text-slate-900">
                Calendar sync failed
              </h2>
            </div>

            <p className="mt-4 text-sm text-slate-700">
              <strong className="font-bold text-slate-900">
                You&apos;re registered
              </strong>
              , but we couldn&apos;t add the event to Google Calendar.
            </p>

            <p className="mt-3 text-sm leading-relaxed text-slate-500">
              Check that you allowed calendar access, then try again. You can
              also re-sync later from My Events.
            </p>
          </div>

          <div className="mt-8 flex flex-col items-center gap-2.5">
            <button
              type="button"
              onClick={handleCompleteSync}
              disabled={isLoading}
              className="w-full rounded-lg bg-[var(--fomous-blue)] py-2.5 text-sm font-semibold text-white hover:bg-[var(--fomous-blue-hover)]"
            >
              {isLoading ? "Retrying..." : "Retry sync"}
            </button>

            <button
              type="button"
              onClick={() => {
                onRegistered?.();
                setWasSynced(false);
                setStep("SUCCESS");
              }}
              disabled={isLoading}
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50"
            >
              Continue without calendar
            </button>

            <button
              type="button"
              onClick={handleCancelRegistration}
              disabled={isLoading}
              className="pt-1 text-xs font-semibold text-[var(--fomous-blue)] hover:underline"
            >
              Cancel registration
            </button>
          </div>
        </div>
      )}

      {!isRestoring && step === "CONNECT_FAILED" && (
        <div className="p-6">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100 font-bold text-red-700">
                !
              </div>
              <h2 className="text-xl font-bold text-slate-900">
                Google Calendar connection failed
              </h2>
            </div>

            <p className="mt-4 text-sm text-slate-700">
              <strong className="font-bold text-slate-900">
                You&apos;re registered
              </strong>
              , but Google Calendar wasn&apos;t connected.
            </p>

            <p className="mt-3 text-sm leading-relaxed text-slate-500">
              You can try connecting again now, or continue without calendar and sync later.
            </p>
          </div>

          <div className="mt-8 flex flex-col items-center gap-2.5">
            <button
              type="button"
              onClick={() => setStep("OAUTH_CONSENT")}
              disabled={isLoading}
              className="w-full rounded-lg bg-[var(--fomous-blue)] py-2.5 text-sm font-semibold text-white hover:bg-[var(--fomous-blue-hover)]"
            >
              Try connecting again
            </button>

            <button
              type="button"
              onClick={() => {
                onRegistered?.();
                setWasSynced(false);
                setStep("SUCCESS");
              }}
              disabled={isLoading}
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50"
            >
              Continue without calendar
            </button>

            <button
              type="button"
              onClick={handleCancelRegistration}
              disabled={isLoading}
              className="pt-1 text-xs font-semibold text-[var(--fomous-blue)] hover:underline"
            >
              Cancel registration
            </button>
          </div>
        </div>
      )}

      {!isRestoring && step === "LOGGED_OUT" && (
        <div className="p-6">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Sign in to register
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              You need a Fomous account to register for events and sync them to
              your calendar.
            </p>
          </div>

          <div className="mt-8 space-y-2.5">
            <button
              type="button"
              onClick={() =>
                router.push(
                  `/auth/login?returnTo=${encodeURIComponent(`/events/${event.slug}`)}`,
                )
              }
              className="w-full rounded-lg bg-[var(--fomous-blue)] py-2.5 text-sm font-semibold text-white hover:bg-[var(--fomous-blue-hover)]"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() =>
                router.push(
                  `/auth/login?screen_hint=signup&returnTo=${encodeURIComponent(`/events/${event.slug}`)}`,
                )
              }
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50"
            >
              Register an account
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
