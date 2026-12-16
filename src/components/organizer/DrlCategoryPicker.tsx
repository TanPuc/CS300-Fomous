"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  DRL_SECTIONS,
  getDrlSectionForCode,
  getDrlSubcategory,
  type DrlSectionNumber,
  type DrlSubcategory,
  type DrlSubcategoryCode,
} from "@/lib/events/drl";
import styles from "./Organizer.module.css";

interface DrlCategoryPickerProps {
  value: DrlSubcategoryCode | "";
  disabled?: boolean;
  hasError?: boolean;
  onSelect: (subcategory: DrlSubcategory) => void;
}

export default function DrlCategoryPicker({
  value,
  disabled = false,
  hasError = false,
  onSelect,
}: DrlCategoryPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSection, setActiveSection] = useState<DrlSectionNumber | "all">(
    () => getDrlSectionForCode(value)?.section ?? 1,
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const categoryBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const selectedSub = getDrlSubcategory(value);
  const selectedSection = getDrlSectionForCode(value);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      window.requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [isOpen]);

  const trimmedQuery = searchQuery.trim();
  const isSearching = trimmedQuery.length > 0;

  const filteredSections = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return DRL_SECTIONS;
    return DRL_SECTIONS.map((sec) => ({
      ...sec,
      items: sec.items.filter(
        (item) =>
          item.code.toLowerCase().includes(q) ||
          item.titleVi.toLowerCase().includes(q) ||
          item.titleEn.toLowerCase().includes(q) ||
          sec.labelVi.toLowerCase().includes(q) ||
          sec.labelEn.toLowerCase().includes(q),
      ),
    })).filter((sec) => sec.items.length > 0);
  }, [trimmedQuery]);

  const totalMatchingItems = useMemo(
    () => filteredSections.reduce((sum, sec) => sum + sec.items.length, 0),
    [filteredSections],
  );

  const resolvedActiveSection: DrlSectionNumber | "all" = useMemo(() => {
    if (!isSearching) {
      return activeSection === "all"
        ? (selectedSection?.section ?? 1)
        : activeSection;
    }
    if (activeSection === "all") return "all";
    if (filteredSections.some((sec) => sec.section === activeSection)) {
      return activeSection;
    }
    return "all";
  }, [activeSection, filteredSections, isSearching, selectedSection?.section]);

  const displayedSections = useMemo(() => {
    if (resolvedActiveSection === "all") return filteredSections;
    return filteredSections.filter(
      (sec) => sec.section === resolvedActiveSection,
    );
  }, [filteredSections, resolvedActiveSection]);

  const activeSectionMeta =
    resolvedActiveSection === "all"
      ? null
      : (filteredSections.find(
          (sec) => sec.section === resolvedActiveSection,
        ) ?? null);

  const handleToggleOpen = () => {
    const next = !isOpen;
    if (next) {
      setActiveSection(selectedSection?.section ?? 1);
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        setOpenUpward(spaceBelow < 430 && spaceAbove > spaceBelow);
      } else {
        setOpenUpward(false);
      }
    }
    setIsOpen(next);
  };

  const handleCategoryKeyDown = (
    event: React.KeyboardEvent,
    index: number,
    totalButtons: number,
  ) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const delta = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex = (index + delta + totalButtons) % totalButtons;
    categoryBtnRefs.current[nextIndex]?.focus();
  };

  return (
    <div ref={containerRef} className={styles.drlPickerWrap}>
      <button
        type="button"
        disabled={disabled}
        aria-expanded={isOpen}
        aria-controls={listboxId}
        className={`${styles.drlTrigger} ${hasError ? styles.drlTriggerError : ""}`}
        onClick={handleToggleOpen}
      >
        <span className="truncate">
          {selectedSub && selectedSection ? (
            <>
              <strong>
                Mục {selectedSection.section} › {selectedSub.code}
              </strong>{" "}
              — {selectedSub.titleVi}
            </>
          ) : (
            <span className="text-[#6b7280]">
              Select Mục (1–5) and ĐRL subcategory (e.g., 1.9, 3.1, 4.3)…
            </span>
          )}
        </span>
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className="shrink-0 text-[#5e2c04]"
        >
          <path
            d={isOpen ? "M4 10L8 6L12 10" : "M4 6L8 10L12 6"}
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {isOpen && (
        <div
          id={listboxId}
          role="region"
          aria-label="HCMUS Điểm Rèn Luyện categories and subcategories"
          className={`${styles.drlPopover} ${openUpward ? styles.drlPopoverUp : ""}`}
        >
          <div className={styles.drlSearchBar}>
            <input
              ref={searchInputRef}
              type="search"
              className={styles.input}
              placeholder="Filter by code (3.1, 4.3) or keyword (hội thảo, tình nguyện)…"
              aria-label="Filter ĐRL subcategories"
              value={searchQuery}
              onChange={(e) => {
                const next = e.currentTarget.value;
                setSearchQuery(next);
                if (next.trim()) {
                  setActiveSection("all");
                } else {
                  setActiveSection(selectedSection?.section ?? 1);
                }
              }}
            />
          </div>

          {filteredSections.length === 0 ? (
            <p className="p-5 text-center text-xs text-[#505965]">
              No ĐRL criteria match &ldquo;{searchQuery}&rdquo;.
            </p>
          ) : (
            <div className={styles.drlSplitBody}>
              {/* Left pane: 5 main ĐRL categories */}
              <div
                className={styles.drlCategoryPane}
                role="tablist"
                aria-label="ĐRL main categories"
              >
                {isSearching && (
                  <button
                    ref={(el) => {
                      categoryBtnRefs.current[0] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={resolvedActiveSection === "all"}
                    className={`${styles.drlCategoryBtn} ${
                      resolvedActiveSection === "all"
                        ? styles.drlCategoryBtnActive
                        : ""
                    }`}
                    onClick={() => setActiveSection("all")}
                    onMouseEnter={() => setActiveSection("all")}
                    onFocus={() => setActiveSection("all")}
                    onKeyDown={(e) =>
                      handleCategoryKeyDown(e, 0, filteredSections.length + 1)
                    }
                  >
                    <span className={styles.drlCategoryText}>
                      <span className={styles.drlCategoryTitle}>
                        All matches
                      </span>
                      <span className={styles.drlCategoryCap}>
                        {totalMatchingItems}{" "}
                        {totalMatchingItems === 1 ? "item" : "items"}
                      </span>
                    </span>
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 16 16"
                      fill="none"
                      aria-hidden="true"
                      className={styles.drlCategoryChevron}
                    >
                      <path
                        d="M6 4L10 8L6 12"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                )}

                {filteredSections.map((sec, idx) => {
                  const isActive = resolvedActiveSection === sec.section;
                  const refIndex = isSearching ? idx + 1 : idx;
                  const totalBtns = isSearching
                    ? filteredSections.length + 1
                    : filteredSections.length;

                  return (
                    <button
                      key={sec.id}
                      ref={(el) => {
                        categoryBtnRefs.current[refIndex] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      title={sec.labelVi}
                      className={`${styles.drlCategoryBtn} ${
                        isActive ? styles.drlCategoryBtnActive : ""
                      }`}
                      onClick={() => setActiveSection(sec.section)}
                      onMouseEnter={() => setActiveSection(sec.section)}
                      onFocus={() => setActiveSection(sec.section)}
                      onKeyDown={(e) =>
                        handleCategoryKeyDown(e, refIndex, totalBtns)
                      }
                    >
                      <span className={styles.drlCategoryText}>
                        <span className={styles.drlCategoryTitle}>
                          {sec.labelVi}
                        </span>
                        <span className={styles.drlCategoryCap}>
                          {isSearching
                            ? `${sec.items.length} match${sec.items.length === 1 ? "" : "es"}`
                            : `Max ${sec.maxSectionPoints} pts · ${sec.items.length} items`}
                        </span>
                      </span>
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                        className={styles.drlCategoryChevron}
                      >
                        <path
                          d="M6 4L10 8L6 12"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  );
                })}
              </div>

              {/* Right side pane: Subcategories of the active category */}
              <div className={styles.drlSubPane} role="tabpanel">
                <div className={styles.drlSubHeader}>
                  <span className={styles.drlSubHeaderTitle}>
                    {activeSectionMeta
                      ? activeSectionMeta.labelVi
                      : `Matching ĐRL Criteria (${totalMatchingItems})`}
                  </span>
                  {activeSectionMeta && (
                    <span className={styles.drlPtsPill}>
                      Max {activeSectionMeta.maxSectionPoints} pts
                    </span>
                  )}
                </div>

                {displayedSections.map((sec) => (
                  <div key={sec.id} className={styles.drlSubList}>
                    {resolvedActiveSection === "all" && (
                      <div className={styles.drlGroupMiniHeader}>
                        {sec.labelVi}
                      </div>
                    )}
                    {sec.items.map((item) => {
                      const isSelected = item.code === value;
                      const pointsLabel =
                        item.minPoints === item.maxPoints
                          ? `+${item.minPoints}`
                          : `+${item.minPoints}..+${item.maxPoints}`;
                      return (
                        <button
                          key={item.code}
                          type="button"
                          aria-current={isSelected ? "true" : undefined}
                          className={`${styles.drlItemBtn} ${isSelected ? styles.drlItemBtnSelected : ""}`}
                          onClick={() => {
                            onSelect(item);
                            setIsOpen(false);
                          }}
                        >
                          <span className={styles.drlCodePill}>
                            {item.code}
                          </span>
                          <span className="grid gap-0.5 min-w-0">
                            <span className="font-semibold text-[#1f2328]">
                              {item.titleVi}
                            </span>
                            <span className="text-[11px] text-[#505965]">
                              {item.criterionLabel} · {item.titleEn}
                            </span>
                          </span>
                          <span className={styles.drlPtsPill}>
                            {pointsLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
