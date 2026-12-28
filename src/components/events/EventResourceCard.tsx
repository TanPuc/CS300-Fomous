"use client"

import styles from "@/components/events/EventDetails.module.css"

import { EventResourceDto, EventResourceType } from "@/types/event";
import { StatusBadge } from "../shared/StatusBadge";
import { useEffect, useRef, useState } from "react";
import Modal from "../shared/Modal";

const RESOURCE_LABELS: Record<EventResourceType, string> = {
  recap: "Recap",
  slides: "Slides",
  photos: "Photo/Video Gallery",
  video: "Photo/Video Gallery",
  link: "Link",
  other: "Resource",
};

interface EventResourceProps {
    resources: EventResourceDto[]
}

interface EventResourceProp {
    resource: EventResourceDto;
    onClick?: () => void;
}

interface PhotoVideoLightboxProps {
    resources: EventResourceDto[];
    selectedIndex: number | null;
    onClose: () => void;
    onChangeIndex: (index: number) => void;
}

export default function EventResourceCard({resources}: EventResourceProps) {
    {/* for each type of event resource, split them into list */}
    const RecapList = resources.filter(resource => resource.resourceType === "recap") 
    const ImageVideoList = resources.filter(resource => resource.resourceType === "photos" || resource.resourceType === "video")
    const SlideList = resources.filter(resource => resource.resourceType === "slides")
    const LinkList = resources.filter(resource => resource.resourceType === "link" || resource.resourceType === "other")
    

    return (
        <ul className={styles.resourceList}>
            <EventResourceSlidesCard resources={SlideList}/>
            <EventResourceImageVideoCard resources={ImageVideoList}/>
            <EventResourceRecapCard resources={RecapList}/>
            <EventResourceLinkCard resources={LinkList}/>
            
        </ul>
    )
}

function PhotoVideoLightbox({
  resources,
  selectedIndex,
  onClose,
  onChangeIndex,
}: PhotoVideoLightboxProps) {
  if (selectedIndex === null || !resources[selectedIndex]) return null;

  const currentResource = resources[selectedIndex];
  const multiple = resources.length > 1;
  const step = (direction: number) => onChangeIndex(
    (selectedIndex + direction + resources.length) % resources.length,
  );

  return (
    <Modal
      onDismiss={onClose}
      aria-label="Event gallery"
      style={{ maxWidth: 920 }}
      onKeyDown={(event) => {
        if (!multiple || event.target instanceof HTMLMediaElement) return;
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          step(event.key === "ArrowRight" ? 1 : -1);
        }
      }}
    >
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">Event gallery</h2>
          <button type="button" data-initial-focus className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50" onClick={onClose}>
            Close
          </button>
        </div>
        <figure className="space-y-3">
          {currentResource.resourceType === "video" ? (
            <video
              key={currentResource.id}
              src={currentResource.url}
              controls
              preload="metadata"
              className="mx-auto max-h-[58dvh] max-w-full rounded-lg bg-slate-950"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={currentResource.url}
              alt={currentResource.title || "Event photo"}
              className="mx-auto max-h-[58dvh] max-w-full rounded-lg object-contain"
            />
          )}
          <figcaption className="space-y-1 text-sm text-slate-600">
            <a className={styles.resourceActionLink} href={currentResource.url} target="_blank" rel="noopener noreferrer">
              {currentResource.title || "Open original"}
            </a>
            {currentResource.description && <p>{currentResource.description}</p>}
          </figcaption>
        </figure>
        {multiple && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-sm">
            <button type="button" onClick={() => step(-1)} className="min-h-10 rounded-lg border border-slate-300 px-3 hover:bg-slate-50">
              Previous
            </button>
            <span role="status" className="tabular-nums">{selectedIndex + 1} of {resources.length}</span>
            <button type="button" onClick={() => step(1)} className="min-h-10 rounded-lg border border-slate-300 px-3 hover:bg-slate-50">
              Next
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function ResourceImage({ resource, onClick }: EventResourceProp) {
  const [imageError, setImageError] = useState(!resource.url);
  const [attempt, setAttempt] = useState(0);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) {
      const id = window.requestAnimationFrame(() => setImageError(true));
      return () => window.cancelAnimationFrame(id);
    }
  }, [attempt, resource.url]);

  const imageSrc =
    resource.url && attempt > 0
      ? `${resource.url}${resource.url.includes("?") ? "&" : "?"}retry=${attempt}`
      : resource.url;

  const content = imageError ? (
    <div className={styles.imageFallback}>
      <span>{resource.title || "Photo"}</span>
      {resource.url && (
        <button
          type="button"
          aria-label={`Retry loading ${resource.title || "photo"}`}
          className="mt-2 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#003f88] hover:bg-slate-50"
          onClick={(e) => {
            e.stopPropagation();
            setAttempt((prev) => prev + 1);
            setImageError(false);
          }}
        >
          Retry
        </button>
      )}
    </div>
  ) : (
    <img
      key={attempt}
      ref={imgRef}
      src={imageSrc}
      alt={resource.title}
      loading="lazy"
      className={styles.resourceImage}
      onError={() => setImageError(true)}
    />
  );

  if (!resource.url || !onClick || imageError) {
    return <div className={styles.imageItem}>{content}</div>;
  }

  return (
    <button
      type="button"
      className={styles.imageItem}
      onClick={onClick}
      title={resource.title}
    >
      {content}
    </button>
  );
}

