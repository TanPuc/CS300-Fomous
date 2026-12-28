"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import type { EventDetails, RegistrationStep } from "@/types/registration";
import { RegistrationFlowModal } from "./RegistrationFlowModal";

type Props = {
  event: EventDetails;
  isAuthenticated: boolean;
  hasGoogleCalendarLinked: boolean;
  initialIsRegistered?: boolean;
  variant?: "default" | "card";
  onRegistered?: () => void;
  onUnregistered?: () => void;
};

const REGISTER_BUTTON_CLASS: Record<NonNullable<Props["variant"]>, string> = {
  default:
    "w-full cursor-pointer rounded-lg border border-[#003f88] bg-[#003f88] px-5 py-3 text-sm font-semibold text-white transition-colors hover:border-[#00316b] hover:bg-[#00316b]",
  card: "ml-auto inline-flex min-h-[40px] cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-[#003f88] bg-[#003f88] px-3.5 py-2 text-[13px] font-semibold text-white transition-colors hover:border-[#00316b] hover:bg-[#00316b] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--fomous-focus)]",
};

const UNREGISTER_BUTTON_CLASS: Record<NonNullable<Props["variant"]>, string> = {
  default:
    "w-full cursor-pointer rounded-lg border border-[#b42318] bg-[#b42318] px-5 py-3 text-sm font-semibold text-white transition-colors hover:border-[#911c13] hover:bg-[#911c13] disabled:cursor-not-allowed disabled:opacity-50",
  card: "ml-auto inline-flex min-h-[40px] cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-[#b42318] bg-[#b42318] px-3.5 py-2 text-[13px] font-semibold text-white transition-colors hover:border-[#911c13] hover:bg-[#911c13] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-red-300 disabled:cursor-not-allowed disabled:opacity-50",
};

export default function EventRegistrationSection({
  event,
  isAuthenticated,
  hasGoogleCalendarLinked,
  initialIsRegistered = false,
  variant = "default",
  onRegistered,
  onUnregistered,
}: Props) {
  const searchParams = useSearchParams();
  const returnedEventId = searchParams.get("eventId");
  const calendarLinked = searchParams.get("calendarLinked") === "true";
  const calendarError = searchParams.get("calendarError");
  const isReturnForThisEvent =
    returnedEventId === event.id && (calendarLinked || Boolean(calendarError));

  // Capture OAuth-return state once so URL cleanup doesn't keep reopening/remounting at REMINDER.
  const [returnState] = useState(() =>
    isReturnForThisEvent
      ? {
          step: (calendarLinked ? "REMINDER" : "CONNECT_FAILED") as RegistrationStep,
          autoRegisterOnReturn: true,
          calendarLinked: calendarLinked,
          justConnected: calendarLinked,
        }
      : null,
  );
  const [returnOpen, setReturnOpen] = useState(Boolean(returnState));
  const [manualOpen, setManualOpen] = useState(false);
  const [isRegistered, setIsRegistered] = useState(initialIsRegistered);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const isOpen = manualOpen || returnOpen;

  const modalKey = `${event.id}-${isOpen ? "open" : "closed"}-${returnOpen ? returnState?.step ?? "return" : "manual"}`;

  const handleUnregister = async () => {
    setIsCancelling(true);
    setCancelError("");
    try {
      const res = await fetch(
        `/api/events/register?eventId=${encodeURIComponent(event.id)}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Cancellation request failed");
      setIsRegistered(false);
      onUnregistered?.();
    } catch {
      setCancelError("We couldn’t confirm the cancellation. Try again.");
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <>
      {isRegistered ? (
        <button
          type="button"
          onClick={handleUnregister}
          disabled={isCancelling}
          className={UNREGISTER_BUTTON_CLASS[variant]}
        >
          {isCancelling ? "Cancelling..." : "Unregister"}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setManualOpen(true)}
          className={REGISTER_BUTTON_CLASS[variant]}
        >
          Register
        </button>
      )}
      {cancelError && <p className="mt-2 text-sm text-red-800" role="alert">{cancelError}</p>}

      <RegistrationFlowModal
        key={modalKey}
        isOpen={isOpen}
        onClose={() => {
          setManualOpen(false);
          setReturnOpen(false);
        }}
        event={event}
        isAuthenticated={isAuthenticated}
        hasGoogleCalendarLinked={hasGoogleCalendarLinked || Boolean(returnState?.calendarLinked)}
        initialStep={returnOpen ? returnState?.step : undefined}
        autoRegisterOnReturn={returnOpen ? Boolean(returnState?.autoRegisterOnReturn) : false}
        justConnected={returnOpen ? Boolean(returnState?.justConnected) : false}
        onRegistered={() => {
          setIsRegistered(true);
          onRegistered?.();
        }}
        onUnregistered={() => {
          setIsRegistered(false);
          onUnregistered?.();
        }}
      />
    </>
  );
}
