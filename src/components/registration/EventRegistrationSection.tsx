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
};

export default function EventRegistrationSection({
  event,
  isAuthenticated,
  hasGoogleCalendarLinked,
  initialIsRegistered = false,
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
  const isOpen = manualOpen || returnOpen;

  const modalKey = `${event.id}-${isOpen ? "open" : "closed"}-${returnOpen ? returnState?.step ?? "return" : "manual"}`;

  const handleUnregister = async () => {
    setIsCancelling(true);
    try {
      await fetch(`/api/events/register?eventId=${encodeURIComponent(event.id)}`, {
        method: "DELETE",
      });
      setIsRegistered(false);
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
          className="w-full rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
        >
          {isCancelling ? "Cancelling..." : "Unregister"}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setManualOpen(true)}
          className="w-full rounded-lg bg-[#0B4F9F] px-5 py-3 text-sm font-semibold text-white hover:bg-[#093E7D]"
        >
          Register
        </button>
      )}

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
        onRegistered={() => setIsRegistered(true)}
        onUnregistered={() => setIsRegistered(false)}
      />
    </>
  );
}