export function EventResourceImageVideoCard({resources}: EventResourceProps) {
    const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

    if (resources.length === 0) return null;
    const type = resources[0].resourceType;

    return (
        <li className={styles.resourceItem}>
            <div className={styles.resourceGroup}>
                <div className={styles.resourceGroupHeader}>
                    <StatusBadge>
                    {RESOURCE_LABELS[type]}
                    </StatusBadge>
                    
                    {resources.some((resource) => resource.url) ? (
                        <button
                          type="button"
                          className={styles.resourceActionLink}
                          onClick={() => setSelectedIndex(0)}
                        >
                          Open gallery
                        </button>
                    ) : null}
                </div>
                

                <div className={styles.imageGrid}>
                    {resources.slice(0,4).map((resource, index) => (
                        <ResourceImage
                          key={resource.id}
                          resource={resource}
                          onClick={() => setSelectedIndex(index)}
                        />
                    ))}
                </div>
            </div>

            <PhotoVideoLightbox
              resources={resources}
              selectedIndex={selectedIndex}
              onClose={() => setSelectedIndex(null)}
              onChangeIndex={setSelectedIndex}
            />
            {/* add a ? that show what type this means  */}
        </li>
    )
}

export function EventResourceRecapCard({ resources }: EventResourceProps) {
  if (resources.length === 0) return null;

  return (
    <li className={styles.resourceItem}>
      <div className={styles.resourceGroup}>
        <div className={styles.resourceGroupHeader}>
          <StatusBadge>{RESOURCE_LABELS.recap}</StatusBadge>
        </div>

        <div className={styles.resourceRowList}>
          {resources.map((resource) => (
            <div className={styles.resourceRow} key={resource.id}>
              <div>
                <p className={styles.resourceRowTitle}>{resource.title}</p>
                {resource.description && (
                  <p className={styles.resourceDesc}>{resource.description}</p>
                )}
              </div>
              {resource.url && (
                <a
                  className={styles.resourceActionLink}
                  href={resource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Read
                </a>
              )}
            </div>
          ))}
        </div>
      </div>
    </li>
  );
}

export function EventResourceSlidesCard({ resources }: EventResourceProps) {
  if (resources.length === 0) return null;

  return (
    <li className={styles.resourceItem}>
      <div className={styles.resourceGroup}>
        <div className={styles.resourceGroupHeader}>
          <StatusBadge>{RESOURCE_LABELS.slides}</StatusBadge>
        </div>

        <div className={styles.resourceRowList}>
          {resources.map((resource) => (
            <div className={styles.resourceRow} key={resource.id}>
              <div>
                <p className={styles.resourceRowTitle}>{resource.title}</p>
                {resource.description && (
                  <p className={styles.resourceDesc}>{resource.description}</p>
                )}
              </div>
              {resource.url && (
                <a
                  className={styles.resourceActionLink}
                  href={resource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open
                </a>
              )}
            </div>
          ))}
        </div>
      </div>
    </li>
  );
}

export function EventResourceLinkCard({ resources }: EventResourceProps) {
  if (resources.length === 0) return null;

  return (
    <li className={styles.resourceItem}>
      <div className={styles.resourceGroup}>
        <div className={styles.resourceGroupHeader}>
          <StatusBadge>{RESOURCE_LABELS.link}</StatusBadge>
        </div>

        <div className={styles.resourceRowList}>
          {resources.map((resource) => (
            <div className={styles.resourceRow} key={resource.id}>
              <div>
                <p className={styles.resourceRowTitle}>{resource.title}</p>
                {resource.description && (
                  <p className={styles.resourceDesc}>{resource.description}</p>
                )}
              </div>
              {resource.url && (
                <a
                  className={styles.resourceActionLink}
                  href={resource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open
                </a>
              )}
            </div>
          ))}
        </div>
      </div>
    </li>
  );
}

