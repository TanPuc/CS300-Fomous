"use client";

import PageNotice from "@/components/shared/PageNotice";

export default function EventDetailError({ reset }: { reset: () => void }) {
  return (
    <PageNotice
      title="Unable to load event"
      primary={{ label: "Try again", onClick: reset }}
      secondary={{ href: "/events", label: "Back to feed" }}
      alert
    >
      <p>There was a problem connecting to the events service. Please try again.</p>
    </PageNotice>
  );
}
