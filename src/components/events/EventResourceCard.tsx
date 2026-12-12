"use client"

import styles from "@/components/events/EventDetails.module.css"

import { EventDetailDto, EventResourceDto, EventResourceType } from "@/types/event";
import { StatusBadge } from "../shared/StatusBadge";
import { useEffect, useState } from "react";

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
  const showNext = () => {
    if (selectedIndex === null || resources.length === 0) return;
    onChangeIndex((selectedIndex + 1) % resources.length);
  };

  const showPrevious = () => {
    if (selectedIndex === null || resources.length === 0) return;
    onChangeIndex((selectedIndex - 1 + resources.length) % resources.length);
  };

  useEffect(() => {
    if (selectedIndex === null || resources.length === 0) return;

    const keyPressDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") {
        onChangeIndex((selectedIndex + 1) % resources.length);
      }
      if (event.key === "ArrowLeft") {
        onChangeIndex((selectedIndex - 1 + resources.length) % resources.length);
      }
    };

    window.addEventListener("keydown", keyPressDown);
    return () => {
      window.removeEventListener("keydown", keyPressDown);
    };
  }, [selectedIndex, resources.length, onClose, onChangeIndex]);

  if (selectedIndex === null || !resources[selectedIndex]) {
    return null;
  }

  const currentResource = resources[selectedIndex];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center"
      onClick={onClose}
    >
      {/* Close button */}
      <button
        type="button"
        onClick={onClose}
        className="absolute top-5 right-5 text-white text-3xl"
        aria-label="Close lightbox"
      >
        &times;
      </button>

      {/* Previous button */}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          showPrevious();
        }}
        className="absolute left-5 text-white text-4xl"
        aria-label="Previous image"
      >
        &#10094;
      </button>

      {/* Selected media and bottom caption */}
      <div
        className="flex flex-col items-center gap-3 max-w-[85vw] px-4"
        onClick={(event) => event.stopPropagation()}
      >
        {currentResource.resourceType === "video" ? (
          <video
            src={currentResource.url}
            controls
            autoPlay
            className="max-w-[85vw] max-h-[75vh]"
          />
        ) : (
          <img
            src={currentResource.url}
            alt={currentResource.title || `Gallery image ${selectedIndex + 1}`}
            className="max-w-[85vw] max-h-[75vh] object-contain"
          />
        )}

        {/* Description of Image/Video */}
        {(currentResource.title || currentResource.description) && (
          <div className="text-center max-w-2xl space-y-1">
            {currentResource.title && (
              <a
                className={styles.resourceActionLink}
                href={currentResource.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {currentResource.title}
              </a>
            )}
            {currentResource.description && (
              <p className="text-sm text-white/80">
                {currentResource.description}
              </p>
            )}
          </div>
        )}

        {/* Image counter */}
        <div className="text-xs text-white/70">
          {selectedIndex + 1} / {resources.length}
        </div>
      </div>

      {/* Next button */}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          showNext();
        }}
        className="absolute right-5 text-white text-4xl"
        aria-label="Next image"
      >
        &#10095;
      </button>
    </div>
  );
}


function ResourceImage({ resource, onClick }: EventResourceProp) {
  const [imageError, setImageError] = useState(!resource.url);

  const content = imageError ? (
    <div className={styles.imageFallback}>
      <span aria-hidden="true">🖼️</span>
      <span>{resource.title || "Photo"}</span>
    </div>
  ) : (
    <img
      src={resource.url}
      alt={resource.title}
      className={styles.resourceImage}
      onError={() => setImageError(true)}
    />
  );

  if (!resource.url || !onClick) {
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
                          Open full album ↗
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

