# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

HCMUS students looking for club events, seminars, workshops, and other campus activities.

## Product Purpose

Fomous gives HCMUS students one feed to discover campus events and review the information needed to decide whether to attend.

## Positioning

The product centers campus event discovery around one HCMUS-specific feed across clubs, seminars, and workshops.

## Operating Context

Students enter with their HCMUS account, browse a list of events, and open event details before registering. The design also shows Google Calendar as a future companion to event registration.

## Capabilities and Constraints

Auth0 handles sign-in and signup. The event API and database model live on a separate branch and are not merged yet; event screens should use clearly named local demo records until that work is available. The event calendar view is deferred.

## Brand Commitments

Use the Fomous name and HCMUS campus context from the supplied Figma file.

## Evidence on Hand

The Figma file contains shared UI components, an Event Grid, and Event Details frames. Example event content in the file is design data, not verified production data.

## Product Principles

- Help students scan events quickly.
- Make dates, venues, clubs, and event types easy to compare.
- Keep registration connected to the existing Auth0 flow.
