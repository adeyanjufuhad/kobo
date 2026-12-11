import type { ReactNode } from "react";

/** A phone drawn in CSS: 390 x 844 pt screen, scaled to --w. Cropped by its tile. */
export function Phone({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`iphone ${className}`}>
      <div className="iphone-screen">
        <div className="app-ios">
          <div className="ios-bar">
            <span className="ios-time">9:41</span>
            <span className="ios-right">
              <svg width="17" height="14" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" />
              </svg>
              <svg width="27" height="13" viewBox="0 0 27 13" aria-hidden="true">
                <rect
                  x=".5"
                  y=".5"
                  width="23"
                  height="12"
                  rx="3.6"
                  fill="none"
                  stroke="currentColor"
                  opacity=".4"
                />
                <rect x="2" y="2" width="16" height="9" rx="2.2" />
                <path d="M25 4.5v4c.8-.3 1.4-1.1 1.4-2s-.6-1.7-1.4-2Z" opacity=".45" />
              </svg>
            </span>
          </div>
          {children}
          <span className="ios-home" />
        </div>
      </div>
      <span className="iphone-island" />
    </div>
  );
}
