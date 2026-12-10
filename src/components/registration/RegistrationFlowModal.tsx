"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import type {
  EventDetails,
  RegistrationStep,
  ReminderOption,
} from "@/types/registration";
import { RegistrationConfirmation } from "./RegistrationConfirmation";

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
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [wasSynced, setWasSynced] = useState(false);
  const [googleCalendarUrl, setGoogleCalendarUrl] = useState<string | null>(
    null,
  );

  const registerUserRecordOnly = useCallback(async () => {
    await fetch("/api/events/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId: event.id, syncCalendar: false }),
    });
  }, [event.id]);

  // Clean up OAuth return params after the modal is opened by the parent.
  useEffect(() => {
    if (!initialStep || handledReturnRef.current) return;
    handledReturnRef.current = true;

    if (autoRegisterOnReturn) {
      void registerUserRecordOnly().then(() => onRegistered?.());
    }
    router.replace(pathname, { scroll: false });
  }, [initialStep, autoRegisterOnReturn, registerUserRecordOnly, router, pathname, onRegistered]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  const handleRegisterWithoutSync = async () => {
    setIsLoading(true);
    try {
      await fetch("/api/events/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: event.id, syncCalendar: false }),
      });
    } catch {
      // Best-effort: still show the non-synced success state.
    } finally {
      setWasSynced(false);
      setStep("SUCCESS");
      setIsLoading(false);
      onRegistered?.();
    }
  };

  const handleStartSyncFlow = () => {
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
      returnTo: pathname,
    });
    // Full navigation required: this API route redirects to Google OAuth.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(
      `/api/auth/google-calendar/connect?${params.toString()}`,
    );
  };

  const handleCompleteSync = async () => {
    setIsLoading(true);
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
        syncStatus?: string;
        calendarEventUrl?: string;
      };

      if (!res.ok || data.syncStatus === "FAILED") {
        // Registration is saved by the API before sync is attempted.
        onRegistered?.();
        setStep("SYNC_FAILED");
        return;
      }

      setWasSynced(true);
      setGoogleCalendarUrl(data.calendarEventUrl || "https://calendar.google.com");
      setStep("SUCCESS");
      onRegistered?.();
    } catch {
      // Registration may already be saved server-side; keep UI consistent.
      onRegistered?.();
      setStep("SYNC_FAILED");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelRegistration = async () => {
    setIsLoading(true);
    try {
      await fetch(`/api/events/register?eventId=${encodeURIComponent(event.id)}`, {
        method: "DELETE",
      });
      onUnregistered?.();
      onClose();
    } finally {
      setIsLoading(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {step === "CONFIRM" && (
        <RegistrationConfirmation
          event={event}
          isSubmitting={isLoading}
          hasGoogleCalendarLinked={hasGoogleCalendarLinked}
          onCancel={onClose}
          onRegisterWithSync={handleStartSyncFlow}
          onRegisterWithoutSync={handleRegisterWithoutSync}
        />
      )}

      {step === "OAUTH_CONSENT" && (
        <div className="flex min-h-[420px] w-full max-w-md flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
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

          <div className="mt-8 flex justify-end gap-2.5">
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
              className="rounded-lg bg-[#0B4F9F] px-5 py-2 text-sm font-semibold text-white hover:bg-[#093E7D]"
            >
              {isRedirecting ? "Connecting..." : "Continue to Google"}
            </button>
          </div>
        </div>
      )}

      {step === "REMINDER" && (
        <div className="flex min-h-[420px] w-full max-w-md flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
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
                    onClick={() => setSelectedReminder(option.id)}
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

          <div className="mt-8 flex justify-end gap-2.5">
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
              disabled={isLoading}
              className="rounded-lg bg-[#0B4F9F] px-5 py-2 text-sm font-semibold text-white hover:bg-[#093E7D]"
            >
              {isLoading ? "Adding..." : "Add to calendar"}
            </button>
          </div>
        </div>
      )}

      {step === "SUCCESS" && (
        <div className="flex min-h-[400px] w-full max-w-md flex-col items-center justify-between rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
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
            <button
              type="button"
              onClick={() => {
                onClose();
                router.push("/dashboard");
              }}
              className="w-full rounded-lg bg-[#0B4F9F] py-2.5 text-sm font-semibold text-white hover:bg-[#093E7D]"
            >
              Go to Dashboard
            </button>
          </div>
        </div>
      )}

      {step === "SYNC_FAILED" && (
        <div className="flex min-h-[400px] w-full max-w-md flex-col justify-between rounded-2xl border border-red-400 bg-white p-6 shadow-sm">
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
              className="w-full rounded-lg bg-[#0B4F9F] py-2.5 text-sm font-semibold text-white hover:bg-[#093E7D]"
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
              className="pt-1 text-xs font-semibold text-[#0B4F9F] hover:underline"
            >
              Cancel registration
            </button>
          </div>
        </div>
      )}

      {step === "CONNECT_FAILED" && (
        <div className="flex min-h-[400px] w-full max-w-md flex-col justify-between rounded-2xl border border-red-400 bg-white p-6 shadow-sm">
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
              className="w-full rounded-lg bg-[#0B4F9F] py-2.5 text-sm font-semibold text-white hover:bg-[#093E7D]"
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
              className="pt-1 text-xs font-semibold text-[#0B4F9F] hover:underline"
            >
              Cancel registration
            </button>
          </div>
        </div>
      )}

      {step === "LOGGED_OUT" && (
        <div className="flex min-h-[400px] w-full max-w-md flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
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
              className="w-full rounded-lg bg-[#0B4F9F] py-2.5 text-sm font-semibold text-white hover:bg-[#093E7D]"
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
    </div>,
    document.body,
  );
}
