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
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedSections, setExpandedSections] = useState<Set<DrlSectionNumber>>(
    () => {
      const current = getDrlSectionForCode(value);
      return new Set([current?.section ?? 1]);
    },
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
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

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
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
  }, [searchQuery]);

  const toggleSection = (sectionNumber: DrlSectionNumber) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(sectionNumber)) {
        next.delete(sectionNumber);
      } else {
        next.add(sectionNumber);
      }
      return next;
    });
  };

  return (
    <div ref={containerRef} className={styles.drlPickerWrap}>
      <button
        type="button"
        disabled={disabled}
        aria-expanded={isOpen}
        aria-controls={listboxId}
        className={`${styles.drlTrigger} ${hasError ? styles.drlTriggerError : ""}`}
        onClick={() => setIsOpen((prev) => !prev)}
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
          className={styles.drlPopover}
        >
          <div className={styles.drlSearchBar}>
            <input
              ref={searchInputRef}
              type="search"
              className={styles.input}
              placeholder="Filter by code (3.1, 4.3) or keyword (hội thảo, tình nguyện)…"
              aria-label="Filter ĐRL subcategories"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.currentTarget.value)}
            />
          </div>

          <div className={styles.drlScroll}>
            {filteredSections.length === 0 ? (
              <p className="p-4 text-center text-xs text-[#505965]">
                No ĐRL criteria match &ldquo;{searchQuery}&rdquo;.
              </p>
            ) : (
              filteredSections.map((sec) => {
                const isExpanded =
                  searchQuery.trim().length > 0 ||
                  expandedSections.has(sec.section);

                return (
                  <div key={sec.id} className={styles.drlCategoryGroup}>
                    <button
                      type="button"
                      className={styles.drlCategoryBtn}
                      aria-expanded={isExpanded}
                      onClick={() => toggleSection(sec.section)}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 16 16"
                          fill="none"
                          aria-hidden="true"
                          className="shrink-0"
                        >
                          <path
                            d={isExpanded ? "M4 6L8 10L12 6" : "M6 4L10 8L6 12"}
                            stroke="currentColor"
                            strokeWidth="1.75"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span className="truncate">{sec.labelVi}</span>
                      </span>
                      <span className={styles.drlCategoryCap}>
                        Max {sec.maxSectionPoints} pts
                      </span>
                    </button>

                    {isExpanded && (
                      <div className={styles.drlSubList}>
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
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
