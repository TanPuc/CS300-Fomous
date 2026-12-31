// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FACULTIES, PROFILE_AVATAR_UPDATED } from "@/lib/profile";
import { saveProfile } from "@/app/profile/actions";
import ProfileForm from "../profile/ProfileForm";

vi.mock("@/app/profile/actions", () => ({ saveProfile: vi.fn() }));

const action = vi.mocked(saveProfile);
const fields = { fullName: "Alex Student", studentId: "1234", faculty: "Legacy Computing Department" };
const createPreview = vi.fn(() => "blob:test-avatar");
const revokePreview = vi.fn();
const originalCreatePreview = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
const originalRevokePreview = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
const submit = () => fireEvent.submit(screen.getByRole("form", { name: "Profile" }));

beforeEach(() => {
  action.mockReset().mockResolvedValue({ saved: true, message: "Profile saved." });
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createPreview });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokePreview });
});

afterEach(() => {
  cleanup();
  if (originalCreatePreview) Object.defineProperty(URL, "createObjectURL", originalCreatePreview);
  else Reflect.deleteProperty(URL, "createObjectURL");
  if (originalRevokePreview) Object.defineProperty(URL, "revokeObjectURL", originalRevokePreview);
  else Reflect.deleteProperty(URL, "revokeObjectURL");
  vi.clearAllMocks();
});

describe("ProfileForm", () => {
  it("disables a legacy faculty option and applies validation to the replacement", async () => {
    render(<ProfileForm fields={fields} email="alex@example.test" hasAvatar={false} />);
    const legacy = screen.getByRole("option", { name: /Legacy Computing/ }) as HTMLOptionElement;
    expect(legacy.selected).toBe(true);
    expect(legacy.disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Alex Le" } });
    submit();
    expect(await screen.findByText("Profile saved.")).toBeTruthy();
    expect(action.mock.lastCall?.[1].get("fullName")).toBe("Alex Le");
    fireEvent.change(screen.getByLabelText("Faculty"), { target: { value: FACULTIES[1] } });
    action.mockResolvedValue({ message: "Check the submitted fields.", errors: { faculty: "Choose a supported faculty." } });
    submit();
    expect(await screen.findByText("Choose a supported faculty.")).toBeTruthy();
    expect(action.mock.lastCall?.[1].get("faculty")).toBe(FACULTIES[1]);
    expect(screen.getByLabelText("Faculty").getAttribute("aria-invalid")).toBe("true");
  });

  it("falls back to initials when the sign-in avatar cannot be loaded", () => {
    render(<ProfileForm fields={fields} email="alex@example.test" hasAvatar={false} picture="https://example.test/avatar.png" />);
    fireEvent.error(screen.getByRole("img", { name: "Profile avatar" }));
    expect(screen.queryByRole("img", { name: "Profile avatar" })).toBeNull();
    expect(screen.getByText("AS")).toBeTruthy();
  });

  it("previews a valid avatar after rejecting an invalid type and updates the cached avatar on save", async () => {
    const avatarUpdated = vi.fn();
    window.addEventListener(PROFILE_AVATAR_UPDATED, avatarUpdated, { once: true });
    render(<ProfileForm fields={fields} email="alex@example.test" hasAvatar />);
    const input = screen.getByLabelText("Profile avatar");
    fireEvent.change(input, { target: { files: [new File(["invalid"], "avatar.txt", { type: "text/plain" })] } });
    expect(screen.getByRole("alert").textContent).toContain("Choose a JPEG, PNG, or WebP image");
    await act(async () => { submit(); });
    expect(action).not.toHaveBeenCalled();
    const image = new File(["fixture"], "avatar.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [image] } });
    expect(screen.getByRole("img", { name: "Profile avatar" }).getAttribute("src")).toBe("blob:test-avatar");
    submit();
    expect(await screen.findByText("Profile saved.")).toBeTruthy();
    expect(action.mock.lastCall?.[1].get("avatar")).toBe(image);
    expect(screen.getByRole("img", { name: "Profile avatar" }).getAttribute("src")).toBe("/api/profile/avatar?v=1");
    expect(avatarUpdated).toHaveBeenCalledOnce();
    expect(revokePreview).toHaveBeenCalledWith("blob:test-avatar");
  });
});
