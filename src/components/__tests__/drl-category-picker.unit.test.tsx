// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DrlCategoryPicker from "../organizer/DrlCategoryPicker";
import { getDrlSubcategory } from "@/lib/events/drl";

afterEach(cleanup);

const search = () => screen.getByRole("searchbox", { name: "Filter ĐRL subcategories" });
const categories = () => within(screen.getByRole("tablist")).getAllByRole("tab");
const popover = () => screen.queryByRole("region", { name: /categories and subcategories/ });

describe("DrlCategoryPicker", () => {
  it("opens on the selected category and wraps keyboard focus across the category tabs", async () => {
    render(<DrlCategoryPicker value="3.1" onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Mục 3.*3.1/ }));
    await waitFor(() => expect(document.activeElement).toBe(search()));
    const tabs = categories();
    expect(tabs[2].getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("3.1").closest("button")?.getAttribute("aria-current")).toBe("true");
    fireEvent.keyDown(tabs[0], { key: "ArrowUp" });
    expect(document.activeElement).toBe(tabs.at(-1));
    expect(tabs.at(-1)?.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(tabs.at(-1)!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(tabs[0]);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
  });

  it("shows no matches for an unknown criterion and lets the user select across sections by code", () => {
    const onSelect = vi.fn();
    render(<DrlCategoryPicker value="" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: /Select Mục/ }));
    fireEvent.change(search(), { target: { value: "unknown criterion" } });
    expect(screen.getByText(/No ĐRL criteria match/)).toBeTruthy();
    fireEvent.change(search(), { target: { value: " 4.3 " } });
    expect(screen.getByText(/Matching ĐRL Criteria/)).toBeTruthy();
    const tabs = categories();
    fireEvent.mouseEnter(tabs[1]);
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(tabs[1], { key: "ArrowDown" });
    expect(document.activeElement).toBe(tabs[0]);
    fireEvent.click(screen.getByText("4.3").closest("button")!);
    expect(onSelect).toHaveBeenCalledWith(getDrlSubcategory("4.3"));
    expect(popover()).toBeNull();
  });

  it("dismisses without changing the selected criterion on Escape and outside click", () => {
    const onSelect = vi.fn();
    render(<DrlCategoryPicker value="3.1" onSelect={onSelect} />);
    const trigger = screen.getByRole("button", { name: /Mục 3.*3.1/ });
    fireEvent.click(trigger);
    fireEvent.keyDown(search(), { key: "Escape" });
    expect(popover()).toBeNull();
    fireEvent.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(onSelect).not.toHaveBeenCalled();
  });
});
